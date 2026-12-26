// Decoder for the device's Bluetooth broadcast (firmware ble_payload.h).
export const COMPANY_ID = 0xffff;
export const PAYLOAD_LEN = 19;
const NO_VALUE = 0x7fff;

export const FLAG_ALERT_OPEN = 1 << 0;
export const FLAG_CLASS_CANCELLED = 1 << 1;
export const FLAG_SENSOR_ERROR = 1 << 2;
export const FLAG_QUIET_HOURS = 1 << 3;
export const FLAG_WIFI_OK = 1 << 4;

export interface Advert {
  bluetoothId: string; // 8 lowercase hex digits
  heatIndexC: number | null;
  limitC: number;
  alertOpen: boolean;
  classCancelled: boolean;
  sensorError: boolean;
  quietHours: boolean;
  wifiOk: boolean;
  alertNumber: number;
  level: number | null;
}

const i16 = (lo: number, hi: number) => {
  const v = lo | (hi << 8);
  return v & 0x8000 ? v - 0x10000 : v;
};

/** bytes = manufacturer data including the 2-byte company id. */
export function decodeAdvert(bytes: ArrayLike<number>): Advert | null {
  if (bytes.length < PAYLOAD_LEN) return null;
  if ((bytes[0] | (bytes[1] << 8)) !== COMPANY_ID) return null;
  if (bytes[2] !== 0x53 || bytes[3] !== 0x53 || bytes[4] !== 1) return null;
  const id = [5, 6, 7, 8].map((i) => bytes[i].toString(16).padStart(2, '0')).join('');
  const hiRaw = i16(bytes[9], bytes[10]);
  const flags = bytes[13];
  const alertNumber = (bytes[14] | (bytes[15] << 8) | (bytes[16] << 16)) + bytes[17] * 0x1000000;
  return {
    bluetoothId: id,
    heatIndexC: hiRaw === NO_VALUE ? null : hiRaw / 10,
    limitC: i16(bytes[11], bytes[12]) / 10,
    alertOpen: !!(flags & FLAG_ALERT_OPEN),
    classCancelled: !!(flags & FLAG_CLASS_CANCELLED),
    sensorError: !!(flags & FLAG_SENSOR_ERROR),
    quietHours: !!(flags & FLAG_QUIET_HOURS),
    wifiOk: !!(flags & FLAG_WIFI_OK),
    alertNumber,
    level: bytes[18] === 0xff ? null : bytes[18],
  };
}
