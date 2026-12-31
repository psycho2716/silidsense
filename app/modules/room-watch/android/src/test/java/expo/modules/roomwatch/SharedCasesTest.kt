package expo.modules.roomwatch

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import java.io.File

/**
 * Runs the same scenarios as the app Jest tests (the JSON files in shared), so the
 * background (Kotlin) and in-app (TypeScript) rules cannot drift apart.
 */
class SharedCasesTest {
  private fun shared(name: String): JSONObject {
    var dir: File? = File(System.getProperty("user.dir")!!).absoluteFile
    while (dir != null) {
      val f = File(dir, "shared/$name")
      if (f.exists()) return JSONObject(f.readText())
      dir = dir.parentFile
    }
    error("shared/$name not found")
  }

  @Test
  fun roomTrackerCases() {
    val root = shared("room_tracker_cases.json")
    val ra = root.getJSONArray("rooms")
    val rooms = (0 until ra.length()).map {
      val o = ra.getJSONObject(it)
      RoomTracker.PairedRoom(o.getString("bluetoothId"), o.getInt("signalLimit"))
    }
    val cases = root.getJSONArray("cases")
    for (i in 0 until cases.length()) {
      val c = cases.getJSONObject(i)
      val events = mutableListOf<Triple<Long, String, Int>>()
      val series = c.getJSONArray("series")
      for (s in 0 until series.length()) {
        val o = series.getJSONObject(s)
        var t = o.getLong("from")
        while (t <= o.getLong("to")) {
          events.add(Triple(t, o.getString("id"), o.getInt("rssi")))
          t += o.getLong("step")
        }
      }
      events.sortBy { it.first } // stable, like the JS sort
      // Round-trip the state through JSON between sightings, as the
      // background receiver does.
      var state = JSONObject()
      var idx = 0
      val checks = c.getJSONArray("checks")
      for (k in 0 until checks.length()) {
        val chk = checks.getJSONObject(k)
        val at = chk.getLong("t")
        while (idx < events.size && events[idx].first <= at) {
          val tr = RoomTracker(rooms).apply { restore(state) }
          tr.observe(events[idx].second, events[idx].third, events[idx].first)
          state = tr.toJson()
          idx++
        }
        val tr = RoomTracker(rooms).apply { restore(state) }
        val expect = if (chk.isNull("expect")) null else chk.getString("expect")
        assertEquals("${c.getString("name")} @ $at", expect, tr.tick(at))
      }
    }
  }

  @Test
  fun alertPolicyCases() {
    val cases = shared("alert_policy_cases.json").getJSONArray("cases")
    for (i in 0 until cases.length()) {
      val c = cases.getJSONObject(i)
      var state = AlertPolicy.State()
      val steps = c.getJSONArray("steps")
      for (k in 0 until steps.length()) {
        val s = steps.getJSONObject(k)
        if (s.has("ack")) {
          state = AlertPolicy.acknowledge(state, s.getLong("ack"))
          continue
        }
        val sig = s.getJSONObject("signal")
        val signal = AlertPolicy.Signal(
          if (sig.isNull("heatIndexC")) null else sig.getDouble("heatIndexC"),
          sig.getDouble("limitC"), sig.getBoolean("alertOpen"), sig.getLong("alertNumber"), sig.getBoolean("quietHours"),
        )
        // persisted between steps, as on the phone
        state = AlertPolicy.State.fromJson(state.toJson())
        val (next, notice) = AlertPolicy.decide(state, signal, s.getBoolean("current"), s.getLong("t"))
        state = next
        val expect = if (s.isNull("expect")) null else s.getString("expect")
        assertEquals("${c.getString("name")} step $k", expect, notice?.kind?.name?.lowercase())
      }
    }
  }

  @Test
  fun decodesFirmwarePayload() {
    // Same bytes as the firmware and Jest tests, without the company id.
    val data = intArrayOf(0x53, 0x53, 1, 0xa1, 0xb2, 0xc3, 0xd4, 0xa7, 0x01, 0xa4, 0x01, 0x11, 0x40, 0x9c, 0x52, 0x69, 3)
      .map { it.toByte() }.toByteArray()
    val a = AdvertDecoder.decode(data)
    assertNotNull(a)
    assertEquals("a1b2c3d4", a!!.bluetoothId)
    assertEquals(42.3, a.heatIndexC!!, 1e-9)
    assertEquals(42.0, a.limitC, 1e-9)
    assertEquals(true, a.alertOpen)
    assertEquals(true, a.wifiOk)
    assertEquals(0x69529c40L, a.alertNumber)
    assertEquals(3, a.level)
    assertNull(AdvertDecoder.decode(data.copyOf(10)))
    val other = data.clone().also { it[0] = 0x58 }
    assertNull(AdvertDecoder.decode(other))
  }

  @Test
  fun notificationText() {
    val s = AlertPolicy.Signal(42.3, 42.0, true, 1, false)
    val (title, body) = AlertPolicy.text(AlertPolicy.Notice(AlertPolicy.Kind.ALERT, 1), "Room 204", s)
    assertEquals("Room 204: heat alert", title)
    assertEquals("Room 204 heat index is 42.3 °C, limit 42 °C", body)
  }

  @Test
  fun setupMessages() {
    val v = shared("setup_cases.json")
    val secret = SetupProtocol.hex(v.getString("secretHex"))!!
    val sealed = SetupProtocol.seal(secret, v.getString("plain").toByteArray(), SetupProtocol.hex(v.getString("nonceHex"))!!)
    assertEquals(v.getString("sealedHex"), sealed.joinToString("") { "%02x".format(it) })
    val frames = SetupProtocol.frames(sealed, 20)
    assertEquals(true, frames.all { it.size <= 20 })
    assertEquals(List(frames.size - 1) { 1 } + 0, frames.map { it[0].toInt() })
    assertEquals(sealed.toList(), frames.flatMap { it.drop(1) })
    assertNull(SetupProtocol.hex("xyz"))
  }
}
