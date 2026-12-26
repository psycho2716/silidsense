#include "heat_index.h"

#include <cmath>

namespace silid {

namespace {
double cToF(double c) { return c * 9.0 / 5.0 + 32.0; }
double fToC(double f) { return (f - 32.0) * 5.0 / 9.0; }
}  // namespace

double heatIndexC(double tempC, double rhPct) {
  const double t = cToF(tempC);
  const double rh = rhPct;
  // NWS: start with Steadman's simple formula; if the average of it and the
  // temperature is 80 F or more, use the full Rothfusz regression.
  const double simple = 0.5 * (t + 61.0 + ((t - 68.0) * 1.2) + (rh * 0.094));
  if ((simple + t) / 2.0 < 80.0) return fToC(simple);

  double hi = -42.379 + 2.04901523 * t + 10.14333127 * rh -
              0.22475541 * t * rh - 0.00683783 * t * t -
              0.05481717 * rh * rh + 0.00122874 * t * t * rh +
              0.00085282 * t * rh * rh - 0.00000199 * t * t * rh * rh;
  if (rh < 13.0 && t >= 80.0 && t <= 112.0) {
    hi -= ((13.0 - rh) / 4.0) * std::sqrt((17.0 - std::fabs(t - 95.0)) / 17.0);
  } else if (rh > 85.0 && t >= 80.0 && t <= 87.0) {
    hi += ((rh - 85.0) / 10.0) * ((87.0 - t) / 5.0);
  }
  return fToC(hi);
}

double round1(double v) { return std::round(v * 10.0) / 10.0; }

double roundedHeatIndexC(double tempC, double rhPct) {
  return round1(heatIndexC(tempC, rhPct));
}

Level levelFor(double hi) {
  if (hi >= 52.0) return Level::ExtremeDanger;
  if (hi >= 42.0) return Level::Danger;
  if (hi >= 33.0) return Level::ExtremeCaution;
  if (hi >= 27.0) return Level::Caution;
  return Level::Normal;
}

const char* levelName(Level l) {
  switch (l) {
    case Level::Normal: return "NORMAL";
    case Level::Caution: return "CAUTION";
    case Level::ExtremeCaution: return "EXTREME CAUTION";
    case Level::Danger: return "DANGER";
    case Level::ExtremeDanger: return "EXTREME DANGER";
  }
  return "";
}

const char* depedName(Level l) {
  switch (l) {
    case Level::Normal: return "Hayo";
    case Level::Caution: return "Hinay";
    case Level::ExtremeCaution: return "Hinga";
    case Level::Danger:
    case Level::ExtremeDanger: return "Hinto";
  }
  return "";
}

const char* levelTip(Level l) {
  switch (l) {
    case Level::Normal: return "Stay hydrated";
    case Level::Caution: return "Drink water often";
    case Level::ExtremeCaution: return "Drink water often";
    case Level::Danger: return "Water break, cool down";
    case Level::ExtremeDanger: return "Stop activity, cool down";
  }
  return "";
}

uint16_t levelColor565(Level l) {
  switch (l) {
    case Level::Normal: return 0x07E0;          // green
    case Level::Caution: return 0xFFE0;         // yellow
    case Level::ExtremeCaution: return 0xFD20;  // orange
    case Level::Danger: return 0xF800;          // red
    case Level::ExtremeDanger: return 0x8000;   // dark red
  }
  return 0xFFFF;
}

}  // namespace silid
