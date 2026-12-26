package expo.modules.roomwatch

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

object Notifier {
  /** Same channel id the app creates with expo-notifications. */
  const val CHANNEL_ID = "heat-alerts"
  const val WATCH_CHANNEL_ID = "room-watch"

  fun ensureChannels(context: Context) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
    val nm = context.getSystemService(NotificationManager::class.java)
    if (nm.getNotificationChannel(CHANNEL_ID) == null) {
      nm.createNotificationChannel(
        NotificationChannel(CHANNEL_ID, "Heat alerts", NotificationManager.IMPORTANCE_HIGH).apply {
          description = "Heat alerts for the room you are in"
          enableVibration(true)
        },
      )
    }
    if (nm.getNotificationChannel(WATCH_CHANNEL_ID) == null) {
      nm.createNotificationChannel(
        NotificationChannel(WATCH_CHANNEL_ID, "Watching rooms", NotificationManager.IMPORTANCE_MIN).apply {
          description = "Shown while SilidSense keeps watching your paired rooms"
        },
      )
    }
  }

  fun smallIcon(context: Context): Int {
    val id = context.resources.getIdentifier("notification_icon", "drawable", context.packageName)
    return if (id != 0) id else context.applicationInfo.icon
  }

  private fun notificationId(bluetoothId: String, alertNumber: Long) = (bluetoothId + alertNumber).hashCode()

  fun show(context: Context, room: RoomTracker.PairedRoom, notice: AlertPolicy.Notice, title: String, body: String) {
    if (Build.VERSION.SDK_INT >= 33 &&
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    ) return
    ensureChannels(context)
    // Tapping opens the alert screen of that room in the app.
    val uri = Uri.parse("silidsense://alert?room=${Uri.encode(room.roomId)}&n=${notice.alertNumber}&kind=${notice.kind.name.lowercase()}")
    val open = Intent(Intent.ACTION_VIEW, uri).setPackage(context.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val pi = PendingIntent.getActivity(
      context, notificationId(room.bluetoothId, notice.alertNumber), open,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    val n = NotificationCompat.Builder(context, CHANNEL_ID)
      .setSmallIcon(smallIcon(context))
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setPriority(NotificationCompat.PRIORITY_HIGH)
      .setCategory(NotificationCompat.CATEGORY_ALARM)
      .setAutoCancel(true)
      .setContentIntent(pi)
      .setColor(if (notice.kind == AlertPolicy.Kind.NORMAL) 0xFF16A34A.toInt() else 0xFFDC2626.toInt())
      .build()
    try {
      NotificationManagerCompat.from(context).notify(notificationId(room.bluetoothId, notice.alertNumber), n)
    } catch (_: SecurityException) {
      // notifications not allowed
    }
  }

  fun cancelFor(context: Context, bluetoothId: String, alertNumber: Long) {
    NotificationManagerCompat.from(context).cancel(notificationId(bluetoothId, alertNumber))
  }
}
