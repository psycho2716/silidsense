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

  // y axis: from a round number below the data to one above the limit, in 4
  // equal steps. gifted-charts subtracts yAxisOffset from the data itself, so
  // data stays in °C; maxValue and the reference line are relative to it.
  const values = (points ?? []).map((p) => p.max_heat_index_c);
  const lo = Math.floor((Math.min(limit, ...values) - 4) / 2) * 2;
  const range = Math.ceil((Math.max(limit + 2, ...values) - lo) / 4) * 4;
  const step = Math.max(1, Math.ceil((points?.length ?? 1) / 4));
  const data = (points ?? []).map((p, i) => ({
    value: p.max_heat_index_c,
    // No label on the last point: it would be cut off at the chart's edge.
    label: i % step === 0 && (i === 0 || i < (points?.length ?? 0) - 1) ? (period === 'day' ? formatTimeManila(p.bucket).replace(/\s?[AP]M$/i, '') : formatDayManila(p.bucket)) : '',
  }));

  return (
    <View style={{ gap: space(3) }}>
      <Row>
        {(['day', 'week', 'month'] as Period[]).map((p) => (
          <Pressable key={p} onPress={() => { if (p !== period) { setPoints(null); setPeriod(p); } }} accessibilityRole="button" accessibilityState={{ selected: p === period }}
            style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: 999,
              backgroundColor: p === period ? colors.primary : colors.card, borderWidth: 1, borderColor: p === period ? colors.primary : colors.lineStrong }}>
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
            maxValue={range}
            noOfSections={4}
            yAxisOffset={lo}
            color={colors.primary}
            thickness={2}
            dataPointsColor1={colors.primary}
            hideDataPoints={data.length > 30}
            adjustToWidth
            data2={data.map(() => ({ value: limit, hideDataPoint: true }))}
            color2={colors.danger}
            thickness2={1.5}
            strokeDashArray2={[6, 4]}
            hideDataPoints2
            xAxisLabelTextStyle={{ fontSize: 10, color: colors.muted }}
            yAxisTextStyle={{ fontSize: 10, color: colors.muted }}
          />
          <Muted>Highest heat index in each {BUCKET[period] >= 60 ? `${BUCKET[period] / 60} h` : `${BUCKET[period]} min`}. Dashed line: limit {limit} °C.</Muted>
        </>
      ) : null}
    </View>
  );
}
