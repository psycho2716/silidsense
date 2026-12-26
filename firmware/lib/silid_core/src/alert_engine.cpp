#include "alert_engine.h"

namespace silid {

namespace {
constexpr uint32_t kMinPlausibleEpoch = 1700000000u;  // Nov 2023
}

AlertEngine::AlertEngine(const AlertState& restored) : s_(restored) {
  // A monotonic clock does not survive a restart, so a cooling window that
  // was running starts again.
  s_.cooling = false;
  s_.coolingSinceSec = 0;
  s_.consecutiveAbove = 0;
}

AlertEvent AlertEngine::onReading(double hi, double limit, uint32_t monoSec,
                                  uint32_t epochSec) {
  if (!s_.active) {
    if (hi >= limit) {
      if (s_.consecutiveAbove < 255) s_.consecutiveAbove++;
    } else {
      s_.consecutiveAbove = 0;
    }
    if (s_.consecutiveAbove >= kOpenAfterReadings) {
      uint32_t n = s_.lastNumber + 1;
      if (epochSec >= kMinPlausibleEpoch && epochSec > s_.lastNumber) n = epochSec;
      s_.active = true;
      s_.number = n;
      s_.lastNumber = n;
      s_.peakC = hi;
      s_.consecutiveAbove = 0;
      s_.cooling = false;
      return AlertEvent::Opened;
    }
    return AlertEvent::None;
  }

  // Alert is open.
  if (hi > s_.peakC) s_.peakC = hi;
  // Compare with a small epsilon: values are rounded to 0.1 C.
  if (hi <= limit - kCloseMarginC + 1e-9) {
    if (!s_.cooling) {
      s_.cooling = true;
      s_.coolingSinceSec = monoSec;
    } else if (monoSec - s_.coolingSinceSec >= kCloseHoldSec) {
      s_.active = false;
      s_.cooling = false;
      s_.consecutiveAbove = 0;
      return AlertEvent::Closed;
    }
  } else {
    s_.cooling = false;
  }
  return AlertEvent::None;
}

void AlertEngine::onInvalidReading() {
  s_.consecutiveAbove = 0;
  s_.cooling = false;
}

}  // namespace silid
