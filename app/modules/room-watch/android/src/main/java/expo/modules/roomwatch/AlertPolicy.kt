package expo.modules.roomwatch

import org.json.JSONArray
import org.json.JSONObject

/**
 * What the phone shows for the room the teacher is in. Same rules as
 * src/lib/alertPolicy.ts (tested against shared/alert_policy_cases.json).
 */
object AlertPolicy {
  const val REMINDER_MS = 30 * 60_000L

  data class Signal(
    val heatIndexC: Double?,
    val limitC: Double,
    val alertOpen: Boolean,
    val alertNumber: Long,
    val quietHours: Boolean,
  )

  data class State(
    val notifiedAlert: Long = 0,
    val lastNoticeAt: Long = 0,
    val acknowledged: List<Long> = emptyList(),
    val closedNoticeFor: Long = 0,
  ) {
    fun toJson(): JSONObject = JSONObject().apply {
      put("notifiedAlert", notifiedAlert)
      put("lastNoticeAt", lastNoticeAt)
      put("acknowledged", JSONArray(acknowledged))
      put("closedNoticeFor", closedNoticeFor)
    }

    companion object {
      fun fromJson(o: JSONObject?): State {
        if (o == null) return State()
        val a = o.optJSONArray("acknowledged") ?: JSONArray()
        return State(
          o.optLong("notifiedAlert"), o.optLong("lastNoticeAt"),
          (0 until a.length()).map { a.getLong(it) }, o.optLong("closedNoticeFor"),
        )
      }
    }
  }

  enum class Kind { ALERT, REMINDER, NORMAL }
  data class Notice(val kind: Kind, val alertNumber: Long)

  fun decide(state: State, s: Signal, isCurrentRoom: Boolean, now: Long): Pair<State, Notice?> {
    if (!isCurrentRoom || s.quietHours) return state to null
    if (s.alertOpen && s.alertNumber > 0) {
      if (s.alertNumber != state.notifiedAlert) {
        return state.copy(notifiedAlert = s.alertNumber, lastNoticeAt = now) to Notice(Kind.ALERT, s.alertNumber)
      }
      val atLimit = s.heatIndexC != null && s.heatIndexC >= s.limitC
      val acked = s.alertNumber in state.acknowledged
      if (atLimit && !acked && now - state.lastNoticeAt >= REMINDER_MS) {
        return state.copy(lastNoticeAt = now) to Notice(Kind.REMINDER, s.alertNumber)
      }
      return state to null
    }
    if (!s.alertOpen && s.alertNumber > 0 && s.alertNumber == state.notifiedAlert &&
      state.closedNoticeFor != s.alertNumber
    ) {
      return state.copy(closedNoticeFor = s.alertNumber) to Notice(Kind.NORMAL, s.alertNumber)
    }
    return state to null
  }

  fun acknowledge(state: State, alertNumber: Long): State =
    if (alertNumber in state.acknowledged) state
    else state.copy(acknowledged = (state.acknowledged + alertNumber).takeLast(20))

  private fun fmt(v: Double?) = if (v == null) "–" else "%.1f °C".format(java.util.Locale.US, v)
  private fun fmtLimit(v: Double) =
    if (v == Math.rint(v)) "${v.toInt()} °C" else "%.1f °C".format(java.util.Locale.US, v)

  fun text(n: Notice, roomName: String, s: Signal): Pair<String, String> = when (n.kind) {
    Kind.ALERT -> "$roomName: heat alert" to "$roomName heat index is ${fmt(s.heatIndexC)}, limit ${fmtLimit(s.limitC)}"
    Kind.REMINDER -> "$roomName: still too hot" to "$roomName heat index is ${fmt(s.heatIndexC)}, limit ${fmtLimit(s.limitC)}. Tap to respond."
    Kind.NORMAL -> "$roomName: back to normal" to "$roomName heat index is back to ${fmt(s.heatIndexC)}"
  }
}
