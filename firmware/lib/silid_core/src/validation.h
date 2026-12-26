// Sensor range checks. A value outside 0-60 C or 0-100 % RH (or NaN) is
// rejected and the LCD shows "Sensor problem", never a false heat index.
#pragma once
#include <cmath>

namespace silid {

constexpr double kMinTempC = 0.0;
constexpr double kMaxTempC = 60.0;
constexpr double kMinRh = 0.0;
constexpr double kMaxRh = 100.0;

inline bool isValidReading(double tempC, double rhPct) {
  if (std::isnan(tempC) || std::isnan(rhPct)) return false;
  if (std::isinf(tempC) || std::isinf(rhPct)) return false;
  return tempC >= kMinTempC && tempC <= kMaxTempC && rhPct >= kMinRh &&
         rhPct <= kMaxRh;
}

}  // namespace silid
