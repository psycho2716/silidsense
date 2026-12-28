// The admin's in-app documentation (Guide tab). Plain data so it can be
// searched and tested: every SQL command here must name a function that
// exists in supabase/migrations (see __tests__/guide.test.ts).
import { LEVELS } from './heatIndex';

export type GuideBlock =
  | { kind: 'p'; text: string }
  | { kind: 'steps'; items: string[] }
  | { kind: 'bullets'; items: string[] }
  | { kind: 'table'; head: string[]; rows: string[][] }
  | { kind: 'code'; label?: string; code: string }
  | { kind: 'note'; text: string }
  | { kind: 'link'; label: string; url: string };

export interface GuideSection {
  id: string;
  title: string;
  summary: string;
  blocks: GuideBlock[];
}

export const PROJECT_REF = 'rpdogixkdurqcnuaclqb';
export const SQL_EDITOR_URL = `https://supabase.com/dashboard/project/${PROJECT_REF}/sql/new`;
export const REPO_URL = 'https://github.com/psycho2716/silidsense';
const doc = (path: string) => `${REPO_URL}/blob/main/${path}`;

const sqlEditor: GuideBlock = { kind: 'link', label: 'Open the Supabase SQL editor', url: SQL_EDITOR_URL };

export const GUIDE: GuideSection[] = [
  {
    id: 'overview',
    title: 'How SilidSense works',
    summary: 'The classroom device, the app and who gets which alert.',
    blocks: [
      { kind: 'p', text: 'Each classroom has a device (ESP32 with an SHT41 sensor and an LCD). Every 30 seconds it measures temperature and humidity, works out the heat index, shows it on the LCD and broadcasts it by Bluetooth. Over the teachers’ Wi-Fi it also sends each reading to the server, which updates this dashboard.' },
      { kind: 'bullets', items: [
        'Teachers pair with rooms once by scanning the QR sticker on the device. The paired teacher who is IN the room gets the heat alert on their phone by Bluetooth, even with the app closed and without internet.',
        'The admin (you) gets a push alert for every room, wherever you are, sees all rooms live on All rooms, approves teacher accounts, and manages the classroom devices in the Devices tab: adding rooms, installing and calibrating devices, replacing or turning them off.',
        'Students only read the LCD; they have no account.',
        'Only a paired teacher in the room can cancel their current class, and only at the Danger level (42 °C and above). The admin cannot cancel classes, acknowledge a teacher’s alert or change room settings.',
      ] },
    ],
  },
  {
    id: 'levels',
    title: 'Heat index levels',
    summary: 'The PAGASA / DepEd levels used on the LCD, in the app and for alerts.',
    blocks: [
      { kind: 'table', head: ['Heat index', 'Level', 'DepEd'], rows: LEVELS.map((l) => [l.range, l.name, l.deped]) },
      { kind: 'p', text: 'A value between two ranges, such as 41.6 °C, stays in the lower level until it reaches the next one. The heat index uses the US National Weather Service formula, which combines temperature and humidity.' },
    ],
  },
  {
    id: 'alerts',
    title: 'Alert rules',
    summary: 'When alerts open and close, reminders, quiet hours and offline rooms.',
    blocks: [
      { kind: 'table', head: ['Situation', 'What happens'], rows: [
        ['Heat index at or above the room’s limit for two readings in a row', 'One alert opens: LCD shows HEAT ALERT; the paired teacher in the room and you are notified'],
        ['A paired teacher enters a room whose alert is open', 'That teacher is notified'],
        ['Not acknowledged and still at the limit after 30 minutes', 'Reminder to the teacher in the room, then every 30 minutes'],
        ['At least 1 °C below the limit for 5 minutes', 'Alert closes; one back-to-normal notice to the teacher and you'],
        ['Teacher cancels the class (Danger level, confirmed)', 'LCD shows CLASS CANCELLED within about 30 s; you get a push'],
        ['Resume class, or monitoring hours end', 'CLASS CANCELLED clears'],
        ['Outside monitoring hours (default 6 AM to 6 PM, Mon–Fri)', 'Still recorded and shown on the LCD; nobody is notified'],
        ['No reading for 5 minutes', 'Room shows Offline'],
        ['Sensor error or a value outside 0–60 °C / 0–100 %', 'LCD shows Sensor problem; no false heat index'],
        ['Wi-Fi drops', 'LCD and Bluetooth alerts keep working; up to 1 hour of readings is sent on reconnection; you are notified then only if the alert is still open'],
      ] },
      { kind: 'note', text: 'Each room’s limit (default 42 °C) and monitoring hours are set by the teachers paired with it, on the room’s page in their app.' },
    ],
  },
  {
    id: 'admin-daily',
    title: 'Your daily tasks',
    summary: 'All rooms, push alerts, the alert log and Devices.',
    blocks: [
      { kind: 'bullets', items: [
        'All rooms: every room, hottest first, with filters by level and building. Tap a room for its history (today, 7 days, 30 days, with the limit marked) and recent alerts.',
        'Push alerts: heat alert, class cancelled and back to normal, for every room, during monitoring hours. Keep notifications allowed for SilidSense on this phone.',
        'Alert log: every alert with its highest heat index, the teacher’s response, the action noted and any cancelled class.',
        'Devices: every classroom device, online or not, with its QR sticker, signal limit and paired teachers. Check it for rooms “Offline” or “Not set up yet”.',
        'The version line on All rooms (“Version x.y.z · update …”) shows which app update this phone runs.',
      ] },
    ],
  },
  {
    id: 'accounts',
    title: 'Approving teacher accounts',
    summary: 'Requests, rejections and turning accounts off.',
    blocks: [
      { kind: 'steps', items: [
        'Teachers install the app and tap “Request an account”, then confirm the email they receive.',
        'Open Accounts → Requests and compare each name with the school’s teacher list.',
        'Approve: the teacher can pair rooms. Reject: for people who are not on the list (only pending requests can be rejected).',
        'When a teacher leaves the school, open Accounts → Approved and tap “Turn off account”. They lose access and their pairings. A turned-off account can be approved again later.',
      ] },
      { kind: 'note', text: 'Nobody can register as an admin. A second admin is made in the SQL editor (see Maintenance). An admin who also teaches uses a separate teacher account.' },
    ],
  },
  {
    id: 'add-room',
    title: 'Adding a room and its device',
    summary: 'Devices tab: register the room, get its device key and its QR sticker.',
    blocks: [
      { kind: 'steps', items: [
        'Open the Devices tab and tap “Add a room and its device”.',
        'Enter the room name as it should show on the device (up to 24 characters) and the building. Leave the signal limit at −75 until you calibrate the room. Tap “Add room”.',
        'The device key (64 characters) is shown only this once. Enter it on the device’s setup page (see Installing a classroom device). Easiest: on this phone, long-press the key, copy it, join the device’s hotspot and paste it. Or write it down in its groups of 8 and destroy the paper afterwards.',
        'The room’s QR sticker is shown below the key. Take a screenshot and print it, then stick it on the front of the device.',
        'Within about 30 seconds of setup the room shows “Online” in Devices and appears on All rooms.',
      ] },
      { kind: 'p', text: 'Tap a room in Devices any time to see its sticker again, rename it, change its signal limit, make a new key or QR code, or turn the device off.' },
      { kind: 'p', text: 'Printing many stickers at once on an A4 sheet: on a computer with the project files (the codes are on each room’s page in Devices):' },
      { kind: 'code', label: 'A4 sheet (rooms.csv lines: Room name,CODE)', code: 'node tools/sticker/make-sheet.mjs rooms.csv' },
      { kind: 'note', text: 'The QR sticker holds only the random pairing code, never the device key or the Wi-Fi password. Scanning it does nothing without an approved teacher account.' },
    ],
  },
  {
    id: 'install',
    title: 'Installing a classroom device',
    summary: 'Wiring, flashing, Wi-Fi setup and where to mount it.',
    blocks: [
      { kind: 'table', head: ['Part pin', 'ESP32 pin'], rows: [
        ['SHT41 VIN / GND', '3.3 V / GND'],
        ['SHT41 SDA / SCL', 'GPIO 21 / GPIO 22'],
        ['LCD VCC / GND', '3.3 V or 5 V (as marked) / GND'],
        ['LCD SCK / MOSI (SDI)', 'GPIO 18 / GPIO 23'],
        ['LCD CS / DC / RESET', 'GPIO 5 / GPIO 16 / GPIO 17'],
        ['LCD LED', '3.3 V'],
      ] },
      { kind: 'steps', items: [
        'Flash the firmware from a laptop: in the firmware folder run “pio run -e esp32dev -t upload”.',
        'Power the device. On first start (or while holding BOOT as it powers up) the LCD shows Setup mode, a hotspot name and a one-time password.',
        'Join that hotspot from a phone and open 192.168.4.1. Choose the teachers’ 2.4 GHz Wi-Fi and enter its password, then paste the 64-character device key. Save.',
        'Within about 30 seconds the LCD shows the room name, the heat index and “Wi-Fi OK”, and the room appears on All rooms.',
        'Mount it about 1.5 m high beside the board, away from sun, windows, doors, fans and air-conditioner airflow, with the sensor outside and below the box. Stick the QR sticker on the front.',
      ] },
      { kind: 'note', text: 'The setup page closes by itself after 5 minutes and never opens because of a Wi-Fi drop, so students cannot reach it.' },
      { kind: 'link', label: 'Full installation guide', url: doc('docs/installation-guide.md') },
    ],
  },
  {
    id: 'range',
    title: 'Room range calibration',
    summary: 'Set the Bluetooth signal limit so phones pick the right room.',
    blocks: [
      { kind: 'p', text: 'Bluetooth passes through walls, so each room has a signal limit: the weakest signal (dBm) that still counts as “in this room”. The default is −75 dBm.' },
      { kind: 'steps', items: [
        'With a paired test phone (or a BLE scanner app), note the signal strength at the farthest corner, the doorway inside, the hallway, and the next room.',
        'Choose a limit between the weakest in-room reading and the strongest outside reading.',
        'Save it: Devices → the room → Signal limit → Save. Then walk in and out: “You are here” should appear within about 1 minute and go within about 2 minutes after leaving.',
      ] },
      { kind: 'link', label: 'Calibration procedure and results table', url: doc('docs/room-range-calibration.md') },
    ],
  },
  {
    id: 'teachers',
    title: 'Helping teachers set up',
    summary: 'Install, permissions, battery settings and pairing.',
    blocks: [
      { kind: 'steps', items: [
        'Install the APK from the install link or file (allow “Install unknown apps” for the browser when Android asks). Android 8 or newer; iPhones are not supported.',
        'Request an account, confirm the email, wait for your approval.',
        'Phone setup tab: allow Nearby devices, Location (Allow all the time on Android 10 and 11) and Notifications.',
        'Set SilidSense’s battery use to Unrestricted. If alerts still do not arrive, turn on “Keep a Watching rooms notification”. Use “Send test alert” to check.',
        'Add room tab: scan each room’s QR sticker once.',
      ] },
      { kind: 'link', label: 'Teacher guide (with battery settings per phone brand)', url: doc('docs/teacher-setup-guide.md') },
    ],
  },
  {
    id: 'maintenance',
    title: 'Maintenance',
    summary: 'Broken or lost devices, leaked QR codes, a second admin, old data.',
    blocks: [
      { kind: 'table', head: ['Problem', 'In Devices → the room'], rows: [
        ['Board replaced, or the key was lost', '“Make a new device key”, then enter it on the device. The sticker and teachers’ pairings stay; a turned-off device is turned back on.'],
        ['Device lost or stolen', '“Turn the device off”: its readings and new pairings are refused. “Turn the device on” when it is back.'],
        ['QR sticker leaked or damaged', '“Make a new QR code”, print the new sticker. Teachers already paired keep the room.'],
        ['Room renamed or moved', 'Change the name or building and tap Save. The device shows the new name within a minute.'],
      ] },
      { kind: 'p', text: 'Two rare tasks stay in the Supabase SQL editor (you need your own login to the SilidSense Supabase project; ask whoever set it up to invite you):' },
      sqlEditor,
      { kind: 'code', label: 'Make an existing account an admin (after they register and confirm)', code: "select app_private.promote_to_admin('name@school.edu.ph');" },
      { kind: 'code', label: 'Delete readings older than a year (alerts and accounts are kept)', code: 'select app_private.purge_old_readings(365);' },
      { kind: 'note', text: 'The free Supabase plan pauses a project after a week without activity. If the devices have been off (holidays), open the Supabase dashboard and restore the project before classes resume.' },
    ],
  },
  {
    id: 'troubleshooting',
    title: 'Troubleshooting',
    summary: 'What the LCD and the dashboard are telling you.',
    blocks: [
      { kind: 'table', head: ['You see', 'Do this'], rows: [
        ['Room shows Offline', 'No reading for 5 minutes: check the device’s power and the Wi-Fi in that room. The LCD and Bluetooth alerts still work meanwhile.'],
        ['LCD: No Wi-Fi', 'The network is out of range, 5 GHz only, or behind a login page. The device needs a password-protected 2.4 GHz network.'],
        ['LCD: Key error', 'The device key was mistyped or the device is disabled. Hold BOOT while powering up and enter the key again, or make a new one (Devices → the room → Make a new device key).'],
        ['LCD or dashboard: Sensor problem', 'Check the SHT41 wiring (SDA 21, SCL 22, 3.3 V). Readings pause until it reads correctly.'],
        ['A teacher gets no alerts', 'Check their Phone setup status, Bluetooth on, battery set to Unrestricted, the room paired, and that it is within monitoring hours. Try “Send test alert”.'],
        ['You get no push alerts', 'Allow notifications for SilidSense, open All rooms once (it registers this phone), and remember there are none outside monitoring hours.'],
        ['The wrong room is detected', 'Recalibrate the room range (Room range calibration).'],
        ['A phone runs old code', 'Compare the version line on All rooms or Phone setup. Close the app fully and open it again to apply an update.'],
      ] },
    ],
  },
  {
    id: 'pilot',
    title: 'Pilot testing and evaluation',
    summary: 'The checklist, data sheets and survey for the study.',
    blocks: [
      { kind: 'p', text: 'The test checklist lists every phase check and the 13 evaluation targets (sensor accuracy, LCD readability, pairing, room detection, alert speed, reliability, usability and more), with blank results tables. Each test has a CSV data sheet; the heat index sheet already lists the 20 temperature/humidity pairs with their NWS values.' },
      { kind: 'note', text: 'Test alerts by lowering a room’s limit or gently warming the sensor, never by heating an occupied room.' },
      { kind: 'link', label: 'Test checklist', url: doc('docs/pilot/test-checklist.md') },
      { kind: 'link', label: 'Evaluation survey', url: doc('docs/pilot/evaluation-template.md') },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy and security',
    summary: 'Data Privacy Act (RA 10173) and how the system protects data.',
    blocks: [
      { kind: 'bullets', items: [
        'No student data is collected. Teachers’ names, emails and responses are personal information: use them only to run this system.',
        'The LCD never shows staff names. Teachers see only their own account; you see names in Accounts and the Alert log.',
        'The teacher’s phone works out the current room by itself and never uploads where the teacher is.',
        'Each device has its own key, stored only as a hash. Only approved accounts can see any data, and teachers only their paired rooms.',
        'Share the teachers’ Wi-Fi password with teachers only, and change it if students learn it. Each device then needs the new password through its setup page.',
      ] },
    ],
  },
  {
    id: 'more',
    title: 'Full documentation',
    summary: 'Deployment guide, admin and teacher guides, and the source code.',
    blocks: [
      { kind: 'link', label: 'README: deployment guide', url: doc('README.md') },
      { kind: 'link', label: 'Admin guide', url: doc('docs/admin-guide.md') },
      { kind: 'link', label: 'Changelog (app versions)', url: doc('CHANGELOG.md') },
      { kind: 'link', label: 'Project on GitHub', url: REPO_URL },
    ],
  },
];

/** All searchable text of a section. */
export function sectionText(s: GuideSection): string {
  const parts: string[] = [s.title, s.summary];
  for (const b of s.blocks) {
    if (b.kind === 'p' || b.kind === 'note') parts.push(b.text);
    else if (b.kind === 'steps' || b.kind === 'bullets') parts.push(...b.items);
    else if (b.kind === 'table') parts.push(...b.head, ...b.rows.flat());
    else if (b.kind === 'code') parts.push(b.label ?? '', b.code);
    else if (b.kind === 'link') parts.push(b.label);
  }
  return parts.join('\n');
}

/** Sections containing every word of the query (case-insensitive). Empty query: all. */
export function searchGuide(query: string, sections: GuideSection[] = GUIDE): GuideSection[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return sections;
  return sections.filter((s) => {
    const text = sectionText(s).toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
