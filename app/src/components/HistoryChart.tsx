import { useEffect, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { LineChart } from 'react-native-gifted-charts';

import { roomHistory, type HistoryPoint } from '@/lib/api';
import { formatDayManila, formatTimeManila, periodStart } from '@/lib/time';
import { colors, space } from './theme';
import { ErrorText, Loading, Muted, Row } from './ui';

type Period = 'day' | 'week' | 'month';
const BUCKET: Record<Period, number> = { day: 10, week: 60, month: 360 };

/** Heat index history with the room's limit marked. */
export function HistoryChart({ roomId, limit }: { roomId: string; limit: number }) {
  const [period, setPeriod] = useState<Period>('day');
  const [points, setPoints] = useState<HistoryPoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { width } = useWindowDimensions();

  useEffect(() => {
    let alive = true;
    roomHistory(roomId, periodStart(new Date(), period), BUCKET[period])
      .then((p) => alive && (setPoints(p), setError(null)))
      .catch((e) => alive && setError(e.message));
    return () => { alive = false; };
  }, [roomId, period]);

  const max = Math.max(limit + 4, ...(points ?? []).map((p) => p.max_heat_index_c));
  const min = Math.min(20, ...(points ?? []).map((p) => p.max_heat_index_c));
  const step = Math.max(1, Math.floor((points?.length ?? 1) / 4));
  const data = (points ?? []).map((p, i) => ({
    value: p.max_heat_index_c - min,
    label: i % step === 0 ? (period === 'day' ? formatTimeManila(p.bucket) : formatDayManila(p.bucket)) : '',
  }));

  return (
    <View style={{ gap: space(3) }}>
      <Row>
        {(['day', 'week', 'month'] as Period[]).map((p) => (
          <Pressable key={p} onPress={() => { if (p !== period) { setPoints(null); setPeriod(p); } }} accessibilityRole="button" accessibilityState={{ selected: p === period }}
            style={{ paddingVertical: space(2), paddingHorizontal: space(3), borderRadius: 999,
              backgroundColor: p === period ? colors.primary : colors.card, borderWidth: 1, borderColor: colors.line }}>
            <Text style={{ color: p === period ? '#fff' : colors.ink, fontWeight: '600' }}>{p === 'day' ? 'Today' : p === 'week' ? '7 days' : '30 days'}</Text>
          </Pressable>
        ))}
      </Row>
      <ErrorText>{error}</ErrorText>
      {points === null && !error ? <Loading /> : null}
      {points && points.length === 0 ? <Muted>No readings in this period.</Muted> : null}
      {points && points.length > 0 ? (
        <>
          <LineChart
            data={data}
            width={width - space(20)}
            height={180}
            maxValue={max - min}
            noOfSections={4}
            yAxisOffset={min}
            color={colors.primary}
            thickness={2}
            hideDataPoints={data.length > 30}
            adjustToWidth
            showReferenceLine1
            referenceLine1Position={limit - min}
            referenceLine1Config={{ color: colors.danger, dashWidth: 6, dashGap: 4, thickness: 1.5 }}
            xAxisLabelTextStyle={{ fontSize: 10, color: colors.muted }}
            yAxisTextStyle={{ fontSize: 10, color: colors.muted }}
          />
          <Muted>Highest heat index in each {BUCKET[period] >= 60 ? `${BUCKET[period] / 60} h` : `${BUCKET[period]} min`}. Dashed line: limit {limit} °C.</Muted>
        </>
      ) : null}
    </View>
  );
}
