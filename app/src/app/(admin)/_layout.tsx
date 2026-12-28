import { Tabs } from 'expo-router';

import { TabIcon } from '@/components/TabIcon';
import { colors } from '@/components/theme';
import { HeaderSignOut } from '@/components/ui';
import { signOut } from '@/lib/api';

export default function AdminTabs() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary, headerStyle: { backgroundColor: colors.bg }, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="dashboard" options={{ title: 'All rooms', headerRight: () => <HeaderSignOut onPress={signOut} />, tabBarIcon: ({ color }) => <TabIcon name="dashboard" color={color} /> }} />
      <Tabs.Screen name="alert-log" options={{ title: 'Alert log', tabBarIcon: ({ color }) => <TabIcon name="alerts" color={color} /> }} />
      <Tabs.Screen name="devices" options={{ title: 'Devices', tabBarIcon: ({ color }) => <TabIcon name="device" color={color} /> }} />
      <Tabs.Screen name="accounts" options={{ title: 'Accounts', tabBarIcon: ({ color }) => <TabIcon name="people" color={color} /> }} />
      <Tabs.Screen name="guide" options={{ title: 'Guide', tabBarIcon: ({ color }) => <TabIcon name="book" color={color} /> }} />
    </Tabs>
  );
}
