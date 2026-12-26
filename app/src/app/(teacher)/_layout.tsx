import { Tabs } from 'expo-router';

import { colors } from '@/components/theme';

export default function TeacherTabs() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary, headerStyle: { backgroundColor: colors.bg }, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="rooms" options={{ title: 'My rooms' }} />
      <Tabs.Screen name="add-room" options={{ title: 'Add room' }} />
      <Tabs.Screen name="setup" options={{ title: 'Phone setup' }} />
    </Tabs>
  );
}
