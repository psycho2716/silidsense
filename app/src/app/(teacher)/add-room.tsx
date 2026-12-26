import { CameraView, useCameraPermissions } from 'expo-camera';
import { useIsFocused } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';

import { space } from '@/components/theme';
import { Button, Card, ErrorText, Muted, Screen, Title } from '@/components/ui';
import { lookupPairingCode, pairDevice } from '@/lib/api';
import { parsePairingQr } from '@/lib/qr';
import { useTeacher } from '@/lib/teacherContext';

type Found = { code: string; room_name: string; building: string; already_paired: boolean };

export default function AddRoom() {
  const [permission, requestPermission] = useCameraPermissions();
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const handling = useRef(false);
  const focused = useIsFocused();
  const { reload } = useTeacher();

  const onScan = async (data: string) => {
    if (handling.current || found) return;
    handling.current = true;
    setError(null);
    const code = parsePairingQr(data);
    if (!code) {
      setError('This is not a SilidSense room code.');
      setTimeout(() => { handling.current = false; }, 1500);
      return;
    }
    try {
      const room = await lookupPairingCode(code); // checked online
      if (!room) setError('This code is not registered to any room.');
      else setFound({ code, room_name: room.room_name, building: room.building, already_paired: room.already_paired });
    } catch (e: any) {
      setError(e.message);
    } finally {
      setTimeout(() => { handling.current = false; }, 1500);
    }
  };

  const confirm = async () => {
    if (!found) return;
    setBusy(true);
    try {
      await pairDevice(found.code);
      setDone(found.room_name);
      setFound(null);
      await reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!permission) return <Screen><Muted>Checking the camera…</Muted></Screen>;
  if (!permission.granted) {
    return (
      <Screen>
        <Card>
          <Title>Scan a room’s QR code</Title>
          <Muted>The camera is used only to read the pairing code on the sensor.</Muted>
          <Button title="Allow camera" onPress={requestPermission} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      {done ? (
        <Card>
          <Title>{done} paired</Title>
          <Muted>Your phone now recognises this room when you are in it. Scan another sticker to add more rooms.</Muted>
          <Button title="Scan another room" kind="secondary" onPress={() => setDone(null)} />
        </Card>
      ) : null}
      {found ? (
        <Card>
          <Title>{found.room_name}</Title>
          {found.building ? <Muted>{found.building}</Muted> : null}
          <Muted>{found.already_paired ? 'You are already paired with this room.' : 'Pair your account with this room?'}</Muted>
          {!found.already_paired ? <Button title={`Pair with ${found.room_name}`} onPress={confirm} busy={busy} /> : null}
          <Button title="Cancel" kind="secondary" onPress={() => setFound(null)} />
        </Card>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {!found && !done && focused ? (
        <View style={{ height: 360, borderRadius: 16, overflow: 'hidden', gap: space(2) }}>
          <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={({ data }) => onScan(data)} />
        </View>
      ) : null}
      {!found && !done ? <Muted>Point the camera at the QR sticker on the front of the room’s sensor.</Muted> : null}
    </Screen>
  );
}
