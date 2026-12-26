import { router } from 'expo-router';
import { RefreshControl, ScrollView, View } from 'react-native';

import { RoomCard } from '@/components/RoomCard';
import { colors, space } from '@/components/theme';
import { Button, Card, ErrorText, Loading, Muted, Title } from '@/components/ui';
import { sortRooms } from '@/lib/dashboard';
import { useTeacher } from '@/lib/teacherContext';

export default function MyRooms() {
  const t = useTeacher();
  const current = t.rooms.find((r) => r.room_id === t.currentRoomId);
  const others = sortRooms(t.rooms.filter((r) => r.room_id !== t.currentRoomId), t.now);
  const btOff = t.status && !t.status.bluetoothOn;
  const noPerm = t.status && !t.status.permission;

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: space(4), gap: space(4) }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={t.reload} />}>
      {btOff ? (
        <Card style={{ borderColor: colors.danger }}>
          <Muted>Bluetooth is off. Turn it on so SilidSense can tell which room you are in and alert you there.</Muted>
        </Card>
      ) : null}
      {noPerm ? (
        <Card style={{ borderColor: colors.danger }}>
          <Muted>Room alerts need the Nearby devices, Location and Notifications permissions.</Muted>
          <Button title="Set up this phone" onPress={() => router.push('/setup')} />
        </Card>
      ) : null}
      <ErrorText>{t.error}</ErrorText>
      {t.loading ? <Loading /> : null}
      {!t.loading && t.rooms.length === 0 ? (
        <Card>
          <Title>No rooms yet</Title>
          <Muted>Scan the QR code on the sensor of each room you teach in. You only need to do this once per room.</Muted>
          <Button title="Add a room" onPress={() => router.push('/add-room')} />
        </Card>
      ) : null}
      {current ? (
        <View style={{ gap: space(2) }}>
          <Muted>Current room (from Bluetooth)</Muted>
          <RoomCard room={current} now={t.now} isCurrent liveHeatIndex={t.liveFor(current)?.heatIndexC}
            onPress={() => router.push({ pathname: '/room/[id]', params: { id: current.room_id } })} />
        </View>
      ) : t.rooms.length > 0 ? (
        <Muted>Not in a paired room right now. Your current room appears here when your phone detects its sensor.</Muted>
      ) : null}
      {others.length > 0 ? <Muted>Other paired rooms (latest saved reading)</Muted> : null}
      {others.map((r) => (
        <RoomCard key={r.room_id} room={r} now={t.now} onPress={() => router.push({ pathname: '/room/[id]', params: { id: r.room_id } })} />
      ))}
    </ScrollView>
  );
}
