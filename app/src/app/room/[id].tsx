import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert as RNAlert, Text, View } from 'react-native';

import { HistoryChart } from '@/components/HistoryChart';
import { colors, space } from '@/components/theme';
import { Button, Card, ErrorText, Field, HeatNumber, LevelBadge, Loading, Muted, Row, Screen, Title } from '@/components/ui';
import { useRooms } from '@/hooks/useRooms';
import { alerts as loadAlerts, unpairDevice, updateRoomSettings, type AlertRow } from '@/lib/api';
import { roomState, statusText } from '@/lib/dashboard';
import { formatC, formatLimit } from '@/lib/heatIndex';
import { useSession } from '@/lib/session';
import { useTeacher } from '@/lib/teacherContext';
import { formatClock, formatDateTimeManila, formatTimeManila } from '@/lib/time';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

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

  const [history, setHistory] = useState<AlertRow[] | null>(null);
  const loadHistory = useCallback(() => {
    if (id) loadAlerts({ roomId: id, limit: 10 }).then(setHistory).catch(() => setHistory([]));
  }, [id]);
  useEffect(loadHistory, [loadHistory, room?.open_alert_id]);

  if (!room) return <Screen>{(isAdmin ? admin.loading : teacher.loading) ? <Loading /> : <Muted>Room not found.</Muted>}</Screen>;

  const hi = live?.heatIndexC ?? room.heat_index_c;
  const state = roomState(room, now);
  const online = state !== 'offline' && state !== 'sensor';

  return (
    <Screen>
      <Stack.Screen options={{ title: room.name }} />
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <Muted>{room.building || ' '}</Muted>
          {isCurrent ? <Text style={{ color: colors.primary, fontWeight: '700' }}>You are here</Text> : null}
        </Row>
        <HeatNumber value={online || live ? hi : null} />
        {(online || live) && hi !== null ? (
          <LevelBadge heatIndexC={hi} label={room.class_cancelled || live?.classCancelled ? 'CLASS CANCELLED' : undefined} />
        ) : null}
        <Muted>{statusText(room, now, formatTimeManila)}</Muted>
        <Muted>
          Temp {formatC(room.temperature_c)} · Humidity {room.humidity_pct === null ? '–' : `${Math.round(room.humidity_pct)}%`}
          {room.recorded_at ? ` · saved ${formatTimeManila(room.recorded_at)}` : ''}
          {live ? ' · live by Bluetooth' : ''}
        </Muted>
        <Muted>Limit {formatLimit(room.heat_index_limit)} · Monitoring {formatClock(room.monitor_start)} to {formatClock(room.monitor_end)}, Mon–Fri</Muted>
      </Card>

      {room.open_alert_id ? (
        <Card style={{ borderColor: colors.danger, borderWidth: 2 }}>
          <Title>Heat alert open</Title>
          <Muted>Since {formatTimeManila(room.open_alert_opened_at!)} · highest {formatC(room.open_alert_peak)} · {room.open_alert_acknowledged ? 'a teacher responded' : 'no response yet'}</Muted>
          {!isAdmin ? (
            <Button title="Open the alert" onPress={() => router.push({ pathname: '/alert', params: { room: room.room_id } })} />
          ) : null}
        </Card>
      ) : null}

      <Card>
        <Title>Heat index history</Title>
        <HistoryChart roomId={room.room_id} limit={room.heat_index_limit} />
      </Card>

      <Card>
        <Title>Recent alerts</Title>
        {history === null ? <Loading /> : history.length === 0 ? <Muted>No alerts yet.</Muted> : null}
        {history?.map((a) => (
          <View key={a.id} style={{ paddingVertical: space(2), borderTopWidth: 1, borderTopColor: colors.line }}>
            <Text style={{ fontWeight: '700', color: colors.ink }}>{formatDateTimeManila(a.opened_at)} · highest {formatC(a.peak_heat_index_c)}</Text>
            <Muted>
              {a.closed_at ? `Closed ${formatTimeManila(a.closed_at)}` : 'Open'}
              {a.acknowledged_at ? ` · responded ${formatTimeManila(a.acknowledged_at)}${isAdmin && a.responder ? ` by ${a.responder.full_name}` : ''}` : ''}
              {a.class_cancelled_at ? ` · class cancelled ${formatTimeManila(a.class_cancelled_at)}` : ''}
            </Muted>
            {a.action_note ? <Muted>Action: {a.action_note}</Muted> : null}
          </View>
        ))}
      </Card>

      {!isAdmin ? <TeacherSettings roomId={room.room_id} deviceId={room.device_id} name={room.name}
        limit={room.heat_index_limit} start={room.monitor_start} end={room.monitor_end} onSaved={teacher.reload} /> : null}
    </Screen>
  );
}

function TeacherSettings(p: { roomId: string; deviceId: string | null; name: string; limit: number; start: string; end: string; onSaved: () => Promise<void> }) {
  const [limit, setLimit] = useState(String(p.limit));
  const [start, setStart] = useState(p.start.slice(0, 5));
  const [end, setEnd] = useState(p.end.slice(0, 5));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const n = Number(limit);
  const valid = Number.isFinite(n) && n >= 27 && n <= 60 && HHMM.test(start) && HHMM.test(end) && end > start;

  const save = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await updateRoomSettings(p.roomId, Math.round(n * 10) / 10, start, end);
      await p.onSaved();
      setSaved(true);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const unpair = () => {
    if (!p.deviceId) return;
    RNAlert.alert(`Unpair ${p.name}?`, 'You will stop getting this room’s alerts. You can scan its QR code again later.', [
      { text: 'Keep', style: 'cancel' },
      { text: 'Unpair', style: 'destructive', onPress: async () => {
        try {
          await unpairDevice(p.deviceId!);
          await p.onSaved();
          router.back();
        } catch (e: any) {
          setError(e.message);
        }
      } },
    ]);
  };

  return (
    <Card>
      <Title>Room settings</Title>
      <Muted>Shared by every teacher paired with this room. 42 °C is where Danger (Hinto) begins; a lower limit warns earlier but alerts more often.</Muted>
      <Field label="Heat index limit (°C, 27 to 60)" value={limit} onChangeText={setLimit} keyboardType="decimal-pad" />
      <Row>
        <View style={{ flex: 1 }}><Field label="Monitoring starts (HH:MM)" value={start} onChangeText={setStart} /></View>
        <View style={{ flex: 1 }}><Field label="Ends (HH:MM)" value={end} onChangeText={setEnd} /></View>
      </Row>
      <ErrorText>{error}</ErrorText>
      {saved ? <Muted>Saved. The sensor picks it up with its next reading.</Muted> : null}
      <Button title="Save settings" onPress={save} busy={busy} disabled={!valid} />
      <Button title={`Unpair ${p.name}`} kind="secondary" onPress={unpair} />
    </Card>
  );
}
