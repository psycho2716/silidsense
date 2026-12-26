// Offline buffer: keeps up to one hour of readings (120 x 30 s) while Wi-Fi
// is down and sends them, oldest first, on reconnection. One reading per
// timestamp, so a resend never duplicates (the server is idempotent too).
#pragma once
#include <cstddef>
#include <cstdint>

namespace silid {

struct BufferedReading {
  uint32_t recordedAt = 0;  // Unix seconds (UTC)
  float tempC = 0;
  float rhPct = 0;
  float heatIndexC = 0;
  uint32_t alertNumber = 0;  // 0 = no alert
  bool alertOpen = false;
};

constexpr size_t kBufferCapacity = 120;  // 1 hour at one reading per 30 s

class ReadingBuffer {
 public:
  // Adds a reading. Returns false (and ignores it) if a reading with the same
  // timestamp is already buffered, or if it is older than the newest one.
  // When full, the oldest reading is dropped to make room.
  bool push(const BufferedReading& r);
  size_t size() const { return count_; }
  bool empty() const { return count_ == 0; }
  // i = 0 is the oldest.
  const BufferedReading& at(size_t i) const;
  // Removes the n oldest readings (after a successful upload).
  void dropOldest(size_t n);
  size_t droppedForSpace() const { return dropped_; }

 private:
  BufferedReading items_[kBufferCapacity];
  size_t head_ = 0;  // index of the oldest
  size_t count_ = 0;
  size_t dropped_ = 0;
};

}  // namespace silid
