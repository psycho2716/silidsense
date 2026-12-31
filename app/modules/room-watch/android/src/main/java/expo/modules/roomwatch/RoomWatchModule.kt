package expo.modules.roomwatch

import android.content.Context
import androidx.core.os.bundleOf
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class PairedRoomRecord : Record {
  @Field var bluetoothId: String = ""
  @Field var roomId: String = ""
  @Field var roomName: String = ""
  @Field var signalLimit: Int = -75
}

class RoomWatchModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private var provisioner: Provisioner? = null

  override fun definition() = ModuleDefinition {
    Name("RoomWatch")

    Events("onAdvert", "onRoomChanged", "onSetup")

    OnCreate {
      WatchEngine.listener = { name, body -> sendEvent(name, body) }
    }

    OnDestroy {
      provisioner?.close()
      WatchEngine.listener = null
    }

    /** Admin: connect to the device whose setup QR code was scanned. */
    Function("setupConnect") { deviceName: String, secretHex: String ->
      val secret = SetupProtocol.hex(secretHex)?.takeIf { it.size == 16 } ?: return@Function false
      val p = provisioner ?: Provisioner(context) { sendEvent("onSetup", bundleOf(*it.toList().toTypedArray())) }
      provisioner = p
      runCatching { p.connect(deviceName, secret) }.getOrDefault(false)
    }

    /** One setup message (JSON), encrypted here. */
    Function("setupSend") { json: String ->
      runCatching { provisioner?.send(json) == true }.getOrDefault(false)
    }

    Function("setupClose") {
      provisioner?.close()
    }

    /** Paired rooms to recognise; everything else is ignored. */
    Function("setPairedRooms") { rooms: List<PairedRoomRecord> ->
      val store = WatchStore(context)
      store.pairedRooms = rooms
        .filter { Regex("^[0-9a-fA-F]{8}$").matches(it.bluetoothId) }
        .map { RoomTracker.PairedRoom(it.bluetoothId.lowercase(), it.signalLimit.coerceIn(-100, -30), it.roomId, it.roomName) }
    }

    /** Starts background watching. Returns false if Bluetooth is off or permission is missing. */
    Function("startWatching") {
      val store = WatchStore(context)
      store.watching = true
      Notifier.ensureChannels(context)
      if (store.foregroundMode) {
        WatchService.start(context)
        true
      } else {
        Scanner.startBackground(context)
      }
    }

    Function("stopWatching") {
      val store = WatchStore(context)
      store.watching = false
      WatchService.stop(context)
      Scanner.stopBackground(context)
    }

    /** The "watching rooms" notification fallback for phones that stop background scans. */
    Function("setForegroundMode") { enabled: Boolean ->
      val store = WatchStore(context)
      store.foregroundMode = enabled
      if (store.watching) {
        if (enabled) WatchService.start(context) else {
          WatchService.stop(context)
          Scanner.startBackground(context)
        }
      }
    }

    Function("getStatus") {
      val store = WatchStore(context)
      val tracker = RoomTracker(store.pairedRooms).apply { restore(store.trackerState) }
      mapOf(
        "watching" to store.watching,
        "foregroundMode" to store.foregroundMode,
        "bluetoothOn" to Scanner.bluetoothOn(context),
        "permission" to Scanner.hasScanPermission(context),
        "currentRoom" to tracker.tick(System.currentTimeMillis()),
      )
    }

    /** Latest broadcast of each paired room seen by this phone. */
    Function("getLatest") {
      val o = WatchStore(context).latest()
      o.keys().asSequence().map { k ->
        val a = o.getJSONObject(k)
        mapOf(
          "bluetoothId" to a.getString("bluetoothId"),
          "heatIndexC" to (if (a.isNull("heatIndexC")) null else a.getDouble("heatIndexC")),
          "limitC" to a.getDouble("limitC"),
          "flags" to a.getInt("flags"),
          "alertNumber" to a.getLong("alertNumber").toDouble(),
          "level" to (if (a.isNull("level")) null else a.getInt("level")),
          "rssi" to a.getInt("rssi"),
          "seenAt" to a.getLong("seenAt").toDouble(),
        )
      }.toList()
    }

    /** Stops reminders on this phone for that alert. */
    Function("acknowledge") { bluetoothId: String, alertNumber: Double ->
      WatchEngine.acknowledge(context, bluetoothId, alertNumber.toLong())
    }

    /** "Send test alert": checks that notifications reach this phone. */
    Function("showTestAlert") { roomName: String ->
      val room = RoomTracker.PairedRoom("00000000", -75, "", roomName)
      Notifier.show(
        context, room, AlertPolicy.Notice(AlertPolicy.Kind.ALERT, System.currentTimeMillis() / 1000),
        "Test alert", "This is how a heat alert for $roomName will look.",
      )
    }

    /** Signing out: forget rooms and stop watching. */
    Function("reset") {
      WatchService.stop(context)
      Scanner.stopBackground(context)
      WatchStore(context).clearAll()
    }
  }
}
