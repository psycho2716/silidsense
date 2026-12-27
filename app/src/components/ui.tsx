import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useState, type ReactNode } from 'react';

import { levelFor } from '@/lib/heatIndex';
import { TabIcon } from './TabIcon';
import { colors, radius, space } from './theme';

// topInset: for a screen without a header, keep its content below the status bar.
export function Screen({ children, scroll = true, padded = true, topInset = false }: { children: ReactNode; scroll?: boolean; padded?: boolean; topInset?: boolean }) {
  const inner = <View style={[padded && { padding: space(4) }, { gap: space(4) }]}>{children}</View>;
  return (
    <SafeAreaView style={s.screen} edges={topInset ? ['top', 'left', 'right', 'bottom'] : ['left', 'right', 'bottom']}>
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

export function Title({ children }: { children: ReactNode }) {
  return <Text style={s.title} accessibilityRole="header">{children}</Text>;
}

export function Muted({ children, style }: { children: ReactNode; style?: object }) {
  return <Text style={[s.muted, style]}>{children}</Text>;
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Button({ title, onPress, kind = 'primary', disabled, busy, testID }: {
  title: string; onPress: () => void; kind?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; busy?: boolean; testID?: string;
}) {
  const bg = kind === 'primary' ? colors.primary : kind === 'danger' ? colors.danger : colors.card;
  const fg = kind === 'secondary' ? colors.ink : colors.primaryInk;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
        kind === 'secondary' && { borderWidth: 1, borderColor: colors.line }]}
    >
      {busy ? <ActivityIndicator color={fg} /> : <Text style={[s.buttonText, { color: fg }]}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, secureTextEntry, ...props }: TextInputProps & { label: string }) {
  // Password fields get a show/hide button (eye), so people can check what they typed.
  const [shown, setShown] = useState(false);
  if (!secureTextEntry) {
    return (
      <View style={{ gap: space(1) }}>
        <Text style={s.label}>{label}</Text>
        <TextInput placeholderTextColor={colors.muted} style={s.input} accessibilityLabel={label} {...props} />
      </View>
    );
  }
  return (
    <View style={{ gap: space(1) }}>
      <Text style={s.label}>{label}</Text>
      <View style={s.passwordBox}>
        <TextInput
          placeholderTextColor={colors.muted}
          style={s.passwordInput}
          accessibilityLabel={label}
          secureTextEntry={!shown}
          autoCapitalize="none"
          autoCorrect={false}
          {...props}
        />
        <Pressable
          onPress={() => setShown((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel={shown ? 'Hide password' : 'Show password'}
          hitSlop={4}
          style={s.eye}
        >
          <TabIcon name={shown ? 'eyeOff' : 'eye'} color={colors.muted} size={22} />
        </Pressable>
      </View>
    </View>
  );
}

/** Header button for signing out (used in the admin's All rooms header). */
export function HeaderSignOut({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Sign out" hitSlop={8} style={s.headerButton}>
      <TabIcon name="signOut" color={colors.primary} size={20} />
      <Text style={s.headerButtonText}>Sign out</Text>
    </Pressable>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <Text style={s.error} accessibilityLiveRegion="polite">{children}</Text>;
}

/** Level chip: colour + PAGASA name + DepEd word. */
export function LevelBadge({ heatIndexC, label }: { heatIndexC: number; label?: string }) {
  const l = levelFor(heatIndexC);
  return (
    <View style={[s.badge, { backgroundColor: l.color }]}>
      <Text style={[s.badgeText, { color: l.textColor }]}>{label ?? `${l.name} · ${l.deped}`}</Text>
    </View>
  );
}

/** The big heat index number, like the LCD. */
export function HeatNumber({ value, size = 56 }: { value: number | null; size?: number }) {
  return (
    <Text style={{ fontSize: size, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] }}>
      {value === null ? '–' : value.toFixed(1)}
      <Text style={{ fontSize: size * 0.4, fontWeight: '600' }}> °C</Text>
    </Text>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space(2) }, style]}>{children}</View>;
}

export function Loading() {
  return <View style={{ padding: space(8) }}><ActivityIndicator color={colors.primary} /></View>;
}

export const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  title: { fontSize: 22, fontWeight: '700', color: colors.ink },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: space(4), gap: space(2), borderWidth: 1, borderColor: colors.line },
  button: { minHeight: 48, borderRadius: radius, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(4) },
  buttonText: { fontSize: 16, fontWeight: '700' },
  label: { fontSize: 14, fontWeight: '600', color: colors.ink },
  passwordBox: { flexDirection: 'row', alignItems: 'center', minHeight: 48, borderRadius: radius, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  passwordInput: { flex: 1, minHeight: 48, paddingHorizontal: space(3), fontSize: 16, color: colors.ink },
  eye: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  headerButton: { flexDirection: 'row', alignItems: 'center', gap: space(1), minHeight: 48, paddingHorizontal: space(4) },
  headerButtonText: { color: colors.primary, fontWeight: '700', fontSize: 15 },
  input: { minHeight: 48, borderRadius: radius, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card, paddingHorizontal: space(3), fontSize: 16, color: colors.ink },
  error: { color: colors.danger, fontSize: 14, fontWeight: '600' },
  badge: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: space(3), paddingVertical: space(1) },
  badgeText: { fontWeight: '700', fontSize: 13 },
});
