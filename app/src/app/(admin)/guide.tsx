// Admin Guide: everything needed to run SilidSense, searchable, inside the app.
import * as Linking from 'expo-linking';
import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { colors, radius, space } from '@/components/theme';
import { Card, Muted, Screen } from '@/components/ui';
import { searchGuide, type GuideBlock, type GuideSection } from '@/lib/guide';

export default function Guide() {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const results = useMemo(() => searchGuide(query), [query]);
  const searching = query.trim().length > 0;

  return (
    <Screen>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Search the guide"
        placeholderTextColor={colors.muted}
        accessibilityLabel="Search the guide"
        autoCorrect={false}
        style={{ minHeight: 48, borderRadius: radius, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card,
          paddingHorizontal: space(3), fontSize: 16, color: colors.ink }}
      />
      {searching ? (
        <Muted>
          {results.length === 0 ? `Nothing matches “${query.trim()}”.`
            : `${results.length} topic${results.length === 1 ? '' : 's'} match “${query.trim()}”. Tap one to open it.`}
        </Muted>
      ) : <Muted>Tap a topic to open it. Commands can be copied with a long press.</Muted>}
      {results.map((s) => (
        <Section key={s.id} section={s} open={!!open[s.id]}
          onToggle={() => setOpen((o) => ({ ...o, [s.id]: !o[s.id] }))} />
      ))}
    </Screen>
  );
}

function Section({ section, open, onToggle }: { section: GuideSection; open: boolean; onToggle: () => void }) {
  return (
    <Card>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}
        accessibilityLabel={section.title} style={{ gap: space(1) }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space(2) }}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: colors.ink, flexShrink: 1 }}>{section.title}</Text>
          <Text style={{ fontSize: 18, color: colors.muted }}>{open ? '−' : '+'}</Text>
        </View>
        <Muted>{section.summary}</Muted>
      </Pressable>
      {open ? <View style={{ gap: space(3), marginTop: space(2) }}>{section.blocks.map((b, i) => <Block key={i} block={b} />)}</View> : null}
    </Card>
  );
}

const body = { fontSize: 15, lineHeight: 22, color: colors.ink } as const;

function Block({ block: b }: { block: GuideBlock }) {
  switch (b.kind) {
    case 'p':
      return <Text style={body} selectable>{b.text}</Text>;
    case 'steps':
    case 'bullets':
      return (
        <View style={{ gap: space(2) }}>
          {b.items.map((item, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: space(2) }}>
              <Text style={[body, { fontWeight: '700', minWidth: 18 }]}>{b.kind === 'steps' ? `${i + 1}.` : '•'}</Text>
              <Text style={[body, { flex: 1 }]} selectable>{item}</Text>
            </View>
          ))}
        </View>
      );
    case 'table':
      return (
        <View style={{ borderWidth: 1, borderColor: colors.line, borderRadius: 8, overflow: 'hidden' }}>
          {[b.head, ...b.rows].map((row, r) => (
            <View key={r} style={{ flexDirection: 'row', backgroundColor: r === 0 ? colors.bg : colors.card,
              borderTopWidth: r === 0 ? 0 : 1, borderTopColor: colors.line }}>
              {row.map((cell, c) => (
                <Text key={c} selectable style={[body, { flex: 1, fontSize: 14, padding: space(2),
                  fontWeight: r === 0 ? '700' : '400' }]}>{cell}</Text>
              ))}
            </View>
          ))}
        </View>
      );
    case 'code':
      return (
        <View style={{ gap: space(1) }}>
          {b.label ? <Text style={[body, { fontWeight: '600' }]}>{b.label}</Text> : null}
          <Text selectable accessibilityLabel={`Command: ${b.code}`}
            style={{ fontFamily: 'monospace', fontSize: 13, lineHeight: 19, color: colors.ink, backgroundColor: '#F5F5F4',
              borderRadius: 8, padding: space(3), borderWidth: 1, borderColor: colors.line }}>{b.code}</Text>
        </View>
      );
    case 'note':
      return (
        <View style={{ borderLeftWidth: 3, borderLeftColor: colors.primary, paddingLeft: space(3) }}>
          <Text style={[body, { color: colors.muted }]} selectable>{b.text}</Text>
        </View>
      );
    case 'link':
      return (
        <Pressable onPress={() => Linking.openURL(b.url)} accessibilityRole="link" accessibilityLabel={b.label}>
          <Text style={[body, { color: colors.primary, fontWeight: '700' }]}>{b.label} ↗</Text>
        </Pressable>
      );
  }
}
