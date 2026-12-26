# SilidSense: teacher guide

SilidSense alerts you when the classroom you are in gets too hot, and lets you cancel your current class at the Danger level. Students see the same conditions on the screen in the room.

**You need:** an Android phone (Android 8 or newer) with Bluetooth. iPhones are not supported; on an iPhone, rely on the classroom screen.

## 1. Install the app

1. Open the install link or scan the install QR code from the project team.
2. Android may warn about installing from outside Google Play. Allow it for your browser: **Settings → Apps → (your browser) → Install unknown apps → Allow**.
3. Open the downloaded file and tap **Install**.

## 2. Request your account

1. Open SilidSense and tap **New teacher? Request an account**.
2. Enter your full name and employee number as they appear on the school's list, your email, and a password (at least 8 characters, with upper and lower case letters and a number).
3. If you receive an email, open its link to confirm your address.
4. Wait for the admin to approve you. Tap **Check again** to see the result.

## 3. Set up your phone (once)

Open the **Phone setup** tab and tap **Allow Bluetooth, location and notifications**. Allow:

- **Nearby devices** (Android 12 and newer)
- **Location**: choose *Precise*. On Android 10 and 11, choose **Allow all the time**; it is needed to detect rooms while the app is closed.
- **Notifications**

Your phone works out which room you are in by itself. It **never uploads your location**.

### Battery settings (important)

Some phones stop apps in the background to save battery, and then alerts stop arriving. In **Phone setup**, tap **Open app settings**, then:

| Brand | Setting |
| --- | --- |
| Samsung | Battery → **Unrestricted**. Also remove SilidSense from *Sleeping apps*. |
| Xiaomi / Redmi / POCO | Battery saver → **No restrictions**; turn on **Autostart**. |
| OPPO / realme | Battery → **Allow background activity**; allow **Auto launch**. |
| vivo | Battery → **Allow high background power consumption**; allow **Autostart**. |
| Huawei / Honor | Battery → App launch → SilidSense → **Manage manually**, all on. |
| Others | Battery → **Unrestricted** / *Don't optimise*. |

If alerts still do not arrive, turn on **Keep a "Watching rooms" notification** in Phone setup. Then tap **Send test alert** to check that alerts reach your phone.

## 4. Pair your rooms (once per room)

1. Open the **Add room** tab and point the camera at the QR sticker on the sensor box.
2. Check the room name and tap **Pair with …**.
3. Repeat for every room you teach in. You can pair as many rooms as you need, and pairings stay after restarting or changing phones.

To stop getting a room's alerts, open the room and tap **Unpair**.

## 5. When a room gets too hot

- If the room you are in reaches its limit, your phone shows **"Room 204: heat alert"**, even with the app closed and without internet. Teachers paired with other rooms are not disturbed.
- Tap the alert. Tap **Acknowledge** (optionally note what you did, e.g. "opened windows, water break"). This stops the 30-minute reminders on your phone.
- At **Danger (42 °C and above)**, **Cancel class** appears for the room you are in. The confirmation names the room; check that it is your current class. The classroom screen shows **CLASS CANCELLED** within about 30 seconds and the admin is told.
- **Resume class** undoes it. It also clears by itself when monitoring hours end.
- Without internet, the alert still arrives, but Cancel class says it could not be sent. Dismiss the class in person and record it in the app later.
- When the room has cooled for 5 minutes, you get one **back to normal** notice.

## Room settings

On a paired room's page you can change its **heat index limit** (starting value 42 °C, where Danger/Hinto begins) and its **monitoring hours** (6 AM to 6 PM, Monday to Friday). The settings are shared by every teacher paired with that room. Outside monitoring hours the room is still recorded, but nobody is notified.

## Heat index levels

| Heat index | Level | DepEd | Colour |
| --- | --- | --- | --- |
| below 27 °C | Normal | Hayo | green |
| 27–32 °C | Caution | Hinay | yellow |
| 33–41 °C | Extreme caution | Hinga | orange |
| 42–51 °C | Danger | Hinto | red |
| 52 °C and above | Extreme danger | Hinto | dark red |
