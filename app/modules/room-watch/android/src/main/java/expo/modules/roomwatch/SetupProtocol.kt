package expo.modules.roomwatch

import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * The app's half of setting up a device (the firmware's half is
 * firmware/lib/silid_core/src/setup_protocol.h). Messages are encrypted with
 * the one-time secret in the QR code on the device's screen.
 */
object SetupProtocol {
  const val SERVICE = "7a1d0001-5c3e-4b8f-9a27-6f0e2d9c51a0"
  const val WRITE = "7a1d0002-5c3e-4b8f-9a27-6f0e2d9c51a0"
  const val NOTIFY = "7a1d0003-5c3e-4b8f-9a27-6f0e2d9c51a0"
  private val AAD = "silid-setup-v1".toByteArray()

  fun hex(s: String): ByteArray? {
    if (s.length % 2 != 0 || !Regex("^[0-9a-fA-F]*$").matches(s)) return null
    return ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
  }

  /** nonce(12) | ciphertext | tag(16) */
  fun seal(secret: ByteArray, plain: ByteArray, nonce: ByteArray = ByteArray(12).also { SecureRandom().nextBytes(it) }): ByteArray {
    val c = Cipher.getInstance("AES/GCM/NoPadding")
    c.init(Cipher.ENCRYPT_MODE, SecretKeySpec(secret, "AES"), GCMParameterSpec(128, nonce))
    c.updateAAD(AAD)
    return nonce + c.doFinal(plain)
  }

  /** Cuts a message into frames of [more][bytes], each at most `max` long. */
  fun frames(message: ByteArray, max: Int): List<ByteArray> {
    val size = max - 1
    val count = (message.size + size - 1) / size
    return (0 until count).map { i ->
      val from = i * size
      val more: Byte = if (i < count - 1) 1 else 0
      byteArrayOf(more) + message.copyOfRange(from, minOf(from + size, message.size))
    }
  }
}
