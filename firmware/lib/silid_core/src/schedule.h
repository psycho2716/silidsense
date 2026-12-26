// Monitoring hours (assumed 6 AM to 6 PM, Monday to Friday, Asia/Manila).
// Outside them the device keeps recording and updating the LCD, but phones
// and the admin are not notified.
#pragma once
#include <cstdint>

namespace silid {

// weekday: 0 = Sunday ... 6 = Saturday (struct tm tm_wday), local time.
// minuteOfDay: 0..1439. startMin inclusive, endMin exclusive.
inline bool isMonitoringTime(int weekday, int minuteOfDay, int startMin,
                             int endMin) {
  if (weekday < 1 || weekday > 5) return false;
  return minuteOfDay >= startMin && minuteOfDay < endMin;
}

}  // namespace silid
