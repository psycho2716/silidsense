package expo.modules.roomwatch

/** One SilidSense broadcast (firmware ble_payload.h, app src/lib/blePayload.ts). */
data class Advert(
  val bluetoothId: String,
  val heatIndexC: Double?,
  val limitC: Double,
  val flags: Int,
  val alertNumber: Long,
  val level: Int?,
) {
  val alertOpen get() = flags and FLAG_ALERT_OPEN != 0
  val classCancelled get() = flags and FLAG_CLASS_CANCELLED != 0
  val sensorError get() = flags and FLAG_SENSOR_ERROR != 0
  val quietHours get() = flags and FLAG_QUIET_HOURS != 0
  val wifiOk get() = flags and FLAG_WIFI_OK != 0

  companion object {
    const val FLAG_ALERT_OPEN = 1
    const val FLAG_CLASS_CANCELLED = 2
    const val FLAG_SENSOR_ERROR = 4
    const val FLAG_QUIET_HOURS = 8
    const val FLAG_WIFI_OK = 16
  }
}

object AdvertDecoder {
  const val COMPANY_ID = 0xFFFF
  /** Bytes after the 2-byte company id, as ScanRecord.getManufacturerSpecificData returns them. */
  const val DATA_LEN = 17
  private const val NO_VALUE = 0x7FFF

  /** Filter prefix for the scan: 'S', 'S', version 1. */
  val FILTER_PREFIX = byteArrayOf(0x53, 0x53, 0x01)
  val FILTER_MASK = byteArrayOf(-1, -1, -1)

  private fun u8(b: ByteArray, i: Int) = b[i].toInt() and 0xFF
  private fun i16(b: ByteArray, i: Int): Int {
    val v = u8(b, i) or (u8(b, i + 1) shl 8)
    return if (v and 0x8000 != 0) v - 0x10000 else v
  }

  fun decode(data: ByteArray?): Advert? {
    if (data == null || data.size < DATA_LEN) return null
    if (u8(data, 0) != 0x53 || u8(data, 1) != 0x53 || u8(data, 2) != 1) return null
    val id = (3..6).joinToString("") { "%02x".format(u8(data, it)) }
    val hi = i16(data, 7)
    val alert = u8(data, 12).toLong() or (u8(data, 13).toLong() shl 8) or
      (u8(data, 14).toLong() shl 16) or (u8(data, 15).toLong() shl 24)
    val level = u8(data, 16)
    return Advert(
      bluetoothId = id,
      heatIndexC = if (hi == NO_VALUE) null else hi / 10.0,
      limitC = i16(data, 9) / 10.0,
      flags = u8(data, 11),
      alertNumber = alert,
      level = if (level == 0xFF) null else level,
    )
  }
}
