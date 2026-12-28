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
}

export type DeviceStatus = 'disabled' | 'waiting' | 'offline' | 'sensor' | 'online';

export function deviceStatus(d: DeviceRow, now: number): DeviceStatus {
  if (d.disabled) return 'disabled';
  if (!d.last_seen_at) return 'waiting';
  if (now - new Date(d.last_seen_at).getTime() >= OFFLINE_AFTER_MS) return 'offline';
  if (d.sensor_ok === false) return 'sensor';
  return 'online';
}

export const STATUS_TEXT: Record<DeviceStatus, string> = {
  disabled: 'Turned off: its readings are refused',
  waiting: 'Not set up yet: enter its device key on the device',
  offline: 'Offline',
  sensor: 'Online, sensor problem',
  online: 'Online',
};

export const DEFAULT_SIGNAL_LIMIT = -75;

/** The form's checks, the same as the database's (it checks again). */
export function checkRoomForm(name: string, building: string, signal: string): string | null {
  const n = name.trim();
  if (n.length < 1) return 'Enter the room name.';
  if (n.length > 24) return 'Keep the room name to 24 characters (it is shown on the device screen).';
  if (building.trim().length > 60) return 'Keep the building to 60 characters.';
  const v = parseSignalLimit(signal);
  if (v === null) return 'The signal limit is a whole number from -100 to -30 (dBm).';
  return null;
}

/** "-78", "78" or "−78" (typographic minus) all mean -78 dBm. */
export function parseSignalLimit(text: string): number | null {
  const t = text.trim().replace(/^[−–]/, '-');
  if (!/^-?\d{2,3}$/.test(t)) return null;
  const v = -Math.abs(parseInt(t, 10));
  return v >= -100 && v <= -30 ? v : null;
}

/** The 64-character key in groups of 8, for reading it out or writing it down. */
export function keyGroups(key: string): string[] {
  return key.match(/.{1,8}/g) ?? [];
}
