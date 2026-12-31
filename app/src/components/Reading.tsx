// One room's heat, the same way everywhere: the word, the thermometer and one
// sentence with the classroom screen's tip and the distance to the alert.
import { Text, View } from 'react-native';

import { levelFor, levelTip, limitSentence } from '@/lib/heatIndex';
import { HeatGauge } from './HeatGauge';
import { colors, space } from './theme';

/** `unknown` is said when there is no current reading, e.g. "Offline". */
export function Reading({ value, limit, cancelled, unknown = 'No reading' }: {
  value: number | null; limit: number; cancelled?: boolean; unknown?: string;
}) {
  const level = value === null ? null : levelFor(value);
  return (
    <View style={{ gap: space(3) }}>
      {cancelled ? <Text style={{ fontSize: 18, fontWeight: '800', color: colors.danger }}>Class cancelled</Text> : null}
      <Text style={{ fontSize: 26, fontWeight: '800', color: level ? colors.ink : colors.offline }}>
        {level ? `${level.deped} · ${level.name}` : unknown}
      </Text>
      <HeatGauge value={value} limit={limit} />
      {value !== null ? (
        <Text style={{ fontSize: 17, lineHeight: 24, color: colors.ink }}>{levelTip(value)}. {limitSentence(value, limit)}</Text>
      ) : null}
    </View>
  );
}
