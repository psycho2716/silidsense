import { router } from 'expo-router';
import { useEffect } from 'react';

import { Loading } from '@/components/ui';
import { useSession } from '@/lib/session';

// The entry route, and where the root stack lands when a sign-in or sign-out changes which screens
// are allowed. A <Redirect> rendered during that change is ignored (the screen stayed blank after
// "Sign out"), so navigate from an effect, which runs again whenever the session changes.
export default function Index() {
  const { session, profile } = useSession();
  const target = !session
    ? '/sign-in'
    : !profile || profile.status !== 'approved'
      ? '/account-status'
      : profile.role === 'admin'
        ? '/dashboard'
        : '/rooms';
  useEffect(() => {
    const t = setTimeout(() => router.replace(target), 0);
    return () => clearTimeout(t);
  }, [target]);
  return <Loading />;
}
