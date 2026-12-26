package expo.modules.roomwatch

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

/**
 * Fallback for phones that stop background scans to save battery: a
 * permanent, quiet "Watching rooms" notification keeps a scan running.
 */
class WatchService : Service() {
  private val callback = object : ScanCallback() {
    override fun onScanResult(callbackType: Int, result: ScanResult) {
      WatchEngine.process(applicationContext, listOf(result))
    }
    override fun onBatchScanResults(results: MutableList<ScanResult>) {
      WatchEngine.process(applicationContext, results)
    }
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    Notifier.ensureChannels(this)
    val open = packageManager.getLaunchIntentForPackage(packageName)
    val pi = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE)
    val n: Notification = NotificationCompat.Builder(this, Notifier.WATCH_CHANNEL_ID)
      .setSmallIcon(Notifier.smallIcon(this))
      .setContentTitle("Watching your rooms")
      .setContentText("SilidSense alerts you when your room gets too hot")
      .setOngoing(true)
      .setPriority(NotificationCompat.PRIORITY_MIN)
      .setContentIntent(pi)
      .build()
    try {
      when {
        Build.VERSION.SDK_INT >= 34 ->
          startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
        Build.VERSION.SDK_INT >= 29 ->
          startForeground(NOTIFICATION_ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION)
        else -> startForeground(NOTIFICATION_ID, n)
      }
    } catch (_: Exception) {
      stopSelf()
      return START_NOT_STICKY
    }
    Scanner.stopBackground(this) // avoid two scans
    if (Scanner.hasScanPermission(this)) {
      try {
        getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeScanner
          ?.startScan(Scanner.filters(), Scanner.settings(false), callback)
      } catch (_: SecurityException) {
      } catch (_: IllegalStateException) {
      }
    }
    return START_STICKY
  }

  override fun onDestroy() {
    if (Scanner.hasScanPermission(this)) {
      try {
        getSystemService(BluetoothManager::class.java)?.adapter?.bluetoothLeScanner?.stopScan(callback)
      } catch (_: SecurityException) {
      } catch (_: IllegalStateException) {
      }
    }
    if (WatchStore(this).watching) Scanner.startBackground(this)
    super.onDestroy()
  }

  companion object {
    const val NOTIFICATION_ID = 4711

    fun start(context: Context) {
      ContextCompat.startForegroundService(context, Intent(context, WatchService::class.java))
    }

    fun stop(context: Context) {
      context.stopService(Intent(context, WatchService::class.java))
    }
  }
}
