import { Redirect } from 'expo-router';

import { useSession } from '@/lib/session';

export default function Index() {
  const { session, profile } = useSession();
  if (!session) return <Redirect href="/welcome" />;
  if (!profile || profile.status !== 'approved') return <Redirect href="/account-status" />;
  return <Redirect href={profile.role === 'admin' ? '/dashboard' : '/rooms'} />;
}
