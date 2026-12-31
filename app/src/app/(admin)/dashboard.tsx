import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';

import { RoomCard } from '@/components/RoomCard';
import { colors, space } from '@/components/theme';
import { Button, Card, ErrorText, Loading, Muted, Row, Title } from '@/components/ui';
import { registerAdminPhone } from '@/hooks/usePush';
import { useRooms } from '@/hooks/useRooms';
import { sortRooms, summary } from '@/lib/dashboard';
import { signOut } from '@/lib/api';
import { versionLabel } from '@/lib/version';

function Count({ n, label, color }: { n: number; label: string; color: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center' }} accessible accessibilityLabel={`${n} ${label}`}>
      <Text style={{ fontSize: 30, fontWeight: '800', color: n ? color : colors.muted }}>{n}</Text>
      <Muted style={{ textAlign: 'center' }}>{label}</Muted>
    </View>
  );
}

export default function Dashboard() {
  const { rooms, loading, error, now, reload } = useRooms(true);
  const [push, setPush] = useState<string | null>(null);

  // Register this phone for push alerts about every room.
  const register = () => registerAdminPhone().then(() => setPush(null)).catch((e) => setPush(e.message));
  useEffect(() => {
    register();
  }, []);

  const sum = summary(rooms, now);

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
        <Card>
          <Row>
            <Count n={sum.working} label="working" color={colors.ok} />
            <Count n={sum.notWorking} label="not working" color={colors.danger} />
            <Count n={sum.openAlerts} label={sum.openAlerts === 1 ? 'heat alert' : 'heat alerts'} color={colors.danger} />
          </Row>
        </Card>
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
      {sortRooms(rooms, now).map((r) => (
        <RoomCard key={r.room_id} room={r} now={now} onPress={() => router.push({ pathname: '/room/[id]', params: { id: r.room_id } })} />
      ))}
      <Button title="Sign out" kind="secondary" onPress={signOut} />
      <Muted style={{ textAlign: 'center', fontSize: 12 }}>{versionLabel()}</Muted>
    </ScrollView>
  );
}
