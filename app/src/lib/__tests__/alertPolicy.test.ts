import cases from '@shared/alert_policy_cases.json';
import { acknowledge, decide, emptyPolicyState, noticeText, type PolicyState } from '../alertPolicy';

describe('phone alert rules (shared scenarios)', () => {
  it.each(cases.cases.map((c) => [c.name, c]))('%s', (_name, c) => {
    let state: PolicyState = emptyPolicyState();
    for (const step of c.steps as Record<string, any>[]) {
      if (step.ack !== undefined) {
        state = acknowledge(state, step.ack);
        continue;
      }
      const r = decide(state, step.signal, step.current, step.t);
      state = r.state;
      expect(r.notice?.kind ?? null).toBe(step.expect);
    }
  });

  it('notification text names the room, heat index and limit', () => {
    const s = { heatIndexC: 42.3, limitC: 42, alertOpen: true, alertNumber: 1, quietHours: false };
    expect(noticeText({ kind: 'alert', alertNumber: 1 }, 'Room 204', s).body).toBe('Room 204 heat index is 42.3 °C, limit 42 °C');
    expect(noticeText({ kind: 'normal', alertNumber: 1 }, 'Room 204', { ...s, heatIndexC: 39 }).title).toBe('Room 204: back to normal');
  });

  it('acknowledging twice is harmless and the list stays short', () => {
    let s = emptyPolicyState();
    s = acknowledge(s, 5);
    s = acknowledge(s, 5);
    expect(s.acknowledged).toEqual([5]);
    for (let i = 0; i < 50; i++) s = acknowledge(s, 100 + i);
    expect(s.acknowledged.length).toBe(20);
  });
});
