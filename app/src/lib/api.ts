// Every call the app makes. Writes go through database functions that check
// the caller's role, approval and pairings; RLS limits every read.
import { supabase } from './supabase';
import type { RoomRow } from './dashboard';

export type Role = 'teacher' | 'admin';
export type AccountStatus = 'pending' | 'approved' | 'rejected' | 'off';

export interface Profile {
  id: string;
  auth_user_id: string;
  full_name: string;
  employee_no: string | null;
  role: Role;
  status: AccountStatus;
  reviewed_at: string | null;
  created_at: string;
}

export interface AlertRow {
  id: string;
  room_id: string;
  alert_number: number;
  peak_heat_index_c: number;
  opened_at: string;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  action_note: string | null;
  class_cancelled_by: string | null;
  class_cancelled_at: string | null;
  class_resumed_at: string | null;
  closed_at: string | null;
  rooms?: { name: string; building: string } | null;
  responder?: { full_name: string } | null;
  canceller?: { full_name: string } | null;
}

export interface HistoryPoint {
  bucket: string;
  max_heat_index_c: number;
  avg_heat_index_c: number;
  avg_temperature_c: number;
  avg_humidity_pct: number;
  readings: number;
}

/** A user-facing message for any error. */
export class AppError extends Error {}

function fail(error: { message?: string; code?: string } | null, fallback: string): never {
  const msg = error?.message ?? '';
  if (/Failed to fetch|Network request failed|fetch failed/i.test(msg)) {
    throw new AppError('No internet connection. Try again when you are online.');
  }
  // Messages raised by our database functions are written for users.
  if (error?.code && ['42501', '55000', '22023', 'P0002'].includes(error.code) && msg) throw new AppError(msg);
  throw new AppError(fallback);
}

// ------------------------------------------------------------------ auth
export async function signUp(p: { email: string; password: string; fullName: string }) {
  const { error } = await supabase.auth.signUp({
    email: p.email.trim(),
    password: p.password,
    // The confirmation link opens the app at sign-in (allowed in Auth → URL Configuration).
    options: { data: { full_name: p.fullName.trim() }, emailRedirectTo: 'silidsense://sign-in' },
  });
  if (error) {
    if (/already registered/i.test(error.message)) throw new AppError('An account with this email already exists.');
    if (/password/i.test(error.message)) throw new AppError(error.message);
    fail(error, 'Could not send the request. Check your details and try again.');
  }
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) {
    if (/invalid login|invalid credentials/i.test(error.message)) throw new AppError('Wrong email or password.');
    if (/email not confirmed/i.test(error.message)) throw new AppError('Confirm your email first: open the link we sent you.');
    fail(error, 'Could not sign in.');
  }
}

// This phone's push token, once registered: removed on sign-out so a signed-out phone gets no alerts.
let pushToken: string | null = null;

export async function signOut() {
  if (pushToken) {
    await supabase.from('push_tokens').delete().eq('expo_token', pushToken);
    pushToken = null;
  }
  await supabase.auth.signOut();
}

/** Emails a 6-digit reset code. Says nothing about whether the account exists. */
export async function requestPasswordReset(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
  if (error) {
    if (/rate limit|too many|security purposes/i.test(error.message)) {
      throw new AppError('Too many reset requests. Wait a few minutes, then try again.');
    }
    fail(error, 'Could not send the reset email.');
  }
}

/** Checks the emailed code, then sets the new password. The user is signed in afterwards. */
export async function resetPassword(email: string, code: string, newPassword: string) {
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code, type: 'recovery' });
  if (error) {
    if (/expired|invalid|otp/i.test(error.message)) throw new AppError('That code is wrong or has expired. Ask for a new one.');
    fail(error, 'Could not check the code.');
  }
  const { error: upd } = await supabase.auth.updateUser({ password: newPassword });
  if (upd) {
    if (/same/i.test(upd.message)) throw new AppError('Choose a password different from your old one.');
    if (/weak|password/i.test(upd.message)) throw new AppError('Use 8+ characters with upper and lower case and a number.');
    fail(upd, 'Could not save the new password.');
  }
}

export async function myProfile(): Promise<Profile | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return null;
  const { data, error } = await supabase.from('profiles').select('*').eq('auth_user_id', u.user.id).maybeSingle();
  if (error) fail(error, 'Could not load your account.');
  return data as Profile | null;
}

// ----------------------------------------------------------------- rooms
export async function roomOverview(): Promise<RoomRow[]> {
  const { data, error } = await supabase.from('room_overview').select('*').order('name');
  if (error) fail(error, 'Could not load the rooms.');
  return (data ?? []).map((r: any) => ({
    ...r,
    heat_index_limit: Number(r.heat_index_limit),
    temperature_c: r.temperature_c === null ? null : Number(r.temperature_c),
    humidity_pct: r.humidity_pct === null ? null : Number(r.humidity_pct),
    heat_index_c: r.heat_index_c === null ? null : Number(r.heat_index_c),
    open_alert_peak: r.open_alert_peak === null ? null : Number(r.open_alert_peak),
    open_alert_number: r.open_alert_number === null ? null : Number(r.open_alert_number),
  })) as RoomRow[];
}

export async function lookupPairingCode(code: string) {
  const { data, error } = await supabase.rpc('lookup_pairing_code', { p_code: code });
  if (error) fail(error, 'Could not check this code.');
  const row = (data as any[] | null)?.[0];
  return row ? (row as { device_id: string; room_id: string; room_name: string; building: string; already_paired: boolean }) : null;
}

export async function pairDevice(code: string) {
  const { error } = await supabase.rpc('pair_device', { p_code: code });
  if (error) fail(error, 'Could not pair this room.');
}

export async function unpairDevice(deviceId: string) {
  const { error } = await supabase.rpc('unpair_device', { p_device_id: deviceId });
  if (error) fail(error, 'Could not unpair this room.');
}

export async function updateRoomSettings(roomId: string, limit: number, start: string, end: string) {
  const { error } = await supabase.rpc('update_room_settings', {
    p_room_id: roomId, p_heat_index_limit: limit, p_monitor_start: start, p_monitor_end: end,
  });
  if (error) fail(error, 'Could not save the settings.');
}

export async function roomHistory(roomId: string, from: Date, bucketMinutes: number): Promise<HistoryPoint[]> {
  const { data, error } = await supabase.rpc('room_history', {
    p_room_id: roomId, p_from: from.toISOString(), p_bucket_minutes: bucketMinutes,
  });
  if (error) fail(error, 'Could not load the history.');
  return ((data ?? []) as any[]).map((p) => ({
    ...p,
    max_heat_index_c: Number(p.max_heat_index_c),
    avg_heat_index_c: Number(p.avg_heat_index_c),
    avg_temperature_c: Number(p.avg_temperature_c),
    avg_humidity_pct: Number(p.avg_humidity_pct),
  }));
}

// ---------------------------------------------------------------- alerts
const ALERT_SELECT =
  '*, rooms(name, building), responder:profiles!alerts_acknowledged_by_fkey(full_name), canceller:profiles!alerts_class_cancelled_by_fkey(full_name)';

export async function alerts(opts: { roomId?: string; since?: Date; limit?: number } = {}): Promise<AlertRow[]> {
  let q = supabase.from('alerts').select(ALERT_SELECT).order('opened_at', { ascending: false }).limit(opts.limit ?? 100);
  if (opts.roomId) q = q.eq('room_id', opts.roomId);
  if (opts.since) q = q.gte('opened_at', opts.since.toISOString());
  const { data, error } = await q;
  if (error) fail(error, 'Could not load the alerts.');
  return (data ?? []).map((a: any) => ({ ...a, peak_heat_index_c: Number(a.peak_heat_index_c), alert_number: Number(a.alert_number) }));
}

export async function acknowledgeAlert(alertId: string, note?: string) {
  const { error } = await supabase.rpc('acknowledge_alert', { p_alert_id: alertId, p_note: note ?? null });
  if (error) fail(error, 'Could not record your response.');
}

/** Cancel or resume the current class (Edge Function: also alerts the admin). */
export async function classAction(action: 'cancel' | 'resume', roomId: string) {
  const { data, error } = await supabase.functions.invoke('class-action', { body: { action, room_id: roomId } });
  if (error) {
    let message: string | undefined;
    try {
      const ctx = (error as any).context as Response | undefined;
      message = ctx ? (await ctx.json())?.message : undefined;
    } catch { /* not JSON */ }
    if (message) throw new AppError(message);
    if (/fetch|network/i.test(error.message)) {
      throw new AppError('Could not be sent: no internet. Dismiss the class in person and record it in the app later.');
    }
    throw new AppError('Could not be sent. Try again.');
  }
  return data;
}

// ----------------------------------------------------------------- admin
export async function accounts(status?: AccountStatus): Promise<Profile[]> {
  let q = supabase.from('profiles').select('*').eq('role', 'teacher').order('created_at', { ascending: false });
  if (status) q = q.eq('status', status);
  const { data, error } = await q;
  if (error) fail(error, 'Could not load the accounts.');
  return (data ?? []) as Profile[];
}

export async function reviewAccount(profileId: string, decision: Exclude<AccountStatus, 'pending'>) {
  const { error } = await supabase.rpc('review_account', { p_profile_id: profileId, p_decision: decision });
  if (error) fail(error, 'Could not update the account.');
}

export async function registerPushToken(token: string) {
  const { error } = await supabase.rpc('register_push_token', { p_token: token });
  if (error) fail(error, 'Could not register this phone for alerts.');
  pushToken = token;
}

// --------------------------------------------------- devices (admin only)
export async function adminDevices(): Promise<import('./devices').DeviceRow[]> {
  const { data, error } = await supabase.rpc('admin_devices');
  if (error) fail(error, 'Could not load the devices.');
  return ((data ?? []) as any[]).map((d) => ({ ...d, signal_limit: Number(d.signal_limit), paired_teachers: Number(d.paired_teachers) }));
}

/** Registers a room and its device. The device key is returned only this once. */
export async function adminAddRoom(name: string, building: string, signalLimit: number) {
  const { data, error } = await supabase.rpc('admin_add_room', { p_name: name.trim(), p_building: building.trim(), p_signal_limit: signalLimit });
  if (error) fail(error, 'Could not add the room.');
  return (data as any[])[0] as { room_id: string; device_id: string; device_key: string; pairing_code: string };
}

export async function adminUpdateDevice(deviceId: string, name: string, building: string, signalLimit: number) {
  const { error } = await supabase.rpc('admin_update_device', {
    p_device_id: deviceId, p_name: name.trim(), p_building: building.trim(), p_signal_limit: signalLimit,
  });
  if (error) fail(error, 'Could not save the changes.');
}

/** A new device key, for setting a device up again. Returned only this once. */
export async function adminRotateDeviceKey(deviceId: string): Promise<string> {
  const { data, error } = await supabase.rpc('admin_rotate_device_key', { p_device_id: deviceId });
  if (error) fail(error, 'Could not prepare the device.');
  return data as string;
}

/** The device wipes itself on its next upload and shows its setup code. */
export async function adminResetDevice(deviceId: string) {
  const { error } = await supabase.rpc('admin_reset_device', { p_device_id: deviceId });
  if (error) fail(error, 'Could not reset the device.');
}

export async function adminDeleteDevice(deviceId: string) {
  const { error } = await supabase.rpc('admin_delete_device', { p_device_id: deviceId });
  if (error) fail(error, 'Could not remove the device.');
}

export async function adminSetDeviceDisabled(deviceId: string, disabled: boolean) {
  const { error } = await supabase.rpc('admin_set_device_disabled', { p_device_id: deviceId, p_disabled: disabled });
  if (error) fail(error, 'Could not change the device.');
}
