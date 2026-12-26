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
  employee_no: string;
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
export async function signUp(p: { email: string; password: string; fullName: string; employeeNo: string }) {
  const { error } = await supabase.auth.signUp({
    email: p.email.trim(),
    password: p.password,
    options: { data: { full_name: p.fullName.trim(), employee_no: p.employeeNo.trim() } },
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

export async function signOut() {
  await supabase.auth.signOut();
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
}
