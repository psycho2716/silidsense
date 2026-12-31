import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/components/theme';
import { Loading } from '@/components/ui';
import { useNotificationTaps } from '@/hooks/usePush';
import { SessionProvider, useSession } from '@/lib/session';
import { TeacherProvider } from '@/lib/teacherContext';

function RootNav() {
  const { loading, session, profile } = useSession();
  useNotificationTaps();
  const insets = useSafeAreaInsets();
  if (loading) return <Loading />;
  const approved = !!session && profile?.status === 'approved';
  const teacher = approved && profile?.role === 'teacher';
  const admin = approved && profile?.role === 'admin';
  return (
    <TeacherProvider enabled={teacher}>
    {/* No header bars: each screen starts below the status bar and names itself. */}
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg, paddingTop: insets.top } }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" />
        <Stack.Screen name="register" />
        <Stack.Screen name="forgot-password" />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !approved}>
        <Stack.Screen name="account-status" />
      </Stack.Protected>
      <Stack.Protected guard={teacher}>
        <Stack.Screen name="(teacher)" />
        <Stack.Screen name="alert" />
      </Stack.Protected>
      <Stack.Protected guard={admin}>
        <Stack.Screen name="(admin)" />
        <Stack.Screen name="device/setup" />
        <Stack.Screen name="device/[id]" />
      </Stack.Protected>
      <Stack.Protected guard={approved}>
        <Stack.Screen name="room/[id]" />
      </Stack.Protected>
    </Stack>
    </TeacherProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="dark" />
        <RootNav />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
