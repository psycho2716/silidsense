# Classroom device: assembly and installation guide

One device per room. Allow about 45 minutes per room the first time.

## Parts per room

| Part | Qty | Notes |
| --- | --- | --- |
| ESP32 DevKit, 30-pin | 1 | Any ESP32-WROOM-32 DevKit with USB |
| SHT41 temperature/humidity module (I2C) | 1 | 3.3 V module |
| 2.8" TFT LCD, ILI9341, SPI, 320×240 | 1 | Check whether VCC is marked 3.3 V or 5 V |
| 5 V 2 A USB adapter and cable | 1 | Cable must fit the board (micro-USB or USB-C) |
| Jumper wires, ~20 cm | 1 pack | |
| Half-size breadboard | 1 | Prototyping only |
| Ventilated project box with screen cut-out, wall mount | 1 | |
| Laminated QR sticker | 1 | `tools/sticker` |
| Spare ESP32 + sensor + LCD | 1 set for the project | |

## Wiring

| From | To ESP32 |
| --- | --- |
| SHT41 VIN | 3.3 V |
| SHT41 GND | GND |
| SHT41 SDA | GPIO 21 |
| SHT41 SCL | GPIO 22 |
| LCD VCC | 3.3 V or 5 V, **as marked on the module** |
| LCD GND | GND |
| LCD SCK | GPIO 18 |
| LCD MOSI (SDI) | GPIO 23 |
| LCD CS | GPIO 5 |
| LCD DC | GPIO 16 |
| LCD RESET | GPIO 17 |
| LCD LED | 3.3 V |

The LCD's MISO (SDO) and touch pins stay unconnected.

**Bench check before boxing:** power the board from USB. Within a few seconds the LCD shows **Setup mode** (first start). If the screen stays white, re-check SCK/MOSI/CS/DC/RESET. If it later shows **Sensor problem**, re-check SDA/SCL and the 3.3 V supply to the SHT41.

## Flashing the firmware

1. Install PlatformIO (`pip install platformio`) on a laptop.
2. In `firmware/platformio.ini`, set `SILID_DEFAULT_API_URL` to `https://<project-ref>.supabase.co/functions/v1/readings`.
3. Connect the ESP32 by USB and run `pio run -e esp32dev -t upload` from the `firmware/` folder.
4. Optional: `pio device monitor` shows the serial log.

## Registering the room (admin)

In the app: **Devices → Add a room and its device**. Enter the room name (as it should show on the LCD, up to 24 characters) and the building, and leave the signal limit at −75 until the room is calibrated.

The app then shows:

- the **device key** (64 characters), **only this once**. Enter it on the device's setup page (next section). Easiest: on the same phone, long-press the key and copy it, then join the device's hotspot and paste it. Or write it down in its groups of 8 on a **paper slip that you destroy after setup**. If it is lost, tap the room in Devices → *Make a new device key*.
- the room's **QR sticker**. Take a screenshot and print it. To print many on one A4 sheet from a computer: `node tools/sticker/make-sheet.mjs rooms.csv` (lines `Room name,CODE`; each room's code is under its sticker in Devices).

The device learns its Bluetooth id and room name from the server; you don't enter them.

## Connecting the device to the teachers' Wi-Fi

1. Power the device. On first start, or while **holding the BOOT button as it powers up**, the LCD shows **Setup mode**, the hotspot name `SilidSense-XXXX` and a one-time **password**.
2. On a phone, join that hotspot with the password and open `http://192.168.4.1`.
3. Choose **Configure WiFi**, pick the teachers' **2.4 GHz** network and enter its password.
4. In **Device key**, paste the 64-character key. Leave **Readings URL** as it is unless told otherwise.
5. Save. The page closes; within about 30 seconds the LCD shows the room name, the heat index and **Wi-Fi OK**.
6. Destroy the paper slip with the key, if you wrote one. The room shows **Online** in Devices.

The setup page closes by itself after 5 minutes. It never opens because of a Wi-Fi drop, so students cannot reach it.

If the bottom line shows **Key error**, the key was mistyped. Hold BOOT while powering up and enter it again. **No Wi-Fi** means the network is out of range, on 5 GHz, or behind a login page.

## Mounting

- About **1.5 m** high beside the board, where the whole class can see the LCD.
- Away from direct sun, windows, doors, fans and air-conditioner airflow.
- The **sensor sits outside and below the box**, so heat from the ESP32 and LCD does not raise the reading.
- QR sticker on the front of the box, with the room name visible.
- Then calibrate the room's Bluetooth range: see `room-range-calibration.md`.

## Replacing a broken board

1. Devices → the room → **Make a new device key**. The old key stops working.
2. Flash the new board and enter the new key on its setup page.
3. The sticker and all teachers' pairings stay valid.

## Lost or stolen device

Devices → the room → **Turn the device off** makes the server refuse its readings immediately. **Turn the device on** when it is found, or make a new key (which also turns it on).
