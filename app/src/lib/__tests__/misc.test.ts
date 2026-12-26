import { decodeAdvert, FLAG_ALERT_OPEN, FLAG_QUIET_HOURS } from '../blePayload';
import { parsePairingQr, pairingQrContent } from '../qr';
import { formatClock, formatDateTimeManila, formatTimeManila, inMonitoringHours, periodStart } from '../time';
import { filterRooms, isOffline, roomState, sortRooms, statusText, summary, type RoomRow } from '../dashboard';

describe('Bluetooth payload', () => {
  // Same bytes as the firmware unit test (test_ble_payload_roundtrip).
  const bytes = [0xff, 0xff, 0x53, 0x53, 1, 0xa1, 0xb2, 0xc3, 0xd4, 0xa7, 0x01, 0xa4, 0x01,
    FLAG_ALERT_OPEN | (1 << 4), 0x40, 0x9c, 0x52, 0x69, 3];
  it('decodes the device broadcast', () => {
    const a = decodeAdvert(bytes)!;
    expect(a.bluetoothId).toBe('a1b2c3d4');
    expect(a.heatIndexC).toBe(42.3);
    expect(a.limitC).toBe(42);
    expect(a.alertOpen).toBe(true);
    expect(a.wifiOk).toBe(true);
    expect(a.quietHours).toBe(false);
    expect(a.alertNumber).toBe(0x69529c40);
    expect(a.level).toBe(3);
  });
  it('handles "no reading" and rejects other broadcasts', () => {
    const none = [...bytes];
    none[9] = 0xff; none[10] = 0x7f; none[18] = 0xff; none[13] = FLAG_QUIET_HOURS;
    const a = decodeAdvert(none)!;
    expect(a.heatIndexC).toBeNull();
    expect(a.level).toBeNull();
    expect(a.quietHours).toBe(true);
    expect(decodeAdvert([...bytes.slice(0, 2), 0x58, ...bytes.slice(3)])).toBeNull();
    expect(decodeAdvert(bytes.slice(0, 10))).toBeNull();
    expect(decodeAdvert([0x4c, 0x00, ...bytes.slice(2)])).toBeNull();
  });
});

describe('QR pairing codes', () => {
  it('accepts the sticker content and bare codes', () => {
    expect(parsePairingQr('silidsense:pair:ABCDEFGHJK23')).toBe('ABCDEFGHJK23');
    expect(parsePairingQr(' abcdefghjk23 ')).toBe('ABCDEFGHJK23');
    expect(parsePairingQr(pairingQrContent('ZZZZ2222YYYY'))).toBe('ZZZZ2222YYYY');
  });
  it('refuses anything else', () => {
    for (const bad of ['', 'https://evil.example/x', 'silidsense:pair:SHORT', 'ABCDEFGHIJ01', 'silidsense:pair:ABCDEFGHJK23;drop']) {
      expect(parsePairingQr(bad)).toBeNull();
    }
  });
});

describe('Asia/Manila time', () => {
  it('formats UTC timestamps in Manila time', () => {
    expect(formatTimeManila('2026-12-28T05:30:00Z')).toBe('1:30 PM');
    expect(formatTimeManila('2026-12-27T16:05:00Z')).toBe('12:05 AM');
    expect(formatDateTimeManila('2026-12-31T17:00:00Z')).toBe('Jan 1, 2027 1:00 AM');
    expect(formatClock('06:00:00')).toBe('6:00 AM');
    expect(formatClock('18:00')).toBe('6:00 PM');
  });
  it('monitoring hours are 6 AM to 6 PM, Monday to Friday', () => {
    expect(inMonitoringHours(new Date('2026-12-28T02:00:00Z'), '06:00', '18:00')).toBe(true); // Mon 10:00
    expect(inMonitoringHours(new Date('2026-12-28T10:00:00Z'), '06:00', '18:00')).toBe(false); // Mon 18:00
    expect(inMonitoringHours(new Date('2026-12-26T02:00:00Z'), '06:00', '18:00')).toBe(false); // Sat
    expect(inMonitoringHours(new Date('2026-12-27T22:00:00Z'), '06:00', '18:00')).toBe(true); // Mon 06:00
  });
  it('history periods start at Manila midnight', () => {
    expect(periodStart(new Date('2026-12-28T02:00:00Z'), 'day').toISOString()).toBe('2026-12-27T16:00:00.000Z');
    expect(periodStart(new Date('2026-12-28T02:00:00Z'), 'week').toISOString()).toBe('2026-12-21T16:00:00.000Z');
  });
});

describe('admin dashboard', () => {
  const now = new Date('2026-12-28T05:30:00Z').getTime();
  const base: RoomRow = {
    room_id: 'r', name: 'Room', building: 'Main', heat_index_limit: 42, monitor_start: '06:00', monitor_end: '18:00',
    device_id: 'd', bluetooth_id: 'aaaaaaaa', signal_limit: -75, last_seen_at: null, sensor_ok: true, disabled: false,
    temperature_c: 30, humidity_pct: 60, heat_index_c: 30, recorded_at: new Date(now - 30_000).toISOString(),
    open_alert_id: null, open_alert_number: null, open_alert_opened_at: null, open_alert_peak: null,
    open_alert_acknowledged: null, class_cancelled: false,
  };
  // The plan's example list.
  const rows: RoomRow[] = [
    { ...base, room_id: '203', name: 'Room 203', heat_index_c: 30.9 },
    { ...base, room_id: '202', name: 'Room 202', building: 'Annex', recorded_at: new Date(now - 18 * 60_000).toISOString(), heat_index_c: 35 },
    { ...base, room_id: '204', name: 'Room 204', heat_index_c: 43.0, open_alert_id: 'a', open_alert_acknowledged: true },
    { ...base, room_id: '201', name: 'Room 201', heat_index_c: 37.7 },
  ];

  it('marks a room offline after 5 minutes without a reading', () => {
    expect(isOffline({ ...base, recorded_at: new Date(now - 4 * 60_000).toISOString() }, now)).toBe(false);
    expect(isOffline({ ...base, recorded_at: new Date(now - 5 * 60_000).toISOString() }, now)).toBe(true);
    expect(isOffline({ ...base, recorded_at: null }, now)).toBe(true);
  });
  it('a device checking in with a sensor problem shows "Sensor problem"', () => {
    const r = { ...base, sensor_ok: false, recorded_at: new Date(now - 10 * 60_000).toISOString(), last_seen_at: new Date(now - 20_000).toISOString() };
    expect(roomState(r, now)).toBe('sensor');
  });
  it('lists the hottest first, offline last', () => {
    expect(sortRooms(rows, now).map((r) => r.name)).toEqual(['Room 204', 'Room 201', 'Room 203', 'Room 202']);
  });
  it('status text like the plan', () => {
    const t = (iso: string) => formatTimeManila(iso);
    expect(statusText(rows[2], now, t)).toBe('Danger: alert open, teacher responded');
    expect(statusText(rows[3], now, t)).toBe('Extreme caution');
    expect(statusText(rows[1], now, t)).toBe('Offline · last reading 1:12 PM: check power and Wi-Fi');
  });
  it('filters by building and level, and counts the summary', () => {
    expect(filterRooms(rows, { building: 'Annex', state: null }, now).map((r) => r.name)).toEqual(['Room 202']);
    expect(filterRooms(rows, { building: null, state: 'danger' }, now).map((r) => r.name)).toEqual(['Room 204']);
    const s = summary(rows, now);
    expect(s.counts).toMatchObject({ danger: 1, extremeCaution: 1, caution: 1, offline: 1 });
    expect(s.openAlerts).toBe(1);
  });
});
