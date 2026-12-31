import { Tabs } from 'expo-router';

import { TabIcon } from '@/components/TabIcon';
import { colors } from '@/components/theme';

export default function TeacherTabs() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary, headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="rooms" options={{ title: 'My rooms', tabBarIcon: ({ color }) => <TabIcon name="rooms" color={color} /> }} />
      <Tabs.Screen name="add-room" options={{ title: 'Add room', tabBarIcon: ({ color }) => <TabIcon name="scan" color={color} /> }} />
      <Tabs.Screen name="setup" options={{ title: 'Phone setup', tabBarIcon: ({ color }) => <TabIcon name="phone" color={color} /> }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: ({ color }) => <TabIcon name="account" color={color} /> }} />
    </Tabs>
  );
}
