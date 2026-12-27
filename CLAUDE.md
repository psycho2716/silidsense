# SilidSense: rules for every session

## Versioning (the owner's rule: bump the version on every adjustment)

For **every change to the app** (`app/`, `shared/`), before committing:

1. Raise `version` in `app/app.config.ts`: patch (1.0.1 → 1.0.2) for fixes and small changes, minor
   (1.0.x → 1.1.0) for new features.
2. Add an entry at the top of `CHANGELOG.md`: version, date, OTA or APK, runtime, what changed.
3. **JS-only change** (screens, logic, text, styles, JS assets): leave `runtimeVersion` as it is and
   deliver it as an OTA update (`cd app && npx eas-cli update --channel preview --environment preview
   --platform android --message "<version>: <what>"`), after the owner approves publishing.
4. **Native change** (new native library, config plugin, permissions, icon, splash, Expo SDK): also raise
   `runtimeVersion` (set it equal to the new `version`) and build a new APK; old APKs stop getting updates.
5. The app shows "Version x.y.z · update abcd1234" on sign-in, Phone setup and All rooms: use it to check
   which code a phone runs.

Android's build number (`versionCode`) is kept by EAS (`appVersionSource: remote`) and goes up by itself on
each build (`autoIncrement` in `eas.json`); do not set it in `app.config.ts`.

## Testing

Run the Android emulator test (`.github/workflows/android-testers.yml`, runs on push to `main` for app
changes) and look at its screenshots before publishing. Method: the `android-apk-testers` skill.
