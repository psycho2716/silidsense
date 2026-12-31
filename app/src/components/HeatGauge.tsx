// The signature: a classroom thermometer on its side. The red-to-green of the
// heat scale lives here; the notch is the temperature that alerts teachers.
import { View, Text } from 'react-native';

import { LEVELS, levelFor } from '@/lib/heatIndex';
import { colors } from './theme';

const MIN = 24;
const MAX = 54;
/** Where a heat index sits along the tube, in percent. */
export const gaugePosition = (c: number) => Math.min(100, Math.max(0, ((c - MIN) / (MAX - MIN)) * 100));
// Each level's stretch of the scale, matching levelFor().
const ZONES = [[MIN, 27], [27, 33], [33, 42], [42, 52], [52, MAX]] as const;

export function HeatGauge({ value, limit, compact }: { value: number | null; limit: number; compact?: boolean }) {
  const h = compact ? 8 : 18;
  const bulb = compact ? 16 : 40;
  const fill = value === null ? colors.lineStrong : levelFor(value).color;
  return (
    <View accessible accessibilityLabel={value === null ? 'No reading' : `Heat index ${value.toFixed(1)}, alert at ${limit}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: bulb, height: bulb, borderRadius: bulb / 2, backgroundColor: fill, zIndex: 1 }} />
        <View style={{ flex: 1, height: h, marginLeft: -4, backgroundColor: colors.track, borderTopRightRadius: h, borderBottomRightRadius: h, overflow: 'hidden' }}>
          {value !== null ? <View style={{ width: `${Math.max(3, gaugePosition(value))}%`, height: h, backgroundColor: fill }} /> : null}
        </View>
      </View>
      {/* The notch: where alerts start. Positioned along the tube, not the bulb. */}
      <View style={{ marginLeft: bulb - 4 }}>
        <View style={{ position: 'absolute', left: `${gaugePosition(limit)}%`, top: compact ? -13 : -30, width: 3, height: compact ? 16 : 34, marginLeft: -1.5, backgroundColor: colors.ink }} />
        {!compact ? (
          <>
            <View style={{ flexDirection: 'row', height: 5, marginTop: 4 }}>
              {ZONES.map(([a, b], i) => <View key={a} style={{ flex: b - a, backgroundColor: LEVELS[i].color, marginRight: 2 }} />)}
            </View>
            {/* Under the notch; near the right end it lines up to the right instead, to stay on screen. */}
            <Text style={[{ marginTop: 4, fontSize: 13, fontWeight: '700', color: colors.ink },
              gaugePosition(limit) > 70 ? { textAlign: 'right' } : { marginLeft: `${Math.max(0, gaugePosition(limit) - 12)}%` }]}>
              Alert at {Math.round(limit)}°
            </Text>
          </>
        ) : null}
      </View>
    </View>
  );
}
