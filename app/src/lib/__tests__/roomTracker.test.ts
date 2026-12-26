import cases from '@shared/room_tracker_cases.json';
import { RoomTracker } from '../roomTracker';

type Series = { id: string; rssi: number; from: number; to: number; step: number };

function expand(series: Series[]) {
  const events: { t: number; id: string; rssi: number }[] = [];
  for (const s of series) for (let t = s.from; t <= s.to; t += s.step) events.push({ t, id: s.id, rssi: s.rssi });
  return events.sort((a, b) => a.t - b.t);
}

describe('current-room selection (shared scenarios)', () => {
  it.each(cases.cases.map((c) => [c.name, c]))('%s', (_name, c) => {
    const tracker = new RoomTracker(cases.rooms);
    const events = expand(c.series as Series[]);
    let i = 0;
    for (const check of c.checks) {
      while (i < events.length && events[i].t <= check.t) {
        tracker.observe(events[i].id, events[i].rssi, events[i].t);
        i++;
      }
      expect(tracker.tick(check.t)).toBe(check.expect);
    }
  });

  it('forgets a room that is unpaired', () => {
    const t = new RoomTracker(cases.rooms);
    for (let ms = 0; ms <= 30000; ms += 5000) t.observe('aaaaaaaa', -60, ms);
    expect(t.currentRoom()).toBe('aaaaaaaa');
    t.setRooms([{ bluetoothId: 'bbbbbbbb', signalLimit: -75 }]);
    expect(t.currentRoom()).toBeNull();
  });

  it('matches ids case-insensitively', () => {
    const t = new RoomTracker([{ bluetoothId: 'A1B2C3D4', signalLimit: -75 }]);
    for (let ms = 0; ms <= 30000; ms += 5000) t.observe('a1b2c3d4', -60, ms);
    expect(t.currentRoom()).toBe('a1b2c3d4');
  });
});
