# SilidSense classroom device: firmware 2.0.0 guide

From a bare ESP32 to a working classroom screen. Built from commit `9efd515` for the SilidSense Supabase
project set in `firmware/platformio.ini`.

## 1. Files in this folder

| File | Flash at | Use it for |
| --- | --- | --- |
| `silidsense-firmware-2.0.0-full-at-0x0.bin` | `0x0` | **Normally this one.** A new board, or a board with older firmware. Erases saved Wi-Fi and setup. |
| `silidsense-firmware-2.0.0-update-at-0x10000.bin` | `0x10000` | Only a board **already set up on 2.0.0** that needs the program written again. Keeps its setup. |
| `SHA256SUMS` | | Checks that a download is not damaged: `sha256sum -c SHA256SUMS` |

The full file already contains the bootloader and partition table. Flash only one of the two.

## 2. What you need

| Part | Qty | Notes |
| --- | --- | --- |
| ESP32 DevKit (ESP32-WROOM-32, 4 MB), 30-pin | 1 | Other ESP32 types (S2, S3, C3) will not run this firmware |
| SHT41 temperature and humidity module (I2C) | 1 | 3.3 V |
| 2.8" TFT touchscreen, ILI9341 + XPT2046, SPI, 320×240 | 1 | Check whether VCC is marked 3.3 V or 5 V |
| 5 V 2 A USB adapter and data cable | 1 | A charge-only cable cannot flash |
| Jumper wires, project box, wall mount | 1 set | |

## 3. Wiring

Unplug the board while wiring.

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
| Touch T_CLK | GPIO 18 (shared with LCD SCK) |
| Touch T_DIN | GPIO 23 (shared with LCD MOSI) |
| Touch T_DO | GPIO 19 |
| Touch T_CS | GPIO 4 |

Leave the LCD's own MISO (SDO) and the T_IRQ pin unconnected.

## 4. Flash the firmware

Plug the ESP32 into a computer. If no serial port appears, try another cable, then install the driver for
the board's USB chip (usually CP210x or CH340).

### Option A: in the browser (nothing to install)

1. Open <https://espressif.github.io/esptool-js/> in Chrome or Edge.
2. Click **Connect** and pick the board's port.
3. Enter the flash address from section 1 (`0x0` for the full file), choose the file, click **Program**.
4. When it finishes, press **EN** on the board.

### Option B: in a terminal

Run these from this folder (needs Python):

```bash
pip install esptool
```

```bash
python -m esptool --chip esp32 write_flash 0x0 silidsense-firmware-2.0.0-full-at-0x0.bin
```

To keep the setup of a board already on 2.0.0, use this instead:

```bash
python -m esptool --chip esp32 write_flash 0x10000 silidsense-firmware-2.0.0-update-at-0x10000.bin
```

If it stays on `Connecting...`, hold **BOOT** until writing starts. If several boards are plugged in, add
`--port` with the right one (for example `--port COM5` or `--port /dev/ttyUSB0`).

## 5. Bench check before boxing

1. Power the board. A new board shows **Set up**, a QR code and a name like `SilidSense-1A2B`.
2. White screen: check SCK, MOSI, CS, DC and RESET.
3. After setup, **Sensor problem** means: check SDA, SCL and the SHT41's 3.3 V.
4. Touch the screen. If nothing happens, check T_CLK, T_DIN, T_DO and T_CS.

## 6. Add the device (admin, in the app)

You need the admin account, the app with Bluetooth and camera allowed, and a **2.4 GHz** Wi-Fi with
internet. Networks that ask for a username or a web sign-in page do not work.

1. Power the device and stand next to it.
2. In the app tap **+ Add device** and scan the code on the device's screen.
3. Choose the Wi-Fi and type its password.
4. Type the room name and building, then tap **Finish setup**.
5. The device restarts and shows the room, the heat index and **Wi-Fi OK**.

For a room that already exists (replaced or re-flashed board): open the room → **Manage device** →
**Reset device**, then **Set up again** and scan. The history and teachers' pairings stay.

## 7. Using the classroom screen

- **Students** read the heat index, the level and what to do.
- **Teachers** touch the screen, then scan the QR code with the SilidSense app. Touch again to go back
  (it also goes back by itself after a minute).
- Staff names are never shown.

| Heat index | Screen says | Colour | Tip on screen |
| --- | --- | --- | --- |
| below 27 °C | NORMAL | green | Stay hydrated |
| 27 to 32 °C | CAUTION | yellow | Drink water often |
| 33 to 41 °C | EXTREME CAUTION | orange | Drink water often |
| 42 to 51 °C | DANGER | red | Water break, cool down |
| 52 °C and up | EXTREME DANGER | dark red | Stop activity, cool down |

**HEAT ALERT** replaces the level after two readings in a row (about a minute) at or above the room's
limit, 42 °C unless the admin changes it. It ends after 5 minutes at least 1 °C below the limit. The
device reads every 30 seconds.

| Screen shows | Meaning | What to do |
| --- | --- | --- |
| Starting... | Waiting for the first reading | Wait |
| No Wi-Fi | Still measuring; readings from the last hour are sent when Wi-Fi returns | Check the school Wi-Fi |
| Sensor problem / CHECK SENSOR | The sensor cannot be read | Check the sensor wires |
| Set up again (top right) | The server refuses this device's key, or it was turned off | Check the device in the app |
| Not ready to pair yet | It has not received its pairing code | Connect it to Wi-Fi |
| CLASS CANCELLED | A class was cancelled for heat | Follow the school's instruction |

## 8. Reset a device

Only the admin can reset a device; nothing on the touchscreen can.

- **Online:** app → room → **Manage device** → **Reset device**. It restarts within a minute and shows
  the setup code.
- **Cannot connect** (for example the Wi-Fi password changed): unplug and plug in, then press the
  **BOOT** button while the screen says **Starting**. Do not hold it while plugging in: that starts
  flashing mode. Keep the button inside the box, out of students' reach.
- **Lost or stolen:** app → **Manage device** → **Turn off**.

To erase a board completely (then flash the full file again):

```bash
python -m esptool --chip esp32 erase_flash
```

## 9. Mounting

- About 1.5 m high, readable by the class and reachable by a teacher.
- Away from direct sun, windows, doors, fans and air-conditioner airflow.
- Put the **sensor outside and below the box**, so the board's own heat does not raise the reading.
- Then check the Bluetooth range: [room range calibration](../../../docs/room-range-calibration.md).

## 10. Rebuild the firmware yourself

Needed only after a code change or for another Supabase project (change `SILID_DEFAULT_API_URL` in
`firmware/platformio.ini` first).

```bash
pip install platformio
```

```bash
cd firmware && pio run -e esp32dev -t upload
```
