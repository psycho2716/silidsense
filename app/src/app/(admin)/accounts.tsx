import { useCallback, useEffect, useState } from 'react';
import { Alert as RNAlert, FlatList, Pressable, Text, View } from 'react-native';

import { colors, space } from '@/components/theme';
import { Button, ErrorText, Loading, Muted, Row } from '@/components/ui';
import { accounts as loadAccounts, reviewAccount, type AccountStatus, type Profile } from '@/lib/api';
import { formatDateTimeManila } from '@/lib/time';

const TABS: { key: AccountStatus; label: string }[] = [
  { key: 'pending', label: 'Requests' },
  { key: 'approved', label: 'Approved' },
  { key: 'off', label: 'Turned off' },
  { key: 'rejected', label: 'Rejected' },
];
const EMPTY: Record<string, string> = {
  pending: 'No new requests. Teachers ask for an account from the sign-in screen.',
  approved: 'No approved teachers yet.',
  off: 'No accounts are turned off.',
  rejected: 'No rejected requests.',
};

export default function Accounts() {
  const [tab, setTab] = useState<AccountStatus>('pending');
  const [rows, setRows] = useState<Profile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    loadAccounts(tab).then(setRows).catch((e) => { setError(e.message); setRows([]); });
  }, [tab]);
  useEffect(load, [load]);
  const switchTab = (t: AccountStatus) => {
    setRows(null);
    setTab(t);
  };

  const act = async (p: Profile, decision: 'approved' | 'rejected' | 'off') => {
    setBusy(p.id + decision);
    setError(null);
    try {
      await reviewAccount(p.id, decision);
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  };

  const confirm = (p: Profile, decision: 'rejected' | 'off') => {
    const what = decision === 'off' ? 'Turn off' : 'Reject';
    RNAlert.alert(`${what} ${p.full_name}?`, decision === 'off'
      ? 'For teachers who have left the school. They lose access and their pairings.'
      : 'Only if this person is not on the school’s teacher list.', [
      { text: 'Back', style: 'cancel' },
      { text: what, style: 'destructive', onPress: () => act(p, decision) },
    ]);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Row style={{ padding: space(4), paddingBottom: 0, flexWrap: 'wrap', gap: 6 }}>
        {TABS.map((t) => (
          <Pressable key={t.key} onPress={() => switchTab(t.key)} accessibilityRole="button" accessibilityState={{ selected: tab === t.key }}
            style={{ flexGrow: 1, flexBasis: '46%', minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(2), borderRadius: 999, borderWidth: 1, borderColor: tab === t.key ? colors.primary : colors.lineStrong,
              backgroundColor: tab === t.key ? colors.primary : colors.card }}>
            <Text style={{ color: tab === t.key ? '#fff' : colors.ink, fontWeight: '600' }}>{t.label}</Text>
          </Pressable>
        ))}
      </Row>
      <FlatList
        contentContainerStyle={{ padding: space(4) }}
        data={rows ?? []}
        keyExtractor={(p) => p.id}
        ListHeaderComponent={<View>{error ? <ErrorText>{error}</ErrorText> : null}{rows === null ? <Loading /> : null}
          {tab === 'pending' ? <Muted>Approve only people on the school’s teacher list.</Muted> : null}</View>}
        ListEmptyComponent={rows ? <Muted>{EMPTY[tab]}</Muted> : undefined}
        renderItem={({ item: p }) => (
          <View style={{ paddingVertical: space(4), gap: space(2), borderBottomWidth: 1, borderBottomColor: colors.line }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: colors.ink }}>{p.full_name}</Text>
            <Muted>{p.employee_no ? `Employee no. ${p.employee_no} · ` : ''}requested {formatDateTimeManila(p.created_at)}</Muted>
            {p.status === 'pending' ? (
              <Row>
                <View style={{ flex: 1 }}><Button title="Approve" onPress={() => act(p, 'approved')} busy={busy === p.id + 'approved'} /></View>
                <View style={{ flex: 1 }}><Button title="Reject" kind="secondary" onPress={() => confirm(p, 'rejected')} /></View>
              </Row>
            ) : p.status === 'approved' ? (
              <Button title="Turn off account" kind="secondary" onPress={() => confirm(p, 'off')} />
            ) : (
              <Button title="Approve" kind="secondary" onPress={() => act(p, 'approved')} busy={busy === p.id + 'approved'} />
            )}
          </View>
        )}
      />
    </View>
  );
}
