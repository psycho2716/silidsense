// A room as a row in a list, or (for the room you are in) as the big reading.
import { Pressable, Text, View } from 'react-native';

import type { RoomRow } from '@/lib/dashboard';
import { roomState, statusText } from '@/lib/dashboard';
import { levelFor, levelTip, limitSentence } from '@/lib/heatIndex';
import { formatTimeManila } from '@/lib/time';
import { HeatGauge } from './HeatGauge';
import { colors, radius, space } from './theme';
import { Muted, Row } from './ui';

export function RoomCard({ room, now, onPress, liveHeatIndex, isCurrent }: {
  room: RoomRow; now: number; onPress: () => void; liveHeatIndex?: number | null; isCurrent?: boolean;
}) {
  const state = roomState(room, now);
  const live = liveHeatIndex != null || (state !== 'offline' && state !== 'sensor');
  const hi = live ? liveHeatIndex ?? room.heat_index_c : null;
  const level = hi === null ? null : levelFor(hi);
  const status = statusText(room, now, formatTimeManila);
  // The word already names the level; add the status only when it says more.
  const detail = status.slice(status.indexOf(':') + 1).trim();
  const extra = !live ? status : status.includes(':') ? detail.charAt(0).toUpperCase() + detail.slice(1) : null;
  const word = level ? `${level.deped} · ${level.name}` : state === 'offline' ? 'Offline' : 'Sensor problem';

  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${room.name}, ${status}`}
      style={({ pressed }) => [
        isCurrent
          ? { backgroundColor: colors.card, borderRadius: radius, padding: space(4), gap: space(3) }
          : { paddingVertical: space(4), gap: space(2), borderBottomWidth: 1, borderBottomColor: colors.line },
        pressed && { opacity: 0.6 },
      ]}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: isCurrent ? 22 : 18, fontWeight: '700', color: colors.ink }}>{room.name}</Text>
          {room.building ? <Muted>{room.building}</Muted> : null}
          {!isCurrent ? <Text style={{ fontSize: 16, fontWeight: '800', color: level ? colors.ink : colors.offline }}>{word}</Text> : null}
        </View>
        {hi !== null ? (
          <Text style={{ fontSize: isCurrent ? 52 : 30, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] }}>
            {hi.toFixed(1)}<Text style={{ fontSize: isCurrent ? 22 : 16 }}> °C</Text>
          </Text>
        ) : null}
      </Row>
      {isCurrent ? <Text style={{ fontSize: 26, fontWeight: '800', color: level ? colors.ink : colors.offline }}>{word}</Text> : null}
      <HeatGauge value={hi} limit={room.heat_index_limit} compact={!isCurrent} />
      {isCurrent && hi !== null ? (
        <Text style={{ fontSize: 17, lineHeight: 24, color: colors.ink }}>{levelTip(hi)}. {limitSentence(hi, room.heat_index_limit)}</Text>
      ) : null}
      {extra ? <Muted>{extra}</Muted> : null}
    </Pressable>
  );
}
