import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, Text } from 'react-native';

import { DeviceKeyCard, StickerView } from '@/components/DeviceParts';
import { colors } from '@/components/theme';
import { Button, Card, ErrorText, Field, Loading, Muted, Screen } from '@/components/ui';
import { adminDevices, adminRotateDeviceKey, adminRotatePairingCode, adminSetDeviceDisabled, adminUpdateDevice } from '@/lib/api';
import { checkRoomForm, deviceStatus, parseSignalLimit, STATUS_TEXT, type DeviceRow } from '@/lib/devices';
import { formatDateTimeManila } from '@/lib/time';

const H = ({ children }: { children: string }) => <Text style={{ fontSize: 17, fontWeight: '700', color: colors.ink }}>{children}</Text>;

export default function DeviceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [d, setD] = useState<DeviceRow | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [building, setBuilding] = useState('');
  const [signal, setSignal] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    try {
      const row = (await adminDevices()).find((x) => x.device_id === id) ?? null;
      setD(row);
      setNow(Date.now());
      if (row) {
        setName(row.name);
        setBuilding(row.building);
        setSignal(String(row.signal_limit));
      }
    } catch (e: any) {
      setError(e.message);
      setD((x) => x ?? null);
    }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const run = async (what: string, fn: () => Promise<void>, done?: string) => {
    setBusy(what);
    setAt(what);
    setError(null);
    setSaved(null);
    try {
      await fn();
      await load();
      if (done) setSaved(done);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  if (d === undefined) return <Loading />;
  if (d === null) return <Screen><ErrorText>{error ?? 'This device no longer exists.'}</ErrorText></Screen>;

  const st = deviceStatus(d, now);
  const saveDetails = () => {
    const problem = checkRoomForm(name, building, signal);
    if (problem) {
      setAt('save');
      return setError(problem);
    }
    run('save', () => adminUpdateDevice(d.device_id, name, building, parseSignalLimit(signal)!), 'Saved. The device shows a new name after its next upload (within a minute); teachers’ phones use a new signal limit the next time SilidSense refreshes their rooms.');
  };
  // Feedback right under the button that was pressed.
  const note = (what: string) => at !== what ? null : (
    <>
      <ErrorText>{error}</ErrorText>
      {saved ? <Text style={{ color: colors.ok, fontWeight: '600' }}>{saved}</Text> : null}
    </>
  );
  const confirm = (title: string, body: string, action: string, fn: () => void) =>
    RNAlert.alert(title, body, [{ text: 'Back', style: 'cancel' }, { text: action, style: 'destructive', onPress: fn }]);

  return (
    <Screen>
      <Stack.Screen options={{ title: d.name }} />
      <Card>
        <H>{STATUS_TEXT[st]}</H>
        <Muted>
          {d.last_seen_at ? `Last seen ${formatDateTimeManila(d.last_seen_at)}` : 'Never connected'}
          {d.firmware ? ` · firmware ${d.firmware}` : ''} · {d.paired_teachers === 1 ? '1 teacher paired' : `${d.paired_teachers} teachers paired`}
        </Muted>
      </Card>


      <H>QR sticker</H>
      <Muted>Screenshot and print it, or let a teacher scan it from this screen.</Muted>
      <StickerView room={d.name} code={d.pairing_code} />

      <H>Room details</H>
      <Field label="Room name (up to 24 characters)" value={name} onChangeText={setName} maxLength={24} />
      <Field label="Building" value={building} onChangeText={setBuilding} maxLength={60} />
      <Field label="Signal limit (dBm)" value={signal} onChangeText={setSignal} keyboardType="numbers-and-punctuation" />
      <Muted>Weakest signal that still counts as in this room. Lower (e.g. −80) reaches farther; higher (e.g. −70) stays closer. See Guide → Room range calibration.</Muted>
      <Button title="Save" onPress={saveDetails} busy={busy === 'save'} />
      {note('save')}

      <H>Problems</H>
      <Card>
        <Text style={{ fontWeight: '700', color: colors.ink }}>Board replaced or key lost</Text>
        <Muted>Makes a new device key; the old key stops working. The sticker and teachers’ pairings stay. Also turns the device back on.</Muted>
        <Button title="Make a new device key" kind="secondary" busy={busy === 'key'}
          onPress={() => confirm('Make a new device key?', 'The device stops sending until you enter the new key on it.', 'Make key',
            () => run('key', async () => setNewKey(await adminRotateDeviceKey(d.device_id))))} />
        {note('key')}
      </Card>
      {newKey ? <DeviceKeyCard deviceKey={newKey} onDone={() => setNewKey(null)} /> : null}
      <Card>
        <Text style={{ fontWeight: '700', color: colors.ink }}>QR sticker leaked or damaged</Text>
        <Muted>Makes a new pairing code; the old sticker stops working for new pairings. Teachers already paired keep the room. Print and stick the new sticker.</Muted>
        <Button title="Make a new QR code" kind="secondary" busy={busy === 'code'}
          onPress={() => confirm('Make a new QR code?', 'The current sticker will no longer pair new teachers.', 'Make code',
            () => run('code', async () => { await adminRotatePairingCode(d.device_id); }, 'New QR code ready. Print it and replace the sticker.'))} />
        {note('code')}
      </Card>
      <Card>
        <Text style={{ fontWeight: '700', color: colors.ink }}>{d.disabled ? 'Device is turned off' : 'Device lost or stolen'}</Text>
        <Muted>{d.disabled
          ? 'Its readings are refused and teachers cannot pair. Turn it on again when it is back.'
          : 'Turning it off refuses its readings and new pairings. Other rooms are not affected.'}</Muted>
        <Button title={d.disabled ? 'Turn the device on' : 'Turn the device off'} kind={d.disabled ? 'primary' : 'danger'} busy={busy === 'off'}
          onPress={() => d.disabled
            ? run('off', () => adminSetDeviceDisabled(d.device_id, false), 'Turned on.')
            : confirm(`Turn off ${d.name}’s device?`, 'Its readings will be refused until you turn it on again.', 'Turn off',
              () => run('off', () => adminSetDeviceDisabled(d.device_id, true), 'Turned off.'))} />
        {note('off')}
      </Card>
    </Screen>
  );
}
