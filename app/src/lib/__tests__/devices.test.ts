import { checkRoomForm, deviceStatus, keyGroups, parseSignalLimit, type DeviceRow } from '../devices';

const base: DeviceRow = {
  room_id: 'r', device_id: 'd', name: 'Room 204', building: '', pairing_code: 'ABCDEFGHJK23', bluetooth_id: '0a0b0c0d',
  signal_limit: -75, disabled: false, last_seen_at: null, sensor_ok: null, firmware: null, paired_teachers: 0, created_at: '',
};
const now = Date.parse('2026-12-28T02:00:00Z');

test('device status', () => {
  expect(deviceStatus(base, now)).toBe('waiting');
  expect(deviceStatus({ ...base, disabled: true, last_seen_at: '2026-12-28T01:59:00Z' }, now)).toBe('disabled');
  expect(deviceStatus({ ...base, last_seen_at: '2026-12-28T01:59:00Z', sensor_ok: true }, now)).toBe('online');
  expect(deviceStatus({ ...base, last_seen_at: '2026-12-28T01:59:00Z', sensor_ok: false }, now)).toBe('sensor');
  expect(deviceStatus({ ...base, last_seen_at: '2026-12-28T01:55:00Z', sensor_ok: true }, now)).toBe('offline');
});

test('signal limit input', () => {
  expect(parseSignalLimit('-78')).toBe(-78);
  expect(parseSignalLimit('78')).toBe(-78);
  expect(parseSignalLimit('−80')).toBe(-80);
  expect(parseSignalLimit('-101')).toBeNull();
  expect(parseSignalLimit('-20')).toBeNull();
  expect(parseSignalLimit('abc')).toBeNull();
});

test('room form', () => {
  expect(checkRoomForm('Room 204', 'Main', '-75')).toBeNull();
  expect(checkRoomForm('  ', '', '-75')).toMatch(/room name/);
  expect(checkRoomForm('x'.repeat(25), '', '-75')).toMatch(/24/);
  expect(checkRoomForm('Room', 'x'.repeat(61), '-75')).toMatch(/60/);
  expect(checkRoomForm('Room', '', '5')).toMatch(/signal/);
});

test('key groups', () => {
  const k = 'a'.repeat(64);
  expect(keyGroups(k)).toHaveLength(8);
  expect(keyGroups(k).join('')).toBe(k);
});
