// Bluetooth LE advertisement payload (manufacturer specific data).
// Holds only the room's conditions; it cannot cancel a class.
//
//  offset size  field
//  0      2     company id 0xFFFF (little endian; "no company", for testing/
//               unregistered products)
//  2      2     magic 'S','S'
//  4      1     payload version (1)
//  5      4     bluetooth id of the device (big endian, = devices.bluetooth_id)
//  9      2     heat index x10, int16 LE (kNoValue when there is no reading)
//  11     2     room limit x10, int16 LE
//  13     1     flags (see kFlag*)
//  14     4     alert number, uint32 LE (current alert, or last one; 0 none)
//  18     1     level 0..4 (silid::Level), 0xFF when there is no reading
//  total  19 bytes
#pragma once
#include <cstddef>
#include <cstdint>

namespace silid {

constexpr uint16_t kCompanyId = 0xFFFF;
constexpr uint8_t kPayloadVersion = 1;
constexpr size_t kPayloadLen = 19;
constexpr int16_t kNoValue = 0x7FFF;

constexpr uint8_t kFlagAlertOpen = 1 << 0;
constexpr uint8_t kFlagClassCancelled = 1 << 1;
constexpr uint8_t kFlagSensorError = 1 << 2;
constexpr uint8_t kFlagQuietHours = 1 << 3;  // outside monitoring hours
constexpr uint8_t kFlagWifiOk = 1 << 4;

struct BlePayload {
  uint32_t bluetoothId = 0;
  bool hasReading = false;
  double heatIndexC = 0;
  double limitC = 42.0;
  uint8_t flags = 0;
  uint32_t alertNumber = 0;
  uint8_t level = 0xFF;
};

// Writes kPayloadLen bytes into out.
void encodePayload(const BlePayload& p, uint8_t out[kPayloadLen]);
// Returns false if the bytes are not a SilidSense v1 payload.
bool decodePayload(const uint8_t* data, size_t len, BlePayload& out);

// "a1b2c3d4" -> 0xA1B2C3D4. Returns false on malformed input.
bool parseBluetoothId(const char* hex8, uint32_t& out);

}  // namespace silid
