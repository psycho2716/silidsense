// Teacher's phone: keeps the native background watcher in sync with the
// paired rooms, and streams live Bluetooth readings to the screens.
import { useEffect, useMemo, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';

import RoomWatch, { type AdvertEvent, type LatestAdvert, type PairedRoomInput, type WatchStatus } from '../../modules/room-watch';
import type { RoomRow } from '@/lib/dashboard';

export type Live = Record<string, AdvertEvent>; // by bluetooth id

export const hasNativeWatch = () => RoomWatch !== null;

/** Nearby devices, Location and Notifications, as Android requires. */
export async function requestWatchPermissions(): Promise<{ granted: boolean; missing: string[] }> {
  if (Platform.OS !== 'android') return { granted: false, missing: ['Android'] };
  const P = PermissionsAndroid.PERMISSIONS;
  const v = Number(Platform.Version);
  const wanted: string[] = [P.ACCESS_FINE_LOCATION, P.ACCESS_COARSE_LOCATION];
  if (v >= 31) wanted.push(P.BLUETOOTH_SCAN);
  if (v >= 33) wanted.push(P.POST_NOTIFICATIONS);
  const res = await PermissionsAndroid.requestMultiple(wanted as any);
  const missing = Object.entries(res).filter(([, r]) => r !== 'granted').map(([p]) => p);
  // Android 10 and 11 need "Allow all the time" to scan in the background;
  // it must be asked for separately, after foreground location.
  if (missing.length === 0 && (v === 29 || v === 30)) {
    const bg = await PermissionsAndroid.request(P.ACCESS_BACKGROUND_LOCATION);
    if (bg !== 'granted') missing.push(P.ACCESS_BACKGROUND_LOCATION);
  }
  return { granted: missing.length === 0, missing };
}

export function toEvent(l: LatestAdvert): AdvertEvent {
  return {
    ...l,
    alertOpen: !!(l.flags & 1), classCancelled: !!(l.flags & 2), sensorError: !!(l.flags & 4),
    quietHours: !!(l.flags & 8), wifiOk: !!(l.flags & 16),
  };
}

export function useRoomWatch(rooms: RoomRow[], enabled: boolean) {
  const [status, setStatus] = useState<WatchStatus | null>(null);
  const [live, setLive] = useState<Live>({});
  const [current, setCurrent] = useState<string | null>(null);

  // Stable key: re-sync the native side only when the paired rooms change.
  const pairedKey = useMemo(() => JSON.stringify(
    rooms.filter((r) => r.bluetooth_id).map<PairedRoomInput>((r) => ({
      bluetoothId: r.bluetooth_id!, roomId: r.room_id, roomName: r.name, signalLimit: r.signal_limit ?? -75,
    })),
  ), [rooms]);

  useEffect(() => {
    if (!RoomWatch || !enabled) return;
    const paired = JSON.parse(pairedKey) as PairedRoomInput[];
    RoomWatch.setPairedRooms(paired);
    if (paired.length > 0) RoomWatch.startWatching();
    else RoomWatch.stopWatching();
    const t = setTimeout(() => setStatus(RoomWatch!.getStatus()), 0);
    return () => clearTimeout(t);
  }, [pairedKey, enabled]);

  // Live events while the app is open.
  useEffect(() => {
    if (!RoomWatch || !enabled) return;
    const m = RoomWatch;
    const poll = () => {
      const s = m.getStatus();
      setStatus(s);
      setCurrent(s.currentRoom);
    };
    const first = setTimeout(() => {
      const latest: Live = {};
      for (const l of m.getLatest()) latest[l.bluetoothId] = toEvent(l);
      setLive(latest);
      poll();
    }, 0);
    const a = m.addListener('onAdvert', (e) => setLive((prev) => ({ ...prev, [e.bluetoothId]: e })));
    const b = m.addListener('onRoomChanged', (e) => setCurrent(e.bluetoothId));
    // Timers (such as leaving a room) are evaluated when the status is read.
    const t = setInterval(poll, 15_000);
    return () => {
      a.remove();
      b.remove();
      clearTimeout(first);
      clearInterval(t);
    };
  }, [enabled]);

  return { status, live, current, available: hasNativeWatch() };
}

/** A live Bluetooth reading counts only if it is recent. */
export const isFresh = (a: AdvertEvent | undefined, now = Date.now()) => !!a && now - a.seenAt < 120_000;
