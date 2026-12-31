// Setting a device up from the SilidSense app (like a smart camera).
//
// In setup mode the screen shows a QR code holding a one-time secret. The
// app scans it, connects over Bluetooth and sends the Wi-Fi password and the
// device key encrypted with that secret (AES-128-GCM), so only someone who
// can see the screen can set the device up, and nobody nearby can read them.
//
// App -> device: one message = nonce(12) | ciphertext | tag(16), cut into
// frames of [more][bytes...], where more is 1 until the last frame.
// Device -> app: notifications of [code][optional text].
#pragma once
#include <cstddef>
#include <cstdint>
#include <string>

namespace silid {

constexpr const char* kSetupServiceUuid = "7a1d0001-5c3e-4b8f-9a27-6f0e2d9c51a0";
constexpr const char* kSetupWriteUuid = "7a1d0002-5c3e-4b8f-9a27-6f0e2d9c51a0";
constexpr const char* kSetupNotifyUuid = "7a1d0003-5c3e-4b8f-9a27-6f0e2d9c51a0";
constexpr const char* kSetupAad = "silid-setup-v1";
constexpr size_t kSetupNonceLen = 12;
constexpr size_t kSetupTagLen = 16;
constexpr size_t kSetupSecretLen = 16;
constexpr size_t kSetupMaxMessage = 600;

enum class SetupCode : uint8_t {
  WifiConnecting = 1,
  WifiOk = 2,
  WifiFailed = 3,
  Saving = 4,
  Online = 5,
  ServerFailed = 6,
  BadMessage = 7,
  Network = 0x20,       // followed by one Wi-Fi name
  NetworksDone = 0x21,  // end of the list
};

// Joins frames back into one message.
class FrameAssembler {
 public:
  enum class Result { More, Complete, Error };
  Result push(const uint8_t* frame, size_t len);
  const std::string& message() const { return buf_; }
  void reset();

 private:
  std::string buf_;
  bool done_ = false;
};

// What the two QR codes on the screen say.
std::string pairingQrContent(const std::string& pairingCode);
std::string setupQrContent(const std::string& deviceSuffix, const uint8_t secret[kSetupSecretLen]);
std::string setupDeviceName(const std::string& deviceSuffix);

}  // namespace silid
