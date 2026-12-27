// Demo data for the LOCAL stack only (npx supabase start):
//   deno run --allow-net --allow-run --allow-env --allow-read supabase/scripts/dev_seed.ts
// Creates 4 rooms like the plan's example, an admin, an approved teacher
// paired with two rooms, a pending request, an hour of readings and an open
// alert in Room 204. Refuses to run against anything but 127.0.0.1.
const API = "http://127.0.0.1:54321";
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
async function localKeys(): Promise<{ secret: string; publishable: string }> {
  // Read the local stack's keys at run time (never stored in the repository).
  const root = new URL("../../", import.meta.url).pathname;
  const out = await new Deno.Command("npx", { args: ["supabase", "status", "-o", "json"], cwd: root, stderr: "null" }).output();
  const text = new TextDecoder().decode(out.stdout);
  const j = JSON.parse(text.slice(text.indexOf("{")));
  return { secret: j.SECRET_KEY, publishable: j.PUBLISHABLE_KEY };
}
// CI passes the local stack's key in SUPABASE_SECRET_KEY (still the local stack only).
const SECRET = Deno.env.get("SUPABASE_SECRET_KEY") || (await localKeys()).secret;
const PASSWORD = "Demo-password-1";

async function sql(q: string): Promise<string> {
  const out = await new Deno.Command("psql", { args: [DB, "-At", "-v", "ON_ERROR_STOP=1", "-c", q] }).output();
  if (!out.success) throw new Error(new TextDecoder().decode(out.stderr));
  return new TextDecoder().decode(out.stdout).trim();
}

async function user(email: string, name: string, emp: string) {
  const r = await fetch(`${API}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: SECRET, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: name, employee_no: emp } }),
  });
  if (!r.ok && !(await r.text()).includes("already")) throw new Error(`user ${email}`);
}

await sql(`delete from auth.users where email like '%@demo.test'; delete from public.rooms where name in ('Room 201','Room 202','Room 203','Room 204');`);
const rooms: Record<string, { id: string; dev: string; code: string }> = {};
for (const [name, building] of [["Room 201", "Main"], ["Room 202", "Annex"], ["Room 203", "Main"], ["Room 204", "Main"]]) {
  const [id, code] = (await sql(`select room_id || '|' || pairing_code from app_private.create_room_with_device('${name}', '${building}')`)).split("|");
  rooms[name] = { id, code, dev: await sql(`select id from devices where room_id = '${id}'`) };
}
await user("admin@demo.test", "Ana Admin", "A-001");
await user("teacher@demo.test", "Teo Teacher", "T-104");
await user("pending@demo.test", "Pat Pending", "T-221");
await sql(`select app_private.promote_to_admin('admin@demo.test');
  update profiles set status = 'approved', reviewed_at = now() where employee_no = 'T-104';
  insert into pairings (teacher_id, device_id)
    select p.id, d.id from profiles p, devices d join rooms r on r.id = d.room_id
    where p.employee_no = 'T-104' and r.name in ('Room 204', 'Room 201');`);

// An hour of readings every 30 s; Room 202 stopped 18 minutes ago (Offline).
const now = Math.floor(Date.now() / 1000);
const profile: Record<string, [number, number, number]> = { // temp start, temp end, RH
  "Room 201": [30.5, 31.5, 66], "Room 202": [30, 31, 60], "Room 203": [28, 28.5, 65], "Room 204": [31.5, 33, 69],
};
for (const [name, [t0, t1, rh]] of Object.entries(profile)) {
  const rows: string[] = [];
  const stop = name === "Room 202" ? now - 18 * 60 : now;
  for (let t = now - 3600; t <= stop; t += 30) {
    const temp = t0 + ((t1 - t0) * (t - (now - 3600))) / 3600;
    rows.push(`('${rooms[name].dev}','${rooms[name].id}',${temp.toFixed(2)},${rh},to_timestamp(${t}))`);
  }
  await sql(`insert into readings (device_id, room_id, temperature_c, humidity_pct, heat_index_c, recorded_at)
    select d::uuid, r::uuid, t, h, 0, at from (values ${rows.join(",")}) v(d, r, t, h, at)
    on conflict do nothing;`);
}
// Heat index from the same NWS formula the device uses.
await sql(`update readings set heat_index_c = round((
    with f as (select temperature_c * 9 / 5 + 32 as t, humidity_pct as rh)
    select ((-42.379 + 2.04901523*t + 10.14333127*rh - .22475541*t*rh - .00683783*t*t - .05481717*rh*rh
      + .00122874*t*t*rh + .00085282*t*rh*rh - .00000199*t*t*rh*rh) - 32) * 5 / 9 from f)::numeric, 1)
  where room_id in (select id from rooms where name like 'Room 20%');
  update devices set last_seen_at = now(), sensor_ok = true where room_id in (select id from rooms where name <> 'Room 202');
  insert into alerts (room_id, alert_number, peak_heat_index_c, opened_at, admin_notified_at)
    select r.id, ${now - 600}, (select max(heat_index_c) from readings where room_id = r.id), to_timestamp(${now - 600}), now()
    from rooms r where r.name = 'Room 204';`);
console.log(`Demo data ready. Sign in with password ${PASSWORD}:`);
console.log("  admin@demo.test (admin) · teacher@demo.test (paired: Room 204, Room 201) · pending@demo.test (pending)");
console.log(`  Unpaired room code for the QR screen: Room 203 = ${rooms["Room 203"].code}`);
