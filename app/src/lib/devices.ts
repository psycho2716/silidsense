// Admin device management: pure helpers (tested in __tests__/devices.test.ts).
import { OFFLINE_AFTER_MS } from './dashboard';

export interface DeviceRow {
  room_id: string;
  device_id: string;
  name: string;
  building: string;
  pairing_code: string;
  bluetooth_id: string;
  signal_limit: number;
  disabled: boolean;
  last_seen_at: string | null;
  sensor_ok: boolean | null;
  firmware: string | null;
  paired_teachers: number;
  created_at: string;
  reset_requested_at: string | null;
}

export type DeviceStatus = 'disabled' | 'resetting' | 'waiting' | 'offline' | 'sensor' | 'online';

export function deviceStatus(d: DeviceRow, now: number): DeviceStatus {
  if (d.disabled) return 'disabled';
  if (d.reset_requested_at) return 'resetting';
  if (!d.last_seen_at) return 'waiting';
  if (now - new Date(d.last_seen_at).getTime() >= OFFLINE_AFTER_MS) return 'offline';
  if (d.sensor_ok === false) return 'sensor';
  return 'online';
}

export const STATUS_TEXT: Record<DeviceStatus, string> = {
  disabled: 'Turned off',
  resetting: 'Reset: ready to set up again',
  waiting: 'Not set up yet',
  offline: 'Offline',
  sensor: 'Sensor problem',
  online: 'Online',
};

/** What the admin should do about it. */
export const STATUS_HELP: Record<DeviceStatus, string> = {
  disabled: 'Its readings are ignored until you turn it on again.',
  resetting: 'Within a minute the device restarts and shows a setup code. Then tap “Set up again”. If it is offline, plug it in and press the button inside its box while the screen says Starting.',
  waiting: 'Plug it in. When its screen shows a setup code, tap “Set up again”.',
  offline: 'Check that it is plugged in and that the school Wi-Fi is working.',
  sensor: 'The device is connected but cannot read the temperature. Check the sensor cable.',
  online: 'Working normally.',
};

/** How far from the device a phone still counts as "in this room". */
export const RANGES = [
  { key: 'small', label: 'Small room', signal: -68 },
  { key: 'normal', label: 'Normal', signal: -75 },
  { key: 'large', label: 'Large room', signal: -82 },
] as const;

export const DEFAULT_SIGNAL_LIMIT = -75;

export function nearestRange(signal: number): (typeof RANGES)[number] {
  return RANGES.reduce((best, r) => (Math.abs(r.signal - signal) < Math.abs(best.signal - signal) ? r : best));
}

/** The form's checks, the same as the database's (it checks again). */
export function checkRoomForm(name: string, building: string): string | null {
  const n = name.trim();
  if (n.length < 1) return 'Enter the room name.';
  if (n.length > 24) return 'Keep the room name to 24 characters (it is shown on the device screen).';
  if (building.trim().length > 60) return 'Keep the building to 60 characters.';
  return null;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function checkAlertSettings(limit: string, start: string, end: string): string | null {
  const n = Number(limit);
  if (!limit.trim() || !Number.isFinite(n) || n < 27 || n > 60) return 'The alert temperature is from 27 to 60 °C.';
  if (!HHMM.test(start) || !HHMM.test(end)) return 'Write times like 06:00 or 18:00.';
  if (end <= start) return 'The end time must be after the start time.';
  return null;
}
