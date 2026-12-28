# SilidSense

**Design and Development of an IoT-Based Classroom Environment Monitoring and Mobile Notification System with Automated Temperature Alerts**

An ESP32 in each classroom measures temperature and humidity, works out the heat index (US NWS equation) and shows it on a 2.8" LCD with the PAGASA/DepEd level colour. Teachers pair with rooms by scanning each room's QR sticker once. The paired teacher who is **in** the room gets the Bluetooth heat alert, even with the app closed and no internet, and can cancel the current class at the Danger level (≥ 42 °C). The admin approves accounts, gets a push alert for every room and watches a live dashboard. There is one Android app for both roles (Expo React Native), and no web app.

| Folder | What it is |
| --- | --- |
| `firmware/` | PlatformIO project (Arduino C++, ESP32 DevKit). `lib/silid_core` holds all decisions (heat index, levels, alert rules, offline buffer, BLE payload, LCD layout) as plain C++ with host unit tests; `src/main.cpp` is the hardware glue (SHT41, ILI9341 via TFT_eSPI, NimBLE, WiFiManager, verified HTTPS). |
| `supabase/` | Postgres migration (7 tables, RLS, RPCs), Edge Functions `readings` (devices) and `class-action` (teachers), pgTAP tests and Deno tests. |
| `app/` | Expo SDK 58 + TypeScript app (Expo Router). `modules/room-watch` is the local Expo module in Kotlin for background Bluetooth room detection and the teacher's alerts. |
| `shared/` | Test scenarios shared across languages: heat index vectors, current-room selection and phone alert rules. TypeScript (Jest) and Kotlin (JUnit) both run them. |
| `tools/sticker/` | Prints pairing QR stickers: one room (`make-sticker.mjs`, SVG) or an A4 sheet for all rooms (`make-sheet.mjs rooms.csv`). |
| `docs/` | Installation guide, room-range calibration, teacher and admin guides, and `docs/pilot/` (test checklist with blank results tables, CSV data sheets, evaluation survey). |

---

## 1. What has been tested, and what has not

Everything was built and tested in a cloud container. **No real hardware or phone was used.**

| Area | Tested here | Result |
| --- | --- | --- |
| Heat index (NWS + adjustments), 20 temperature/humidity pairs vs an independent reference | C++ (Unity), TypeScript (Jest), Deno | Within 0.1 °C; 32 °C / 70 % → 40.4 °C as in the plan |
| Levels and boundaries (41.6 stays Extreme caution; 42.0 is Danger; levels are decided on the value shown) | C++, TS | pass |
| Alert rules on the device: opens after 2 readings at or above the limit; closes after 5 min at least 1 °C below; restart-safe; unique alert numbers | C++ host tests | pass |
| Sensor range check 0–60 °C / 0–100 %, offline buffer of 1 h (120 readings), dedupe by timestamp, monitoring hours | C++, Deno, SQL | pass |
| LCD content (top line, number, level bar, HEAT ALERT, CLASS CANCELLED, No Wi-Fi, Sensor problem) | C++ view-model tests | pass (drawing itself not seen on a panel) |
| ESP32 firmware compiles (`pio run`) | PlatformIO | RAM 18.6 %, flash 69 % |
| Accounts and RLS: pending/rejected/off see nothing and can do nothing; no self-registration as admin; teachers limited to paired rooms; admin reads all but cannot change settings, acknowledge or cancel; key hashes never readable; pairing codes readable only by the admin (for the QR sticker) | pgTAP (155 tests in all, local Supabase) | pass |
| Device management in the app (Devices tab): only an approved admin can add a room, rename it, set its signal limit, make a new key or QR code and turn a device off; duplicate names and bad values refused with clear messages; a new key replaces the old hash and turns the device back on; the old QR code stops pairing | pgTAP (27 tests) + Jest + web preview | pass |
| Readings function: device key hashed, wrong/disabled key refused, value checks, idempotent per timestamp, returns limit + class status, mirrors alerts, admin push once per alert, none outside monitoring hours, none for an alert that opened and closed while offline | Deno unit tests + end-to-end against the local stack with a mock Expo push server | pass |
| Class cancellation only by a paired teacher, only while the latest reading (≤ 5 min old) is ≥ 42 °C, in monitoring hours; clears on Resume or at the end of monitoring hours; admin is pushed | pgTAP + end-to-end | pass |
| Current-room selection (strongest passing signal for 30 s, leave after 2 min) and phone alert rules (one alert, 30-min reminders until acknowledged, back-to-normal once, quiet hours) | Jest (45 tests) **and** Kotlin JUnit on the same `shared/*.json` scenarios, including the state round-trip the background receiver uses | pass |
| Android build with the Kotlin module | `expo prebuild` + Gradle `assembleDebug` (local Android SDK) | APK builds; merged manifest checked (minSdk 26, receivers, foreground service type, no microphone, backup off) |
| App typecheck, lint, JS bundle | `tsc`, `expo lint`, `expo export` (Hermes) | clean |
| Screens and their calls to Supabase (sign-in, teacher room list limited to paired rooms, room page and history chart, alert response, admin dashboard hottest-first with Offline last, alert log with the teacher's response, account requests, pending screen) | Web preview of the same code driven by Playwright against the local stack (`tools/ui-preview`, screenshots in `docs/screenshots/`) | pass. Web has no Bluetooth: the Kotlin parts are not exercised there |
| QR sticker | generated and decoded | decodes to `silidsense:pair:<code>` |

**Needs real devices (the plan's Phase 2–6 checks):** sensor accuracy against a reference thermo-hygrometer, LCD readability from the back row, 24 h run, BLE detection with the app closed and the screen off on two phone brands, room range calibration, alert speed (≤ 90 s), pairing in bright and dim light, Wi-Fi cut of 1 hour, push alerts on a real admin phone off campus, the two-week pilot and the usability survey. See the checklist in §6.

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

**Demo data and a UI preview** (local only): `deno run --allow-net --allow-run --allow-env --allow-read supabase/scripts/dev_seed.ts` creates the plan's four example rooms, an admin, a paired teacher and a pending request (password `Demo-password-1`). `SILIDSENSE_WEB_PREVIEW=1 npx expo export --platform web` builds a browser version of the app for checking screens (no Bluetooth), and `tools/ui-preview/ui_check.cjs` walks through it. The shipped app stays Android-only.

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
7. **Rooms and devices**, one per room: the admin does this in the app, **Devices → Add a room and its device** (since 1.2.0). It shows the device key once and the room's QR sticker. The same is possible in the SQL editor with `select * from app_private.create_room_with_device('Room 204', 'Main building');`. Stickers for many rooms on one A4 sheet: `cd tools/sticker && npm install && node make-sheet.mjs rooms.csv`.
8. **Housekeeping**: the free plan pauses a project after a week without activity; check it before the defense. Readings grow by about 86,400 per room per month; to keep a year: `select app_private.purge_old_readings(365);` (or schedule it with pg_cron).

## 4. Building the Android app (Expo / EAS)

1. **Done:** the expo.dev project is `@ejm/silidsense`, id `4508a30b-3ad2-4c32-963c-ff6e817ac32c`. `app.config.ts` uses it as the default; `EAS_PROJECT_ID` / `EAS_OWNER` override it for a fork. (The project icon on expo.dev was not uploaded; set it there if wanted.)
2. **Firebase (admin push)**: done on 2026-12-26; a test push reached the admin's phone on 2026-12-27 (Expo receipt ok). The weekday alert path from a real reading is still to be seen on a phone (Firebase project `silidsense`; `GOOGLE_SERVICES_JSON` is an EAS file variable for all three environments; the FCM V1 key is uploaded on expo.dev). To redo it: create a Firebase project and an Android app with package `com.silidsense.app` (or set `ANDROID_PACKAGE`). Download `google-services.json` and add it as an EAS **file** environment variable named `GOOGLE_SERVICES_JSON`. Upload the FCM V1 service account key in expo.dev → project → Credentials → Android.
3. **Done:** `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `app/eas.json` point at the deployed project (the publishable key is public by design). Never put the secret key there.
4. Build an APK: `npx eas-cli build -p android --profile preview` (or `development` for a dev client). The free plan allows about 15 Android builds a month; JS-only changes do not need a new build when using the development client.
   **Local build** (no EAS quota; the first APK was built this way on 2026-12-26): `npx eas-cli build -p android --profile preview --local` with JDK 17 (`JAVA_HOME`), the Android SDK (`ANDROID_HOME`: platform `android-37.0`, build-tools 37.0.0, NDK 27.1.12297006, CMake 3.22.1). It takes about 25 minutes on 4 cores. Local builds do not load EAS *file* variables, so put `google-services.json` in `app/` for the build and delete it afterwards (do not commit it). The signing key stays on EAS, so local and cloud builds can be installed over each other.
5. **Over-the-air updates (EAS Update)** are set up: `expo-updates` is installed, `app.config.ts` has the update URL and `runtimeVersion: { policy: 'appVersion' }`, and each build profile in `eas.json` has a channel of the same name (`development`, `preview`, `production`), each pointing at a branch of the same name. `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are also EAS environment variables, because `eas update` does not read the `env` block of `eas.json`.
   - Publish a JS-only change to the preview APKs: `cd app && npx eas-cli update --channel preview --environment preview --message "..."`. Phones get it after up to two full restarts of the app (one downloads, the next runs it).
   - **Versions:** `version` goes up with every change (CHANGELOG.md, rules in CLAUDE.md) and is shown in the app. An update only reaches builds with the same `runtimeVersion` (now `1.0.0`), which changes only with native changes (a new native library, icon, splash, permissions, SDK upgrade); those need a new build.
   - Builds made before 2026-12-27 have no `expo-updates` and never receive updates; install a newer APK once.
6. Teachers install the APK from the build link or its QR code. Register the free Android developer account for student projects before the pilot (Google's 2027 sideloading verification).

## 5. Installing a classroom device

Parts and wiring as in the plan: SHT41 to 3.3 V/GND, SDA 21, SCL 22; ILI9341 SCK 18, MOSI 23, CS 5, DC 16, RST 17, LED 3.3 V.

1. `firmware/platformio.ini` already sets `SILID_DEFAULT_API_URL` to `https://rpdogixkdurqcnuaclqb.supabase.co/functions/v1/readings`; run `pio run -e esp32dev -t upload`.
2. On first start (or when the BOOT button is held while powering up) the LCD shows **Setup mode**, a hotspot name and a **one-time password**. Join it from a phone, open `192.168.4.1`, choose the teachers' 2.4 GHz Wi-Fi, and enter the device key from step 6 above. The page never shows the stored key, and it closes after 5 minutes. A Wi-Fi drop never reopens it.
3. Within 30 s the LCD shows the room name from the server, the heat index and "Wi-Fi OK". The device trusts only the Google Trust Services and ISRG roots (`firmware/src/root_ca.h`) and refuses plain HTTP. Supabase has dropped the old CBC TLS 1.2 ciphers; the ESP32 uses AES-GCM, so this is fine. If the school network blocks NTP, the device takes its clock from the server's reply (this Arduino core does not check certificate dates, so the first verified call works without the time).
4. Mount it about 1.5 m high beside the board, out of sun and airflow, with the sensor outside and below the box. Stick the QR sticker on the front.
5. **Room range**: walk from the farthest corner to the hallway and the next room with a phone, then set the weakest signal that still counts as "in this room" in **Devices → the room → Signal limit** (see `docs/room-range-calibration.md`).
6. **Board replacement**: Devices → the room → *Make a new device key*, then enter it on the new board. Sticker and pairings stay valid. **Lost device**: *Turn the device off*. **Leaked QR**: *Make a new QR code* and print the new sticker. (The `app_private.rotate_device_key`, `set_device_disabled` and `rotate_pairing_code` SQL functions still work from the SQL editor.)

## 6. Pilot checklist (real hardware, from the plan's targets)

- [ ] 24 h run per device, no restart loop. 30 paired readings vs a calibrated thermo-hygrometer: ≤ 0.5 °C, ≤ 3 points RH.
- [ ] LCD read correctly by ≥ 90 % of students in the front, middle and back rows.
- [ ] Two phone brands detect the device with the app closed and the screen off (Phone setup → Allow…; if not, set battery to Unrestricted or turn on "Keep a Watching rooms notification").
- [ ] QR pairing: ≥ 19/20 within 10 s in bright and dim light; an invalid code is refused.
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
- QR holds only a random pairing code. The Bluetooth broadcast holds only room conditions and cannot cancel a class. Anyone nearby could forge a broadcast and cause a false local alert, but it cannot reach the server or the admin.
- LCD never shows names. Teachers see only their own name; the admin sees names in the alert log. Collect no student data. Readings can be purged after a retention period (`purge_old_readings`).
- App: `allowBackup` off; session in app storage; deep links only open rooms the account is paired with.

## 9. Open items for the team

- Confirm with the school: written agreement that teachers may cancel at Danger; pilot rooms; limit and monitoring hours; who is admin; teachers-only 2.4 GHz Wi-Fi.
- Create the Supabase project, Firebase project and EAS project (they need your accounts), then do §3–§5.
- Run the §6 checklist on real hardware and phones.
