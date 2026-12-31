// The Account tab of both roles: who is signed in, and the way out.
import { useState } from 'react';
import { Alert } from 'react-native';

import { Button, Card, Muted, Screen, Title } from '@/components/ui';
import { signOut } from '@/lib/api';
import { useSession } from '@/lib/session';
import { versionLabel } from '@/lib/version';
import RoomWatch from '../../modules/room-watch';

export function AccountScreen({ role }: { role: 'teacher' | 'admin' }) {
  const { profile } = useSession();
  const [busy, setBusy] = useState(false);

  const leave = async () => {
    setBusy(true);
    RoomWatch?.reset();
    await signOut();
  };
  const ask = () =>
    Alert.alert('Sign out?', 'This phone stops getting heat alerts until you sign in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Sign out', style: 'destructive', onPress: leave },
    ]);

  return (
    <Screen>
      <Card>
        <Title>{profile?.full_name ?? 'Your account'}</Title>
        <Muted>{role === 'admin' ? 'School admin' : 'Teacher'}{profile?.employee_no ? ` · ${profile.employee_no}` : ''}</Muted>
        <Button title="Sign out" kind="secondary" busy={busy} onPress={ask} />
      </Card>
      <Muted>{versionLabel()}</Muted>
    </Screen>
  );
}
