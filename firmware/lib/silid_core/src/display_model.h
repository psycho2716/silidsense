// What the classroom LCD shows, decided without any hardware so it can be
// unit tested. The LCD never shows staff names or who responded.
#pragma once
#include <cstdint>
#include <string>

#include "heat_index.h"

namespace silid {

struct DeviceStatus {
  std::string roomName;      // "Room 204"
  std::string timeText;      // "1:30 PM", empty when the clock is not set
  bool hasReading = false;   // false until the first valid reading
  bool sensorError = false;  // last read failed or was out of range
  double tempC = 0, rhPct = 0, heatIndexC = 0;
  double limitC = 42.0;
  bool alertOpen = false;
  bool classCancelled = false;
  bool wifiOk = false;
};

struct Screen {
  std::string topLine;     // "Room 204 | Heat index | 1:30 PM"
  std::string mainNumber;  // "40.4" (drawn with a degree C suffix), or ""
  std::string mainMessage; // "Sensor problem" / "Starting..." when no number
  std::string barText;     // "EXTREME CAUTION", "HEAT ALERT", "CLASS CANCELLED"
  uint16_t barColor = 0;   // RGB565
  bool barDarkText = true; // dark text on light colours
  std::string readingsLine;  // "Temp 32.0 C | Humidity 70%"
  std::string tip;           // "Drink water often"
  std::string limitText;     // "Limit 42 C"
  std::string wifiText;      // "Wi-Fi OK" / "No Wi-Fi"
};

Screen buildScreen(const DeviceStatus& s);

// "13:05" style minutes -> "1:05 PM"
std::string formatTime12h(int hour24, int minute);
std::string formatOneDecimal(double v);

}  // namespace silid
