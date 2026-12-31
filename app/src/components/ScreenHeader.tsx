// The top of a screen you opened from another one: a back button and the title.
// It stays put while the page scrolls.
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { colors, space } from './theme';

const goBack = () => (router.canGoBack() ? router.back() : router.replace('/'));

export function ScreenHeader({ title, onBack = goBack }: { title: string; onBack?: () => void }) {
  return (
    <View style={s.bar}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={({ pressed }) => [s.back, pressed && { opacity: 0.5 }]}>
        <Svg width={24} height={24} viewBox="0 0 24 24">
          <Path d="M19 12H5M11 6l-6 6 6 6" stroke={colors.ink} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      </Pressable>
      <Text style={s.title} numberOfLines={2} accessibilityRole="header">{title}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: space(1), gap: space(1) },
  back: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, fontSize: 20, fontWeight: '700', color: colors.ink, paddingRight: space(3) },
});
