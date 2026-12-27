# SilidSense app changelog

Every change to the app gets a new `version` in `app/app.config.ts` and an entry here (newest first).
"OTA" = delivered as an over-the-air update to installed APKs; "APK" = needs a new build.
The runtime version (OTA compatibility) changes only with native changes; see CLAUDE.md.

## 1.0.2 (2026-12-27, OTA update 01a2b6e4, runtime 1.0.0)
- Password fields (sign in, request an account, reset password) have a show/hide button (eye).
- Admin: Sign out moved to the header of All rooms (was at the bottom, under the version).

## 1.0.1 (2026-12-27, OTA update 01a2b64c and APK build 2, runtime 1.0.0)
- Fix: Sign out no longer leaves a blank screen (teacher and admin). Found by the Android emulator test.
- The version and the running update are shown on sign-in, Phone setup (teacher) and All rooms (admin).

## 1.0.0 (2026-12-26 to 2026-12-27, APK, runtime 1.0.0)
- First builds: SilidSense logo, icon and splash; Firebase push; OTA updates on the `preview` channel.
- Sign-in without the header bar; Forgot password (emailed code); register without an employee number.
