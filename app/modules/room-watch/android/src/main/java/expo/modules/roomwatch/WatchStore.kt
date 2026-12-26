package expo.modules.roomwatch

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Small persistent state (SharedPreferences). Holds no account data. */
class WatchStore(context: Context) {
  private val prefs = context.applicationContext.getSharedPreferences("silidsense_roomwatch", Context.MODE_PRIVATE)

  var pairedRooms: List<RoomTracker.PairedRoom>
    get() {
      val a = JSONArray(prefs.getString("rooms", "[]"))
      return (0 until a.length()).map {
        val o = a.getJSONObject(it)
        RoomTracker.PairedRoom(
          o.getString("bluetoothId").lowercase(), o.optInt("signalLimit", -75),
          o.optString("roomId"), o.optString("roomName"),
        )
      }
    }
    set(list) {
      val a = JSONArray()
      list.forEach {
        a.put(JSONObject().apply {
          put("bluetoothId", it.bluetoothId.lowercase()); put("signalLimit", it.signalLimit)
          put("roomId", it.roomId); put("roomName", it.roomName)
        })
      }
      prefs.edit().putString("rooms", a.toString()).apply()
    }

  var watching: Boolean
    get() = prefs.getBoolean("watching", false)
    set(v) = prefs.edit().putBoolean("watching", v).apply()

  var foregroundMode: Boolean
    get() = prefs.getBoolean("foreground", false)
    set(v) = prefs.edit().putBoolean("foreground", v).apply()

  var trackerState: JSONObject
    get() = JSONObject(prefs.getString("tracker", "{}") ?: "{}")
    set(v) = prefs.edit().putString("tracker", v.toString()).apply()

  fun policyState(id: String): AlertPolicy.State =
    AlertPolicy.State.fromJson(JSONObject(prefs.getString("policy", "{}") ?: "{}").optJSONObject(id))

  fun setPolicyState(id: String, s: AlertPolicy.State) {
    val all = JSONObject(prefs.getString("policy", "{}") ?: "{}")
    all.put(id, s.toJson())
    prefs.edit().putString("policy", all.toString()).apply()
  }

  /** Last broadcast of each paired room, for the app screen. */
  fun saveLatest(a: Advert, rssi: Int, now: Long) {
    val all = JSONObject(prefs.getString("latest", "{}") ?: "{}")
    all.put(a.bluetoothId, JSONObject().apply {
      put("bluetoothId", a.bluetoothId); put("heatIndexC", a.heatIndexC ?: JSONObject.NULL)
      put("limitC", a.limitC); put("flags", a.flags); put("alertNumber", a.alertNumber)
      put("level", a.level ?: JSONObject.NULL); put("rssi", rssi); put("seenAt", now)
    })
    prefs.edit().putString("latest", all.toString()).apply()
  }

  fun latest(): JSONObject = JSONObject(prefs.getString("latest", "{}") ?: "{}")

  fun clearAll() = prefs.edit().clear().apply()
}
