# Classroom device: assembly and installation guide

One device per room. Allow about 45 minutes per room the first time.

## Parts per room

| Part | Qty | Notes |
| --- | --- | --- |
| ESP32 DevKit, 30-pin | 1 | Any ESP32-WROOM-32 DevKit with USB |
| SHT41 temperature/humidity module (I2C) | 1 | 3.3 V module |
| 2.8" TFT **touchscreen**, ILI9341 + XPT2046 touch, SPI, 320×240 | 1 | Check whether VCC is marked 3.3 V or 5 V |
| 5 V 2 A USB adapter and cable | 1 | Cable must fit the board (micro-USB or USB-C) |
| Jumper wires, ~20 cm | 1 pack | |
| Half-size breadboard | 1 | Prototyping only |
| Ventilated project box with screen cut-out, wall mount | 1 | |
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
| Touch T_CLK | GPIO 18 (shared with LCD SCK) |
| Touch T_DIN | GPIO 23 (shared with LCD MOSI) |
| Touch T_DO | GPIO 19 |
| Touch T_CS | GPIO 4 |

The LCD's own MISO (SDO) and T_IRQ stay unconnected.

**Bench check before boxing:** power the board from USB. Within a few seconds the LCD shows **Set up** and a code (first start). If the screen stays white, re-check SCK/MOSI/CS/DC/RESET. If it later shows **Sensor problem**, re-check SDA/SCL and the 3.3 V supply to the SHT41.

## Flashing the firmware

Ready-made images and the full step-by-step guide are in
[`firmware/release/2.0.0/`](../firmware/release/2.0.0/README.md). To build from source instead:

1. Install PlatformIO (`pip install platformio`) on a laptop.
2. In `firmware/platformio.ini`, set `SILID_DEFAULT_API_URL` to `https://<project-ref>.supabase.co/functions/v1/readings`.
3. Connect the ESP32 by USB and run `pio run -e esp32dev -t upload` from the `firmware/` folder.
4. Optional: `pio device monitor` shows the serial log.

## Adding the device (admin)

1. Power the device. A new device shows **Set up** and a QR code.
2. In the app tap **+ Add device**, scan the code, choose a **2.4 GHz** Wi-Fi with internet, type its password, then the room name.
3. The screen restarts and shows the room, the heat index and **Wi-Fi OK**.
4. Touch the screen: the pairing QR code appears. Touch again to go back.

To set a device up again, tap **Reset device** on its page in the app. If it cannot connect, plug it in and press the **BOOT** button while the screen says **Starting** (keep the button inside the box, out of students’ reach).

## Mounting

- About **1.5 m** high, where the class can read the screen and a teacher can touch it.
- Away from direct sun, windows, doors, fans and air-conditioner airflow.
- The **sensor sits outside and below the box**, so heat from the ESP32 and LCD does not raise the reading.
- Then check the room’s Bluetooth range: see `room-range-calibration.md`.

## Replacing a broken board

1. Flash the new board and plug it in. It shows its setup code.
2. In the app open the room → **Manage device** → **Reset device**, then **Set up again** and scan the code.

The room, its history and teachers’ pairings stay.

## Lost or stolen device

Open the room → **Manage device** → **Turn off**. Its readings are ignored until you turn it on.
