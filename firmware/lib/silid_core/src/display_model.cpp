#include "display_model.h"

#include <cmath>
#include <cstdio>

namespace silid {

std::string formatOneDecimal(double v) {
  char buf[16];
  std::snprintf(buf, sizeof buf, "%.1f", round1(v));
  return buf;
}

std::string formatTime12h(int h, int m) {
  const char* ampm = h >= 12 ? "PM" : "AM";
  int h12 = h % 12;
  if (h12 == 0) h12 = 12;
  char buf[12];
  std::snprintf(buf, sizeof buf, "%d:%02d %s", h12, m, ampm);
  return buf;
}

namespace {
std::string limitString(double limit) {
  char buf[24];
  if (std::fabs(limit - std::round(limit)) < 0.05)
    std::snprintf(buf, sizeof buf, "Limit %d C", static_cast<int>(std::round(limit)));
  else
    std::snprintf(buf, sizeof buf, "Limit %.1f C", limit);
  return buf;
}
}  // namespace

Screen buildScreen(const DeviceStatus& s) {
  Screen out;
  out.topLine = s.roomName.empty() ? "SilidSense" : s.roomName;
  out.topLine += " | Heat index";
  if (!s.timeText.empty()) out.topLine += " | " + s.timeText;
  out.limitText = limitString(s.limitC);
  out.wifiText = s.wifiOk ? "Wi-Fi OK" : "No Wi-Fi";

  const bool showNumber = s.hasReading && !s.sensorError;
  if (!showNumber) {
    out.mainMessage = s.sensorError ? "Sensor problem" : "Starting...";
    out.barText = s.classCancelled ? "CLASS CANCELLED" : (s.sensorError ? "CHECK SENSOR" : "");
    out.barColor = s.classCancelled ? 0xF800 : 0x7BEF;  // red / grey
    out.barDarkText = false;
    out.readingsLine = "";
    out.tip = s.sensorError ? "Readings paused" : "";
    return out;
  }

  const Level level = levelFor(s.heatIndexC);
  out.mainNumber = formatOneDecimal(s.heatIndexC);
  out.barColor = levelColor565(level);
  out.barDarkText = level == Level::Normal || level == Level::Caution ||
                    level == Level::ExtremeCaution;
  if (s.classCancelled) {
    // CLASS CANCELLED takes the place of the level bar; the number stays.
    out.barText = "CLASS CANCELLED";
  } else if (s.alertOpen) {
    out.barText = "HEAT ALERT";
  } else {
    out.barText = levelName(level);
  }
  char buf[48];
  std::snprintf(buf, sizeof buf, "Temp %s C | Humidity %d%%",
                formatOneDecimal(s.tempC).c_str(),
                static_cast<int>(std::lround(s.rhPct)));
  out.readingsLine = buf;
  out.tip = s.alertOpen ? "Take a water break" : levelTip(level);
  return out;
}

}  // namespace silid
