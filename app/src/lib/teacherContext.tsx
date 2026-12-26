import { createContext, useContext, useMemo, type ReactNode } from 'react';

import { useRooms } from '@/hooks/useRooms';
import { isFresh, useRoomWatch, type Live } from '@/hooks/useRoomWatch';
import type { RoomRow } from './dashboard';
import type { WatchStatus } from '../../modules/room-watch';

interface TeacherValue {
  rooms: RoomRow[];
  loading: boolean;
  error: string | null;
  now: number;
  reload: () => Promise<void>;
  live: Live;
  status: WatchStatus | null;
  available: boolean;
  /** room_id of the paired room the teacher is in, from Bluetooth */
  currentRoomId: string | null;
  /** live heat index (Bluetooth) for a room, if fresh */
  liveFor: (room: RoomRow) => Live[string] | undefined;
}

const Ctx = createContext<TeacherValue | null>(null);

export function TeacherProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const { rooms, loading, error, now, reload } = useRooms(enabled);
  const { live, status, current, available } = useRoomWatch(rooms, enabled);
  const value = useMemo<TeacherValue>(() => {
    const currentRoom = rooms.find((r) => r.bluetooth_id && r.bluetooth_id === current) ?? null;
    return {
      rooms, loading, error, now, reload, live, status, available,
      currentRoomId: currentRoom?.room_id ?? null,
      liveFor: (r) => {
        const a = r.bluetooth_id ? live[r.bluetooth_id] : undefined;
        return isFresh(a) ? a : undefined;
      },
    };
  }, [rooms, loading, error, now, reload, live, status, available, current]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTeacher(): TeacherValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useTeacher outside TeacherProvider');
  return v;
}
