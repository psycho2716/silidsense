// The teacher's response to a heat alert: say you are handling it, or cancel
// the current class at the Danger level. Opened from the Bluetooth
// notification (silidsense://alert?room=<id>&n=<alert number>).
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert as RNAlert } from 'react-native';

import { ScreenHeader } from '@/components/ScreenHeader';
import { Reading } from '@/components/Reading';
import { colors } from '@/components/theme';
import { Button, Card, ErrorText, HeatNumber, Loading, Muted, Screen, Title } from '@/components/ui';
import { acknowledgeAlert, alerts as loadAlerts, classAction, type AlertRow } from '@/lib/api';
import { canCancelClass, formatC, formatLimit } from '@/lib/heatIndex';
import { useTeacher } from '@/lib/teacherContext';
import { formatTimeManila } from '@/lib/time';
import RoomWatch from '../../modules/room-watch';

export default function AlertScreen() {
  const params = useLocalSearchParams<{ room?: string; n?: string }>();
  const t = useTeacher();
  const room = t.rooms.find((r) => r.room_id === params.room);
  const live = room ? t.liveFor(room) : undefined;
  const isCurrent = !!room && t.currentRoomId === room.room_id;

  const [alert, setAlert] = useState<AlertRow | null | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!params.room) return Promise.resolve();
    const n = params.n ? Number(params.n) : null;
    return loadAlerts({ roomId: params.room, limit: 5 })
      .then((list) => setAlert(list.find((a) => n !== null && a.alert_number === n) ?? list.find((a) => !a.closed_at) ?? null))
      .catch((e) => {
        setError(e.message);
        setAlert(null);
      });
  }, [params.room, params.n]);
  useEffect(() => {
    load();
  }, [load]);

  if (!room) return <Screen header={<ScreenHeader title="Heat alert" />}>{t.loading ? <Loading /> : <Muted>This room is not paired with your account.</Muted>}</Screen>;

  const hi = live?.heatIndexC ?? room.heat_index_c;
  const cancelled = room.class_cancelled || !!live?.classCancelled;
  const alertNumber = alert?.alert_number ?? (params.n ? Number(params.n) : 0);

  const acknowledge = async () => {
    setBusy('ack');
    setError(null);
    // Stop reminders on this phone at once, even without internet.
    if (room.bluetooth_id && alertNumber) RoomWatch?.acknowledge(room.bluetooth_id, alertNumber);
    try {
      if (alert) await acknowledgeAlert(alert.id);
      setInfo('Thank you. Your response is recorded.');
      await load();
    } catch (e: any) {
      setError(`${e.message} Reminders are stopped on this phone.`);
    } finally {
      setBusy(null);
    }
  };

  const cancel = () => {
    RNAlert.alert(
      `Cancel the class in ${room.name}?`,
      `Is ${room.name} your current class? The classroom screen will show CLASS CANCELLED and the admin will be told. Only this room is affected.`,
      [
        { text: 'No, go back', style: 'cancel' },
        { text: `Yes, cancel ${room.name}`, style: 'destructive', onPress: async () => {
          setBusy('cancel');
          setError(null);
          try {
            await classAction('cancel', room.room_id);
            setInfo('Class cancelled. The classroom screen updates with the next reading (about 30 seconds).');
            await t.reload();
            await load();
          } catch (e: any) {
            setError(e.message);
          } finally {
            setBusy(null);
          }
        } },
      ],
    );
  };

  const resume = async () => {
    setBusy('resume');
    setError(null);
    try {
      await classAction('resume', room.room_id);
      setInfo('Class resumed.');
      await t.reload();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen header={<ScreenHeader title="Heat alert" />}>
      <Card style={{ borderColor: colors.danger, borderWidth: 2 }}>
        <Title>{room.name}</Title>
        <HeatNumber value={hi} />
        <Reading value={hi} limit={room.heat_index_limit} cancelled={cancelled} />
        <Muted>Alert at {formatLimit(room.heat_index_limit)}{live ? ' · live by Bluetooth' : room.recorded_at ? ` · saved ${formatTimeManila(room.recorded_at)}` : ''}</Muted>
        {alert === undefined ? <Loading /> : alert ? (
          <Muted>
            Alert since {formatTimeManila(alert.opened_at)} · highest {formatC(alert.peak_heat_index_c)}
            {alert.closed_at ? ` · back to normal ${formatTimeManila(alert.closed_at)}` : ''}
            {alert.acknowledged_at ? ` · responded ${formatTimeManila(alert.acknowledged_at)}` : ''}
          </Muted>
        ) : <Muted>No alert record online yet (it appears when the sensor’s Wi-Fi reports it).</Muted>}
      </Card>

      <Card>
        <Title>What to do now</Title>
        <Muted>Cool the room: open windows, turn on fans, and give a water break. Watch for students who feel dizzy or weak.</Muted>
        <Button title="I’m handling it" onPress={acknowledge} busy={busy === 'ack'} />
      </Card>

      {cancelled || (isCurrent && canCancelClass(hi)) ? (
        <Card>
          <Title>{cancelled ? 'Class is cancelled' : 'Too hot to continue?'}</Title>
          {cancelled ? (
            <>
              <Muted>Resume the class if the room cools down.</Muted>
              <Button title="Resume class" kind="secondary" onPress={resume} busy={busy === 'resume'} disabled={!isCurrent} />
            </>
          ) : (
            <>
              <Muted>The heat is at the Danger level. You can cancel this class; only you decide.</Muted>
              <Button title={`Cancel class in ${room.name}`} kind="danger" onPress={cancel} busy={busy === 'cancel'} />
            </>
          )}
        </Card>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {info ? <Muted>{info}</Muted> : null}
    </Screen>
  );
}
