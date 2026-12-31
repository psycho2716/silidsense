import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Switch, Text } from 'react-native';

import { colors } from '@/components/theme';
import { Button, Card, ErrorText, Muted, Row, Screen, Section, Title } from '@/components/ui';
import { askNotificationPermission } from '@/hooks/usePush';
import { requestWatchPermissions } from '@/hooks/useRoomWatch';
import { signOut } from '@/lib/api';
import { versionLabel } from '@/lib/version';
import { useSession } from '@/lib/session';
import { useTeacher } from '@/lib/teacherContext';
import RoomWatch from '../../../modules/room-watch';

function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <Text style={{ fontSize: 16, color: ok ? colors.ok : colors.danger, fontWeight: '600' }} accessibilityLabel={`${label}: ${ok ? 'done' : 'not done'}`}>
      {ok ? '✓' : '✗'}  {label}
    </Text>
  );
}

export default function Setup() {
  const { profile } = useSession();
  const t = useTeacher();
  const [error, setError] = useState<string | null>(null);
  const [fg, setFg] = useState(t.status?.foregroundMode ?? false);
  const ready = !!t.status?.permission && !!t.status.bluetoothOn && !!t.status.watching;

  const allow = async () => {
    setError(null);
    const r = await requestWatchPermissions();
    await askNotificationPermission();
    if (!r.granted) {
      setError('Something was not allowed. Tap “Open app settings” and allow Nearby devices, Location (all the time, on older phones) and Notifications.');
      return;
    }
    RoomWatch?.startWatching();
    t.reload();
  };

  return (
    <Screen>
      <Card>
        <Title>{ready ? 'This phone is ready' : 'Get this phone ready'}</Title>
        <Check ok={!!t.status?.permission} label="App is allowed to alert you" />
        <Check ok={!!t.status?.bluetoothOn} label="Bluetooth is on" />
        {!t.available ? <Muted>Room alerts are not available in this version of the app.</Muted> : null}
        {!ready ? <Button title="Allow" onPress={allow} /> : null}
        <ErrorText>{error}</ErrorText>
        <Muted>Your phone works out which room you are in by itself. It never uploads where you are.</Muted>
        <Button title="Send test alert" kind="secondary" onPress={() => RoomWatch?.showTestAlert('Test room')} disabled={!t.available} />
      </Card>

      <Section title="If alerts do not arrive">
        <Muted>In the app settings, set Battery to “Unrestricted”.</Muted>
        <Button title="Open app settings" kind="secondary" onPress={() => Linking.openSettings()} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted style={{ flex: 1 }}>Show a small “Watching rooms” notice so the phone keeps SilidSense running</Muted>
          <Switch value={fg} onValueChange={(v) => { setFg(v); RoomWatch?.setForegroundMode(v); }} accessibilityLabel="Keep watching notification" />
        </Row>
      </Section>

      <Section title="Your account">
        <Muted>Signed in as {profile?.full_name}{profile?.employee_no ? ` (${profile.employee_no})` : ''}</Muted>
        <Button title="Sign out" kind="secondary" onPress={async () => { RoomWatch?.reset(); await signOut(); }} />
        <Muted>{versionLabel()}</Muted>
      </Section>
    </Screen>
  );
}
