// Heat index levels (PAGASA / DepEd) shared by every screen. Mirrors the
// firmware (lib/silid_core/heat_index.cpp).

export type LevelKey = 'normal' | 'caution' | 'extremeCaution' | 'danger' | 'extremeDanger';

export interface Level {
  key: LevelKey;
  index: 0 | 1 | 2 | 3 | 4;
  name: string;      // PAGASA level as shown on the LCD
  deped: string;     // DepEd word
  color: string;     // LCD colour
  textColor: string; // readable text on that colour
  range: string;
}

export const LEVELS: readonly Level[] = [
  { key: 'normal', index: 0, name: 'Normal', deped: 'Hayo', color: '#16A34A', textColor: '#06210F', range: 'Below 27 °C' },
  { key: 'caution', index: 1, name: 'Caution', deped: 'Hinay', color: '#FACC15', textColor: '#1F2937', range: '27 to 32 °C' },
  { key: 'extremeCaution', index: 2, name: 'Extreme caution', deped: 'Hinga', color: '#F97316', textColor: '#1F2937', range: '33 to 41 °C' },
  { key: 'danger', index: 3, name: 'Danger', deped: 'Hinto', color: '#DC2626', textColor: '#FFFFFF', range: '42 to 51 °C' },
  { key: 'extremeDanger', index: 4, name: 'Extreme danger', deped: 'Hinto', color: '#7F1D1D', textColor: '#FFFFFF', range: '52 °C and above' },
] as const;

export const DANGER_C = 42;

export const round1 = (v: number) => Math.round(v * 10) / 10;

/** A value between two published ranges (e.g. 41.6) stays in the lower level. */
export function levelFor(heatIndexC: number): Level {
  const v = round1(heatIndexC);
  if (v >= 52) return LEVELS[4];
  if (v >= 42) return LEVELS[3];
  if (v >= 33) return LEVELS[2];
  if (v >= 27) return LEVELS[1];
  return LEVELS[0];
}

export const canCancelClass = (heatIndexC: number | null | undefined) =>
  heatIndexC !== null && heatIndexC !== undefined && round1(heatIndexC) >= DANGER_C;

/** NWS heat index, for display checks and tests (the device computes it). */
export function heatIndexC(tempC: number, rhPct: number): number {
  const t = (tempC * 9) / 5 + 32;
  const rh = rhPct;
  const simple = 0.5 * (t + 61 + (t - 68) * 1.2 + rh * 0.094);
  if ((simple + t) / 2 < 80) return ((simple - 32) * 5) / 9;
  let hi =
    -42.379 + 2.04901523 * t + 10.14333127 * rh - 0.22475541 * t * rh - 0.00683783 * t * t -
    0.05481717 * rh * rh + 0.00122874 * t * t * rh + 0.00085282 * t * rh * rh - 0.00000199 * t * t * rh * rh;
  if (rh < 13 && t >= 80 && t <= 112) hi -= ((13 - rh) / 4) * Math.sqrt((17 - Math.abs(t - 95)) / 17);
  else if (rh > 85 && t >= 80 && t <= 87) hi += ((rh - 85) / 10) * ((87 - t) / 5);
  return ((hi - 32) * 5) / 9;
}

export const formatC = (v: number | null | undefined) =>
  v === null || v === undefined || Number.isNaN(v) ? '–' : `${round1(v).toFixed(1)} °C`;

export function formatLimit(v: number): string {
  const r = round1(v);
  return Number.isInteger(r) ? `${r} °C` : `${r.toFixed(1)} °C`;
}

/** The same advice the classroom screen shows (firmware: levelTip). */
const TIPS: Record<LevelKey, string> = {
  normal: 'Stay hydrated',
  caution: 'Drink water often',
  extremeCaution: 'Drink water often',
  danger: 'Water break, cool down',
  extremeDanger: 'Stop activity, cool down',
};
export const levelTip = (heatIndex: number) => TIPS[levelFor(heatIndex).key];

/** How close the room is to alerting, in one sentence. */
export function limitSentence(heatIndex: number, limit: number): string {
  const gap = round1(round1(limit) - round1(heatIndex));
  if (gap > 0) return `${gap.toFixed(1)} °C below the alert.`;
  return gap === 0 ? 'At the alert temperature.' : `${(-gap).toFixed(1)} °C over the alert.`;
}
