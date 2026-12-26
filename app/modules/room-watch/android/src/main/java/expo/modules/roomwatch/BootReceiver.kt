package expo.modules.roomwatch

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Restarts watching after a phone restart or an app update. */
class BootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
    val store = WatchStore(context)
    if (!store.watching) return
    if (store.foregroundMode) WatchService.start(context) else Scanner.startBackground(context)
  }
}
