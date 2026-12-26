// Room overview with live updates (Supabase Realtime) and a 30 s refresh,
// so Offline appears even when nothing new arrives.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { roomOverview } from '@/lib/api';
import type { RoomRow } from '@/lib/dashboard';
import { supabase } from '@/lib/supabase';

export function useRooms(enabled = true) {
  const [rooms, setRooms] = useState<RoomRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(
    () =>
      roomOverview()
        .then((r) => {
          setRooms(r);
          setError(null);
        })
        .catch((e) => setError(e.message))
        .finally(() => {
          setLoading(false);
          setNow(Date.now());
        }),
    [],
  );

  useEffect(() => {
    if (!enabled) return;
    const first = setTimeout(load, 0);
    // Debounced: many rooms report every 30 s.
    const refreshSoon = () => {
      if (pending.current) return;
      pending.current = setTimeout(() => {
        pending.current = null;
        load();
      }, 1500);
    };
    const channel = supabase
      .channel(`room-updates-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'readings' }, refreshSoon)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'alerts' }, refreshSoon)
      .subscribe();
    const timer = setInterval(load, 30_000);
    const app = AppState.addEventListener('change', (s) => s === 'active' && load());
    return () => {
      supabase.removeChannel(channel);
      clearTimeout(first);
      clearInterval(timer);
      app.remove();
      if (pending.current) clearTimeout(pending.current);
    };
  }, [enabled, load]);

  return { rooms, loading, error, reload: load, now };
}
