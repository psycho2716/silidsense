import { router } from 'expo-router';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, radius, space } from '@/components/theme';
import { Button, Muted } from '@/components/ui';
import { LEVELS } from '@/lib/heatIndex';

const POINTS = [
  { title: 'Know how hot the room is', text: 'Each classroom device shows the heat index and its PAGASA level.' },
  { title: 'Get alerted in the room', text: 'The paired teacher who is there gets the heat alert, even without internet.' },
  { title: 'Act at the Danger level', text: 'At 42 °C and above, the teacher can cancel the current class.' },
];

/** First screen for signed-out users. */
export default function Welcome() {
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.hero}>
          <View style={styles.tile}>
            <Image source={require('../../assets/splash-icon.png')} style={styles.mark} accessibilityLabel="SilidSense logo" />
          </View>
          <Text style={styles.wordmark} accessibilityRole="header">
            Silid<Text style={{ color: colors.primary }}>Sense</Text>
          </Text>
          <Muted style={styles.tagline}>Classroom heat alerts for your school</Muted>
          {/* The level colours, as on the classroom screen (decorative here). */}
          <View style={styles.levels} accessible={false} importantForAccessibility="no-hide-descendants">
            {LEVELS.map((l) => (
              <View key={l.key} style={[styles.level, { backgroundColor: l.color }]} />
            ))}
          </View>
        </View>

        <View style={{ gap: space(4) }}>
          {POINTS.map((p) => (
            <View key={p.title} style={{ gap: space(1) }}>
              <Text style={styles.pointTitle}>{p.title}</Text>
              <Muted>{p.text}</Muted>
            </View>
          ))}
        </View>

        <View style={{ gap: space(3) }}>
          <Button title="Sign in" onPress={() => router.push('/sign-in')} testID="welcome-sign-in" />
          <Button title="Request a teacher account" kind="secondary" onPress={() => router.push('/register')} testID="welcome-register" />
          <Muted style={{ textAlign: 'center' }}>For the school’s teachers and admin.</Muted>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { flexGrow: 1, justifyContent: 'space-between', gap: space(8), padding: space(6) },
  hero: { alignItems: 'center', gap: space(3), paddingTop: space(4) },
  tile: { width: 112, height: 112, borderRadius: radius * 2, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 112, height: 112 },
  wordmark: { fontSize: 34, fontWeight: '800', color: colors.ink },
  tagline: { fontSize: 16, textAlign: 'center' },
  levels: { flexDirection: 'row', gap: space(1) },
  level: { width: 28, height: 6, borderRadius: 3 },
  pointTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
});
