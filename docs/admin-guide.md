# SilidSense: admin guide

The admin approves teacher accounts, receives the alerts of every room, watches all rooms on a live dashboard, and **manages the classroom devices**: registering rooms and their devices, installing and calibrating them, and replacing or disabling them. The admin **cannot** cancel classes, acknowledge a teacher's alert or change room settings. An admin who also teaches uses a separate teacher account.

The same guide is in the app's **Guide** tab. Devices are managed in the app's **Devices** tab.

## Getting started

1. Install the app (see the teacher guide, step 1) and request an account like a teacher.
2. The project team turns it into the admin account (`app_private.promote_to_admin`).
3. Sign in and **allow notifications**: the dashboard registers this phone for push alerts. Alerts come over the internet, so you do not need to be on campus.

## Managing the devices

All device work is in the app's **Devices** tab. It lists every room with its device status (Online, Offline, Not set up yet, Sensor problem, Turned off), signal limit and number of paired teachers.

- **Add a room and its device**: enter the room name (as shown on the LCD, up to 24 characters) and building. The app shows the 64-character **device key once** (enter it on the device: see `installation-guide.md`) and the room's **QR sticker** (screenshot and print it).
- **Tap a room** to see its sticker again, rename it, change its building or **signal limit** (see `room-range-calibration.md`), or fix a problem:
  - *Make a new device key*: board replaced or key lost. The sticker and pairings stay; a turned-off device is turned back on.
  - *Make a new QR code*: sticker leaked or damaged. Teachers already paired keep the room.
  - *Turn the device off / on*: device lost or stolen. Its readings and new pairings are refused while it is off.

Only an approved admin can do these; the database checks it on every call. Two rare tasks stay in the Supabase SQL editor: making another admin and deleting old readings (Guide → Maintenance).

## Approving accounts

Open **Accounts → Requests**. Compare each name with the school's teacher list:

- **Approve**: the teacher can pair rooms.
- **Reject**: for people who are not on the list.
- **Turn off** (under *Approved*): for teachers who have left. They lose access and their pairings.

## Dashboard

**All rooms** shows every installed sensor, hottest first, with filters by level and building. A room is **Offline** after 5 minutes without a reading: check its power and Wi-Fi. Tap a room for its history (today, 7 days or 30 days, with the limit marked) and its recent alerts.

## Alerts you receive

- **Heat alert**: a room reached its limit (once per hot spell, during monitoring hours).
- **Class cancelled**: a teacher cancelled the class in a room.
- **Back to normal**: the room cooled down.

**Alert log** lists every alert with its highest heat index, the teacher's response and any cancelled class.

## Privacy (RA 10173)

Teachers' names, emails and responses are personal information. Use them only to run this system. The classroom screen never shows names.
