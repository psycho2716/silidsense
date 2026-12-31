import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert as RNAlert, Text, View } from 'react-native';

import { ScreenHeader } from '@/components/ScreenHeader';
import { HistoryChart } from '@/components/HistoryChart';
import { Reading } from '@/components/Reading';
import { extraStatus } from '@/components/RoomCard';
import { colors, space } from '@/components/theme';
import { Button, Card, ErrorText, HeatNumber, Loading, Muted, Row, Screen, Section, Title } from '@/components/ui';
import { useRooms } from '@/hooks/useRooms';
import { alerts as loadAlerts, unpairDevice, type AlertRow } from '@/lib/api';
import { roomState, statusText } from '@/lib/dashboard';
import { formatC, formatLimit } from '@/lib/heatIndex';
import { useSession } from '@/lib/session';
import { useTeacher } from '@/lib/teacherContext';
import { formatClock, formatDateTimeManila, formatTimeManila } from '@/lib/time';

export default function RoomPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useSession();
  const isAdmin = profile?.role === 'admin';
  const teacher = useTeacher();
  const admin = useRooms(isAdmin);
  const rooms = isAdmin ? admin.rooms : teacher.rooms;
  const now = isAdmin ? admin.now : teacher.now;
  const room = rooms.find((r) => r.room_id === id);
  const live = !isAdmin && room ? teacher.liveFor(room) : undefined;
  const isCurrent = !isAdmin && teacher.currentRoomId === id;

  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<AlertRow[] | null>(null);
  const loadHistory = useCallback(() => {
    if (id) loadAlerts({ roomId: id, limit: 10 }).then(setHistory).catch(() => setHistory([]));
  }, [id]);
  useEffect(loadHistory, [loadHistory, room?.open_alert_id]);

  if (!room) return <Screen header={<ScreenHeader title="Room" />}>{(isAdmin ? admin.loading : teacher.loading) ? <Loading /> : <Muted>Room not found.</Muted>}</Screen>;

  const hi = live?.heatIndexC ?? room.heat_index_c;
  const state = roomState(room, now);
  const online = state !== 'offline' && state !== 'sensor';
  const status = statusText(room, now, formatTimeManila);
  const detail = online || live ? extraStatus(status) : status;

  const remove = () => {
    RNAlert.alert(`Remove ${room.name}?`, 'You will stop getting this room’s alerts. You can add it again by scanning its code.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: async () => {
        try {
          await unpairDevice(room.device_id!);
          await teacher.reload();
          router.back();
        } catch (e: any) {
          setError(e.message);
        }
      } },
    ]);
  };

  return (
    <Screen header={<ScreenHeader title={room.name} />}>
      <View style={{ gap: space(3) }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted>{room.building || ' '}</Muted>
          {isCurrent ? <Text style={{ color: colors.primary, fontWeight: '700' }}>You are here</Text> : null}
        </Row>
        {online || live ? <HeatNumber value={hi} /> : null}
        <Reading value={online || live ? hi : null} limit={room.heat_index_limit}
          cancelled={room.class_cancelled || !!live?.classCancelled} unknown={state === 'offline' ? 'Offline' : 'Sensor problem'} />
        {detail ? <Muted>{detail}</Muted> : null}
        <Muted>
          Temp {formatC(room.temperature_c)} · Humidity {room.humidity_pct === null ? '–' : `${Math.round(room.humidity_pct)}%`}
          {room.recorded_at ? ` · saved ${formatTimeManila(room.recorded_at)}` : ''}
          {live ? ' · live by Bluetooth' : ''}
        </Muted>
        <Muted>Alerts from {formatLimit(room.heat_index_limit)}, {formatClock(room.monitor_start)} to {formatClock(room.monitor_end)}, Monday to Friday</Muted>
      </View>

      {room.open_alert_id ? (
        <Card style={{ borderColor: colors.danger, borderWidth: 2 }}>
          <Title>Heat alert open</Title>
          <Muted>Since {formatTimeManila(room.open_alert_opened_at!)} · highest {formatC(room.open_alert_peak)} · {room.open_alert_acknowledged ? 'a teacher responded' : 'no response yet'}</Muted>
          {!isAdmin ? (
            <Button title="Open the alert" onPress={() => router.push({ pathname: '/alert', params: { room: room.room_id } })} />
          ) : null}
        </Card>
      ) : null}

      <Section title="Heat index history">
        <HistoryChart roomId={room.room_id} limit={room.heat_index_limit} />
      </Section>

      <Section title="Recent alerts">
        {history === null ? <Loading /> : history.length === 0 ? <Muted>No alerts yet.</Muted> : null}
        {history?.map((a) => (
          <View key={a.id} style={{ paddingVertical: space(2), borderTopWidth: 1, borderTopColor: colors.line }}>
            <Text style={{ fontWeight: '700', color: colors.ink }}>{formatDateTimeManila(a.opened_at)} · highest {formatC(a.peak_heat_index_c)}</Text>
            <Muted>
              {a.closed_at ? `Closed ${formatTimeManila(a.closed_at)}` : 'Open'}
              {a.acknowledged_at ? ` · responded ${formatTimeManila(a.acknowledged_at)}${isAdmin && a.responder ? ` by ${a.responder.full_name}` : ''}` : ''}
              {a.class_cancelled_at ? ` · class cancelled ${formatTimeManila(a.class_cancelled_at)}` : ''}
            </Muted>
          </View>
        ))}
      </Section>

      <ErrorText>{error}</ErrorText>
      {room.device_id ? (
        isAdmin
          ? <Button title="Manage device" kind="secondary" onPress={() => router.push({ pathname: '/device/[id]', params: { id: room.device_id! } })} />
          : <Button title="Remove this room" kind="secondary" onPress={remove} />
      ) : null}
    </Screen>
  );
}
