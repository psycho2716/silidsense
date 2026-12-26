package expo.modules.roomwatch

import android.bluetooth.le.ScanResult
import android.content.Context

/**
 * Turns scan results into the current room and the teacher's notifications.
 * Runs in the background broadcast receiver, in the foreground service and
 * while the app is open; state lives in WatchStore so all three agree.
 */
object WatchEngine {
  /** Set by the module while the app is running, to stream updates to JS. */
  @Volatile var listener: ((event: String, body: Map<String, Any?>) -> Unit)? = null

  @Synchronized
  fun process(context: Context, results: List<ScanResult>, now: Long = System.currentTimeMillis()) {
    val store = WatchStore(context)
    val rooms = store.pairedRooms
    if (rooms.isEmpty()) return
    val byId = rooms.associateBy { it.bluetoothId }
    val tracker = RoomTracker(rooms).apply { restore(store.trackerState) }
    val before = tracker.current
    val latest = HashMap<String, Advert>()

    for (r in results) {
      val data = r.scanRecord?.getManufacturerSpecificData(AdvertDecoder.COMPANY_ID) ?: continue
      val a = AdvertDecoder.decode(data) ?: continue
      if (a.bluetoothId !in byId) continue // unpaired sensor: ignored
      tracker.observe(a.bluetoothId, r.rssi, now)
      latest[a.bluetoothId] = a
      store.saveLatest(a, r.rssi, now)
      listener?.invoke("onAdvert", advertMap(a, r.rssi, now))
    }
    val current = tracker.tick(now)
    store.trackerState = tracker.toJson()
    if (current != before) listener?.invoke("onRoomChanged", mapOf("bluetoothId" to current))

    // Notifications only for the room the teacher is in.
    val cur = current ?: return
    val a = latest[cur] ?: return
    val room = byId[cur] ?: return
    val signal = AlertPolicy.Signal(a.heatIndexC, a.limitC, a.alertOpen, a.alertNumber, a.quietHours)
    val (next, notice) = AlertPolicy.decide(store.policyState(cur), signal, true, now)
    store.setPolicyState(cur, next)
    if (notice != null) {
      val (title, body) = AlertPolicy.text(notice, room.roomName.ifBlank { "Your room" }, signal)
      Notifier.show(context, room, notice, title, body)
    }
  }

  fun acknowledge(context: Context, bluetoothId: String, alertNumber: Long) {
    val store = WatchStore(context)
    val id = bluetoothId.lowercase()
    store.setPolicyState(id, AlertPolicy.acknowledge(store.policyState(id), alertNumber))
    Notifier.cancelFor(context, id, alertNumber)
  }

  fun advertMap(a: Advert, rssi: Int, seenAt: Long): Map<String, Any?> = mapOf(
    "bluetoothId" to a.bluetoothId, "heatIndexC" to a.heatIndexC, "limitC" to a.limitC,
    "alertOpen" to a.alertOpen, "classCancelled" to a.classCancelled, "sensorError" to a.sensorError,
    "quietHours" to a.quietHours, "wifiOk" to a.wifiOk, "alertNumber" to a.alertNumber.toDouble(),
    "level" to a.level, "rssi" to rssi, "seenAt" to seenAt.toDouble(),
  )
}
