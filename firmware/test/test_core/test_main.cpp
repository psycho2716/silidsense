// Host-side unit tests for the SilidSense device logic:  pio test -e native
#include <unity.h>

#include <cmath>
#include <cstring>

#include "alert_engine.h"
#include "ble_payload.h"
#include "display_model.h"
#include "heat_index.h"
#include "reading_buffer.h"
#include "schedule.h"
#include "setup_protocol.h"
#include "validation.h"

using namespace silid;

void setUp() {}
void tearDown() {}

// ---------------------------------------------------------------- heat index
// 20 temperature / humidity pairs worked with the NWS equation in Fahrenheit
// by tools/nws_reference.py (an independent implementation). Target: 0.1 C.
struct HiCase { float t, rh; double expected; };
static const HiCase kHiCases[] = {
  {20.0f, 50.0f, 19.3611}, {25.0f, 40.0f, 24.6000}, {26.0f, 80.0f, 26.7444},
  {27.0f, 60.0f, 28.0812}, {28.0f, 65.0f, 30.0311}, {29.0f, 90.0f, 37.2312},
  {30.0f, 50.0f, 31.0491}, {30.0f, 75.0f, 36.2996}, {31.0f, 88.0f, 43.8757},
  {32.0f, 60.0f, 37.0743}, {32.0f, 70.0f, 40.4093}, {32.0f, 80.0f, 44.3686},
  {33.0f, 69.0f, 43.0421}, {34.0f, 55.0f, 40.1822}, {35.0f, 10.0f, 31.9164},
  {35.0f, 50.0f, 40.6754}, {36.0f, 40.0f, 39.1444}, {38.0f, 30.0f, 39.4450},
  {40.0f, 8.0f, 36.2024},  {41.0f, 45.0f, 54.3274},
};

void test_heat_index_matches_nws_for_20_pairs() {
  for (const auto& c : kHiCases) {
    TEST_ASSERT_DOUBLE_WITHIN(0.1, c.expected, heatIndexC(c.t, c.rh));
    TEST_ASSERT_DOUBLE_WITHIN(0.1, c.expected, roundedHeatIndexC(c.t, c.rh));
  }
}

void test_heat_index_plan_example_32C_70pct_is_40_4() {
  TEST_ASSERT_DOUBLE_WITHIN(1e-9, 40.4, roundedHeatIndexC(32.0, 70.0));
}

void test_heat_index_plan_examples_60_and_80pct() {
  // "32 C feels like about 37 C at 60% humidity, but about 44 C at 80%."
  TEST_ASSERT_DOUBLE_WITHIN(0.5, 37.0, heatIndexC(32, 60));
  TEST_ASSERT_DOUBLE_WITHIN(0.5, 44.0, heatIndexC(32, 80));
}

void test_heat_index_against_published_nws_table() {
  // NWS heat index chart values (deg F, integer).
  struct { double tf, rh, hif; } table[] = {
      {90, 70, 106}, {100, 40, 109}, {86, 90, 105}, {94, 50, 103}, {80, 40, 80}};
  for (auto& r : table) {
    double hc = heatIndexC((r.tf - 32) * 5 / 9, r.rh);
    double hf = hc * 9 / 5 + 32;
    TEST_ASSERT_DOUBLE_WITHIN(1.0, r.hif, hf);
  }
}

void test_heat_index_adjustments_applied() {
  // Low humidity adjustment lowers the value; high humidity raises it.
  // 35 C / 10 % without the adjustment would be ~32.5 C.
  TEST_ASSERT_TRUE(heatIndexC(35, 10) < 32.2);
  // 29 C (84.2 F) / 90 % gets the +adjustment.
  TEST_ASSERT_DOUBLE_WITHIN(0.1, 37.2312, heatIndexC(29, 90));
}

// --------------------------------------------------------------------- levels
void test_levels_boundaries() {
  TEST_ASSERT_EQUAL(Level::Normal, levelFor(26.9));
  TEST_ASSERT_EQUAL(Level::Caution, levelFor(27.0));
  TEST_ASSERT_EQUAL(Level::Caution, levelFor(32.9));  // between 32 and 33
  TEST_ASSERT_EQUAL(Level::ExtremeCaution, levelFor(33.0));
  TEST_ASSERT_EQUAL(Level::ExtremeCaution, levelFor(41.6));  // plan example
  TEST_ASSERT_EQUAL(Level::ExtremeCaution, levelFor(41.9));
  TEST_ASSERT_EQUAL(Level::Danger, levelFor(42.0));
  TEST_ASSERT_EQUAL(Level::Danger, levelFor(51.9));
  TEST_ASSERT_EQUAL(Level::ExtremeDanger, levelFor(52.0));
}

void test_level_names_and_colors() {
  TEST_ASSERT_EQUAL_STRING("EXTREME CAUTION", levelName(Level::ExtremeCaution));
  TEST_ASSERT_EQUAL_STRING("Hinto", depedName(Level::ExtremeDanger));
  TEST_ASSERT_EQUAL_STRING("Hayo", depedName(Level::Normal));
  TEST_ASSERT_EQUAL_HEX16(0xFD20, levelColor565(Level::ExtremeCaution));
  TEST_ASSERT_EQUAL_HEX16(0xF800, levelColor565(Level::Danger));
}

void test_rounding_decides_level() {
  // 41.96 is shown as 42.0, so it must be Danger, not Extreme caution.
  TEST_ASSERT_EQUAL(Level::Danger, levelFor(round1(41.96)));
}

// ----------------------------------------------------------------- validation
void test_validation_ranges() {
  TEST_ASSERT_TRUE(isValidReading(0, 0));
  TEST_ASSERT_TRUE(isValidReading(60, 100));
  TEST_ASSERT_TRUE(isValidReading(32, 70));
  TEST_ASSERT_FALSE(isValidReading(-0.1, 50));
  TEST_ASSERT_FALSE(isValidReading(60.1, 50));
  TEST_ASSERT_FALSE(isValidReading(30, -1));
  TEST_ASSERT_FALSE(isValidReading(30, 100.5));
  TEST_ASSERT_FALSE(isValidReading(NAN, 50));
  TEST_ASSERT_FALSE(isValidReading(30, NAN));
  TEST_ASSERT_FALSE(isValidReading(INFINITY, 50));
}

// --------------------------------------------------------------- alert engine
static const uint32_t T0 = 1767000000u;  // a synced Unix time

void test_alert_opens_after_two_readings_at_limit() {
  AlertEngine e;
  TEST_ASSERT_EQUAL(AlertEvent::None, e.onReading(42.0, 42.0, 0, T0));
  TEST_ASSERT_FALSE(e.state().active);
  TEST_ASSERT_EQUAL(AlertEvent::Opened, e.onReading(42.3, 42.0, 30, T0 + 30));
  TEST_ASSERT_TRUE(e.state().active);
  TEST_ASSERT_EQUAL_UINT32(T0 + 30, e.state().number);
  TEST_ASSERT_DOUBLE_WITHIN(1e-9, 42.3, e.state().peakC);
}

void test_alert_single_spike_does_not_open() {
  AlertEngine e;
  e.onReading(43.0, 42.0, 0, T0);
  e.onReading(41.9, 42.0, 30, T0 + 30);
  TEST_ASSERT_EQUAL(AlertEvent::None, e.onReading(42.5, 42.0, 60, T0 + 60));
  TEST_ASSERT_FALSE(e.state().active);
}

void test_alert_just_below_limit_never_opens() {
  AlertEngine e;
  for (uint32_t i = 0; i < 100; i++)
    TEST_ASSERT_EQUAL(AlertEvent::None, e.onReading(41.9, 42.0, i * 30, T0 + i * 30));
}

void test_alert_invalid_reading_breaks_streak() {
  AlertEngine e;
  e.onReading(42.5, 42.0, 0, T0);
  e.onInvalidReading();
  TEST_ASSERT_EQUAL(AlertEvent::None, e.onReading(42.5, 42.0, 60, T0 + 60));
  TEST_ASSERT_EQUAL(AlertEvent::Opened, e.onReading(42.5, 42.0, 90, T0 + 90));
}

static AlertEngine openEngine(uint32_t& mono) {
  AlertEngine e;
  e.onReading(43, 42, 0, T0);
  e.onReading(43, 42, 30, T0 + 30);
  mono = 30;
  return e;
}

void test_alert_closes_after_5_min_at_least_1C_below() {
  uint32_t m;
  AlertEngine e = openEngine(m);
  // 41.0 is exactly 1 C below a 42 C limit: counts as cooled.
  for (int i = 1; i <= 10; i++) {
    AlertEvent ev = e.onReading(41.0, 42, m + i * 30, T0 + m + i * 30);
    if (i < 11) TEST_ASSERT_EQUAL(AlertEvent::None, ev);
  }
  // First cooled reading at m+30; 5 minutes later is m+330.
  TEST_ASSERT_EQUAL(AlertEvent::Closed, e.onReading(41.0, 42, m + 330, T0 + m + 330));
  TEST_ASSERT_FALSE(e.state().active);
}

void test_alert_stays_open_when_only_slightly_below() {
  uint32_t m;
  AlertEngine e = openEngine(m);
  for (int i = 1; i <= 40; i++)
    TEST_ASSERT_EQUAL(AlertEvent::None, e.onReading(41.1, 42, m + i * 30, 0));
  TEST_ASSERT_TRUE(e.state().active);
}

void test_alert_cooling_window_restarts_on_warm_reading() {
  uint32_t m;
  AlertEngine e = openEngine(m);
  e.onReading(40.0, 42, m + 30, 0);    // cooling starts
  e.onReading(40.0, 42, m + 240, 0);
  e.onReading(41.5, 42, m + 270, 0);   // warmer than limit-1: restart
  TEST_ASSERT_EQUAL(AlertEvent::None, e.onReading(40.0, 42, m + 300, 0));  // new start
  TEST_ASSERT_EQUAL(AlertEvent::None, e.onReading(40.0, 42, m + 590, 0));
  TEST_ASSERT_EQUAL(AlertEvent::Closed, e.onReading(40.0, 42, m + 600, 0));
}

void test_alert_peak_tracks_highest() {
  uint32_t m;
  AlertEngine e = openEngine(m);
  e.onReading(45.2, 42, m + 30, 0);
  e.onReading(44.0, 42, m + 60, 0);
  TEST_ASSERT_DOUBLE_WITHIN(1e-9, 45.2, e.state().peakC);
}

void test_alert_numbers_unique_and_increasing() {
  AlertEngine e;
  e.onReading(43, 42, 0, 0);  // clock not synced
  e.onReading(43, 42, 30, 0);
  TEST_ASSERT_EQUAL_UINT32(1, e.state().number);
  for (uint32_t t = 60; t <= 400; t += 30) e.onReading(30, 42, t, 0);
  TEST_ASSERT_FALSE(e.state().active);
  e.onReading(43, 42, 500, T0);
  e.onReading(43, 42, 530, T0 + 30);
  TEST_ASSERT_EQUAL_UINT32(T0 + 30, e.state().number);
  TEST_ASSERT_EQUAL_UINT32(T0 + 30, e.state().lastNumber);
}

void test_alert_restored_state_survives_restart() {
  AlertState s;
  s.active = true;
  s.number = s.lastNumber = T0;
  s.peakC = 44;
  s.cooling = true;
  s.coolingSinceSec = 999;
  AlertEngine e(s);
  TEST_ASSERT_TRUE(e.state().active);
  TEST_ASSERT_FALSE(e.state().cooling);
  // After a restart the 5-minute cooling window starts again.
  e.onReading(40, 42, 0, 0);
  TEST_ASSERT_EQUAL(AlertEvent::None, e.onReading(40, 42, 299, 0));
  TEST_ASSERT_EQUAL(AlertEvent::Closed, e.onReading(40, 42, 300, 0));
}

void test_alert_limit_change_applies() {
  AlertEngine e;
  e.onReading(39, 38, 0, T0);
  TEST_ASSERT_EQUAL(AlertEvent::Opened, e.onReading(39, 38, 30, T0 + 30));
}

// ------------------------------------------------------------- offline buffer
void test_buffer_dedupes_by_timestamp() {
  ReadingBuffer b;
  BufferedReading r;
  r.recordedAt = 100;
  TEST_ASSERT_TRUE(b.push(r));
  TEST_ASSERT_FALSE(b.push(r));  // same timestamp
  r.recordedAt = 90;
  TEST_ASSERT_FALSE(b.push(r));  // older than newest
  TEST_ASSERT_EQUAL(1, b.size());
}

void test_buffer_holds_one_hour_and_drops_oldest() {
  ReadingBuffer b;
  for (uint32_t i = 0; i < 130; i++) {
    BufferedReading r;
    r.recordedAt = 1000 + i * 30;
    r.tempC = static_cast<float>(i);
    b.push(r);
  }
  TEST_ASSERT_EQUAL(kBufferCapacity, b.size());
  TEST_ASSERT_EQUAL(120, kBufferCapacity);
  TEST_ASSERT_EQUAL_UINT32(1000 + 10 * 30, b.at(0).recordedAt);
  TEST_ASSERT_EQUAL(10, b.droppedForSpace());
  b.dropOldest(20);
  TEST_ASSERT_EQUAL(100, b.size());
  TEST_ASSERT_EQUAL_UINT32(1000 + 30 * 30, b.at(0).recordedAt);
  b.dropOldest(500);
  TEST_ASSERT_TRUE(b.empty());
}

// ------------------------------------------------------------------- schedule
void test_monitoring_hours() {
  const int s = 6 * 60, e = 18 * 60;
  TEST_ASSERT_TRUE(isMonitoringTime(1, 6 * 60, s, e));       // Mon 6:00
  TEST_ASSERT_TRUE(isMonitoringTime(5, 17 * 60 + 59, s, e)); // Fri 17:59
  TEST_ASSERT_FALSE(isMonitoringTime(5, 18 * 60, s, e));     // Fri 18:00
  TEST_ASSERT_FALSE(isMonitoringTime(3, 5 * 60 + 59, s, e)); // Wed 5:59
  TEST_ASSERT_FALSE(isMonitoringTime(6, 12 * 60, s, e));     // Sat
  TEST_ASSERT_FALSE(isMonitoringTime(0, 12 * 60, s, e));     // Sun
}

// ---------------------------------------------------------------- BLE payload
void test_ble_payload_roundtrip() {
  BlePayload p;
  TEST_ASSERT_TRUE(parseBluetoothId("a1B2c3D4", p.bluetoothId));
  p.hasReading = true;
  p.heatIndexC = 42.3;
  p.limitC = 42;
  p.flags = kFlagAlertOpen | kFlagWifiOk;
  p.alertNumber = T0;
  p.level = static_cast<uint8_t>(Level::Danger);
  uint8_t buf[kPayloadLen];
  encodePayload(p, buf);
  TEST_ASSERT_EQUAL_HEX8(0xFF, buf[0]);
  TEST_ASSERT_EQUAL_HEX8('S', buf[2]);
  TEST_ASSERT_EQUAL_HEX8(0xA1, buf[5]);
  TEST_ASSERT_EQUAL_HEX8(0xD4, buf[8]);
  TEST_ASSERT_EQUAL_HEX8(0xA7, buf[9]);   // 423 = 0x01A7
  TEST_ASSERT_EQUAL_HEX8(0x01, buf[10]);
  BlePayload q;
  TEST_ASSERT_TRUE(decodePayload(buf, sizeof buf, q));
  TEST_ASSERT_EQUAL_HEX32(0xA1B2C3D4, q.bluetoothId);
  TEST_ASSERT_TRUE(q.hasReading);
  TEST_ASSERT_DOUBLE_WITHIN(1e-9, 42.3, q.heatIndexC);
  TEST_ASSERT_DOUBLE_WITHIN(1e-9, 42.0, q.limitC);
  TEST_ASSERT_EQUAL_HEX8(kFlagAlertOpen | kFlagWifiOk, q.flags);
  TEST_ASSERT_EQUAL_UINT32(T0, q.alertNumber);
  TEST_ASSERT_EQUAL(3, q.level);
}

void test_ble_payload_no_reading_and_rejects_foreign() {
  BlePayload p;
  p.bluetoothId = 1;
  p.hasReading = false;
  p.flags = kFlagSensorError;
  uint8_t buf[kPayloadLen];
  encodePayload(p, buf);
  BlePayload q;
  TEST_ASSERT_TRUE(decodePayload(buf, sizeof buf, q));
  TEST_ASSERT_FALSE(q.hasReading);
  TEST_ASSERT_EQUAL_HEX8(0xFF, q.level);
  buf[2] = 'X';
  TEST_ASSERT_FALSE(decodePayload(buf, sizeof buf, q));
  TEST_ASSERT_FALSE(decodePayload(buf, 10, q));
}

void test_parse_bluetooth_id_rejects_bad() {
  uint32_t v;
  TEST_ASSERT_FALSE(parseBluetoothId("a1b2c3", v));
  TEST_ASSERT_FALSE(parseBluetoothId("a1b2c3d4e", v));
  TEST_ASSERT_FALSE(parseBluetoothId("a1b2c3dz", v));
  TEST_ASSERT_FALSE(parseBluetoothId(nullptr, v));
}

// --------------------------------------------------------------- display model
static DeviceStatus baseStatus() {
  DeviceStatus s;
  s.roomName = "Room 204";
  s.timeText = formatTime12h(13, 30);
  s.hasReading = true;
  s.tempC = 32.0;
  s.rhPct = 70;
  s.heatIndexC = roundedHeatIndexC(32, 70);
  s.limitC = 42;
  s.wifiOk = true;
  return s;
}

void test_screen_matches_plan_example() {
  Screen sc = buildScreen(baseStatus());
  TEST_ASSERT_EQUAL_STRING("Room 204 | Heat index | 1:30 PM", sc.topLine.c_str());
  TEST_ASSERT_EQUAL_STRING("40.4", sc.mainNumber.c_str());
  TEST_ASSERT_EQUAL_STRING("EXTREME CAUTION", sc.barText.c_str());
  TEST_ASSERT_EQUAL_HEX16(0xFD20, sc.barColor);
  TEST_ASSERT_EQUAL_STRING("Temp 32.0 C | Humidity 70%", sc.readingsLine.c_str());
  TEST_ASSERT_EQUAL_STRING("Drink water often", sc.tip.c_str());
  TEST_ASSERT_EQUAL_STRING("Wi-Fi OK", sc.wifiText.c_str());
}

void test_screen_alert_and_cancelled_states() {
  DeviceStatus s = baseStatus();
  s.heatIndexC = 43.0;
  s.alertOpen = true;
  Screen sc = buildScreen(s);
  TEST_ASSERT_EQUAL_STRING("HEAT ALERT", sc.barText.c_str());
  TEST_ASSERT_EQUAL_HEX16(0xF800, sc.barColor);
  s.classCancelled = true;
  sc = buildScreen(s);
  TEST_ASSERT_EQUAL_STRING("CLASS CANCELLED", sc.barText.c_str());
  TEST_ASSERT_EQUAL_STRING("43.0", sc.mainNumber.c_str());  // number stays
}

void test_screen_no_wifi_and_sensor_problem() {
  DeviceStatus s = baseStatus();
  s.wifiOk = false;
  TEST_ASSERT_EQUAL_STRING("No Wi-Fi", buildScreen(s).wifiText.c_str());
  s.sensorError = true;
  Screen sc = buildScreen(s);
  TEST_ASSERT_EQUAL_STRING("", sc.mainNumber.c_str());
  TEST_ASSERT_EQUAL_STRING("Sensor problem", sc.mainMessage.c_str());
}

void test_time_format() {
  TEST_ASSERT_EQUAL_STRING("12:00 AM", formatTime12h(0, 0).c_str());
  TEST_ASSERT_EQUAL_STRING("12:05 PM", formatTime12h(12, 5).c_str());
  TEST_ASSERT_EQUAL_STRING("6:00 PM", formatTime12h(18, 0).c_str());
}

void test_setup_frames_join_into_one_message() {
  FrameAssembler a;
  uint8_t first[21] = {1};
  for (int i = 1; i < 21; i++) first[i] = 'a';
  uint8_t last[11] = {0};
  for (int i = 1; i < 11; i++) last[i] = 'b';
  TEST_ASSERT_TRUE(a.push(first, sizeof first) == FrameAssembler::Result::More);
  TEST_ASSERT_TRUE(a.push(last, sizeof last) == FrameAssembler::Result::Complete);
  TEST_ASSERT_EQUAL_STRING("aaaaaaaaaaaaaaaaaaaabbbbbbbbbb", a.message().c_str());
  // The next message starts clean.
  TEST_ASSERT_TRUE(a.push(first, sizeof first) == FrameAssembler::Result::More);
  TEST_ASSERT_EQUAL_UINT32(20, a.message().size());
}

void test_setup_frames_refuse_bad_input() {
  FrameAssembler a;
  uint8_t bad[3] = {2, 'x', 'y'};
  TEST_ASSERT_TRUE(a.push(bad, 3) == FrameAssembler::Result::Error);
  TEST_ASSERT_TRUE(a.push(bad, 0) == FrameAssembler::Result::Error);
  uint8_t shortMsg[10] = {0};  // shorter than nonce + tag
  TEST_ASSERT_TRUE(a.push(shortMsg, 10) == FrameAssembler::Result::Error);
  uint8_t chunk[201] = {1};
  for (int i = 0; i < 3; i++) TEST_ASSERT_TRUE(a.push(chunk, 201) == FrameAssembler::Result::More);
  TEST_ASSERT_TRUE(a.push(chunk, 201) == FrameAssembler::Result::Error);  // over 600
  TEST_ASSERT_EQUAL_UINT32(0, a.message().size());
}

void test_screen_qr_contents() {
  TEST_ASSERT_EQUAL_STRING("silidsense:pair:ABCDEFGH2345", pairingQrContent("ABCDEFGH2345").c_str());
  const uint8_t secret[16] = {0x00, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77,
                              0x88, 0x99, 0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff};
  TEST_ASSERT_EQUAL_STRING("silidsense:setup:3F2A:00112233445566778899aabbccddeeff",
                           setupQrContent("3F2A", secret).c_str());
  TEST_ASSERT_EQUAL_STRING("SilidSense-3F2A", setupDeviceName("3F2A").c_str());
}

int main(int, char**) {
  UNITY_BEGIN();
  RUN_TEST(test_heat_index_matches_nws_for_20_pairs);
  RUN_TEST(test_heat_index_plan_example_32C_70pct_is_40_4);
  RUN_TEST(test_heat_index_plan_examples_60_and_80pct);
  RUN_TEST(test_heat_index_against_published_nws_table);
  RUN_TEST(test_heat_index_adjustments_applied);
  RUN_TEST(test_levels_boundaries);
  RUN_TEST(test_level_names_and_colors);
  RUN_TEST(test_rounding_decides_level);
  RUN_TEST(test_validation_ranges);
  RUN_TEST(test_alert_opens_after_two_readings_at_limit);
  RUN_TEST(test_alert_single_spike_does_not_open);
  RUN_TEST(test_alert_just_below_limit_never_opens);
  RUN_TEST(test_alert_invalid_reading_breaks_streak);
  RUN_TEST(test_alert_closes_after_5_min_at_least_1C_below);
  RUN_TEST(test_alert_stays_open_when_only_slightly_below);
  RUN_TEST(test_alert_cooling_window_restarts_on_warm_reading);
  RUN_TEST(test_alert_peak_tracks_highest);
  RUN_TEST(test_alert_numbers_unique_and_increasing);
  RUN_TEST(test_alert_restored_state_survives_restart);
  RUN_TEST(test_alert_limit_change_applies);
  RUN_TEST(test_buffer_dedupes_by_timestamp);
  RUN_TEST(test_buffer_holds_one_hour_and_drops_oldest);
  RUN_TEST(test_monitoring_hours);
  RUN_TEST(test_ble_payload_roundtrip);
  RUN_TEST(test_ble_payload_no_reading_and_rejects_foreign);
  RUN_TEST(test_parse_bluetooth_id_rejects_bad);
  RUN_TEST(test_screen_matches_plan_example);
  RUN_TEST(test_screen_alert_and_cancelled_states);
  RUN_TEST(test_screen_no_wifi_and_sensor_problem);
  RUN_TEST(test_time_format);
  RUN_TEST(test_setup_frames_join_into_one_message);
  RUN_TEST(test_setup_frames_refuse_bad_input);
  RUN_TEST(test_screen_qr_contents);
  return UNITY_END();
}
