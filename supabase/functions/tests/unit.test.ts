import { assert, assertEquals, assertThrows } from "@std/assert";
import { heatIndexC, round1 } from "../_shared/heat_index.ts";
import { isWellFormedDeviceKey, MAX_READINGS, parseUpload, sha256Hex, UploadError, validateReading } from "../_shared/validate.ts";
import { buildMessages, EXPO_PUSH_URL, messageText, sendExpoPush } from "../_shared/push.ts";

const fixture = JSON.parse(await Deno.readTextFile(new URL("../../../shared/heat_index_cases.json", import.meta.url)));
const NOW = 1798423200; // 2026-12-28 02:00 UTC

const reading = (over: Record<string, unknown> = {}) => ({
  recorded_at: NOW - 30, temperature_c: 32, humidity_pct: 70, heat_index_c: 40.4,
  alert_number: 0, alert_open: false, ...over,
});

Deno.test("heat index matches the NWS reference for 20 pairs within 0.1 C", () => {
  assertEquals(fixture.cases.length, 20);
  for (const c of fixture.cases) {
    const v = heatIndexC(c.temperature_c, c.humidity_pct);
    assert(Math.abs(v - c.heat_index_c) <= 0.1, `${c.temperature_c}/${c.humidity_pct}: ${v} vs ${c.heat_index_c}`);
  }
  assertEquals(round1(heatIndexC(32, 70)), 40.4);
});

Deno.test("valid reading is accepted and the server's heat index is stored", () => {
  const r = validateReading(reading({ heat_index_c: 40.3 }), NOW);
  assertEquals(r?.heat_index_c, 40.4);
});

Deno.test("out-of-range values are rejected (0-60 C, 0-100 %)", () => {
  for (const bad of [
    { temperature_c: -1 }, { temperature_c: 60.5 }, { humidity_pct: -0.1 }, { humidity_pct: 101 },
    { temperature_c: "32" }, { temperature_c: null }, { humidity_pct: Number.NaN },
  ]) assertEquals(validateReading(reading(bad), NOW), null, JSON.stringify(bad));
});

Deno.test("heat index inconsistent with temperature/humidity is rejected", () => {
  assertEquals(validateReading(reading({ heat_index_c: 50 }), NOW), null);
});

Deno.test("timestamps: too old, in the future or not integers are rejected", () => {
  assertEquals(validateReading(reading({ recorded_at: NOW - 4 * 3600 }), NOW), null);
  assertEquals(validateReading(reading({ recorded_at: NOW + 600 }), NOW), null);
  assertEquals(validateReading(reading({ recorded_at: NOW + 0.5 }), NOW), null);
  assert(validateReading(reading({ recorded_at: NOW - 3600 }), NOW)); // 1 h offline buffer
});

Deno.test("alert fields are checked", () => {
  assertEquals(validateReading(reading({ alert_open: true, alert_number: 0 }), NOW), null);
  assertEquals(validateReading(reading({ alert_number: -5 }), NOW), null);
  assertEquals(validateReading(reading({ alert_open: "yes" }), NOW), null);
  assert(validateReading(reading({ alert_open: true, alert_number: 1798423000 }), NOW));
});

Deno.test("upload: duplicates in one batch are dropped, order is by time", () => {
  const p = parseUpload({ readings: [reading({ recorded_at: NOW - 10 }), reading({ recorded_at: NOW - 40 }), reading({ recorded_at: NOW - 10 })] }, NOW);
  assertEquals(p.readings.map((r) => r.recorded_at), [NOW - 40, NOW - 10]);
  assertEquals(p.rejected, 1);
});

Deno.test("upload: structure errors", () => {
  assertThrows(() => parseUpload([], NOW), UploadError);
  assertThrows(() => parseUpload({ readings: "x" }, NOW), UploadError);
  assertThrows(() => parseUpload({ readings: Array(MAX_READINGS + 1).fill(reading()) }, NOW), UploadError);
  const hb = parseUpload({ sensor_ok: false, firmware: "1.0.0" }, NOW);
  assertEquals(hb.readings.length, 0);
  assertEquals(hb.sensorOk, false);
});

Deno.test("device key format and hashing", async () => {
  assert(!isWellFormedDeviceKey(null));
  assert(!isWellFormedDeviceKey("short"));
  assert(!isWellFormedDeviceKey("G".repeat(64)));
  assert(isWellFormedDeviceKey("a".repeat(64)));
  assertEquals(await sha256Hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

Deno.test("push text names the room, heat index and limit", () => {
  const t = messageText({ alert_id: "x", kind: "opened", heat_index_c: 42.3 }, "Room 204", 42);
  assertEquals(t.body, "Room 204 heat index is 42.3 °C, limit 42.0 °C");
  assertEquals(messageText({ alert_id: "x", kind: "closed", heat_index_c: 39 }, "Room 204", 42).title, "Room 204: back to normal");
  assertEquals(messageText({ alert_id: "x", kind: "cancelled", heat_index_c: 43 }, "Room 204", 42).title, "Room 204: class cancelled");
});

Deno.test("push: one message per admin token per notification", () => {
  const m = buildMessages(["ExponentPushToken[a]", "ExponentPushToken[b]"],
    [{ alert_id: "1", kind: "opened", heat_index_c: 43 }], { id: "r", name: "Room 1", limit: 42 });
  assertEquals(m.length, 2);
  assertEquals(m[0].channelId, "heat-alerts");
  assertEquals(m[0].data, { type: "opened", alert_id: "1", room_id: "r" });
});

Deno.test("push: sends to Expo, chunks by 100, reports unregistered tokens", async () => {
  const calls: unknown[][] = [];
  const fake: typeof fetch = (url, init) => {
    assertEquals(String(url), EXPO_PUSH_URL);
    const body = JSON.parse(String(init!.body));
    calls.push(body);
    const data = body.map((_: unknown, i: number) =>
      i === 0 ? { status: "error", details: { error: "DeviceNotRegistered" } } : { status: "ok" });
    return Promise.resolve(new Response(JSON.stringify({ data })));
  };
  const tokens = Array.from({ length: 150 }, (_, i) => `ExponentPushToken[t${i}]`);
  const msgs = buildMessages(tokens, [{ alert_id: "1", kind: "opened", heat_index_c: 43 }], { id: "r", name: "R", limit: 42 });
  const res = await sendExpoPush(msgs, fake);
  assertEquals(calls.length, 2);
  assert(res.ok);
  assertEquals(res.invalidTokens, ["ExponentPushToken[t0]", "ExponentPushToken[t100]"]);
});

Deno.test("push: network failure is reported so the next reading retries", async () => {
  const res = await sendExpoPush(buildMessages(["ExponentPushToken[a]"], [{ alert_id: "1", kind: "opened", heat_index_c: 1 }],
    { id: "r", name: "R", limit: 42 }), () => Promise.reject(new Error("offline")));
  assertEquals(res.ok, false);
});
