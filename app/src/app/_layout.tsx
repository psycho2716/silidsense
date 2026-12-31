import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { colors } from '@/components/theme';
import { Loading } from '@/components/ui';
import { useNotificationTaps } from '@/hooks/usePush';
import { SessionProvider, useSession } from '@/lib/session';
import { TeacherProvider } from '@/lib/teacherContext';

function RootNav() {
  const { loading, session, profile } = useSession();
  useNotificationTaps();
  if (loading) return <Loading />;
  const approved = !!session && profile?.status === 'approved';
  const teacher = approved && profile?.role === 'teacher';
  const admin = approved && profile?.role === 'admin';
  return (
    <TeacherProvider enabled={teacher}>
    <Stack screenOptions={{ headerStyle: { backgroundColor: colors.bg }, headerTintColor: colors.ink, contentStyle: { backgroundColor: colors.bg } }}>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Protected guard={!session}>
        <Stack.Screen name="sign-in" options={{ headerShown: false }} />
        <Stack.Screen name="register" options={{ title: 'Request an account' }} />
        <Stack.Screen name="forgot-password" options={{ title: 'Reset password' }} />
      </Stack.Protected>
      <Stack.Protected guard={!!session && !approved}>
        <Stack.Screen name="account-status" options={{ title: 'Your account' }} />
      </Stack.Protected>
      <Stack.Protected guard={teacher}>
        <Stack.Screen name="(teacher)" options={{ headerShown: false }} />
        <Stack.Screen name="alert" options={{ title: 'Heat alert' }} />
      </Stack.Protected>
      <Stack.Protected guard={admin}>
        <Stack.Screen name="(admin)" options={{ headerShown: false }} />
        <Stack.Screen name="device/setup" options={{ title: 'Add device' }} />
        <Stack.Screen name="device/[id]" options={{ title: 'Device' }} />
      </Stack.Protected>
      <Stack.Protected guard={approved}>
        <Stack.Screen name="room/[id]" options={{ title: 'Room' }} />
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
