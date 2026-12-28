import { router } from 'expo-router';
import { useState } from 'react';
import { Text } from 'react-native';

import { DeviceKeyCard, StickerView } from '@/components/DeviceParts';
import { colors } from '@/components/theme';
import { Button, Card, ErrorText, Field, Muted, Screen } from '@/components/ui';
import { adminAddRoom } from '@/lib/api';
import { checkRoomForm, DEFAULT_SIGNAL_LIMIT, parseSignalLimit } from '@/lib/devices';

export default function NewDevice() {
  const [name, setName] = useState('');
  const [building, setBuilding] = useState('');
  const [signal, setSignal] = useState(String(DEFAULT_SIGNAL_LIMIT));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ name: string; key: string; code: string } | null>(null);
  const [keyDone, setKeyDone] = useState(false);

  const save = async () => {
    const problem = checkRoomForm(name, building, signal);
    if (problem) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const r = await adminAddRoom(name, building, parseSignalLimit(signal)!);
      setMade({ name: name.trim(), key: r.device_key, code: r.pairing_code });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (made) {
    return (
      <Screen>
        <Text style={{ fontSize: 20, fontWeight: '700', color: colors.ink }}>{made.name} is added</Text>
        {!keyDone ? (
          <DeviceKeyCard deviceKey={made.key} onDone={() => setKeyDone(true)} />
        ) : (
          <Card><Muted>Key hidden. If the device does not show “Wi-Fi OK”, open this room in Devices and make a new key.</Muted></Card>
        )}
        <Text style={{ fontSize: 17, fontWeight: '700', color: colors.ink }}>QR sticker</Text>
        <Muted>Take a screenshot and print it (or print all stickers from a computer, see Guide). Stick it on the front of the device. It holds only the pairing code.</Muted>
        <StickerView room={made.name} code={made.code} />
        <Button title="Done" kind={keyDone ? 'primary' : 'secondary'} onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Muted>Register the classroom first, then set up its device with the key shown next.</Muted>
      <Field label="Room name (shown on the device, up to 24 characters)" value={name} onChangeText={setName} maxLength={24}
        placeholder="Room 204" testID="room-name" />
      <Field label="Building (optional)" value={building} onChangeText={setBuilding} maxLength={60} placeholder="Main building" />
      <Field label="Signal limit (dBm)" value={signal} onChangeText={setSignal} keyboardType="numbers-and-punctuation"
        placeholder="-75" />
      <Muted>Keep −75 for now; calibrate it after installing (Guide → Room range calibration).</Muted>
      <ErrorText>{error}</ErrorText>
      <Button title="Add room" onPress={save} busy={busy} testID="save-room" />
    </Screen>
  );
}
