import { Pressable, Text, View } from 'react-native';

import type { RoomRow } from '@/lib/dashboard';
import { roomState, statusText } from '@/lib/dashboard';
import { formatC } from '@/lib/heatIndex';
import { formatTimeManila } from '@/lib/time';
import { colors, space } from './theme';
import { Card, LevelBadge, Muted, Row } from './ui';

export function RoomCard({ room, now, onPress, liveHeatIndex, isCurrent }: {
  room: RoomRow; now: number; onPress: () => void; liveHeatIndex?: number | null; isCurrent?: boolean;
}) {
  const state = roomState(room, now);
  const hi = liveHeatIndex ?? room.heat_index_c;
  const live = state !== 'offline' && state !== 'sensor';
  const status = statusText(room, now, formatTimeManila);
  // The badge already names the level; show the status line only when it adds something.
  const showStatus = !live || status.includes(':');
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${room.name}, ${status}`}>
      <Card style={isCurrent ? { borderColor: colors.primary, borderWidth: 2 } : undefined}>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flexShrink: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: colors.ink }}>{room.name}</Text>
            {room.building ? <Muted>{room.building}</Muted> : null}
          </View>
          <Text style={{ fontSize: 28, fontWeight: '800', color: live ? colors.ink : colors.offline }}>
            {live ? formatC(hi) : state === 'offline' ? 'Offline' : '–'}
          </Text>
        </Row>
        {isCurrent ? <Text style={{ color: colors.primary, fontWeight: '700' }}>You are here</Text> : null}
        {live && hi !== null ? <LevelBadge heatIndexC={hi} /> : null}
        <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          {live ? (
            <Muted>Temp {formatC(room.temperature_c)} · Humidity {room.humidity_pct === null ? '–' : `${Math.round(room.humidity_pct)}%`}</Muted>
          ) : null}
          {showStatus ? <Muted style={{ marginTop: space(1) }}>{status}</Muted> : null}
        </Row>
      </Card>
    </Pressable>
  );
}
