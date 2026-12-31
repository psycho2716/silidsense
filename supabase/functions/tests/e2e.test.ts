// End-to-end tests against the local Supabase stack (npx supabase start):
// real HTTP requests to the deployed-locally Edge Functions, the real
// database and Auth, and a mock Expo push server on :9555
// (supabase/functions/.env: EXPO_PUSH_URL=http://host.docker.internal:9555/push).
//
//   cd supabase/functions && deno task test
//
// Skipped automatically when the local stack is not running.
import { assert, assertEquals } from "@std/assert";

const API = Deno.env.get("SUPABASE_API_URL") ?? "http://127.0.0.1:54321";
const DB = Deno.env.get("SUPABASE_DB_URL") ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
async function localKeys(): Promise<{ secret: string; publishable: string }> {
  // Read the local stack's keys at run time (never stored in the repository).
  const root = new URL("../../../", import.meta.url).pathname;
  const out = await new Deno.Command("npx", { args: ["supabase", "status", "-o", "json"], cwd: root, stderr: "null" }).output();
  const text = new TextDecoder().decode(out.stdout);
  const j = JSON.parse(text.slice(text.indexOf("{")));
  return { secret: j.SECRET_KEY, publishable: j.PUBLISHABLE_KEY };
}
const keys = Deno.env.get("SUPABASE_SECRET_KEY")
  ? { secret: Deno.env.get("SUPABASE_SECRET_KEY")!, publishable: Deno.env.get("SUPABASE_PUBLISHABLE_KEY")! }
  : await localKeys().catch(() => ({ secret: "", publishable: "" }));
const SECRET = keys.secret;
const PUBLISHABLE = keys.publishable;

const stackUp = !!PUBLISHABLE && await fetch(`${API}/auth/v1/health`, { headers: { apikey: PUBLISHABLE } })
  .then((r) => { r.body?.cancel(); return r.ok; }).catch(() => false);

async function sql(query: string): Promise<string> {
  const out = await new Deno.Command("psql", { args: [DB, "-At", "-v", "ON_ERROR_STOP=1", "-c", query] }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
  return new TextDecoder().decode(out.stdout).trim();
}

async function createUser(email: string, name: string, emp: string) {
  const res = await fetch(`${API}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: SECRET, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Test-password-123", email_confirm: true, user_metadata: { full_name: name, employee_no: emp } }),
  });
  const text = await res.text();
  assert(res.ok, `create user ${email}: ${res.status} ${text}`);
}

async function signIn(email: string): Promise<string> {
  const res = await fetch(`${API}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: PUBLISHABLE, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: "Test-password-123" }),
  });
  const j = await res.json();
  assert(j.access_token, `sign in ${email}`);
  return j.access_token;
}

const postReadings = (key: string, body: unknown) =>
  fetch(`${API}/functions/v1/readings`, {
    method: "POST",
    headers: { "x-device-key": key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const classAction = (token: string | null, body: unknown) =>
  fetch(`${API}/functions/v1/class-action`, {
    method: "POST",
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), apikey: PUBLISHABLE, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const reading = (t: number, hi: number, num = 0, open = false) => {
  // temperature/humidity pairs that give the wanted heat index
  const pairs: Record<string, [number, number]> = { "40.4": [32, 70], "43.0": [33, 69], "37.1": [32, 60] };
  const [temperature_c, humidity_pct] = pairs[hi.toFixed(1)];
  return { recorded_at: t, temperature_c, humidity_pct, heat_index_c: hi, alert_number: num, alert_open: open };
};

Deno.test({
  name: "readings + class-action functions end to end",
  ignore: !stackUp,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn(t) {
    // --- mock Expo push service
    const pushes: Array<{ to: string; title: string; body: string }> = [];
    const mock = Deno.serve({ hostname: "0.0.0.0", port: 9555, onListen() {} }, async (req) => {
      const msgs = await req.json();
      pushes.push(...msgs);
      return Response.json({ data: msgs.map(() => ({ status: "ok", id: crypto.randomUUID() })) });
    });

    // --- clean slate for the test rows
    await sql(`delete from auth.users where email like '%@e2e.test'; delete from public.rooms where name like 'E2E %';`);
    const [roomId, deviceKey, pairingCode] = (await sql(
      `select room_id || '|' || device_key || '|' || pairing_code from app_private.create_room_with_device('E2E Room 1')`,
    )).split("|");
    await createUser("admin@e2e.test", "E2E Admin", "E2E-A");
    await createUser("teacher@e2e.test", "E2E Teacher", "E2E-T");
    await createUser("other@e2e.test", "E2E Other", "E2E-O");
    await sql(`select app_private.promote_to_admin('admin@e2e.test');
      update public.profiles set status = 'approved' where employee_no in ('E2E-T', 'E2E-O');`);
    const adminToken = await signIn("admin@e2e.test");
    const teacherToken = await signIn("teacher@e2e.test");
    const otherToken = await signIn("other@e2e.test");

    // admin registers the phone's push token, teacher pairs
    const reg = await fetch(`${API}/rest/v1/rpc/register_push_token`, {
      method: "POST",
      headers: { apikey: PUBLISHABLE, Authorization: `Bearer ${adminToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_token: "ExponentPushToken[e2e-admin-phone-0001]" }),
    });
    assertEquals(reg.status, 204);
    const pair = await fetch(`${API}/rest/v1/rpc/pair_device`, {
      method: "POST",
      headers: { apikey: PUBLISHABLE, Authorization: `Bearer ${teacherToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_code: pairingCode }),
    });
    assertEquals(pair.status, 200);
    await pair.body?.cancel();

    const inHours = (await sql(`select app_private.in_monitoring_hours('${roomId}')`)) === "t";
    const now = Math.floor(Date.now() / 1000);

    await t.step("a wrong or missing device key is refused", async () => {
      for (const key of ["", "abc", "f".repeat(64)]) {
        const r = await postReadings(key, { readings: [] });
        assertEquals(r.status, 401);
        await r.body?.cancel();
      }
    });

    await t.step("only POST is accepted", async () => {
      const r = await fetch(`${API}/functions/v1/readings`, { headers: { "x-device-key": deviceKey } });
      assertEquals(r.status, 405);
      await r.body?.cancel();
    });

    await t.step("real readings are saved and the reply carries limit and class status", async () => {
      const r = await postReadings(deviceKey, { firmware: "1.0.0", sensor_ok: true, readings: [reading(now - 60, 40.4), reading(now - 30, 37.1)] });
      assertEquals(r.status, 200);
      const j = await r.json();
      assertEquals(j.accepted, 2);
      assertEquals(j.heat_index_limit, 42);
      assertEquals(j.class_cancelled, false);
      assertEquals(j.room_name, "E2E Room 1");
      assertEquals(j.monitor_start, "06:00");
      assert(/^[0-9a-f]{8}$/.test(j.bluetooth_id));
      assert(Math.abs(j.server_time - now) < 60);
      assertEquals(await sql(`select count(*) from readings where room_id = '${roomId}'`), "2");
      assertEquals(await sql(`select heat_index_c from readings where room_id = '${roomId}' order by recorded_at limit 1`), "40.4");
    });

    await t.step("resending after a Wi-Fi drop creates no duplicates", async () => {
      const r = await postReadings(deviceKey, { readings: [reading(now - 60, 40.4), reading(now - 30, 37.1)] });
      const j = await r.json();
      assertEquals(j.accepted, 0);
      assertEquals(j.duplicates, 2);
      assertEquals(await sql(`select count(*) from readings where room_id = '${roomId}'`), "2");
    });

    await t.step("invalid values are rejected, never stored", async () => {
      const r = await postReadings(deviceKey, { readings: [
        { ...reading(now - 20, 40.4), temperature_c: 75 },
        { ...reading(now - 15, 40.4), humidity_pct: 120 },
        { ...reading(now - 10, 40.4), heat_index_c: 55 },
      ] });
      const j = await r.json();
      assertEquals(j.rejected, 3);
      assertEquals(j.accepted, 0);
      const big = await postReadings(deviceKey, { readings: Array.from({ length: 121 }, (_, i) => reading(now - 1000 + i, 40.4)) });
      assertEquals(big.status, 422);
      await big.body?.cancel();
    });

    await t.step("heartbeat with a sensor problem updates the device status", async () => {
      const r = await postReadings(deviceKey, { firmware: "1.0.0", sensor_ok: false, readings: [] });
      assertEquals(r.status, 200);
      await r.body?.cancel();
      assertEquals(await sql(`select sensor_ok from devices where room_id = '${roomId}'`), "f");
    });

    await t.step(`alert opens; admin is pushed ${inHours ? "once" : "nothing (outside monitoring hours)"}`, async () => {
      pushes.length = 0;
      const n = now - 5;
      for (const body of [{ readings: [reading(now - 8, 43.0, n, true)] }, { readings: [reading(now - 4, 43.0, n, true)] }]) {
        const r = await postReadings(deviceKey, { sensor_ok: true, ...body });
        assertEquals(r.status, 200);
        await r.body?.cancel();
      }
      assertEquals(await sql(`select count(*) from alerts where room_id = '${roomId}' and closed_at is null`), "1");
      if (inHours) {
        assertEquals(pushes.length, 1, "one push for one alert");
        assertEquals(pushes[0].to, "ExponentPushToken[e2e-admin-phone-0001]");
        assertEquals(pushes[0].body, "E2E Room 1 heat index is 43.0 °C, limit 42.0 °C");
        assert((await sql(`select admin_notified_at from alerts where room_id = '${roomId}'`)) !== "");
      } else {
        assertEquals(pushes.length, 0);
        assertEquals(await sql(`select admin_notified_at is null from alerts where room_id = '${roomId}'`), "t");
      }
    });

    await t.step("class-action: auth and pairing are enforced", async () => {
      let r = await classAction(null, { action: "cancel", room_id: roomId });
      assertEquals(r.status, 401);
      await r.body?.cancel();
      r = await classAction("not-a-jwt", { action: "cancel", room_id: roomId });
      assertEquals(r.status, 401);
      await r.body?.cancel();
      r = await classAction(teacherToken, { action: "delete-everything", room_id: roomId });
      assertEquals(r.status, 400);
      await r.body?.cancel();
      r = await classAction(otherToken, { action: "cancel", room_id: roomId });
      assertEquals(r.status, 403, "teacher not paired with the room");
      await r.body?.cancel();
      r = await classAction(adminToken, { action: "cancel", room_id: roomId });
      assertEquals(r.status, 403, "admin cannot cancel classes");
      await r.body?.cancel();
    });

    await t.step(`class-action: paired teacher at Danger ${inHours ? "cancels and admin is pushed" : "is told it is outside monitoring hours"}`, async () => {
      pushes.length = 0;
      const r = await classAction(teacherToken, { action: "cancel", room_id: roomId });
      const j = await r.json();
      if (inHours) {
        assertEquals(r.status, 200);
        assertEquals(pushes.length, 1);
        assertEquals(pushes[0].title, "E2E Room 1: class cancelled");
        const dev = await postReadings(deviceKey, { readings: [reading(Math.floor(Date.now() / 1000), 43.0, now - 5, true)] });
        assertEquals((await dev.json()).class_cancelled, true, "device learns CLASS CANCELLED with its next reading");
        const resume = await classAction(teacherToken, { action: "resume", room_id: roomId });
        assertEquals(resume.status, 200);
        await resume.body?.cancel();
      } else {
        assertEquals(r.status, 409);
        assertEquals(j.message, "Outside monitoring hours");
      }
    });

    await t.step("the reply carries the pairing code for the screen, and a reset asked for in the app", async () => {
      let r = await postReadings(deviceKey, { readings: [] });
      let j = await r.json();
      assertEquals(j.pairing_code, pairingCode);
      assertEquals(j.reset, false);
      await sql(`update public.devices set reset_requested_at = now() where room_id = '${roomId}'`);
      r = await postReadings(deviceKey, { readings: [] });
      j = await r.json();
      assertEquals(j.reset, true);
    });

    await t.step("a disabled device is refused", async () => {
      await sql(`select app_private.set_device_disabled('E2E Room 1', true)`);
      const r = await postReadings(deviceKey, { readings: [] });
      assertEquals(r.status, 401);
      await r.body?.cancel();
    });

    await t.step("the device of a removed room is told to reset", async () => {
      await sql(`insert into public.retired_device_keys (key_hash)
        select d.key_hash from public.devices d join public.rooms r on r.id = d.room_id where r.name = 'E2E Room 1';
        delete from public.rooms where name = 'E2E Room 1';`);
      const r = await postReadings(deviceKey, { readings: [] });
      assertEquals(r.status, 200);
      assertEquals(await r.json(), { reset: true });
      await sql(`delete from public.retired_device_keys`);
    });

    await sql(`delete from auth.users where email like '%@e2e.test'; delete from public.rooms where name like 'E2E %';`);
    await mock.shutdown();
  },
});
