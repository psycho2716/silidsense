package expo.modules.roomwatch

import org.json.JSONObject

/**
 * Which paired room the teacher is in. Same rules as src/lib/roomTracker.ts
 * (tested against the same shared/room_tracker_cases.json): the strongest
 * paired signal that passes its room's setting for 30 s is the current room;
 * 2 minutes without that signal and the teacher has left. Computed on the
 * phone only and never uploaded.
 */
class RoomTracker(rooms: List<PairedRoom> = emptyList()) {
  data class PairedRoom(val bluetoothId: String, val signalLimit: Int, val roomId: String = "", val roomName: String = "")

  private class Track(var passingSince: Long?, var lastPassingAt: Long?, var rssi: Double?)

  private var rooms: Map<String, PairedRoom> = emptyMap()
  private val tracks = HashMap<String, Track>()
  var current: String? = null
    private set

  init {
    setRooms(rooms)
  }

  fun setRooms(list: List<PairedRoom>) {
    rooms = list.associateBy { it.bluetoothId.lowercase() }
    tracks.keys.retainAll(rooms.keys)
    if (current != null && current !in rooms) current = null
  }

  fun observe(bluetoothId: String, rssi: Int, now: Long) {
    val id = bluetoothId.lowercase()
    val room = rooms[id] ?: return // unpaired sensor
    val t = tracks.getOrPut(id) { Track(null, null, null) }
    val smoothed = t.rssi?.let { it + RSSI_ALPHA * (rssi - it) } ?: rssi.toDouble()
    t.rssi = smoothed
    if (smoothed >= room.signalLimit) {
      val last = t.lastPassingAt
      if (t.passingSince == null || last == null || now - last > GAP_MS) t.passingSince = now
      t.lastPassingAt = now
    } else {
      t.passingSince = null
    }
    evaluate(now)
  }

  fun tick(now: Long): String? {
    evaluate(now)
    return current
  }

  private fun qualified(id: String, now: Long): Boolean {
    val t = tracks[id] ?: return false
    val since = t.passingSince ?: return false
    val last = t.lastPassingAt ?: return false
    return now - last <= GAP_MS && last - since >= QUALIFY_MS
  }

  private fun evaluate(now: Long) {
    current?.let { cur ->
      val last = tracks[cur]?.lastPassingAt
      if (last == null || now - last >= LEAVE_MS) current = null
    }
    var best: String? = null
    var bestRssi = Double.NEGATIVE_INFINITY
    for ((id, t) in tracks) {
      val r = t.rssi ?: continue
      if (!qualified(id, now)) continue
      if (r > bestRssi) {
        best = id
        bestRssi = r
      }
    }
    if (best != null && best != current) {
      val cur = current
      val curRssi = cur?.let { tracks[it]?.rssi }
      val curQualified = cur != null && qualified(cur, now)
      if (!curQualified || curRssi == null || bestRssi > curRssi) current = best
    }
  }

  // ---- persistence: a broadcast receiver starts fresh each time
  fun toJson(): JSONObject {
    val o = JSONObject()
    o.put("current", current ?: JSONObject.NULL)
    val tj = JSONObject()
    for ((id, t) in tracks) {
      tj.put(id, JSONObject().apply {
        put("since", t.passingSince ?: JSONObject.NULL)
        put("last", t.lastPassingAt ?: JSONObject.NULL)
        put("rssi", t.rssi ?: JSONObject.NULL)
      })
    }
    o.put("tracks", tj)
    return o
  }

  fun restore(o: JSONObject) {
    val tj = o.optJSONObject("tracks") ?: JSONObject()
    tracks.clear()
    for (id in tj.keys()) {
      if (id !in rooms) continue
      val t = tj.getJSONObject(id)
      tracks[id] = Track(
        if (t.isNull("since")) null else t.getLong("since"),
        if (t.isNull("last")) null else t.getLong("last"),
        if (t.isNull("rssi")) null else t.getDouble("rssi"),
      )
    }
    val c = if (o.isNull("current")) null else o.optString("current")
    current = if (c != null && c in rooms) c else null
  }

  companion object {
    const val QUALIFY_MS = 30_000L
    const val LEAVE_MS = 120_000L
    const val GAP_MS = 20_000L
    const val RSSI_ALPHA = 0.3
  }
}
