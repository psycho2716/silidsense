#include "ble_payload.h"

#include <cmath>

namespace silid {

namespace {
int16_t toX10(double v) {
  double x = std::round(v * 10.0);
  if (x > 32766) x = 32766;
  if (x < -32767) x = -32767;
  return static_cast<int16_t>(x);
}
void putU16(uint8_t* o, uint16_t v) { o[0] = v & 0xFF; o[1] = v >> 8; }
void putU32(uint8_t* o, uint32_t v) {
  for (int i = 0; i < 4; i++) o[i] = (v >> (8 * i)) & 0xFF;
}
uint16_t getU16(const uint8_t* o) { return o[0] | (o[1] << 8); }
uint32_t getU32(const uint8_t* o) {
  return uint32_t(o[0]) | (uint32_t(o[1]) << 8) | (uint32_t(o[2]) << 16) |
         (uint32_t(o[3]) << 24);
}
}  // namespace

void encodePayload(const BlePayload& p, uint8_t out[kPayloadLen]) {
  putU16(out, kCompanyId);
  out[2] = 'S';
  out[3] = 'S';
  out[4] = kPayloadVersion;
  out[5] = (p.bluetoothId >> 24) & 0xFF;
  out[6] = (p.bluetoothId >> 16) & 0xFF;
  out[7] = (p.bluetoothId >> 8) & 0xFF;
  out[8] = p.bluetoothId & 0xFF;
  putU16(out + 9, static_cast<uint16_t>(p.hasReading ? toX10(p.heatIndexC) : kNoValue));
  putU16(out + 11, static_cast<uint16_t>(toX10(p.limitC)));
  out[13] = p.flags;
  putU32(out + 14, p.alertNumber);
  out[18] = p.hasReading ? p.level : 0xFF;
}

bool decodePayload(const uint8_t* d, size_t len, BlePayload& out) {
  if (len < kPayloadLen) return false;
  if (getU16(d) != kCompanyId || d[2] != 'S' || d[3] != 'S') return false;
  if (d[4] != kPayloadVersion) return false;
  out.bluetoothId = (uint32_t(d[5]) << 24) | (uint32_t(d[6]) << 16) |
                    (uint32_t(d[7]) << 8) | d[8];
  const int16_t hi = static_cast<int16_t>(getU16(d + 9));
  out.hasReading = hi != kNoValue;
  out.heatIndexC = out.hasReading ? hi / 10.0 : 0;
  out.limitC = static_cast<int16_t>(getU16(d + 11)) / 10.0;
  out.flags = d[13];
  out.alertNumber = getU32(d + 14);
  out.level = d[18];
  return true;
}

bool parseBluetoothId(const char* s, uint32_t& out) {
  if (!s) return false;
  uint32_t v = 0;
  int n = 0;
  for (; s[n] != '\0'; n++) {
    if (n >= 8) return false;
    char c = s[n];
    uint32_t d;
    if (c >= '0' && c <= '9') d = c - '0';
    else if (c >= 'a' && c <= 'f') d = c - 'a' + 10;
    else if (c >= 'A' && c <= 'F') d = c - 'A' + 10;
    else return false;
    v = (v << 4) | d;
  }
  if (n != 8) return false;
  out = v;
  return true;
}

}  // namespace silid
