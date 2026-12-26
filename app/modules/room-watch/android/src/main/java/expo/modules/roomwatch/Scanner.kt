package expo.modules.roomwatch

import android.Manifest
import android.app.PendingIntent
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanFilter
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat

/**
 * Background scan with a PendingIntent: Android delivers matching broadcasts
 * to ScanResultReceiver even while the app is closed (Android 8+). Only
 * SilidSense broadcasts match the filter.
 */
object Scanner {
  const val ACTION_RESULTS = "expo.modules.roomwatch.SCAN_RESULTS"

  fun filters(): List<ScanFilter> = listOf(
    ScanFilter.Builder()
      .setManufacturerData(AdvertDecoder.COMPANY_ID, AdvertDecoder.FILTER_PREFIX, AdvertDecoder.FILTER_MASK)
      .build(),
  )

  fun settings(lowLatency: Boolean): ScanSettings = ScanSettings.Builder()
    .setScanMode(if (lowLatency) ScanSettings.SCAN_MODE_LOW_LATENCY else ScanSettings.SCAN_MODE_BALANCED)
    .setCallbackType(ScanSettings.CALLBACK_TYPE_ALL_MATCHES)
    .build()

  fun hasScanPermission(context: Context): Boolean {
    val perm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Manifest.permission.BLUETOOTH_SCAN
    else Manifest.permission.ACCESS_FINE_LOCATION
    return ContextCompat.checkSelfPermission(context, perm) == PackageManager.PERMISSION_GRANTED
  }

  fun bluetoothOn(context: Context): Boolean =
    context.getSystemService(BluetoothManager::class.java)?.adapter?.isEnabled == true

  private fun pendingIntent(context: Context): PendingIntent {
    val intent = Intent(context, ScanResultReceiver::class.java).setAction(ACTION_RESULTS)
    // Must be mutable: the system adds the scan results to it.
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
      (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0)
    return PendingIntent.getBroadcast(context, 7341, intent, flags)
  }

  /** Returns false when Bluetooth is off or permission is missing. */
  fun startBackground(context: Context): Boolean {
    if (!hasScanPermission(context)) return false
    val scanner = context.getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeScanner ?: return false
    return try {
      scanner.startScan(filters(), settings(false), pendingIntent(context)) == 0
    } catch (_: SecurityException) {
      false
    } catch (_: IllegalStateException) {
      false // Bluetooth turned off
    }
  }

  fun stopBackground(context: Context) {
    if (!hasScanPermission(context)) return
    val scanner = context.getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeScanner ?: return
    try {
      scanner.stopScan(pendingIntent(context))
    } catch (_: SecurityException) {
    } catch (_: IllegalStateException) {
    }
  }
}
