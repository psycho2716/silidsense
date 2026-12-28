# Room range calibration (Bluetooth signal limit)

Bluetooth passes through walls. Each room therefore has a **signal limit**: the weakest signal (in dBm) that still counts as "in this room". The default is −75 dBm. Calibrate every pilot room once, after mounting.

## What you need

- An Android phone with SilidSense installed and paired with the room (a teacher test account).
- The room list in the app shows the current room ("You are here") once the phone has passed the limit for 30 seconds.
- Optionally, any free BLE scanner app (for example nRF Connect) to read the raw signal strength (RSSI) of the device named **SilidSense**.

## Procedure

1. Stand at **five points** and note the strongest typical RSSI over about 20 seconds at each:
   - A. the farthest corner inside the room
   - B. the doorway, inside
   - C. the hallway just outside the door
   - D. the next room, on the near side of the shared wall
   - E. the next room, middle
2. The limit must sit **between A/B and C/D**: A and B must be stronger (closer to 0) than the limit, C, D and E weaker. Pick a value about halfway between the weakest in-room reading and the strongest outside reading.
3. Save it (admin, Supabase SQL editor):
   ```sql
   update devices set signal_limit = -78
   where room_id = (select id from rooms where name = 'Room 204');
   ```
   The app picks the new value up the next time it loads the room list.
4. Check it: walk from the hallway into the room. "You are here" should appear within about 1 minute. Walk out to the next room, and it should disappear within about 2 minutes, or switch to that room if it is also paired.
5. For rooms side by side, repeat step 4 in both directions with the phone in a pocket and in a bag.

If the in-room and outside readings overlap, try moving the device away from the shared wall, or accept that the doorway area may count as the room. The app always shows the current room, so the teacher can see which room it picked.

## Results

| Room | A corner | B doorway in | C hallway | D next room (wall) | E next room (middle) | Limit set | Walk-in OK | Walk-out OK | Calibrated by / date |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| | | | | | | | | | |
| | | | | | | | | | |
| | | | | | | | | | |
