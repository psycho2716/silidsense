import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';

import { colors, space } from '@/components/theme';
import { Button, Card, ErrorText, Loading, Muted, Row } from '@/components/ui';
import { adminDevices } from '@/lib/api';
import { deviceStatus, STATUS_TEXT, type DeviceRow, type DeviceStatus } from '@/lib/devices';
import { formatDateTimeManila } from '@/lib/time';

const DOT: Record<DeviceStatus, string> = {
  online: colors.ok, sensor: '#CA8A04', offline: colors.offline, waiting: colors.primary, disabled: colors.danger,
};

export default function Devices() {
  const [rows, setRows] = useState<DeviceRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(0);

  const load = useCallback(async () => {
    try {
      setRows(await adminDevices());
      setNow(Date.now());
      setError(null);
    } catch (e: any) {
      setError(e.message);
      setRows((r) => r ?? []);
    }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space(4), gap: space(3) }}
      data={rows ?? []}
      keyExtractor={(d) => d.device_id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      ListHeaderComponent={
        <View style={{ gap: space(3) }}>
          <Button title="Add a room and its device" onPress={() => router.push('/device/new')} testID="add-device" />
          <Muted>One device per classroom. Tap a room for its QR sticker, signal limit, a new key or to turn it off.</Muted>
          <ErrorText>{error}</ErrorText>
          {rows === null ? <Loading /> : null}
        </View>
      }
      ListEmptyComponent={rows ? <Muted>No rooms yet. Add the first one above.</Muted> : undefined}
      renderItem={({ item: d }) => {
        const st = deviceStatus(d, now);
        return (
          <Pressable onPress={() => router.push({ pathname: '/device/[id]', params: { id: d.device_id } })} accessibilityRole="button"
            accessibilityLabel={`${d.name}, ${STATUS_TEXT[st]}`}>
            <Card>
              <Row style={{ justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 17, fontWeight: '700', color: colors.ink, flexShrink: 1 }}>{d.name}</Text>
                <Text style={{ color: colors.muted }}>{d.signal_limit} dBm</Text>
              </Row>
              {d.building ? <Muted>{d.building}</Muted> : null}
              <Row>
                <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: DOT[st] }} />
                <Text style={{ color: colors.ink, flexShrink: 1 }}>{STATUS_TEXT[st]}</Text>
              </Row>
              <Muted>
                {d.paired_teachers === 1 ? '1 teacher paired' : `${d.paired_teachers} teachers paired`}
                {d.last_seen_at ? ` · last seen ${formatDateTimeManila(d.last_seen_at)}` : ''}
              </Muted>
            </Card>
          </Pressable>
        );
      }}
    />
  );
}
