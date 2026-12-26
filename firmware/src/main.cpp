// SilidSense classroom device firmware (ESP32 DevKit, Arduino framework).
//
// Every 30 s: read the SHT41, compute the heat index, apply the alert rules,
// update the LCD and the Bluetooth broadcast, buffer the reading and send it
// (with any older buffered ones) to the Supabase "readings" Edge Function over
// verified HTTPS. The reply carries the room's limit, monitoring hours and
// class status. Everything except the upload works without internet.
//
// All decisions live in lib/silid_core (unit tested on the host); this file
// is only the hardware and network glue.

#include <Arduino.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <NimBLEDevice.h>
#include <Preferences.h>
#include <SensirionI2cSht4x.h>
#include <TFT_eSPI.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WiFiManager.h>
#include <Wire.h>
#include <esp_task_wdt.h>
#include <sys/time.h>
#include <time.h>

#include "alert_engine.h"
#include "ble_payload.h"
#include "display_model.h"
#include "heat_index.h"
#include "reading_buffer.h"
#include "root_ca.h"
#include "schedule.h"
#include "validation.h"

using namespace silid;

// ------------------------------------------------------------------ settings
namespace {
constexpr int kPinSda = 21;
constexpr int kPinScl = 22;
constexpr int kPinSetupButton = 0;  // BOOT button: hold at power-up for setup
constexpr uint32_t kReadingIntervalMs = 30 * 1000;
constexpr uint32_t kWatchdogSec = 120;
constexpr uint32_t kSetupPortalTimeoutSec = 300;
constexpr size_t kUploadBatch = 20;
constexpr int kMaxPostsPerCycle = 6;  // 6 x 20 = the whole 1 h buffer
constexpr uint32_t kHttpTimeoutMs = 10000;
constexpr const char* kTz = "PHT-8";  // Asia/Manila, UTC+8, no DST
constexpr uint32_t kMinValidEpoch = 1700000000u;

struct Config {
  String apiUrl;
  String deviceKey;
  String roomName;
  String bluetoothIdHex;
  float limitC = 42.0f;
  int monitorStartMin = 6 * 60;
  int monitorEndMin = 18 * 60;
};

TFT_eSPI tft;
SensirionI2cSht4x sht;
Preferences prefs;
NimBLEAdvertising* adv = nullptr;

Config cfg;
AlertEngine engine;
ReadingBuffer buffer;
DeviceStatus status;
bool classCancelled = false;
bool keyRejected = false;
uint32_t lastReadingMs = 0;
bool firstCycle = true;

// ------------------------------------------------------------ persistence
void loadConfig() {
  prefs.begin("silid", true);
  cfg.apiUrl = prefs.getString("api_url", SILID_DEFAULT_API_URL);
  cfg.deviceKey = prefs.getString("dev_key", "");
  cfg.roomName = prefs.getString("room", "");
  cfg.bluetoothIdHex = prefs.getString("bt_id", "");
  cfg.limitC = prefs.getFloat("limit", 42.0f);
  cfg.monitorStartMin = prefs.getInt("mon_s", 6 * 60);
  cfg.monitorEndMin = prefs.getInt("mon_e", 18 * 60);
  classCancelled = prefs.getBool("cancel", false);
  AlertState a;
  a.active = prefs.getBool("al_on", false);
  a.number = prefs.getUInt("al_num", 0);
  a.lastNumber = prefs.getUInt("al_last", 0);
  a.peakC = prefs.getFloat("al_peak", 0);
  prefs.end();
  engine = AlertEngine(a);
}

void saveAlertState() {
  const AlertState& a = engine.state();
  prefs.begin("silid", false);
  prefs.putBool("al_on", a.active);
  prefs.putUInt("al_num", a.number);
  prefs.putUInt("al_last", a.lastNumber);
  prefs.putFloat("al_peak", static_cast<float>(a.peakC));
  prefs.end();
}

void saveServerConfig() {
  prefs.begin("silid", false);
  prefs.putString("room", cfg.roomName);
  prefs.putString("bt_id", cfg.bluetoothIdHex);
  prefs.putFloat("limit", cfg.limitC);
  prefs.putInt("mon_s", cfg.monitorStartMin);
  prefs.putInt("mon_e", cfg.monitorEndMin);
  prefs.putBool("cancel", classCancelled);
  prefs.end();
}

// ------------------------------------------------------------------- time
bool clockValid() { return time(nullptr) >= static_cast<time_t>(kMinValidEpoch); }

bool localNow(struct tm& out) {
  if (!clockValid()) return false;
  time_t now = time(nullptr);
  localtime_r(&now, &out);
  return true;
}

bool inMonitoringHours() {
  struct tm t;
  if (!localNow(t)) return true;  // unknown time: err on the side of alerting
  return isMonitoringTime(t.tm_wday, t.tm_hour * 60 + t.tm_min,
                          cfg.monitorStartMin, cfg.monitorEndMin);
}

int parseHhMm(const char* s, int fallback) {
  int h, m;
  if (s && sscanf(s, "%d:%d", &h, &m) == 2 && h >= 0 && h <= 24 && m >= 0 && m < 60)
    return h * 60 + m;
  return fallback;
}

// ---------------------------------------------------------------- display
void drawDegreeC(int x, int y, int font, uint16_t fg, uint16_t bg) {
  // Built-in fonts have no degree sign; draw a small ring before the C.
  const int r = font >= 4 ? 4 : 2;
  tft.drawCircle(x + r, y + r + 1, r, fg);
  tft.setTextColor(fg, bg);
  tft.drawString("C", x + 2 * r + 3, y, font);
}

void render() {
  const Screen sc = buildScreen(status);
  const uint16_t bg = TFT_BLACK;
  tft.setTextDatum(TL_DATUM);

  // Top line
  tft.fillRect(0, 0, 320, 24, 0x18E3);
  tft.setTextColor(TFT_WHITE, 0x18E3);
  tft.drawString(sc.topLine.c_str(), 6, 4, 2);

  // Main number (Font 8 = 75 px digits, about 18 mm on a 2.8" panel)
  tft.fillRect(0, 26, 320, 88, bg);
  if (!sc.mainNumber.empty()) {
    const int w = tft.textWidth(sc.mainNumber.c_str(), 8);
    const int x = (320 - w - 34) / 2;
    tft.setTextColor(TFT_WHITE, bg);
    tft.drawString(sc.mainNumber.c_str(), x, 32, 8);
    drawDegreeC(x + w + 4, 36, 4, TFT_WHITE, bg);
  } else {
    tft.setTextColor(sc.mainMessage == "Sensor problem" ? TFT_ORANGE : TFT_LIGHTGREY, bg);
    tft.setTextDatum(MC_DATUM);
    tft.drawString(sc.mainMessage.c_str(), 160, 70, 4);
    tft.setTextDatum(TL_DATUM);
  }

  // Level bar (or HEAT ALERT / CLASS CANCELLED)
  tft.fillRect(0, 118, 320, 44, sc.barColor);
  if (!sc.barText.empty()) {
    const uint16_t fg = sc.barDarkText ? TFT_BLACK : TFT_WHITE;
    tft.setTextColor(fg, sc.barColor);
    tft.setTextDatum(MC_DATUM);
    tft.drawString(sc.barText.c_str(), 160, 141, 4);
    tft.setTextDatum(TL_DATUM);
  }

  // Readings
  tft.fillRect(0, 166, 320, 44, bg);
  if (!sc.readingsLine.empty()) {
    tft.setTextColor(TFT_LIGHTGREY, bg);
    tft.setTextDatum(MC_DATUM);
    tft.drawString(sc.readingsLine.c_str(), 160, 186, 4);
    tft.setTextDatum(TL_DATUM);
  }

  // Bottom line: tip | limit | Wi-Fi
  tft.fillRect(0, 214, 320, 26, 0x18E3);
  tft.setTextColor(TFT_WHITE, 0x18E3);
  tft.drawString(sc.tip.c_str(), 4, 220, 2);
  tft.setTextDatum(TC_DATUM);
  tft.drawString(sc.limitText.c_str(), 200, 220, 2);
  tft.setTextDatum(TR_DATUM);
  String wifi = keyRejected ? "Key error" : sc.wifiText.c_str();
  tft.setTextColor(status.wifiOk && !keyRejected ? TFT_GREEN : TFT_ORANGE, 0x18E3);
  tft.drawString(wifi, 316, 220, 2);
  tft.setTextDatum(TL_DATUM);
}

// -------------------------------------------------------------- bluetooth
void updateBroadcast() {
  if (!adv) return;
  BlePayload p;
  uint32_t id = 0;
  if (!parseBluetoothId(cfg.bluetoothIdHex.c_str(), id)) {
    // No id from the server yet: derive one from the chip MAC so the device is
    // still visible during installation.
    uint64_t mac = ESP.getEfuseMac();
    id = static_cast<uint32_t>(mac >> 16);
  }
  p.bluetoothId = id;
  p.hasReading = status.hasReading && !status.sensorError;
  p.heatIndexC = status.heatIndexC;
  p.limitC = cfg.limitC;
  p.alertNumber = engine.state().number;
  p.level = static_cast<uint8_t>(levelFor(status.heatIndexC));
  uint8_t f = 0;
  if (engine.state().active) f |= kFlagAlertOpen;
  if (classCancelled) f |= kFlagClassCancelled;
  if (status.sensorError) f |= kFlagSensorError;
  if (!inMonitoringHours()) f |= kFlagQuietHours;
  if (status.wifiOk) f |= kFlagWifiOk;
  p.flags = f;

  uint8_t buf[kPayloadLen];
  encodePayload(p, buf);
  NimBLEAdvertisementData data;
  data.setFlags(BLE_HS_ADV_F_DISC_GEN | BLE_HS_ADV_F_BREDR_UNSUP);
  data.setManufacturerData(std::string(reinterpret_cast<char*>(buf), kPayloadLen));
  adv->stop();
  adv->setAdvertisementData(data);
  adv->start();
}

void startBle() {
  NimBLEDevice::init("SilidSense");
  // A fixed transmit power keeps the signal strength comparable across
  // devices, which the phone uses to decide which room it is in.
  NimBLEDevice::setPower(ESP_PWR_LVL_N0);
  adv = NimBLEDevice::getAdvertising();
  adv->setAdvertisementType(BLE_GAP_CONN_MODE_NON);  // broadcast only
  adv->setMinInterval(1600);  // 1000 ms (units of 0.625 ms)
  adv->setMaxInterval(1760);  // 1100 ms
  NimBLEAdvertisementData scan;
  scan.setName("SilidSense");
  adv->setScanResponseData(scan);
}

// ---------------------------------------------------------------- network
void applyServerReply(JsonDocument& doc) {
  bool changed = false;
  if (doc["room_name"].is<const char*>()) {
    String r = doc["room_name"].as<const char*>();
    if (r.length() <= 24 && r != cfg.roomName) { cfg.roomName = r; changed = true; }
  }
  if (doc["bluetooth_id"].is<const char*>()) {
    String b = doc["bluetooth_id"].as<const char*>();
    uint32_t tmp;
    if (parseBluetoothId(b.c_str(), tmp) && b != cfg.bluetoothIdHex) { cfg.bluetoothIdHex = b; changed = true; }
  }
  if (doc["heat_index_limit"].is<float>()) {
    float l = doc["heat_index_limit"].as<float>();
    if (l >= 25 && l <= 60 && fabsf(l - cfg.limitC) > 0.01f) { cfg.limitC = l; changed = true; }
  }
  if (doc["monitor_start"].is<const char*>()) {
    int m = parseHhMm(doc["monitor_start"], cfg.monitorStartMin);
    if (m != cfg.monitorStartMin) { cfg.monitorStartMin = m; changed = true; }
  }
  if (doc["monitor_end"].is<const char*>()) {
    int m = parseHhMm(doc["monitor_end"], cfg.monitorEndMin);
    if (m != cfg.monitorEndMin) { cfg.monitorEndMin = m; changed = true; }
  }
  if (doc["class_cancelled"].is<bool>()) {
    bool c = doc["class_cancelled"].as<bool>();
    if (c != classCancelled) { classCancelled = c; changed = true; }
  }
  // If NTP is blocked on the school network, take the time from the server.
  if (!clockValid() && doc["server_time"].is<uint32_t>()) {
    uint32_t st = doc["server_time"].as<uint32_t>();
    if (st >= kMinValidEpoch) {
      struct timeval tv = {static_cast<time_t>(st), 0};
      settimeofday(&tv, nullptr);
    }
  }
  if (changed) saveServerConfig();
}

// Sends up to kUploadBatch buffered readings. Returns true if the server
// accepted them (they are then removed from the buffer).
bool postBatch(bool sensorOk) {
  if (cfg.deviceKey.isEmpty() || cfg.apiUrl.isEmpty()) return false;
  if (!cfg.apiUrl.startsWith("https://")) return false;  // never send the key in clear

  JsonDocument body;
  body["firmware"] = SILID_FIRMWARE_VERSION;
  body["sensor_ok"] = sensorOk;
  JsonArray arr = body["readings"].to<JsonArray>();
  const size_t n = buffer.size() < kUploadBatch ? buffer.size() : kUploadBatch;
  for (size_t i = 0; i < n; i++) {
    const BufferedReading& r = buffer.at(i);
    JsonObject o = arr.add<JsonObject>();
    o["recorded_at"] = r.recordedAt;
    o["temperature_c"] = serialized(String(r.tempC, 2));
    o["humidity_pct"] = serialized(String(r.rhPct, 2));
    o["heat_index_c"] = serialized(String(r.heatIndexC, 1));
    o["alert_number"] = r.alertNumber;
    o["alert_open"] = r.alertOpen;
  }
  String payload;
  serializeJson(body, payload);

  WiFiClientSecure client;
  client.setCACert(kRootCaBundle);  // verify the server certificate
  client.setTimeout(kHttpTimeoutMs / 1000);
  HTTPClient http;
  http.setTimeout(kHttpTimeoutMs);
  http.setReuse(false);
  if (!http.begin(client, cfg.apiUrl)) return false;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("x-device-key", cfg.deviceKey);
  const int code = http.POST(payload);
  bool ok = false;
  if (code == 200) {
    JsonDocument reply;
    if (!deserializeJson(reply, http.getStream())) applyServerReply(reply);
    buffer.dropOldest(n);
    keyRejected = false;
    ok = true;
  } else if (code == 401 || code == 403) {
    keyRejected = true;  // wrong or disabled key: keep the readings
  } else if (code == 422) {
    buffer.dropOldest(n);  // rejected values will never be accepted
  }
  http.end();
  return ok;
}

void uploadPending(bool sensorOk) {
  if (WiFi.status() != WL_CONNECTED) return;
  if (buffer.empty()) {
    postBatch(sensorOk);  // heartbeat: last seen, sensor status, settings
    return;
  }
  for (int i = 0; i < kMaxPostsPerCycle && !buffer.empty(); i++) {
    esp_task_wdt_reset();
    if (!postBatch(sensorOk)) break;
  }
}

// ------------------------------------------------------------------ setup
void runSetupPortal() {
  WiFiManager wm;
  char apName[32];
  snprintf(apName, sizeof apName, "SilidSense-%04X",
           static_cast<unsigned>(ESP.getEfuseMac() & 0xFFFF));
  // The key field starts empty so the portal never reveals the stored key.
  WiFiManagerParameter keyParam("dev_key", "Device key (leave empty to keep)", "", 80);
  WiFiManagerParameter urlParam("api_url", "Readings URL", cfg.apiUrl.c_str(), 160);
  wm.addParameter(&keyParam);
  wm.addParameter(&urlParam);
  wm.setConfigPortalTimeout(kSetupPortalTimeoutSec);
  wm.setBreakAfterConfig(true);
  // A fresh random hotspot password every time, shown only on this LCD
  // during setup, so there is no shared default password to leak.
  char apPass[12];
  snprintf(apPass, sizeof apPass, "%08lu", static_cast<unsigned long>(esp_random() % 100000000UL));

  tft.fillScreen(TFT_BLACK);
  tft.setTextColor(TFT_WHITE, TFT_BLACK);
  tft.setTextDatum(TL_DATUM);
  tft.drawString("Setup mode", 10, 10, 4);
  tft.drawString(String("Join Wi-Fi: ") + apName, 10, 50, 2);
  tft.drawString(String("Password: ") + apPass, 10, 72, 4);
  tft.drawString("Then open 192.168.4.1", 10, 104, 2);
  tft.drawString("Closes by itself after 5 minutes", 10, 126, 2);

  wm.startConfigPortal(apName, apPass);

  String key = keyParam.getValue();
  key.trim();
  String url = urlParam.getValue();
  url.trim();
  prefs.begin("silid", false);
  if (key.length() >= 32 && key.length() <= 80) {
    prefs.putString("dev_key", key);
    cfg.deviceKey = key;
  }
  if (url.startsWith("https://")) {
    prefs.putString("api_url", url);
    cfg.apiUrl = url;
  }
  prefs.end();
}

void readAndProcess() {
  float t = NAN, rh = NAN;
  const int16_t err = sht.measureHighPrecision(t, rh);
  status.wifiOk = WiFi.status() == WL_CONNECTED;
  status.roomName = cfg.roomName.c_str();
  status.limitC = cfg.limitC;

  struct tm lt;
  status.timeText = localNow(lt) ? formatTime12h(lt.tm_hour, lt.tm_min) : "";

  // Monitoring hours ended: CLASS CANCELLED clears even without internet.
  if (classCancelled && !inMonitoringHours()) {
    classCancelled = false;
    saveServerConfig();
  }

  const bool valid = err == 0 && isValidReading(t, rh);
  if (!valid) {
    status.sensorError = true;
    engine.onInvalidReading();
  } else {
    const double hi = roundedHeatIndexC(t, rh);
    status.sensorError = false;
    status.hasReading = true;
    status.tempC = t;
    status.rhPct = rh;
    status.heatIndexC = hi;
    const uint32_t mono = millis() / 1000;
    const uint32_t epoch = clockValid() ? static_cast<uint32_t>(time(nullptr)) : 0;
    const uint32_t lastNumber = engine.state().number;
    const AlertEvent ev = engine.onReading(hi, cfg.limitC, mono, epoch);
    if (ev != AlertEvent::None) saveAlertState();
    if (epoch) {
      BufferedReading r;
      r.recordedAt = epoch;
      r.tempC = t;
      r.rhPct = rh;
      r.heatIndexC = static_cast<float>(hi);
      // The reading that closes an alert still carries its number so the
      // server can close it too.
      r.alertNumber = engine.state().active || ev == AlertEvent::Closed ? engine.state().number : 0;
      if (ev == AlertEvent::Closed && r.alertNumber == 0) r.alertNumber = lastNumber;
      r.alertOpen = engine.state().active;
      buffer.push(r);
    }
  }
  status.alertOpen = engine.state().active;
  status.classCancelled = classCancelled;

  render();
  updateBroadcast();
  uploadPending(valid);
  // The reply may have changed the limit or class status: refresh.
  status.limitC = cfg.limitC;
  status.classCancelled = classCancelled;
  status.roomName = cfg.roomName.c_str();
  status.wifiOk = WiFi.status() == WL_CONNECTED;
  render();
  updateBroadcast();
}
}  // namespace

void setup() {
  Serial.begin(115200);
  pinMode(kPinSetupButton, INPUT_PULLUP);
  tft.init();
  tft.setRotation(1);  // landscape 320 x 240
  tft.fillScreen(TFT_BLACK);

  loadConfig();

  Wire.begin(kPinSda, kPinScl);
  sht.begin(Wire, SHT41_I2C_ADDR_44);

  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(true);

  // Setup page only at first start, or when the BOOT button is held while the
  // device powers up (inside the box). A Wi-Fi drop never opens it, so
  // nobody in the classroom can take the device over.
  const bool buttonHeld = digitalRead(kPinSetupButton) == LOW;
  if (cfg.deviceKey.isEmpty() || WiFi.SSID().isEmpty() || buttonHeld) {
    runSetupPortal();
  }
  WiFi.begin();
  configTzTime(kTz, "pool.ntp.org", "time.google.com", "ph.pool.ntp.org");

  startBle();

  esp_task_wdt_init(kWatchdogSec, true);  // restart if the loop hangs
  esp_task_wdt_add(nullptr);
  render();
}

void loop() {
  esp_task_wdt_reset();
  const uint32_t now = millis();
  if (firstCycle || now - lastReadingMs >= kReadingIntervalMs) {
    firstCycle = false;
    lastReadingMs = now;
    readAndProcess();
  }
  delay(200);
}
