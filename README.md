# SilidSense

**Design and Development of an IoT-Based Classroom Environment Monitoring and Mobile Notification System with Automated Temperature Alerts**

> The main goal of SilidSense is to help administrators and registered faculty monitor the heat index in equipped classrooms. Using the device’s TFT touchscreen, faculty can display a QR code and scan it with the SilidSense app to pair and receive real-time alerts. Students can also view the current heat index directly on the classroom screen. Meanwhile, administrators set up and manage the devices just like setting up a Tapo camera, verify faculty accounts, and use a centralized dashboard to monitor live readings and the status of every device they have registered.

| Who | What they do |
| --- | --- |
| Students | Read the heat index, its level and a short tip on the classroom screen. |
| Faculty | Touch the screen to show the room’s QR code, scan it once, then get a heat alert when they are in a room that is too hot. They can cancel the current class at the Danger level (≥ 42 °C). |
| Admin | Adds devices by scanning the code on their screen, approves faculty accounts, sees every device’s readings and status, changes alert settings, resets or removes devices. |

An ESP32 in each classroom measures temperature and humidity and works out the heat index (US NWS equation) with the PAGASA/DepEd levels. There is one Android app for both roles (Expo React Native), and no web app.

| Folder | What it is |
| --- | --- |
| `firmware/` | PlatformIO project (Arduino C++, ESP32 DevKit). `lib/silid_core` holds all decisions (heat index, levels, alert rules, offline buffer, BLE payload, LCD layout) as plain C++ with host unit tests; `src/main.cpp` is the hardware glue (SHT41, ILI9341 touchscreen via TFT_eSPI, NimBLE, QR codes, Bluetooth setup, verified HTTPS). |
| `supabase/` | Postgres migration (7 tables, RLS, RPCs), Edge Functions `readings` (devices) and `class-action` (teachers), pgTAP tests and Deno tests. |
| `app/` | Expo SDK 58 + TypeScript app (Expo Router). `modules/room-watch` is the local Expo module in Kotlin for background Bluetooth room detection and the teacher's alerts. |
| `shared/` | Test scenarios shared across languages: heat index vectors, current-room selection and phone alert rules. TypeScript (Jest) and Kotlin (JUnit) both run them. |
| `docs/` | Installation guide, room-range calibration, teacher and admin guides, and `docs/pilot/` (test checklist with blank results tables, CSV data sheets, evaluation survey). |

---

## 1. What has been tested, and what has not

Tested in cloud containers and on GitHub’s Android emulator. **No real hardware or phone was used.**

| Area | How |
| --- | --- |
| Heat index, levels, alert rules, offline buffer, screen content, setup messages | Firmware host tests (C++), app tests (Jest), Deno, shared cases also run by Kotlin JUnit |
| Database rules: who may see and change what; reset, remove, pairing | pgTAP on a local Supabase |
| Device uploads, pairing code and reset in the reply, push alerts | Deno end-to-end test with a mock push server |
| ESP32 firmware | compiles (`pio run`) |
| App screens | Android emulator test (`.github/workflows/android-testers.yml`) with a screenshot per step |

**Not tested anywhere, needs real devices:** the touchscreen, Bluetooth device setup (scan, Wi-Fi, key), remote reset on a board, Bluetooth room detection and alerts, the camera reading the codes off the LCD, sensor accuracy and push delivery. See §6.

---

## 2. Local development

Requirements: Node 22+, Docker, Python 3 + PlatformIO (`pip install platformio`), Deno 2 (`npm i -g deno`), and for Android builds JDK 17+ with the Android SDK.

```bash
# Database + Edge Functions (local)
npx supabase start            # prints local URL and demo keys
npx supabase db reset         # applies supabase/migrations
npx supabase test db          # pgTAP: supabase/tests/database (expects a freshly reset database, without the demo seed)
cd supabase/functions && deno task test   # unit + end-to-end (needs the local stack)

# Firmware
cd firmware
pio test -e native            # host unit tests
pio run -e esp32dev           # ESP32 build;  pio run -t upload  to flash

# App
cd app
cp .env.example .env.local    # local Supabase URL and publishable key
npm install
npm test && npm run typecheck && npm run lint
npx expo prebuild --platform android && (cd android && ./gradlew :room-watch:testDebugUnitTest assembleDebug)
```

**Demo data** (local only): `deno run --allow-net --allow-run --allow-env --allow-read supabase/scripts/dev_seed.ts` creates the plan's four example rooms, an admin, a paired teacher and a pending request (password `Demo-password-1`).

The end-to-end Deno test points the functions' push sender at a mock (`supabase/functions/.env`: `EXPO_PUSH_URL=http://host.docker.internal:9555/push`). Do **not** set `EXPO_PUSH_URL` in production.

---

## 3. Deploying the backend (Supabase)

**Deployed 2026-12-26.** Project `silidsense`, ref **`rpdogixkdurqcnuaclqb`**, region `ap-southeast-1` (Singapore), free plan, in the organization "Hobby Projects" of the Supabase account dedicated to SilidSense.
URL `https://rpdogixkdurqcnuaclqb.supabase.co`; device endpoint `https://rpdogixkdurqcnuaclqb.supabase.co/functions/v1/readings`. The publishable key is in `app/eas.json`. The database password was generated at random and not kept: reset it in Settings → Database if you ever need a direct connection.

What was done and checked:
- Migration `20261226115848_init_schema` applied (through the Management API's SQL endpoint) and recorded in `supabase_migrations.schema_migrations`, so `db push` will not apply it again.
- Edge Functions `readings` and `class-action` deployed with `verify_jwt = false`. `EXPO_PUSH_URL` is not set in production.
- Auth: email provider on, confirm email on, minimum password 8 with lower, upper case and digits, anonymous sign-ins off.
- Security advisor: no warnings about `anon`. It flags the nine `public.*` RPCs the app calls (`pair_device`, `cancel_class`, `review_account`, ...) as SECURITY DEFINER callable by `authenticated`. That is intended: each checks the caller's role or room pairing, sets `search_path = ''`, and is closed to `anon`.
- Smoke test: a wrong `x-device-key` gets 401; a throwaway room took one valid reading (200, with the room settings in the reply) and was deleted again.

To redeploy after a change (CLI 3.x):

1. **Schema and functions**
   ```bash
   export SUPABASE_ACCESS_TOKEN=...            # personal access token of the SilidSense account
   npx supabase db push --remote=rpdogixkdurqcnuaclqb      # needs direct database access
   npx supabase functions deploy readings --project-ref rpdogixkdurqcnuaclqb --use-api
   npx supabase functions deploy class-action --project-ref rpdogixkdurqcnuaclqb --use-api
   ```
   `supabase/config.jsonc` sets `verify_jwt = false` for both: devices authenticate with their own key, and `class-action` checks the teacher's session itself.
2. **New project from scratch**: create it in Singapore on the free plan, then do step 1 with its ref and the settings below.
3. **Auth settings** (Authentication → Sign In / Providers, and → Policies): email provider on, **Confirm email on**, minimum password length 8 with upper/lower case and digits, anonymous sign-ins off. Set the Site URL to anything you control; the app does not need email links beyond confirmation.
4. **Email (custom SMTP, required before teachers sign up).** *Done 2026-12-27: SMTP is set (smtp.gmail.com) and the branded templates and 6-digit codes are live.* Supabase's built-in sender delivers only to members of the Supabase organization, about 2 emails an hour, so teachers' confirmation and password-reset emails need your own SMTP provider (Authentication → Emails → SMTP Settings). Then, and only then (the free plan refuses template changes on the built-in sender), send the branded emails:
   ```bash
   SUPABASE_ACCESS_TOKEN=sbp_... supabase/scripts/push_email_templates.sh
   ```
   It sets only the four templates in `supabase/templates/` (confirm sign-up, reset-password code, email change, password-changed notice; edit them in `make.mjs` and rerun `node supabase/templates/make.mjs`) and a 6-digit email code. Do not use `supabase config push` for this: it would also send the local URLs in `config.jsonc`. Already set on the project: Site URL `silidsense://sign-in` and redirect allow list `silidsense://**`, so the confirmation link opens the app; the email header image is served from the public Storage bucket `brand`.
5. **Optional secret**: if you turn on "enhanced security for push notifications" in Expo, add `EXPO_ACCESS_TOKEN` as an Edge Function secret.
6. **First admin** (the project team, in the SQL editor): the admin registers in the app like a teacher, confirms their email, then:
   ```sql
   select app_private.promote_to_admin('admin@school.edu.ph');
   ```
   A second admin can be promoted the same way. An admin who also teaches uses a separate teacher account.
7. **Rooms and devices**: the admin adds each one in the app (**+ Add device**), see `docs/installation-guide.md`.
8. **Housekeeping**: the free plan pauses a project after a week without activity; check it before the defense. Readings grow by about 86,400 per room per month; to keep a year: `select app_private.purge_old_readings(365);` (or schedule it with pg_cron).

## 4. Building the Android app (Expo / EAS)

1. **Done:** the expo.dev project is `@ejm/silidsense`, id `4508a30b-3ad2-4c32-963c-ff6e817ac32c`. `app.config.ts` uses it as the default; `EAS_PROJECT_ID` / `EAS_OWNER` override it for a fork. (The project icon on expo.dev was not uploaded; set it there if wanted.)
2. **Firebase (admin push)**: done on 2026-12-26; a test push reached the admin's phone on 2026-12-27 (Expo receipt ok). The weekday alert path from a real reading is still to be seen on a phone (Firebase project `silidsense`; `GOOGLE_SERVICES_JSON` is an EAS file variable for all three environments; the FCM V1 key is uploaded on expo.dev). To redo it: create a Firebase project and an Android app with package `com.silidsense.app` (or set `ANDROID_PACKAGE`). Download `google-services.json` and add it as an EAS **file** environment variable named `GOOGLE_SERVICES_JSON`. Upload the FCM V1 service account key in expo.dev → project → Credentials → Android.
3. **Done:** `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `app/eas.json` point at the deployed project (the publishable key is public by design). Never put the secret key there.
4. Build an APK: `npx eas-cli build -p android --profile preview` (or `development` for a dev client). The free plan allows about 15 Android builds a month; JS-only changes do not need a new build when using the development client.
   **Local build** (no EAS quota; the first APK was built this way on 2026-12-26): `npx eas-cli build -p android --profile preview --local` with JDK 17 (`JAVA_HOME`), the Android SDK (`ANDROID_HOME`: platform `android-37.0`, build-tools 37.0.0, NDK 27.1.12297006, CMake 3.22.1). It takes about 25 minutes on 4 cores. Local builds do not load EAS *file* variables, so put `google-services.json` in `app/` for the build and delete it afterwards (do not commit it). The signing key stays on EAS, so local and cloud builds can be installed over each other.
5. **Over-the-air updates (EAS Update)** are set up: `expo-updates` is installed, `app.config.ts` has the update URL and its `runtimeVersion`, and each build profile in `eas.json` has a channel of the same name (`development`, `preview`, `production`), each pointing at a branch of the same name. `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are also EAS environment variables, because `eas update` does not read the `env` block of `eas.json`.
   - Publish a JS-only change to the preview APKs: `cd app && npx eas-cli update --channel preview --environment preview --message "..."`. Phones get it after up to two full restarts of the app (one downloads, the next runs it).
   - **Versions:** `version` goes up with every change (CHANGELOG.md, rules in CLAUDE.md) and is shown in the app. An update only reaches builds with the same `runtimeVersion` (now `1.5.0`), which changes only with native changes (a new native library, icon, splash, permissions, SDK upgrade); those need a new build.
   - Builds made before 2026-12-27 have no `expo-updates` and never receive updates; install a newer APK once.
6. Teachers install the APK from the build link or its QR code. Register the free Android developer account for student projects before the pilot (Google's 2027 sideloading verification).

## 5. Installing a classroom device

Wiring, flashing and setup are in `docs/installation-guide.md`. In short: flash the firmware, plug the device in, and in the app tap **+ Add device**, scan the code on its screen, choose the Wi-Fi and name the room.

The device trusts only the Google Trust Services and ISRG roots (`firmware/src/root_ca.h`) and refuses plain HTTP. Supabase has dropped the old CBC TLS 1.2 ciphers; the ESP32 uses AES-GCM, so this is fine.

**Updating an existing deployment to 1.5.0** (in this order): apply migration `20261231010000_admin_manages_devices`, redeploy the `readings` function, install the new APK, then flash the new firmware. A device flashed with 2.0.0 does not know its old Wi-Fi, so it shows the setup code once; set it up again from its page in the app.

## 6. Pilot checklist (real hardware, from the plan's targets)

- [ ] 24 h run per device, no restart loop. 30 paired readings vs a calibrated thermo-hygrometer: ≤ 0.5 °C, ≤ 3 points RH.
- [ ] LCD read correctly by ≥ 90 % of students in the front, middle and back rows.
- [ ] Two phone brands detect the device with the app closed and the screen off (Phone setup → Allow…; if not, set battery to Unrestricted or turn on "Keep a Watching rooms notification").
- [ ] Touch the screen: the QR code appears, and a phone pairs from it ≥ 19/20 within 10 s in bright and dim light; an invalid code is refused.
- [ ] Add a device from the app (scan, Wi-Fi, room name) on 3 boards; a wrong Wi-Fi password can be corrected without starting over.
- [ ] Reset from the app: an online device shows its setup code within 1 min; an offline one resets when it reconnects; pressing the button inside the box just after power-up also opens setup; a removed room’s device resets itself.
- [ ] Walking between paired rooms (30 walks, phone in pocket/bag): correct room within 1 min in ≥ 27.
- [ ] Right teacher: only the teacher in the room is notified in ≥ 18/20; unpaired phone gets nothing.
- [ ] Alert speed ≤ 90 s in ≥ 19/20 (lower the room's limit or gently warm the sensor; never heat an occupied room).
- [ ] Just above, at and just below the limit; sensor unplugged (LCD shows Sensor problem); Wi-Fi cut 1 h (LCD and Bluetooth alerts continue; no readings lost; admin notified on reconnection only if still open).
- [ ] Admin off campus on mobile data receives alerts within 90 s, naming the right room, in ≥ 19/20.
- [ ] Dashboard matches each LCD within one update; an unplugged device shows Offline after 5 min.
- [ ] Pending, rejected and turned-off accounts cannot pair, view or cancel; a teacher cannot approve.
- [ ] Cancel class only at ≥ 42 °C in the room you are in; LCD shows CLASS CANCELLED within about 30 s; Resume clears it.
- [ ] ≥ 95 % of expected readings received over the two-week pilot.

## 7. Background Bluetooth (the native part)

`app/modules/room-watch` (Kotlin, Expo Modules API):

- Starts a **PendingIntent BLE scan** filtered on the SilidSense broadcast (manufacturer id 0xFFFF, prefix `SS`, v1). Android delivers matches to `ScanResultReceiver` even while the app is closed (Android 8+). `BootReceiver` restarts it after a reboot or an update.
- `RoomTracker` and `AlertPolicy` decide the current room and what to show. They are the same rules as `app/src/lib/roomTracker.ts` and `alertPolicy.ts`, and both run the scenarios in `shared/`.
- Optional fallback: a quiet foreground "Watching rooms" notification (`WatchService`) for phones that stop background scans.
- Permissions: Nearby devices (Android 12+), Location (Android 8–11 need it for scanning; Android 10–11 also "Allow all the time"), Notifications (Android 13+). The phone never uploads where the teacher is.

## 8. Security and privacy (RA 10173)

- Devices: own random 256-bit key, stored only as SHA-256 on the server; verified HTTPS; batch, range and timestamp checks; server recomputes the heat index. Device keys sit in the ESP32's NVS: for production, turn on ESP32 flash + NVS encryption so a stolen board does not reveal its key (and disable it on the server either way).
- Accounts: every sign-up is a pending teacher; roles and approval change only through admin RPCs; RLS on every table; no direct table writes from the app; the service key is never in the app.
- Cancellation: confirmation naming the room, recorded with who and when; enforced server-side (paired teacher, Danger level, recent reading, monitoring hours).
- Device setup: the code on the screen carries a one-time secret; the Wi-Fi password and device key travel over Bluetooth encrypted with it (AES-128-GCM).
- The pairing QR holds only a random pairing code. Anyone who can touch the screen can see it, but only an approved faculty account can pair with it. The Bluetooth broadcast holds only room conditions and cannot cancel a class. Anyone nearby could forge a broadcast and cause a false local alert, but it cannot reach the server or the admin.
- LCD never shows names. Teachers see only their own name; the admin sees teachers’ names. Collect no student data. Readings can be purged after a retention period (`purge_old_readings`).
- App: `allowBackup` off; session in app storage; deep links only open rooms the account is paired with.

## 9. Open items for the team

- Confirm with the school: written agreement that teachers may cancel at Danger; pilot rooms; limit and monitoring hours; who is admin; teachers-only 2.4 GHz Wi-Fi.
- Create the Supabase project, Firebase project and EAS project (they need your accounts), then do §3–§5.
- Run the §6 checklist on real hardware and phones.
