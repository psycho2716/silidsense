// Validation of the device's upload. Pure, unit tested.
import { heatIndexC, round1 } from "./heat_index.ts";

export const MAX_READINGS = 120; // one hour at one reading per 30 s
export const MAX_AGE_SEC = 3 * 3600; // buffered readings up to 3 h old
export const MAX_FUTURE_SEC = 300; // small clock skew allowed
export const HI_TOLERANCE_C = 0.15;

export interface DeviceReading {
  recorded_at: number;
  temperature_c: number;
  humidity_pct: number;
  heat_index_c: number;
  alert_number: number;
  alert_open: boolean;
}

export interface ParsedUpload {
  readings: DeviceReading[];
  rejected: number;
  sensorOk: boolean;
  firmware: string;
}

export class UploadError extends Error {}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

export function parseUpload(body: unknown, nowSec: number): ParsedUpload {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    throw new UploadError("Body must be a JSON object");
  }
  const b = body as Record<string, unknown>;
  const list = b.readings ?? [];
  if (!Array.isArray(list)) throw new UploadError("readings must be an array");
  if (list.length > MAX_READINGS) throw new UploadError(`At most ${MAX_READINGS} readings per request`);
  const sensorOk = b.sensor_ok === undefined ? true : b.sensor_ok === true;
  const firmware = typeof b.firmware === "string" ? b.firmware.slice(0, 20) : "";

  const readings: DeviceReading[] = [];
  const seen = new Set<number>();
  let rejected = 0;
  for (const item of list) {
    const r = validateReading(item, nowSec);
    if (!r || seen.has(r.recorded_at)) {
      rejected++;
      continue;
    }
    seen.add(r.recorded_at);
    readings.push(r);
  }
  readings.sort((a, b) => a.recorded_at - b.recorded_at);
  return { readings, rejected, sensorOk, firmware };
}

export function validateReading(item: unknown, nowSec: number): DeviceReading | null {
  if (typeof item !== "object" || item === null) return null;
  const o = item as Record<string, unknown>;
  const t = o.recorded_at, temp = o.temperature_c, rh = o.humidity_pct, hi = o.heat_index_c;
  if (!isNum(t) || !Number.isInteger(t)) return null;
  if (t < nowSec - MAX_AGE_SEC || t > nowSec + MAX_FUTURE_SEC) return null;
  // Same ranges as the device: 0-60 C, 0-100 % RH.
  if (!isNum(temp) || temp < 0 || temp > 60) return null;
  if (!isNum(rh) || rh < 0 || rh > 100) return null;
  if (!isNum(hi)) return null;
  const expected = round1(heatIndexC(temp, rh));
  if (Math.abs(expected - hi) > HI_TOLERANCE_C) return null;
  const num = o.alert_number ?? 0;
  if (!isNum(num) || !Number.isInteger(num) || num < 0 || num > 0xffffffff) return null;
  const open = o.alert_open ?? false;
  if (typeof open !== "boolean") return null;
  if (open && num === 0) return null;
  return {
    recorded_at: t,
    temperature_c: Math.round(temp * 100) / 100,
    humidity_pct: Math.round(rh * 100) / 100,
    heat_index_c: expected, // store the server's own value
    alert_number: num,
    alert_open: open,
  };
}

const HEX64 = /^[0-9a-f]{64}$/;
export function isWellFormedDeviceKey(key: string | null): key is string {
  return key !== null && HEX64.test(key);
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
