# SilidSense: admin guide

The admin approves teacher accounts, receives the alerts of every room, watches all rooms on a live dashboard, and **manages the classroom devices**: registering rooms and their devices, installing and calibrating them, and replacing or disabling them. The admin **cannot** cancel classes, acknowledge a teacher's alert or change room settings. An admin who also teaches uses a separate teacher account.

The same guide, with the SQL commands for rooms and devices, is in the app's **Guide** tab.

## Getting started

1. Install the app (see the teacher guide, step 1) and request an account like a teacher.
2. The project team turns it into the admin account (`app_private.promote_to_admin`).
3. Sign in and **allow notifications**: the dashboard registers this phone for push alerts. Alerts come over the internet, so you do not need to be on campus.

## Managing the devices

Device work is done in the Supabase SQL editor of the SilidSense project; you need your own Supabase login (ask whoever set up the project to invite you).

- Register a room and its device, then print its QR sticker: see `installation-guide.md`.
- Set each room's Bluetooth range: see `room-range-calibration.md`.
- Replace a broken board, disable a lost device, or replace a leaked QR code: see the app's Guide tab → Maintenance.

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
