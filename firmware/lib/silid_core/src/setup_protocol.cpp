#include "setup_protocol.h"

namespace silid {

void FrameAssembler::reset() {
  buf_.clear();
  done_ = false;
}

FrameAssembler::Result FrameAssembler::push(const uint8_t* frame, size_t len) {
  if (done_) reset();  // the previous message was taken
  if (len < 1 || frame[0] > 1 || buf_.size() + (len - 1) > kSetupMaxMessage) {
    reset();
    return Result::Error;
  }
  buf_.append(reinterpret_cast<const char*>(frame + 1), len - 1);
  if (frame[0] == 1) return Result::More;
  done_ = true;
  if (buf_.size() < kSetupNonceLen + kSetupTagLen + 1) {
    reset();
    return Result::Error;
  }
  return Result::Complete;
}

std::string pairingQrContent(const std::string& pairingCode) {
  return "silidsense:pair:" + pairingCode;
}

std::string setupQrContent(const std::string& deviceSuffix, const uint8_t secret[kSetupSecretLen]) {
  static const char* kHex = "0123456789abcdef";
  std::string out = "silidsense:setup:" + deviceSuffix + ":";
  for (size_t i = 0; i < kSetupSecretLen; i++) {
    out += kHex[secret[i] >> 4];
    out += kHex[secret[i] & 0x0F];
  }
  return out;
}

std::string setupDeviceName(const std::string& deviceSuffix) { return "SilidSense-" + deviceSuffix; }

}  // namespace silid
