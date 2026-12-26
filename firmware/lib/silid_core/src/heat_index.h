// Heat index (US National Weather Service equation with its adjustments)
// and the PAGASA / DepEd levels used on the LCD, in the app and for alerts.
#pragma once
#include <cstdint>

namespace silid {

// Raw NWS heat index in degrees Celsius for air temperature tempC and
// relative humidity rhPct (0-100). Not rounded.
double heatIndexC(double tempC, double rhPct);

// The heat index as the system uses it everywhere: rounded to 0.1 C.
// Levels and alerts are decided on this rounded value so the LCD number and
// the level colour never disagree (e.g. 41.96 shows 42.0 and is Danger).
double roundedHeatIndexC(double tempC, double rhPct);

double round1(double v);

enum class Level : uint8_t {
  Normal = 0,         // < 27 C       PAGASA none   / DepEd Hayo   green
  Caution = 1,        // 27 to 32 C   Caution       / Hinay        yellow
  ExtremeCaution = 2, // 33 to 41 C   Extreme caut. / Hinga        orange
  Danger = 3,         // 42 to 51 C   Danger        / Hinto        red
  ExtremeDanger = 4   // >= 52 C      Extreme danger/ Hinto        dark red
};

// A value between two published ranges (e.g. 41.6) stays in the lower level
// until it reaches the next one, so the boundaries are 27, 33, 42 and 52.
Level levelFor(double heatIndexC);

const char* levelName(Level level);      // "EXTREME CAUTION"
const char* depedName(Level level);      // "Hinga"
const char* levelTip(Level level);       // short tip for the LCD bottom line
uint16_t levelColor565(Level level);     // RGB565 colour for the level bar

// Danger (>= 42 C) is where the Cancel class action becomes available.
constexpr double kDangerThresholdC = 42.0;

}  // namespace silid
