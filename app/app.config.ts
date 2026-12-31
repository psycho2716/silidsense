import type { ExpoConfig } from 'expo/config';
import fs from 'node:fs';

// Public configuration only. The Supabase publishable key is safe in the app
// (Row Level Security protects the data); never put the secret key here.
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
// The expo.dev project (created with `eas init`); needed for EAS Build and
// push tokens. Not secret. EAS_PROJECT_ID / EAS_OWNER override it for a fork.
const easProjectId = process.env.EAS_PROJECT_ID ?? '4508a30b-3ad2-4c32-963c-ff6e817ac32c';
const easOwner = process.env.EAS_OWNER ?? 'ejm';
// FCM for the admin's push alerts: google-services.json from the Firebase
// project (an EAS file environment variable on EAS Build, or a local file).
const googleServicesFile =
  process.env.GOOGLE_SERVICES_JSON ?? (fs.existsSync('./google-services.json') ? './google-services.json' : undefined);

const config: ExpoConfig = {
  name: 'SilidSense',
  slug: 'silidsense',
  owner: easOwner,
  scheme: 'silidsense',
  // Bump on EVERY change (also over-the-air updates): see CHANGELOG.md and CLAUDE.md.
  version: '1.5.1',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'light',
  // Android only. SILIDSENSE_WEB_PREVIEW=1 adds a web build for UI checks in
  // development (no Bluetooth there); it is never shipped.
  platforms: process.env.SILIDSENSE_WEB_PREVIEW ? ['android', 'web'] : ['android'],
  android: {
    package: process.env.ANDROID_PACKAGE ?? 'com.silidsense.app',
    adaptiveIcon: {
      backgroundColor: '#0B5C75',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    googleServicesFile,
    permissions: [
      'android.permission.CAMERA',
      'android.permission.BLUETOOTH_SCAN',
      'android.permission.BLUETOOTH_CONNECT',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.POST_NOTIFICATIONS',
    ],
    blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW'],
    allowBackup: false,
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-router',
    // Logo on the brand tile (assets/brand/render.mjs makes splash-icon.png).
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 200, backgroundColor: '#0B5C75' }],
    ['expo-camera', { recordAudioAndroid: false, barcodeScannerEnabled: true }],
    ['expo-notifications', { color: '#DC2626', defaultChannel: 'heat-alerts' }],
    ['expo-build-properties', { android: { minSdkVersion: 26 } }], // Android 8+
  ],
  // EAS Update (OTA): an update reaches builds with the same runtimeVersion. Kept apart from
  // `version` so bumping the version for a JS-only change does not cut phones off from updates.
  // Change it ONLY with native changes (new native library, icon, splash, permissions, SDK),
  // which need a new APK anyway. 1.3.0 added Bluetooth device setup; 1.5.0 the new icon and splash.
  runtimeVersion: '1.5.0',
  updates: { url: `https://u.expo.dev/${easProjectId}` },
  experiments: { typedRoutes: true },
  extra: {
    supabaseUrl,
    supabaseKey,
    ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
  },
};

export default config;
