import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';

import { RoomCard } from '@/components/RoomCard';
import { colors, space } from '@/components/theme';
import { Button, Card, ErrorText, Loading, Muted, Row } from '@/components/ui';
import { registerAdminPhone } from '@/hooks/usePush';
import { useRooms } from '@/hooks/useRooms';
import { filterRooms, sortRooms, summary, type RoomState } from '@/lib/dashboard';
import { LEVELS } from '@/lib/heatIndex';
import { signOut } from '@/lib/api';
import { versionLabel } from '@/lib/version';

const STATE_LABEL: Record<RoomState, string> = {
  normal: 'Normal', caution: 'Caution', extremeCaution: 'Extreme caution', danger: 'Danger',
  extremeDanger: 'Extreme danger', offline: 'Offline', sensor: 'Sensor problem',
};

function Chip({ label, active, onPress, color }: { label: string; active: boolean; onPress: () => void; color?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: active }}
      style={{ paddingVertical: space(1.5), paddingHorizontal: space(3), borderRadius: 999, borderWidth: 1,
        borderColor: active ? colors.primary : colors.line, backgroundColor: active ? colors.primary : colors.card }}>
      <Row style={{ gap: space(1.5) }}>
        {color ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} /> : null}
        <Text style={{ color: active ? '#fff' : colors.ink, fontWeight: '600' }}>{label}</Text>
      </Row>
    </Pressable>
  );
}

export default function Dashboard() {
  const { rooms, loading, error, now, reload } = useRooms(true);
  const [building, setBuilding] = useState<string | null>(null);
  const [state, setState] = useState<RoomState | null>(null);
  const [push, setPush] = useState<string | null>(null);

  // Register this phone for push alerts about every room.
  useEffect(() => {
    registerAdminPhone().then(() => setPush(null)).catch((e) => setPush(e.message));
  }, []);

  const buildings = useMemo(() => [...new Set(rooms.map((r) => r.building).filter(Boolean))].sort(), [rooms]);
  const sum = summary(rooms, now);
  const list = sortRooms(filterRooms(rooms, { building, state }, now), now);

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: space(4), gap: space(3) }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={reload} />}>
      {push ? (
        <Card style={{ borderColor: colors.danger }}>
          <Muted>Push alerts are not set up on this phone: {push}</Muted>
          <Button title="Try again" kind="secondary" onPress={() => registerAdminPhone().then(() => setPush(null)).catch((e) => setPush(e.message))} />
        </Card>
      ) : null}
      <Card>
        <Text style={{ fontWeight: '700', color: colors.ink }}>{rooms.length} rooms · {sum.openAlerts} open alert{sum.openAlerts === 1 ? '' : 's'} · {sum.counts.offline} offline</Text>
        <Row style={{ flexWrap: 'wrap' }}>
          {LEVELS.map((l) => (
            <Muted key={l.key}>{l.name}: {sum.counts[l.key]}  </Muted>
          ))}
          {sum.counts.sensor ? <Muted>Sensor problem: {sum.counts.sensor}</Muted> : null}
        </Row>
      </Card>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
        <Chip label="All levels" active={state === null} onPress={() => setState(null)} />
        {LEVELS.map((l) => <Chip key={l.key} label={l.name} color={l.color} active={state === l.key} onPress={() => setState(state === l.key ? null : l.key)} />)}
        <Chip label="Offline" active={state === 'offline'} onPress={() => setState(state === 'offline' ? null : 'offline')} />
      </ScrollView>
      {buildings.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }}>
          <Chip label="All buildings" active={building === null} onPress={() => setBuilding(null)} />
          {buildings.map((b) => <Chip key={b} label={b} active={building === b} onPress={() => setBuilding(building === b ? null : b)} />)}
        </ScrollView>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {loading ? <Loading /> : null}
      {!loading && list.length === 0 ? <Muted>{rooms.length === 0 ? 'No rooms registered yet.' : `No rooms match (${state ? STATE_LABEL[state] : ''}).`}</Muted> : null}
      {list.map((r) => (
        <RoomCard key={r.room_id} room={r} now={now} onPress={() => router.push({ pathname: '/room/[id]', params: { id: r.room_id } })} />
      ))}
      <Muted style={{ textAlign: 'center', fontSize: 12 }}>{versionLabel()}</Muted>
      <Button title="Sign out" kind="secondary" onPress={signOut} />
    </ScrollView>
  );
}
