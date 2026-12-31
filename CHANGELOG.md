# SilidSense app changelog

Every change to the app gets a new `version` in `app/app.config.ts` and an entry here (newest first).
"OTA" = delivered as an over-the-air update to installed APKs; "APK" = needs a new build.
The runtime version (OTA compatibility) changes only with native changes; see CLAUDE.md.

## 1.6.1 (2026-12-31, OTA to the preview channel, runtime 1.5.0)
- Fixed the flicker when signing in: "Waiting for approval" no longer flashes before your screen opens,
  the keyboard closes first, screens no longer slide between sign-in and the app, and the admin's
  **+ Add device** no longer jumps.

## 1.6.0 (2026-12-31, OTA to the preview channel, runtime 1.5.0)
- New **Account** tab for teachers and the admin: who is signed in, **Sign out** (asks first) and the
  version. Sign out moved there from the bottom of Devices and Phone setup, where it was hard to find.
- Signing out on the admin's phone stops its heat alerts.

## 1.5.2 (2026-12-31, APK with 1.5.0's runtime 1.5.0)
- The admin's Devices tab reloads when you return to it, so a removed or newly added device shows at once
  (found by the emulator test).

## 1.5.1 (2026-12-31, APK with 1.5.0's runtime 1.5.0)
- A back button and title at the top of every screen you open from another one.
- The keyboard no longer covers the field being typed in; the "Alert at" label stays on screen for high
  limits; the Teachers filters fit on one row.

## 1.5.0 (2026-12-31, APK, runtime 1.5.0)
- The new design on every screen: the room page and the heat alert show the thermometer and the tip,
  settings are sections divided by lines, and controls have stronger borders and 48 pt targets.
- App icon, splash, logo and Auth email templates use the new blue. **Needs the new APK** (icon and splash).

## 1.4.0 (2026-12-31, APK with 1.3.0's runtime 1.3.0; design approved by the owner)
- New colours: a cool blue for everything you tap, warm colours only for heat.
- Rooms show a thermometer with a notch where alerts start; the teacher's current room adds the classroom
  screen's tip and the distance to the alert. The admin's Devices tab starts with what needs attention.
- The logo, icon, splash and emails keep the old orange.

## 1.3.2 (2026-12-31, APK with 1.3.0's runtime 1.3.0)
- No header bars on any screen. Screen titles are part of the page, **Sign out** is at the bottom of the
  admin's Devices tab, and going back uses the phone's Back button or gesture.

## 1.3.1 (2026-12-31, APK with 1.3.0's runtime 1.3.0)
Fixes from the review of 1.3.0, before it was released:
- The inside button is pressed just after power-up (the screen says **Starting**); held during power-up it
  only starts flashing mode.
- A setup that never reaches the server keeps the device in setup mode, and the app offers **Choose another
  Wi-Fi**.
- A removed room's device now resets itself. A reset or replaced device can be given its old room again.
- The device reads chunked server replies; setup errors stay until **Scan again**; location permission is
  asked together with approximate location.

## 1.3.0 (2026-12-31, APK, runtime 1.3.0)
- **Add device, like a home camera:** scan the code on the device’s screen, choose the Wi-Fi, name the
  room. No device keys to copy and no hotspot page. Needs the firmware 2.0.0.
- **No more stickers:** teachers touch the classroom screen to show the pairing QR code.
- **Reset from the app** (admin only), and **Remove this room**. Nothing on the device screen can reset it.
- Admin has two tabs, **Devices** (live readings and status of every device) and **Teachers**. Removed: the
  Alert log tab, the Guide tab, level and building filters, sticker and key screens.
- Alert temperature and hours are set by the admin (teachers could change them before).
- Teachers: simpler Phone setup, rooms and alert screens; the action note field is gone, and **Cancel class**
  appears only when it applies.
- Native changes: Bluetooth device setup (new `BLUETOOTH_CONNECT` permission). A new APK is required; APKs
  with runtime 1.0.0 get no more updates.
- Needs database migration `20261231010000_admin_manages_devices` and the new `readings` function on the
  live project before the app is installed.

## 1.2.0 (2026-12-28, OTA update 01a2bc9a, runtime 1.0.0)
- Admin: new **Devices** tab. Add a room and its device in the app (no SQL editor): the device key is
  shown once (long-press to copy, or in groups of 8 to write down) with the room's QR sticker on screen
  (screenshot to print). Tap a room to see its sticker, rename it, change its building or signal limit,
  make a new device key (board replaced), make a new QR code (sticker leaked), or turn the device off/on.
  Status per device: Online, Offline, Not set up yet, Sensor problem, Turned off; paired teachers.
- Needs database migration `20261228010000_admin_devices` (admin-only functions) on the live project
  BEFORE this update is published.
- Guide and docs: device tasks now point to the Devices tab; only making an admin and deleting old
  readings stay in the SQL editor.
- New JS dependency `qrcode-generator` (pure JavaScript; no native change, so OTA is enough).

## 1.1.1 (2026-12-28, not published on its own; included in 1.2.0, runtime 1.0.0)
- Guide: the admin manages the classroom devices (adding rooms, installing, calibrating, replacing,
  disabling); device steps now say so, and note that the admin needs a Supabase login for them.

## 1.1.0 (2026-12-28, OTA update 01a2bc62, runtime 1.0.0)
- Admin: new Guide tab with the project's documentation in the app: how the system works, heat index
  levels, alert rules, daily tasks, approving accounts, adding rooms and devices (SQL commands), installing
  a device, room range calibration, helping teachers, maintenance, troubleshooting, the pilot, privacy, and
  links to the full documents on GitHub. Searchable (matching topics are listed closed, with a count);
  commands can be copied with a long press.

## 1.0.2 (2026-12-27, OTA update 01a2b6e4, runtime 1.0.0)
- Password fields (sign in, request an account, reset password) have a show/hide button (eye).
- Admin: Sign out moved to the header of All rooms (was at the bottom, under the version).

## 1.0.1 (2026-12-27, OTA update 01a2b64c and APK build 2, runtime 1.0.0)
- Fix: Sign out no longer leaves a blank screen (teacher and admin). Found by the Android emulator test.
- The version and the running update are shown on sign-in, Phone setup (teacher) and All rooms (admin).

## 1.0.0 (2026-12-26 to 2026-12-27, APK, runtime 1.0.0)
- First builds: SilidSense logo, icon and splash; Firebase push; OTA updates on the `preview` channel.
- Sign-in without the header bar; Forgot password (emailed code); register without an employee number.
