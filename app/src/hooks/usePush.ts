// Admin phones: register for push alerts (Expo push service + FCM).
// Teachers: notification permission and channel for the Bluetooth alerts.
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';

import { registerPushToken } from '@/lib/api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensureAlertChannel() {
  // Same id as the Kotlin module and the push messages.
  await Notifications.setNotificationChannelAsync('heat-alerts', {
    name: 'Heat alerts',
    // eslint-disable-next-line import/namespace -- exported enum the import plugin cannot see
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 400, 200, 400],
    lightColor: '#DC2626',
  });
}

export async function askNotificationPermission(): Promise<boolean> {
  await ensureAlertChannel();
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

export async function registerAdminPhone(): Promise<string> {
  if (!Device.isDevice) throw new Error('Push alerts need a real phone.');
  if (!(await askNotificationPermission())) throw new Error('Allow notifications to receive alerts.');
  const projectId = (Constants.expoConfig?.extra as any)?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) throw new Error('This build has no Expo project id (EAS_PROJECT_ID).');
  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  await registerPushToken(token);
  return token;
}

/** Tapping an admin push opens the room. */
export function useNotificationTaps() {
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((resp) => {
      const data = resp.notification.request.content.data as { room_id?: string };
      if (data?.room_id && /^[0-9a-f-]{36}$/i.test(data.room_id)) {
        router.push({ pathname: '/room/[id]', params: { id: data.room_id } });
      }
    });
    return () => sub.remove();
  }, []);
}
