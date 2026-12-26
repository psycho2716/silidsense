import { Tabs } from 'expo-router';

import { colors } from '@/components/theme';

export default function AdminTabs() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary, headerStyle: { backgroundColor: colors.bg }, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="dashboard" options={{ title: 'All rooms' }} />
      <Tabs.Screen name="alert-log" options={{ title: 'Alert log' }} />
      <Tabs.Screen name="accounts" options={{ title: 'Accounts' }} />
    </Tabs>
  );
}
