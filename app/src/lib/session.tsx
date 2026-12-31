import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { myProfile, type Profile } from './api';
import { supabase } from './supabase';

interface SessionValue {
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  refreshProfile: () => Promise<void>;
}

const Ctx = createContext<SessionValue>({ loading: true, session: null, profile: null, refreshProfile: async () => {} });

export function SessionProvider({ children }: { children: ReactNode }) {
  // Kept together: a new sign-in is published only once its profile is here. Publishing the session
  // first showed "Waiting for approval" for a moment to people who are approved.
  const [{ session, profile }, setAuth] = useState<{ session: Session | null; profile: Profile | null }>(
    { session: null, profile: null });
  const [loading, setLoading] = useState(true);
  const latest = useRef<Session | null>(null);

  const refreshProfile = useCallback(async () => {
    const s = latest.current;
    if (!s) return;
    let next: Profile | null = null;
    try {
      next = await myProfile();
    } catch {
      // offline: keep the last known profile
    }
    // Signed out, or someone else signed in, while this was loading.
    if (latest.current?.user.id !== s.user.id) return;
    setAuth((old) => ({
      session: latest.current,
      profile: next ?? (old.profile?.id === s.user.id ? old.profile : null),
    }));
  }, []);

  useEffect(() => {
    const apply = async (s: Session | null) => {
      latest.current = s;
      if (!s) setAuth({ session: null, profile: null });
      // A refreshed token for the same person keeps the profile on screen while it reloads.
      else {
        setAuth((old) => (old.session?.user.id === s.user.id ? { ...old, session: s } : old));
        await refreshProfile();
      }
    };
    supabase.auth.getSession().then(async ({ data }) => {
      await apply(data.session);
      setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      // getSession() above handles the first one. Deferred: no Supabase calls inside this callback.
      if (event !== 'INITIAL_SESSION') setTimeout(() => apply(s), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [refreshProfile]);

  const value = useMemo(() => ({ loading, session, profile, refreshProfile }), [loading, session, profile, refreshProfile]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);
