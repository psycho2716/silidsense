import { useState } from 'react';

import { Button, Card, Muted, Screen, Title } from '@/components/ui';
import { signOut } from '@/lib/api';
import { useSession } from '@/lib/session';

const TEXT: Record<string, { title: string; body: string }> = {
  pending: { title: 'Waiting for approval', body: 'The admin has your request. You can add your classrooms once your account is approved.' },
  rejected: { title: 'Not approved', body: 'The admin could not match this account with the school’s teacher list. Ask the admin if you think this is a mistake.' },
  off: { title: 'Account turned off', body: 'This account has been turned off. Ask the admin if you still teach here.' },
};

export default function AccountStatus() {
  const { profile, refreshProfile } = useSession();
  const [busy, setBusy] = useState(false);
  const t = TEXT[profile?.status ?? 'pending'] ?? TEXT.pending;
  return (
    <Screen>
      <Card>
        <Title>{t.title}</Title>
        <Muted>{t.body}</Muted>
      </Card>
      <Button title="Check again" busy={busy} onPress={async () => { setBusy(true); await refreshProfile(); setBusy(false); }} />
      <Button title="Sign out" kind="secondary" onPress={signOut} />
    </Screen>
  );
}
