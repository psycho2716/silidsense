#include "reading_buffer.h"

namespace silid {

bool ReadingBuffer::push(const BufferedReading& r) {
  if (count_ > 0) {
    const BufferedReading& newest = at(count_ - 1);
    if (r.recordedAt <= newest.recordedAt) return false;
  }
  if (count_ == kBufferCapacity) {
    head_ = (head_ + 1) % kBufferCapacity;
    count_--;
    dropped_++;
  }
  items_[(head_ + count_) % kBufferCapacity] = r;
  count_++;
  return true;
}

const BufferedReading& ReadingBuffer::at(size_t i) const {
  return items_[(head_ + i) % kBufferCapacity];
}

void ReadingBuffer::dropOldest(size_t n) {
  if (n > count_) n = count_;
  head_ = (head_ + n) % kBufferCapacity;
  count_ -= n;
}

}  // namespace silid
