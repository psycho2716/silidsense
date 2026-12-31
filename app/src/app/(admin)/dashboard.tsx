import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';

import { RoomCard } from '@/components/RoomCard';
import { colors, space } from '@/components/theme';
import { Button, Card, ErrorText, Loading, Muted, Title } from '@/components/ui';
import { registerAdminPhone } from '@/hooks/usePush';
import { useRooms } from '@/hooks/useRooms';
import { sortRooms, summary } from '@/lib/dashboard';
import { signOut } from '@/lib/api';
import { versionLabel } from '@/lib/version';

/** The admin's two questions in one sentence: is anything wrong, and where? */
function headline(s: { working: number; notWorking: number; openAlerts: number }) {
  const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  const problems = [
    s.openAlerts ? n(s.openAlerts, 'heat alert', 'heat alerts') : '',
    s.notWorking ? n(s.notWorking, 'device not working', 'devices not working') : '',
  ].filter(Boolean);
  return {
    title: problems.length ? problems.join(', ') : 'All rooms are fine',
    detail: `${n(s.working, 'device', 'devices')} working.`,
    color: s.openAlerts ? colors.danger : s.notWorking ? colors.ink : colors.ok,
  };
}

export default function Dashboard() {
  const { rooms, loading, error, now, reload } = useRooms(true);
  const [push, setPush] = useState<string | null>(null);
  // Coming back from adding or removing a device: show it at once, not at the next refresh.
  useFocusEffect(useCallback(() => { reload(); }, [reload]));

  // Register this phone for push alerts about every room.
  const register = () => registerAdminPhone().then(() => setPush(null)).catch((e) => setPush(e.message));
  useEffect(() => {
    register();
  }, []);

  const head = headline(summary(rooms, now));

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: space(4), gap: space(3) }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={reload} />}>
      {push ? (
        <Card style={{ borderColor: colors.danger }}>
          <Muted>This phone will not receive heat alerts: {push}</Muted>
          <Button title="Try again" kind="secondary" onPress={register} />
        </Card>
      ) : null}
      {rooms.length > 0 ? (
        <View style={{ gap: space(1), paddingVertical: space(2) }} accessible>
          <Text style={{ fontSize: 28, lineHeight: 34, fontWeight: '800', color: head.color }}>{head.title}</Text>
          <Muted>{head.detail}</Muted>
        </View>
      ) : null}
      <Button title="+ Add device" onPress={() => router.push('/device/setup')} testID="add-device" />
      <ErrorText>{error}</ErrorText>
      {loading ? <Loading /> : null}
      {!loading && rooms.length === 0 ? (
        <Card>
          <Title>No devices yet</Title>
          <Muted>Plug in a SilidSense device in a classroom, then tap “Add device” and scan the code on its screen.</Muted>
        </Card>
      ) : null}
      <View>
        {sortRooms(rooms, now).map((r) => (
          <RoomCard key={r.room_id} room={r} now={now} onPress={() => router.push({ pathname: '/room/[id]', params: { id: r.room_id } })} />
        ))}
      </View>
      <Button title="Sign out" kind="secondary" onPress={signOut} />
      <Muted style={{ textAlign: 'center', fontSize: 12 }}>{versionLabel()}</Muted>
    </ScrollView>
  );
}
