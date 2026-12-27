import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Switch } from 'react-native';

import { Button, Card, ErrorText, Muted, Row, Screen, Title } from '@/components/ui';
import { askNotificationPermission } from '@/hooks/usePush';
import { requestWatchPermissions } from '@/hooks/useRoomWatch';
import { signOut } from '@/lib/api';
import { versionLabel } from '@/lib/version';
import { useSession } from '@/lib/session';
import { useTeacher } from '@/lib/teacherContext';
import RoomWatch from '../../../modules/room-watch';

export default function Setup() {
  const { profile } = useSession();
  const t = useTeacher();
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fg, setFg] = useState(t.status?.foregroundMode ?? false);

  const allow = async () => {
    setError(null);
    const r = await requestWatchPermissions();
    await askNotificationPermission();
    if (!r.granted) {
      setError('Some permissions were not allowed. Open the app settings and allow Nearby devices, Location (Allow all the time on Android 10 and 11) and Notifications.');
      return;
    }
    const started = RoomWatch?.startWatching() ?? false;
    setMsg(started ? 'Done. Your phone now watches for your paired rooms, even with the app closed.' : 'Allowed. Turn Bluetooth on to start watching.');
    t.reload();
  };

  return (
    <Screen>
      <Card>
        <Title>Room alerts on this phone</Title>
        <Muted>SilidSense finds your paired rooms by Bluetooth and alerts you only in the room you are in. Your phone works out the room by itself and never uploads where you are.</Muted>
        <Button title="Allow Bluetooth, location and notifications" onPress={allow} />
        <ErrorText>{error}</ErrorText>
        {msg ? <Muted>{msg}</Muted> : null}
        <Muted>Status: {t.available ? (t.status?.watching ? 'watching' : 'not watching') : 'not available in this build'}
          {t.status ? ` · Bluetooth ${t.status.bluetoothOn ? 'on' : 'off'}` : ''}</Muted>
      </Card>

      <Card>
        <Title>If alerts do not arrive</Title>
        <Muted>Some phones stop apps in the background to save battery. Set SilidSense’s battery use to “Unrestricted” (or remove it from battery optimisation) in the app settings.</Muted>
        <Button title="Open app settings" kind="secondary" onPress={() => Linking.openSettings()} />
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted style={{ flex: 1 }}>Keep a “Watching rooms” notification so the phone cannot stop SilidSense</Muted>
          <Switch value={fg} onValueChange={(v) => { setFg(v); RoomWatch?.setForegroundMode(v); }} accessibilityLabel="Keep watching notification" />
        </Row>
        <Button title="Send test alert" kind="secondary" onPress={() => RoomWatch?.showTestAlert('Test room')} disabled={!t.available} />
      </Card>

      <Card>
        <Muted>{versionLabel()}</Muted>
        <Muted>Signed in as {profile?.full_name}{profile?.employee_no ? ` (${profile.employee_no})` : ''}</Muted>
        <Button title="Sign out" kind="secondary" onPress={async () => { RoomWatch?.reset(); await signOut(); }} />
      </Card>
    </Screen>
  );
}
