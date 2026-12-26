import { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';

import { colors, space } from '@/components/theme';
import { Card, ErrorText, LevelBadge, Loading, Muted, Row } from '@/components/ui';
import { alerts as loadAlerts, type AlertRow } from '@/lib/api';
import { formatC } from '@/lib/heatIndex';
import { formatDateTimeManila, formatTimeManila } from '@/lib/time';

export default function AlertLog() {
  const [rows, setRows] = useState<AlertRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    loadAlerts({ limit: 200 }).then((r) => { setRows(r); setError(null); }).catch((e) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: space(4), gap: space(3) }}
      data={rows ?? []}
      keyExtractor={(a) => a.id}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
      ListHeaderComponent={<View>{error ? <ErrorText>{error}</ErrorText> : rows === null ? <Loading /> : null}</View>}
      ListEmptyComponent={rows ? <Muted>No alerts yet.</Muted> : undefined}
      renderItem={({ item: a }) => (
        <Card>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: colors.ink }}>{a.rooms?.name ?? 'Room'}</Text>
            <LevelBadge heatIndexC={a.peak_heat_index_c} label={`Highest ${formatC(a.peak_heat_index_c)}`} />
          </Row>
          <Muted>{formatDateTimeManila(a.opened_at)}{a.closed_at ? ` – ${formatTimeManila(a.closed_at)}` : ' · still open'}</Muted>
          <Muted>
            {a.acknowledged_at
              ? `Responded ${formatTimeManila(a.acknowledged_at)}${a.responder ? ` by ${a.responder.full_name}` : ''}`
              : a.alert_number > 0 ? 'No teacher response' : ''}
          </Muted>
          {a.action_note ? <Muted>Action: {a.action_note}</Muted> : null}
          {a.class_cancelled_at ? (
            <Text style={{ color: colors.danger, fontWeight: '700' }}>
              Class cancelled {formatTimeManila(a.class_cancelled_at)}{a.canceller ? ` by ${a.canceller.full_name}` : ''}
              {a.class_resumed_at ? ` · resumed ${formatTimeManila(a.class_resumed_at)}` : ''}
            </Text>
          ) : null}
        </Card>
      )}
    />
  );
}
