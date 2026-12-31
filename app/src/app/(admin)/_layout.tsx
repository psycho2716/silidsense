import { Tabs } from 'expo-router';

import { TabIcon } from '@/components/TabIcon';
import { colors } from '@/components/theme';

export default function AdminTabs() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary, headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="dashboard" options={{ title: 'Devices', tabBarIcon: ({ color }) => <TabIcon name="device" color={color} /> }} />
      <Tabs.Screen name="accounts" options={{ title: 'Teachers', tabBarIcon: ({ color }) => <TabIcon name="people" color={color} /> }} />
      <Tabs.Screen name="admin-account" options={{ title: 'Account', tabBarIcon: ({ color }) => <TabIcon name="account" color={color} /> }} />
    </Tabs>
  );
}
