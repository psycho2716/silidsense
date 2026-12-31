// SilidSense classroom device firmware (ESP32 DevKit, Arduino framework).
//
// Every 30 s: read the SHT41, compute the heat index, apply the alert rules,
// update the LCD and the Bluetooth broadcast, buffer the reading and send it
// (with any older buffered ones) to the Supabase "readings" Edge Function over
// verified HTTPS. The reply carries the room's limit, monitoring hours and
// class status. Everything except the upload works without internet.
//
// Touch the screen to show the QR code a teacher scans to pair; touch again
// (or wait a minute) to go back to the heat index.
//
// A new device (or one whose BOOT button is pressed just after power-up) is in setup
// mode: it shows a QR code, and the admin sets it up from the app over
// Bluetooth (see lib/silid_core/src/setup_protocol.h).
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
#include <Wire.h>
#include <esp_task_wdt.h>
#include <mbedtls/gcm.h>
#include <qrcode.h>
#include <sys/time.h>
#include <time.h>

#include "alert_engine.h"
#include "ble_payload.h"
#include "display_model.h"
#include "heat_index.h"
#include "reading_buffer.h"
#include "root_ca.h"
#include "schedule.h"
#include "setup_protocol.h"
#include "validation.h"

using namespace silid;

// ------------------------------------------------------------------ settings
namespace {
constexpr int kPinSda = 21;
constexpr int kPinScl = 22;
constexpr int kPinSetupButton = 0;  // BOOT button: press just after power-up for setup
constexpr uint32_t kSetupButtonWaitMs = 5000;
constexpr uint32_t kReadingIntervalMs = 30 * 1000;
constexpr uint32_t kWatchdogSec = 120;
constexpr uint32_t kSetupTimeoutMs = 10 * 60 * 1000;  // for a device set up before
constexpr uint32_t kPairScreenMs = 60 * 1000;
constexpr uint16_t kTouchThreshold = 400;  // raw pressure; no calibration needed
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
  String pairingCode;
  String ssid;
  String wifiPass;
  bool setupDone = false;  // the server has answered since the last setup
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
// The screen is drawn by the main loop and by the touch task.
SemaphoreHandle_t screenLock = nullptr;
volatile bool pairScreen = false;
// What the touch task may draw: copied from `status` under screenLock, so it
// never reads strings the main loop is changing.
Screen shown;
String shownRoom;

// ------------------------------------------------------------ persistence
void loadConfig() {
  prefs.begin("silid", true);
  cfg.apiUrl = prefs.getString("api_url", SILID_DEFAULT_API_URL);
  cfg.deviceKey = prefs.getString("dev_key", "");
  cfg.roomName = prefs.getString("room", "");
  cfg.bluetoothIdHex = prefs.getString("bt_id", "");
  cfg.pairingCode = prefs.getString("pair", "");
  cfg.ssid = prefs.getString("ssid", "");
  cfg.wifiPass = prefs.getString("wifi_pw", "");
  cfg.setupDone = prefs.getBool("setup_ok", false);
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
  prefs.putString("pair", cfg.pairingCode);
  prefs.putFloat("limit", cfg.limitC);
  prefs.putInt("mon_s", cfg.monitorStartMin);
  prefs.putInt("mon_e", cfg.monitorEndMin);
  prefs.putBool("cancel", classCancelled);
  prefs.end();
}

void markSetupDone(bool done) {
  cfg.setupDone = done;
  prefs.begin("silid", false);
  prefs.putBool("setup_ok", done);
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

// Draws a QR code with its white border, left edge x, top y.
void drawQr(const String& text, int x, int y, int size) {
  QRCode qr;
  uint8_t data[qrcode_getBufferSize(5)];
  // The smallest version that holds the text (pairing: 3, setup: 4).
  const uint8_t version = text.length() <= 42 ? 3 : text.length() <= 62 ? 4 : 5;
  if (qrcode_initText(&qr, data, version, ECC_MEDIUM, text.c_str()) != 0) return;
  const int scale = size / (qr.size + 4);
  const int side = scale * (qr.size + 4);
  tft.fillRect(x, y, side, side, TFT_WHITE);
  for (uint8_t row = 0; row < qr.size; row++) {
    for (uint8_t col = 0; col < qr.size; col++) {
      if (qrcode_getModule(&qr, col, row)) {
        tft.fillRect(x + (col + 2) * scale, y + (row + 2) * scale, scale, scale, TFT_BLACK);
      }
    }
  }
}

// The screen a teacher scans. Caller holds screenLock.
void drawPairScreen() {
  tft.fillScreen(TFT_BLACK);
  tft.setTextColor(TFT_WHITE, TFT_BLACK);
  tft.setTextDatum(TL_DATUM);
  if (cfg.pairingCode.isEmpty()) {
    tft.drawString("Not ready to pair yet.", 16, 80, 4);
    tft.drawString("Connect this device to Wi-Fi first.", 16, 120, 2);
  } else {
    drawQr(pairingQrContent(cfg.pairingCode.c_str()).c_str(), 4, 8, 226);
    tft.drawString("Teachers:", 236, 30, 2);
    tft.drawString("scan in the", 236, 52, 2);
    tft.drawString("SilidSense app", 236, 70, 2);
    tft.drawString(shownRoom, 236, 110, 2);
  }
  tft.setTextColor(TFT_LIGHTGREY, TFT_BLACK);
  tft.drawString("Touch to", 236, 190, 2);
  tft.drawString("go back", 236, 208, 2);
}

// Caller holds screenLock.
void drawReadings() {
  const Screen& sc = shown;
  const uint16_t bg = TFT_BLACK;
  tft.setTextDatum(TL_DATUM);

  // Top line: room, time and Wi-Fi
  tft.fillRect(0, 0, 320, 24, 0x18E3);
  tft.setTextColor(TFT_WHITE, 0x18E3);
  tft.drawString(sc.topLine.c_str(), 6, 4, 2);
  tft.setTextDatum(TR_DATUM);
  String wifi = keyRejected ? "Set up again" : sc.wifiText.c_str();
  tft.setTextColor(shown.wifiText == "Wi-Fi OK" && !keyRejected ? TFT_GREEN : TFT_ORANGE, 0x18E3);
  tft.drawString(wifi, 316, 4, 2);
  tft.setTextDatum(TL_DATUM);

  // Main number (Font 8 = 75 px digits, about 18 mm on a 2.8" panel)
  tft.fillRect(0, 24, 320, 90, bg);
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
  tft.fillRect(0, 114, 320, 44, sc.barColor);
  if (!sc.barText.empty()) {
    const uint16_t fg = sc.barDarkText ? TFT_BLACK : TFT_WHITE;
    tft.setTextColor(fg, sc.barColor);
    tft.setTextDatum(MC_DATUM);
    tft.drawString(sc.barText.c_str(), 160, 137, 4);
    tft.setTextDatum(TL_DATUM);
  }

  // What to do, then the raw readings
  tft.fillRect(0, 158, 320, 54, bg);
  tft.setTextDatum(MC_DATUM);
  tft.setTextColor(TFT_WHITE, bg);
  tft.drawString(sc.tip.c_str(), 160, 175, 4);
  tft.setTextColor(TFT_LIGHTGREY, bg);
  tft.drawString(sc.readingsLine.c_str(), 160, 200, 2);

  // How a teacher pairs
  tft.fillRect(0, 214, 320, 26, 0x1A74);
  tft.setTextColor(TFT_WHITE, 0x1A74);
  tft.drawString("Teachers: touch the screen to pair", 160, 227, 2);
  tft.setTextDatum(TL_DATUM);
}

void render() {
  xSemaphoreTake(screenLock, portMAX_DELAY);
  shown = buildScreen(status);
  shownRoom = cfg.roomName;
  if (!pairScreen) drawReadings();
  xSemaphoreGive(screenLock);
}

// Touch is read in its own task so a slow upload never makes the screen feel dead.
void touchTask(void*) {
  bool wasDown = false;
  uint32_t shownAt = 0;
  for (;;) {
    xSemaphoreTake(screenLock, portMAX_DELAY);
    const bool down = tft.getTouchRawZ() > kTouchThreshold;
    const bool tapped = down && !wasDown;
    wasDown = down;
    if (tapped && !pairScreen) {
      pairScreen = true;
      shownAt = millis();
      drawPairScreen();
    } else if (pairScreen && (tapped || millis() - shownAt >= kPairScreenMs)) {
      pairScreen = false;
      tft.fillScreen(TFT_BLACK);
      drawReadings();
    }
    xSemaphoreGive(screenLock);
    vTaskDelay(pdMS_TO_TICKS(60));
  }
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
  // The admin reset this device in the app: forget the Wi-Fi, key and room,
  // and restart into setup mode. Only the server can ask; the screen cannot.
  if (doc["reset"] | false) {
    prefs.begin("silid", false);
    prefs.clear();
    prefs.end();
    delay(200);
    ESP.restart();
  }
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
  if (doc["pairing_code"].is<const char*>()) {
    String p = doc["pairing_code"].as<const char*>();
    if (p.length() == 12 && p != cfg.pairingCode) {
      xSemaphoreTake(screenLock, portMAX_DELAY);
      cfg.pairingCode = p;
      xSemaphoreGive(screenLock);
      changed = true;
    }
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
    // getString() also undoes chunked encoding, which the raw stream would not.
    if (!deserializeJson(reply, http.getString())) applyServerReply(reply);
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
// Set up from the app over Bluetooth; see setup_protocol.h.
FrameAssembler frames;
uint8_t setupSecret[kSetupSecretLen];
NimBLECharacteristic* setupNotify = nullptr;
QueueHandle_t setupInbox = nullptr;  // complete messages, as String*

class SetupWrite : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* c) override {
    const std::string v = c->getValue();
    if (frames.push(reinterpret_cast<const uint8_t*>(v.data()), v.size()) == FrameAssembler::Result::Complete) {
      auto* copy = new std::string(frames.message());
      if (xQueueSend(setupInbox, &copy, 0) != pdTRUE) delete copy;
    }
  }
} setupWrite;

class SetupServer : public NimBLEServerCallbacks {
  void onDisconnect(NimBLEServer*) override {
    frames.reset();
    NimBLEDevice::startAdvertising();
  }
} setupServer;

void notifyApp(SetupCode code, const String& text = "") {
  if (!setupNotify) return;
  std::string v(1, static_cast<char>(code));
  v += text.substring(0, 32).c_str();
  setupNotify->setValue(v);
  setupNotify->notify();
  delay(30);  // let the Bluetooth stack send it
}

// nonce | ciphertext | tag -> JSON text. False if it was not made with our secret.
bool decrypt(const std::string& in, std::string& out) {
  const size_t n = in.size() - kSetupNonceLen - kSetupTagLen;
  out.resize(n);
  const auto* p = reinterpret_cast<const uint8_t*>(in.data());
  mbedtls_gcm_context gcm;
  mbedtls_gcm_init(&gcm);
  int err = mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, setupSecret, 128);
  if (!err) {
    err = mbedtls_gcm_auth_decrypt(&gcm, n, p, kSetupNonceLen,
                                   reinterpret_cast<const uint8_t*>(kSetupAad), strlen(kSetupAad),
                                   p + kSetupNonceLen + n, kSetupTagLen, p + kSetupNonceLen,
                                   reinterpret_cast<uint8_t*>(&out[0]));
  }
  mbedtls_gcm_free(&gcm);
  return err == 0;
}

void setupLine(const String& text) {
  tft.fillRect(0, 214, 320, 26, 0x1A74);
  tft.setTextColor(TFT_WHITE, 0x1A74);
  tft.setTextDatum(MC_DATUM);
  tft.drawString(text, 160, 227, 2);
  tft.setTextDatum(TL_DATUM);
}

bool connectWifi(const String& ssid, const String& pass) {
  WiFi.disconnect(false, false);
  delay(200);
  WiFi.begin(ssid.c_str(), pass.c_str());
  for (int i = 0; i < 100 && WiFi.status() != WL_CONNECTED; i++) delay(200);
  return WiFi.status() == WL_CONNECTED;
}

void sendNetworks() {
  const int n = WiFi.scanNetworks();
  String seen = "\n";
  int sent = 0;
  for (int i = 0; i < n && sent < 12; i++) {  // strongest first
    const String name = WiFi.SSID(i);
    if (name.isEmpty() || name.length() > 32 || seen.indexOf("\n" + name + "\n") >= 0) continue;
    seen += name + "\n";
    notifyApp(SetupCode::Network, name);
    sent++;
  }
  WiFi.scanDelete();
  notifyApp(SetupCode::NetworksDone);
}

// Handles one message from the app. True when the device is fully set up.
bool handleSetupMessage(const std::string& message) {
  std::string json;
  JsonDocument doc;
  if (!decrypt(message, json) || deserializeJson(doc, json.c_str())) {
    notifyApp(SetupCode::BadMessage);
    return false;
  }
  const String type = doc["t"] | "";
  if (type == "scan") {
    sendNetworks();
  } else if (type == "wifi") {
    const String ssid = doc["ssid"] | "";
    const String pass = doc["pass"] | "";
    setupLine("Connecting to Wi-Fi...");
    notifyApp(SetupCode::WifiConnecting);
    if (ssid.isEmpty() || !connectWifi(ssid, pass)) {
      setupLine("Wi-Fi did not connect. Check the app.");
      notifyApp(SetupCode::WifiFailed);
      return false;
    }
    cfg.ssid = ssid;
    cfg.wifiPass = pass;
    prefs.begin("silid", false);
    prefs.putString("ssid", ssid);
    prefs.putString("wifi_pw", pass);
    prefs.end();
    setupLine("Wi-Fi connected. Finish in the app.");
    notifyApp(SetupCode::WifiOk);
  } else if (type == "key") {
    const String key = doc["key"] | "";
    const String url = doc["url"] | "";
    if (key.length() != 64 || !url.startsWith("https://") || WiFi.status() != WL_CONNECTED) {
      notifyApp(SetupCode::BadMessage);
      return false;
    }
    notifyApp(SetupCode::Saving);
    cfg.deviceKey = key;
    cfg.apiUrl = url;
    cfg.pairingCode = "";
    cfg.roomName = "";
    cfg.bluetoothIdHex = "";
    prefs.begin("silid", false);
    prefs.putString("dev_key", key);
    prefs.putString("api_url", url);
    prefs.end();
    saveServerConfig();
    markSetupDone(false);  // until the server answers, a restart comes back here
    setupLine("Contacting the server...");
    if (!postBatch(true)) {
      setupLine("Server not reached. Check the app.");
      notifyApp(SetupCode::ServerFailed);
      return false;
    }
    markSetupDone(true);
    setupLine("Ready. Restarting...");
    notifyApp(SetupCode::Online);
    return true;
  } else {
    notifyApp(SetupCode::BadMessage);
  }
  return false;
}

// Never returns: restarts into normal mode when set up (or after a timeout).
void runSetupMode() {
  char suffix[5];
  snprintf(suffix, sizeof suffix, "%04X", static_cast<unsigned>((ESP.getEfuseMac() >> 32) & 0xFFFF));
  const bool setUpBefore = cfg.setupDone;

  WiFi.mode(WIFI_STA);
  NimBLEDevice::init(setupDeviceName(suffix));
  NimBLEDevice::setMTU(247);
  // With the radios on, esp_random() is a true random number generator.
  esp_fill_random(setupSecret, sizeof setupSecret);
  setupInbox = xQueueCreate(4, sizeof(std::string*));

  NimBLEServer* server = NimBLEDevice::createServer();
  server->setCallbacks(&setupServer);
  NimBLEService* service = server->createService(kSetupServiceUuid);
  NimBLECharacteristic* write = service->createCharacteristic(kSetupWriteUuid, NIMBLE_PROPERTY::WRITE);
  write->setCallbacks(&setupWrite);
  setupNotify = service->createCharacteristic(kSetupNotifyUuid, NIMBLE_PROPERTY::NOTIFY);
  service->start();
  NimBLEAdvertising* a = NimBLEDevice::getAdvertising();
  a->addServiceUUID(kSetupServiceUuid);
  a->setScanResponse(true);  // carries the name
  a->start();

  tft.fillScreen(TFT_BLACK);
  drawQr(setupQrContent(suffix, setupSecret).c_str(), 4, 2, 210);
  tft.setTextColor(TFT_WHITE, TFT_BLACK);
  tft.drawString("Set up", 222, 24, 4);
  tft.drawString("Open the", 222, 70, 2);
  tft.drawString("SilidSense app,", 222, 88, 2);
  tft.drawString("tap Add device", 222, 106, 2);
  tft.drawString("and scan this.", 222, 124, 2);
  tft.drawString(setupDeviceName(suffix).c_str(), 222, 170, 2);
  setupLine("Waiting for the app...");

  const uint32_t started = millis();
  for (;;) {
    std::string* message = nullptr;
    if (xQueueReceive(setupInbox, &message, pdMS_TO_TICKS(200)) == pdTRUE) {
      const bool done = handleSetupMessage(*message);
      delete message;
      if (done) {
        delay(3000);
        ESP.restart();
      }
    }
    if (setUpBefore && millis() - started >= kSetupTimeoutMs && server->getConnectedCount() == 0) ESP.restart();
  }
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

bool buttonPressedAtStart() {
  tft.setTextColor(TFT_WHITE, TFT_BLACK);
  tft.drawString("Starting...", 10, 100, 4);
  tft.drawString("Admin: press the inside button now to set up again", 10, 140, 2);
  const uint32_t start = millis();
  while (millis() - start < kSetupButtonWaitMs) {
    if (digitalRead(kPinSetupButton) == LOW) return true;
    delay(20);
  }
  tft.fillScreen(TFT_BLACK);
  return false;
}

void setup() {
  Serial.begin(115200);
  pinMode(kPinSetupButton, INPUT_PULLUP);
  tft.init();
  tft.setRotation(1);  // landscape 320 x 240
  tft.fillScreen(TFT_BLACK);
  screenLock = xSemaphoreCreateMutex();

  loadConfig();

  Wire.begin(kPinSda, kPinScl);
  sht.begin(Wire, SHT41_I2C_ADDR_44);

  WiFi.persistent(false);  // the Wi-Fi password lives in our own settings
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);

  // Setup mode on a new or reset device, until a setup has reached the server,
  // or when the button inside the box is pressed just after power-up (held
  // during power-up it starts the flashing bootloader instead). A Wi-Fi drop
  // never opens it, so nobody in the classroom can take the device over.
  if (cfg.deviceKey.isEmpty() || cfg.ssid.isEmpty() || !cfg.setupDone || buttonPressedAtStart()) {
    runSetupMode();
  }
  WiFi.begin(cfg.ssid.c_str(), cfg.wifiPass.c_str());
  configTzTime(kTz, "pool.ntp.org", "time.google.com", "ph.pool.ntp.org");

  startBle();

  esp_task_wdt_init(kWatchdogSec, true);  // restart if the loop hangs
  esp_task_wdt_add(nullptr);
  render();
  xTaskCreatePinnedToCore(touchTask, "touch", 4096, nullptr, 1, nullptr, 0);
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
