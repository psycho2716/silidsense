// One device: how it is doing, its room's alert settings, and reset/remove.
// Only the admin can reset or remove a device.
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert as RNAlert, Pressable, Text, View } from 'react-native';

import { ScreenHeader } from '@/components/ScreenHeader';
import { colors, radius, space } from '@/components/theme';
import { Button, Card, ErrorText, Field, Loading, Muted, Row, Screen, Section } from '@/components/ui';
import {
  adminDeleteDevice, adminDevices, adminResetDevice, adminSetDeviceDisabled, adminUpdateDevice, roomOverview, updateRoomSettings,
} from '@/lib/api';
import {
  checkAlertSettings, checkRoomForm, deviceStatus, nearestRange, RANGES, STATUS_HELP, STATUS_TEXT, type DeviceRow,
} from '@/lib/devices';
import { formatDateTimeManila } from '@/lib/time';

export default function DeviceDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [d, setD] = useState<DeviceRow | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [building, setBuilding] = useState('');
  const [signal, setSignal] = useState(-75);
  const [limit, setLimit] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  // Feedback is shown under the button that was pressed.
  const [result, setResult] = useState<{ at: string; text: string; ok: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const row = (await adminDevices()).find((x) => x.device_id === id) ?? null;
      setD(row);
      setNow(Date.now());
      if (!row) return;
      setName(row.name);
      setBuilding(row.building);
      setSignal(row.signal_limit);
      const room = (await roomOverview()).find((r) => r.room_id === row.room_id);
      if (room) {
        setLimit(String(room.heat_index_limit));
        setStart(room.monitor_start.slice(0, 5));
        setEnd(room.monitor_end.slice(0, 5));
      }
    } catch (e: any) {
      setResult({ at: 'load', text: e.message, ok: false });
      setD((x) => x ?? null);
    }
  }, [id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const run = async (at: string, fn: () => Promise<void>, done: string) => {
    setBusy(at);
    setResult(null);
    try {
      await fn();
      await load();
      setResult({ at, text: done, ok: true });
    } catch (e: any) {
      setResult({ at, text: e.message, ok: false });
    } finally {
      setBusy(null);
    }
  };

  const note = (at: string) => result?.at !== at ? null
    : result.ok ? <Text style={{ color: colors.ok, fontWeight: '600' }}>{result.text}</Text>
    : <ErrorText>{result.text}</ErrorText>;

  if (d === undefined) return <Screen header={<ScreenHeader title="Device" />}><Loading /></Screen>;
  if (d === null) return <Screen header={<ScreenHeader title="Device" />}><ErrorText>{result?.text ?? 'This device no longer exists.'}</ErrorText></Screen>;

  const st = deviceStatus(d, now);
  const confirm = (title: string, body: string, action: string, fn: () => void) =>
    RNAlert.alert(title, body, [{ text: 'Cancel', style: 'cancel' }, { text: action, style: 'destructive', onPress: fn }]);

  const saveRoom = () => {
    const problem = checkRoomForm(name, building) ?? checkAlertSettings(limit, start, end);
    if (problem) return setResult({ at: 'save', text: problem, ok: false });
    run('save', async () => {
      await adminUpdateDevice(d.device_id, name, building, signal);
      await updateRoomSettings(d.room_id, Math.round(Number(limit) * 10) / 10, start, end);
    }, 'Saved. The device uses it within a minute.');
  };

  const setUp = () => router.push({ pathname: '/device/setup', params: { deviceId: d.device_id, name: d.name } });

  return (
    <Screen header={<ScreenHeader title={d.name} />}>
      <Card>
        <Text style={{ fontSize: 22, fontWeight: '800', color: st === 'online' ? colors.ok : st === 'offline' || st === 'sensor' ? colors.danger : colors.ink }}>
          {STATUS_TEXT[st]}
        </Text>
        <Muted>{STATUS_HELP[st]}</Muted>
        <Muted>
          {d.last_seen_at ? `Last heard from ${formatDateTimeManila(d.last_seen_at)}. ` : ''}
          {d.paired_teachers === 1 ? '1 teacher paired.' : `${d.paired_teachers} teachers paired.`}
        </Muted>
        {st === 'waiting' || st === 'resetting' ? <Button title={st === 'waiting' ? 'Set up' : 'Set up again'} onPress={setUp} /> : null}
        {st === 'disabled' ? (
          <Button title="Turn on" busy={busy === 'off'} onPress={() => run('off', () => adminSetDeviceDisabled(d.device_id, false), 'Turned on.')} />
        ) : null}
        {note('off')}
      </Card>

      <Section title="Room and alerts">
        <Field label="Room name" value={name} onChangeText={setName} maxLength={24} />
        <Field label="Building" value={building} onChangeText={setBuilding} maxLength={60} />
        <Field label="Alert teachers from this heat index (°C)" value={limit} onChangeText={setLimit} keyboardType="decimal-pad" />
        <Muted>42 °C is where Danger begins. A lower number warns earlier.</Muted>
        <Row>
          <View style={{ flex: 1 }}><Field label="Alerts from" value={start} onChangeText={setStart} placeholder="06:00" /></View>
          <View style={{ flex: 1 }}><Field label="Until" value={end} onChangeText={setEnd} placeholder="18:00" /></View>
        </Row>
        <Muted>Monday to Friday.</Muted>
        <Text style={{ fontSize: 14, fontWeight: '600', color: colors.ink }}>How big is the room?</Text>
        <Row>
          {RANGES.map((r) => {
            const on = nearestRange(signal).key === r.key;
            return (
              <Pressable key={r.key} onPress={() => setSignal(r.signal)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                style={{ flex: 1, minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(1), borderRadius: radius, borderWidth: 1,
                  borderColor: on ? colors.primary : colors.lineStrong, backgroundColor: on ? colors.primary : colors.card }}>
                <Text style={{ color: on ? '#fff' : colors.ink, fontWeight: '600', textAlign: 'center' }}>{r.label}</Text>
              </Pressable>
            );
          })}
        </Row>
        <Muted>Teachers’ phones use this to tell that they are in the room.</Muted>
        <Button title="Save" onPress={saveRoom} busy={busy === 'save'} />
        {note('save')}
      </Section>

      <Section title="Reset or remove">
        <Muted>Reset erases the device’s Wi-Fi and key so it can be set up again. The room and its history stay.</Muted>
        {st !== 'disabled' && st !== 'resetting' && st !== 'waiting' ? (
          <Button title="Reset device" kind="secondary" busy={busy === 'reset'}
            onPress={() => confirm(`Reset ${d.name}’s device?`,
              'It stops showing this room until you set it up again. If it is offline now, it resets when it next connects.',
              'Reset', () => run('reset', () => adminResetDevice(d.device_id), 'Reset sent. The device restarts within a minute if it is online.'))} />
        ) : null}
        {note('reset')}
        {st === 'online' || st === 'offline' || st === 'sensor' ? (
          <Button title="Turn off" kind="secondary" busy={busy === 'off'}
            onPress={() => confirm(`Turn off ${d.name}’s device?`, 'Its readings are ignored and teachers cannot pair until you turn it on.', 'Turn off',
              () => run('off', () => adminSetDeviceDisabled(d.device_id, true), 'Turned off.'))} />
        ) : null}
        <Button title="Remove this room" kind="danger" busy={busy === 'remove'}
          onPress={() => confirm(`Remove ${d.name}?`,
            'Deletes the room, its history and teachers’ pairings. Its device resets itself when it next connects.',
            'Remove', async () => {
              setBusy('remove');
              try {
                await adminDeleteDevice(d.device_id);
                router.dismissTo('/dashboard');
              } catch (e: any) {
                setResult({ at: 'remove', text: e.message, ok: false });
                setBusy(null);
              }
            })} />
        {note('remove')}
      </Section>
    </Screen>
  );
}
