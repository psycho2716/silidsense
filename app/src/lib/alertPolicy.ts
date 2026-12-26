// What the teacher's phone shows for the room it is in, from the device's
// Bluetooth broadcast. Mirrored in Kotlin (AlertPolicy.kt); both are tested
// against shared/alert_policy_cases.json.
//
//  * New alert number while in the room (including entering a room whose
//    alert is already open)      -> one "heat alert" notification
//  * Still at the limit, not acknowledged on this phone, 30 min since the
//    last notice                 -> reminder, then every 30 min
//  * The alert we notified about closes -> one "back to normal" notice
//  * Outside monitoring hours (quiet flag) -> nothing
//  * Paired rooms the teacher is not in -> nothing

export const REMINDER_MS = 30 * 60_000;

export interface RoomSignal {
  heatIndexC: number | null;
  limitC: number;
  alertOpen: boolean;
  alertNumber: number;
  quietHours: boolean;
}

export interface PolicyState {
  notifiedAlert: number;     // last alert number we showed
  lastNoticeAt: number;      // ms
  acknowledged: number[];    // alert numbers acknowledged on this phone
  closedNoticeFor: number;   // alert number we showed "back to normal" for
}

export type Notice =
  | { kind: 'alert'; alertNumber: number }
  | { kind: 'reminder'; alertNumber: number }
  | { kind: 'normal'; alertNumber: number };

export const emptyPolicyState = (): PolicyState => ({
  notifiedAlert: 0, lastNoticeAt: 0, acknowledged: [], closedNoticeFor: 0,
});

export function decide(
  state: PolicyState, s: RoomSignal, isCurrentRoom: boolean, now: number,
): { state: PolicyState; notice: Notice | null } {
  if (!isCurrentRoom || s.quietHours) return { state, notice: null };
  const next = { ...state, acknowledged: [...state.acknowledged] };

  if (s.alertOpen && s.alertNumber > 0) {
    if (s.alertNumber !== state.notifiedAlert) {
      next.notifiedAlert = s.alertNumber;
      next.lastNoticeAt = now;
      return { state: next, notice: { kind: 'alert', alertNumber: s.alertNumber } };
    }
    const atLimit = s.heatIndexC !== null && s.heatIndexC >= s.limitC;
    const acked = state.acknowledged.includes(s.alertNumber);
    if (atLimit && !acked && now - state.lastNoticeAt >= REMINDER_MS) {
      next.lastNoticeAt = now;
      return { state: next, notice: { kind: 'reminder', alertNumber: s.alertNumber } };
    }
    return { state, notice: null };
  }

  if (!s.alertOpen && s.alertNumber > 0 && s.alertNumber === state.notifiedAlert &&
      state.closedNoticeFor !== s.alertNumber) {
    next.closedNoticeFor = s.alertNumber;
    return { state: next, notice: { kind: 'normal', alertNumber: s.alertNumber } };
  }
  return { state, notice: null };
}

export function acknowledge(state: PolicyState, alertNumber: number): PolicyState {
  if (state.acknowledged.includes(alertNumber)) return state;
  // keep the list short
  return { ...state, acknowledged: [...state.acknowledged, alertNumber].slice(-20) };
}

export function noticeText(n: Notice, roomName: string, s: RoomSignal): { title: string; body: string } {
  const hi = s.heatIndexC === null ? '–' : `${s.heatIndexC.toFixed(1)} °C`;
  const lim = Number.isInteger(s.limitC) ? `${s.limitC} °C` : `${s.limitC.toFixed(1)} °C`;
  switch (n.kind) {
    case 'alert':
      return { title: `${roomName}: heat alert`, body: `${roomName} heat index is ${hi}, limit ${lim}` };
    case 'reminder':
      return { title: `${roomName}: still too hot`, body: `${roomName} heat index is ${hi}, limit ${lim}. Tap to respond.` };
    case 'normal':
      return { title: `${roomName}: back to normal`, body: `${roomName} heat index is back to ${hi}` };
  }
}
