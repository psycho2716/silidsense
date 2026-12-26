// The room's alert rules, applied on the device so the LCD and the
// teacher's Bluetooth alert work without internet.
//
//  * Opens one alert after kOpenAfterReadings consecutive valid readings at or
//    above the room's limit.
//  * Closes it once the heat index has stayed at least kCloseMarginC below
//    the limit for kCloseHoldSec (every reading in that window).
//  * An invalid reading (sensor problem) breaks an opening streak and
//    restarts the cooling window; it never opens or closes an alert.
//
// Each alert gets its own number so a phone shows it only once. Numbers are
// the Unix time of opening when the clock is synced (unique across board
// replacements), otherwise the previous number + 1.
#pragma once
#include <cstdint>

namespace silid {

constexpr int kOpenAfterReadings = 2;
constexpr double kCloseMarginC = 1.0;
constexpr uint32_t kCloseHoldSec = 5 * 60;

struct AlertState {
  bool active = false;
  uint32_t number = 0;        // current alert, or the last one when inactive
  uint32_t lastNumber = 0;    // highest number ever issued (persisted)
  double peakC = 0.0;
  uint8_t consecutiveAbove = 0;
  bool cooling = false;
  uint32_t coolingSinceSec = 0;  // monotonic seconds
};

enum class AlertEvent : uint8_t { None, Opened, Closed };

class AlertEngine {
 public:
  AlertEngine() = default;
  explicit AlertEngine(const AlertState& restored);

  // heatIndexC must already be rounded (roundedHeatIndexC). monoSec is a
  // monotonic clock in seconds; epochSec is Unix time or 0 when not synced.
  AlertEvent onReading(double heatIndexC, double limitC, uint32_t monoSec,
                       uint32_t epochSec);
  void onInvalidReading();

  const AlertState& state() const { return s_; }

 private:
  AlertState s_;
};

}  // namespace silid
