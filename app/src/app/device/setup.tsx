// Add a classroom device (or set one up again), the way a home camera is added:
// scan the code on its screen, choose the Wi-Fi, name the room. The phone talks
// to the device by Bluetooth; everything sent is encrypted with the secret in
// the code.
import { CameraView } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform, Pressable, Text, View } from 'react-native';

import { ScreenHeader } from '@/components/ScreenHeader';
import { colors, radius, space } from '@/components/theme';
import { Button, Card, ErrorText, Field, Loading, Muted, Screen, Title } from '@/components/ui';
import { adminAddRoom, adminDevices, adminRotateDeviceKey } from '@/lib/api';
import { checkRoomForm, DEFAULT_SIGNAL_LIMIT } from '@/lib/devices';
import { keyMessage, parseSetupQr, scanMessage, SETUP_CODE, wifiMessage, wifiProblem, type SetupTarget } from '@/lib/provision';
import { SUPABASE_URL } from '@/lib/supabase';
import RoomWatch from '../../../modules/room-watch';

type Step = 'scan' | 'connecting' | 'wifi' | 'joining' | 'room' | 'saving' | 'done';

/** Longer than the device takes: 20 s to join Wi-Fi, a little more for the server. */
const ANSWER_MS = 45_000;

async function askPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const P = PermissionsAndroid.PERMISSIONS;
  // Android 12 ignores a request for precise location without approximate.
  const wanted: (typeof P)[keyof typeof P][] = [P.CAMERA, P.ACCESS_FINE_LOCATION, P.ACCESS_COARSE_LOCATION];
  if (Number(Platform.Version) >= 31) wanted.push(P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT);
  const res = await PermissionsAndroid.requestMultiple(wanted);
  return Object.values(res).every((r) => r === 'granted');
}

export default function DeviceSetup() {
  // With a deviceId this sets an already registered device up again.
  const { deviceId, name: existingName } = useLocalSearchParams<{ deviceId?: string; name?: string }>();
  const [step, setStep] = useState<Step>('scan');
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [networks, setNetworks] = useState<string[]>([]);
  const [ssid, setSsid] = useState('');
  const [typing, setTyping] = useState(false);
  const [pass, setPass] = useState('');
  const [room, setRoom] = useState('');
  const [building, setBuilding] = useState('');
  // After a failure the camera waits for a tap, so the message can be read.
  const [failed, setFailed] = useState(false);
  // A room with the typed name that already exists (its device was reset or replaced).
  const [existing, setExisting] = useState<{ deviceId: string; name: string } | null>(null);
  const handled = useRef(false);
  const found = useRef<string[]>([]);
  // Kept across retries, so trying again never registers the same room twice.
  const registered = useRef<{ deviceId: string; key: string | null } | null>(deviceId ? { deviceId, key: null } : null);
  const [isRegistered, setRegistered] = useState(!!deviceId);

  useEffect(() => {
    askPermissions().then(setAllowed);
    return () => RoomWatch?.setupClose();
  }, []);

  const restart = useCallback((why: string | null) => {
    RoomWatch?.setupClose();
    handled.current = false;
    setError(why);
    setFailed(!!why);
    setStep('scan');
  }, []);

  /** The key goes to the device; then it checks in with the server. */
  const sendKey = useCallback(async () => {
    setStep('saving');
    setError(null);
    try {
      const r = registered.current;
      if (!r) return setStep('room');
      r.key ??= await adminRotateDeviceKey(r.deviceId);
      if (!RoomWatch?.setupSend(keyMessage(r.key, SUPABASE_URL))) restart('The connection to the device was lost. Scan its code again.');
    } catch (e: any) {
      setError(e.message);
      setStep('room');
    }
  }, [restart]);

  useEffect(() => {
    const sub = RoomWatch?.addListener('onSetup', (e) => {
      if (e.type === 'state') {
        if (e.state === 'ready') {
          found.current = [];
          if (!RoomWatch?.setupSend(scanMessage())) restart('Could not talk to the device. Scan its code again.');
        } else if (e.state === 'notfound') {
          restart('The device was not found. Stand next to it and check that its screen still shows the setup code.');
        } else {
          setStep((s) => (s === 'done' ? s : 'scan'));
          handled.current = false;
          setFailed(true);
          setError((old) => old ?? 'The connection to the device was lost. Scan its code again.');
        }
        return;
      }
      switch (e.code) {
        case SETUP_CODE.network:
          found.current.push(e.text);
          break;
        case SETUP_CODE.networksDone:
          setNetworks([...found.current]);
          setTyping(found.current.length === 0);
          setStep('wifi');
          break;
        case SETUP_CODE.wifiOk:
          if (registered.current) sendKey();
          else setStep('room');
          break;
        case SETUP_CODE.wifiFailed:
          setError('The device could not join that Wi-Fi. Check the password and try again.');
          setStep('wifi');
          break;
        case SETUP_CODE.online:
          setStep('done');
          break;
        case SETUP_CODE.serverFailed:
          setError('The device is on the Wi-Fi but could not reach SilidSense. Check that the Wi-Fi has internet, then try again.');
          setStep('room');
          break;
        case SETUP_CODE.badMessage:
          restart('The device did not understand the app. Restart the device and try again.');
          break;
      }
    });
    return () => sub?.remove();
  }, [restart, sendKey]);

  // The device stopped answering.
  useEffect(() => {
    if (step !== 'joining' && step !== 'saving' && step !== 'connecting') return;
    const t = setTimeout(() => restart('The device did not answer. Restart it and scan its code again.'), ANSWER_MS);
    return () => clearTimeout(t);
  }, [step, restart]);

  const onScan = (data: string) => {
    if (handled.current) return;
    const target: SetupTarget | null = parseSetupQr(data);
    if (!target) return setError('That is not a device setup code. Scan the code on the screen of the device you are adding.');
    handled.current = true;
    setError(null);
    if (!RoomWatch) return setError('Device setup needs the SilidSense Android app.');
    if (!RoomWatch.setupConnect(target.deviceName, target.secretHex)) {
      handled.current = false;
      return setError('Turn Bluetooth on, then scan the code again.');
    }
    setStep('connecting');
  };

  const joinWifi = () => {
    const problem = wifiProblem(ssid, pass);
    if (problem) return setError(problem);
    setError(null);
    setStep('joining');
    if (!RoomWatch?.setupSend(wifiMessage(ssid, pass))) restart('The connection to the device was lost. Scan its code again.');
  };

  const saveRoom = async () => {
    if (!registered.current) {
      const problem = checkRoomForm(room, building);
      if (problem) return setError(problem);
      setStep('saving');
      setError(null);
      try {
        const r = await adminAddRoom(room, building, DEFAULT_SIGNAL_LIMIT);
        registered.current = { deviceId: r.device_id, key: r.device_key };
        setRegistered(true);
      } catch (e: any) {
        setError(e.message);
        if (/already exists/i.test(e.message)) {
          const same = await adminDevices()
            .then((list) => list.find((d) => d.name.trim().toLowerCase() === room.trim().toLowerCase()))
            .catch(() => undefined);
          setExisting(same ? { deviceId: same.device_id, name: same.name } : null);
        }
        return setStep('room');
      }
    }
    await sendKey();
  };

  const useExisting = () => {
    if (!existing) return;
    registered.current = { deviceId: existing.deviceId, key: null };
    setRegistered(true);
    setExisting(null);
    sendKey();
  };

  /** Back to the Wi-Fi list, for a network with no internet. */
  const otherWifi = () => {
    setError(null);
    setPass('');
    setSsid('');
    found.current = [];
    setStep('connecting');
    if (!RoomWatch?.setupSend(scanMessage())) restart('The connection to the device was lost. Scan its code again.');
  };

  const roomName = existingName || room.trim();

  return (
    <Screen header={<ScreenHeader title={deviceId ? 'Set up again' : 'Add device'} />}>
      {step === 'scan' ? (
        <>
          <Title>1. Scan the code on the device</Title>
          <Muted>Plug the device in. Its screen shows “Set up” with a code. Point the camera at it.</Muted>
          <ErrorText>{error}</ErrorText>
          {allowed === false ? (
            <Card>
              <Muted>Allow Camera, Nearby devices and Location so the app can find the device.</Muted>
              <Button title="Allow" onPress={() => askPermissions().then(setAllowed)} />
            </Card>
          ) : failed ? (
            <Button title="Scan again" onPress={() => { setFailed(false); setError(null); }} />
          ) : allowed ? (
            <View style={{ height: 320, borderRadius: radius, overflow: 'hidden' }}>
              <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => onScan(data)} />
            </View>
          ) : <Loading />}
          <Muted>No setup code on the screen? On the device’s page in this app, tap “Reset device”. A device that is offline: plug it in and press the button inside its box while the screen says Starting.</Muted>
        </>
      ) : null}

      {step === 'connecting' ? <Waiting title="Connecting to the device…" note="Stay close to it." /> : null}
      {step === 'joining' ? <Waiting title="Joining the Wi-Fi…" note="This takes up to half a minute." /> : null}
      {step === 'saving' ? <Waiting title="Finishing setup…" note="The device is checking in." /> : null}

      {step === 'wifi' ? (
        <>
          <Title>2. Choose the classroom’s Wi-Fi</Title>
          <Muted>The device needs a 2.4 GHz network with internet.</Muted>
          {networks.map((n) => (
            <Pressable key={n} onPress={() => { setSsid(n); setTyping(false); setError(null); }} accessibilityRole="radio"
              accessibilityState={{ selected: ssid === n }} accessibilityLabel={n}
              style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: radius, borderWidth: ssid === n ? 2 : 1,
                borderColor: ssid === n ? colors.primary : colors.lineStrong, backgroundColor: colors.card }}>
              <Text style={{ fontSize: 16, color: colors.ink, fontWeight: ssid === n ? '700' : '400' }}>{n}</Text>
            </Pressable>
          ))}
          {typing ? <Field label="Network name" value={ssid} onChangeText={setSsid} autoCapitalize="none" autoCorrect={false} maxLength={32} />
            : <Button title="My network is not listed" kind="secondary" onPress={() => { setTyping(true); setSsid(''); }} />}
          <Field label="Wi-Fi password" value={pass} onChangeText={setPass} secureTextEntry />
          <ErrorText>{error}</ErrorText>
          <Button title="Connect the device" onPress={joinWifi} />
        </>
      ) : null}

      {step === 'room' ? (
        <>
          {isRegistered ? (
            <Title>Almost done</Title>
          ) : (
            <>
              <Title>3. Which room is this?</Title>
              <Field label="Room name" value={room} onChangeText={setRoom} maxLength={24} placeholder="Room 204" />
              <Field label="Building (optional)" value={building} onChangeText={setBuilding} maxLength={60} placeholder="Main building" />
            </>
          )}
          <ErrorText>{error}</ErrorText>
          {existing && !isRegistered ? (
            <Button title={`This is ${existing.name} again`} onPress={useExisting} />
          ) : null}
          <Button title={isRegistered ? 'Try again' : 'Finish setup'} onPress={saveRoom} />
          <Button title="Choose another Wi-Fi" kind="secondary" onPress={otherWifi} />
        </>
      ) : null}

      {step === 'done' ? (
        <Card>
          <Title>{roomName || 'Your device'} is ready</Title>
          <Muted>The device restarts and shows the heat index. Teachers touch its screen to show the pairing code, then scan it with SilidSense.</Muted>
          <Button title="Done" onPress={() => router.dismissTo('/dashboard')} />
        </Card>
      ) : null}
    </Screen>
  );
}

function Waiting({ title, note }: { title: string; note: string }) {
  return (
    <Card>
      <Loading />
      <Title>{title}</Title>
      <Muted>{note}</Muted>
    </Card>
  );
}
