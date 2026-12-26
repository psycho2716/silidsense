// Admin dashboard rules: offline detection, status text, sorting, filters
// and the summary counts.
import { levelFor, LEVELS, type LevelKey } from './heatIndex';

export const OFFLINE_AFTER_MS = 5 * 60_000;

export interface RoomRow {
  room_id: string;
  name: string;
  building: string;
  heat_index_limit: number;
  monitor_start: string;
  monitor_end: string;
  device_id: string | null;
  bluetooth_id: string | null;
  signal_limit: number | null;
  last_seen_at: string | null;
  sensor_ok: boolean | null;
  disabled: boolean | null;
  temperature_c: number | null;
  humidity_pct: number | null;
  heat_index_c: number | null;
  recorded_at: string | null;
  open_alert_id: string | null;
  open_alert_number: number | null;
  open_alert_opened_at: string | null;
  open_alert_peak: number | null;
  open_alert_acknowledged: boolean | null;
  class_cancelled: boolean;
}

export type RoomState = 'offline' | 'sensor' | LevelKey;

export function isOffline(r: RoomRow, now: number): boolean {
  if (!r.recorded_at) return true;
  const lastSeen = Math.max(
    new Date(r.recorded_at).getTime(),
    r.last_seen_at ? new Date(r.last_seen_at).getTime() : 0,
  );
  // A device that is still checking in with a sensor problem is not offline,
  // but its last reading is stale.
  return now - lastSeen >= OFFLINE_AFTER_MS;
}

export function roomState(r: RoomRow, now: number): RoomState {
  if (isOffline(r, now)) return 'offline';
  if (r.sensor_ok === false || now - new Date(r.recorded_at!).getTime() >= OFFLINE_AFTER_MS) return 'sensor';
  return levelFor(r.heat_index_c ?? 0).key;
}

export function statusText(r: RoomRow, now: number, fmtTime: (iso: string) => string): string {
  const st = roomState(r, now);
  if (st === 'offline') {
    return r.recorded_at ? `Offline · last reading ${fmtTime(r.recorded_at)}: check power and Wi-Fi` : 'No readings yet';
  }
  if (st === 'sensor') return 'Sensor problem: check the sensor';
  const level = levelFor(r.heat_index_c ?? 0).name;
  const details: string[] = [];
  if (r.open_alert_id) details.push(r.open_alert_acknowledged ? 'alert open, teacher responded' : 'alert open, no response yet');
  if (r.class_cancelled) details.push('class cancelled');
  return details.length ? `${level}: ${details.join(', ')}` : level;
}

/** Hottest first; offline and sensor-problem rooms at the end. */
export function sortRooms(rows: RoomRow[], now: number): RoomRow[] {
  return [...rows].sort((a, b) => {
    const ao = roomState(a, now), bo = roomState(b, now);
    const aLive = ao !== 'offline' && ao !== 'sensor', bLive = bo !== 'offline' && bo !== 'sensor';
    if (aLive !== bLive) return aLive ? -1 : 1;
    if (aLive && bLive) return (b.heat_index_c ?? -99) - (a.heat_index_c ?? -99);
    return a.name.localeCompare(b.name);
  });
}

export interface Filters {
  building: string | null;
  state: RoomState | null;
}

export function filterRooms(rows: RoomRow[], f: Filters, now: number): RoomRow[] {
  return rows.filter((r) => (!f.building || r.building === f.building) && (!f.state || roomState(r, now) === f.state));
}

export function summary(rows: RoomRow[], now: number) {
  const counts: Record<RoomState, number> = {
    normal: 0, caution: 0, extremeCaution: 0, danger: 0, extremeDanger: 0, offline: 0, sensor: 0,
  };
  for (const r of rows) counts[roomState(r, now)]++;
  return { counts, openAlerts: rows.filter((r) => r.open_alert_id).length, levels: LEVELS };
}
