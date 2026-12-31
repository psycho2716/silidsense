import { checkAlertSettings, checkRoomForm, deviceStatus, nearestRange, type DeviceRow } from '../devices';

const base: DeviceRow = {
  room_id: 'r', device_id: 'd', name: 'Room 204', building: '', pairing_code: 'ABCDEFGHJK23', bluetooth_id: '0a0b0c0d',
  signal_limit: -75, disabled: false, last_seen_at: null, sensor_ok: null, firmware: null, paired_teachers: 0, created_at: '', reset_requested_at: null,
};
const now = Date.parse('2026-12-28T02:00:00Z');

test('device status', () => {
  expect(deviceStatus(base, now)).toBe('waiting');
  expect(deviceStatus({ ...base, disabled: true, last_seen_at: '2026-12-28T01:59:00Z' }, now)).toBe('disabled');
  expect(deviceStatus({ ...base, last_seen_at: '2026-12-28T01:59:00Z', sensor_ok: true }, now)).toBe('online');
  expect(deviceStatus({ ...base, last_seen_at: '2026-12-28T01:59:00Z', sensor_ok: false }, now)).toBe('sensor');
  expect(deviceStatus({ ...base, last_seen_at: '2026-12-28T01:55:00Z', sensor_ok: true }, now)).toBe('offline');
});

test('a reset waits until the device is set up again', () => {
  expect(deviceStatus({ ...base, last_seen_at: '2026-12-28T01:59:00Z', reset_requested_at: '2026-12-28T01:59:30Z' }, now)).toBe('resetting');
});

test('room size picks the nearest signal preset', () => {
  expect(nearestRange(-75).key).toBe('normal');
  expect(nearestRange(-60).key).toBe('small');
  expect(nearestRange(-90).key).toBe('large');
});

test('room form', () => {
  expect(checkRoomForm('Room 204', 'Main')).toBeNull();
  expect(checkRoomForm('  ', '')).toMatch(/room name/);
  expect(checkRoomForm('x'.repeat(25), '')).toMatch(/24/);
  expect(checkRoomForm('Room', 'x'.repeat(61))).toMatch(/60/);
});

test('alert settings', () => {
  expect(checkAlertSettings('42', '06:00', '18:00')).toBeNull();
  expect(checkAlertSettings('26', '06:00', '18:00')).toMatch(/27 to 60/);
  expect(checkAlertSettings('', '06:00', '18:00')).toMatch(/27 to 60/);
  expect(checkAlertSettings('42', '6am', '18:00')).toMatch(/06:00/);
  expect(checkAlertSettings('42', '18:00', '06:00')).toMatch(/after/);
});
