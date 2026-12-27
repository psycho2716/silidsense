-- Access rules: accounts, roles, pairings, RLS and the write RPCs.
-- Run with:  npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

-- Monday 28 Dec 2026, 10:00 in Manila (inside 6 AM - 6 PM, Mon-Fri).
set app.clock_override = '2026-12-28 10:00:00+08';

-- --------------------------------------------------------------- fixtures
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@school.test', 'authenticated', 'authenticated', '{"full_name":"Ana Admin","employee_no":"A-1"}'),
  ('00000000-0000-0000-0000-0000000000b1', 't1@school.test', 'authenticated', 'authenticated', '{"full_name":"Teo Teacher","employee_no":"T-1"}'),
  ('00000000-0000-0000-0000-0000000000b2', 't2@school.test', 'authenticated', 'authenticated', '{"full_name":"Tess Teacher","employee_no":"T-2"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'pending@school.test', 'authenticated', 'authenticated', '{"full_name":"Pat Pending","employee_no":"P-1","role":"admin","status":"approved"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'rejected@school.test', 'authenticated', 'authenticated', '{"full_name":"Rey Rejected","employee_no":"R-1"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'off@school.test', 'authenticated', 'authenticated', '{"full_name":"Olive Off","employee_no":"O-1"}');

select is((select count(*)::int from profiles where role = 'teacher' and status = 'pending'), 6,
  'every sign-up starts as a pending teacher');
select is((select role::text || '/' || status::text from profiles
           where auth_user_id = '00000000-0000-0000-0000-0000000000c1'),
  'teacher/pending', 'role/status in sign-up metadata are ignored: nobody self-registers as admin');

select lives_ok($$insert into auth.users (id, email, aud, role, raw_user_meta_data)
  values ('00000000-0000-0000-0000-0000000000d1', 'x@school.test', 'authenticated', 'authenticated', '{"full_name":"No Number"}')$$,
  'sign-up without an employee number is accepted');
select is((select employee_no from profiles where auth_user_id = '00000000-0000-0000-0000-0000000000d1'),
  null, 'a missing employee number is stored as empty');
delete from auth.users where id = '00000000-0000-0000-0000-0000000000d1';
select throws_ok($$insert into auth.users (id, email, aud, role, raw_user_meta_data)
  values ('00000000-0000-0000-0000-0000000000d2', 'y@school.test', 'authenticated', 'authenticated', '{"employee_no":"X-1"}')$$,
  '22023', null, 'sign-up without a full name is refused');

select app_private.promote_to_admin('admin@school.test');
update profiles set status = 'approved' where employee_no in ('T-1', 'T-2', 'O-1');
update profiles set status = 'rejected' where employee_no = 'R-1';
update profiles set status = 'off' where employee_no = 'O-1';

select room_id as room_a, pairing_code as code_a from app_private.create_room_with_device('Room 204', 'Main') \gset
select room_id as room_b, pairing_code as code_b from app_private.create_room_with_device('Room 205', 'Main') \gset
select id as dev_a from devices where room_id = :'room_a' \gset
select id as dev_b from devices where room_id = :'room_b' \gset

select ok(:'code_a' ~ '^[A-Z2-9]{12}$', 'pairing codes are 12 random characters');
select is((select count(*)::int from devices where key_hash ~ '^[0-9a-f]{64}$'), 2, 'only key hashes are stored');

-- Readings for both rooms, through the service ingest path.
select app_private.ingest_readings(:'dev_a', jsonb_build_array(
  jsonb_build_object('recorded_at', extract(epoch from timestamptz '2026-12-28 09:59:00+08')::bigint,
    'temperature_c', 33, 'humidity_pct', 69, 'heat_index_c', 43.0, 'alert_number', 0, 'alert_open', false)),
  true, '1.0.0');
select app_private.ingest_readings(:'dev_b', jsonb_build_array(
  jsonb_build_object('recorded_at', extract(epoch from timestamptz '2026-12-28 09:59:00+08')::bigint,
    'temperature_c', 33, 'humidity_pct', 69, 'heat_index_c', 43.0, 'alert_number', 0, 'alert_open', false)),
  true, '1.0.0');

-- ------------------------------------------- pending / rejected / off
create function pg_temp.login(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;

-- each blocked account: no data, cannot pair, cannot cancel
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select is((select count(*)::int from rooms), 0, 'pending: sees no rooms');
select is((select count(*)::int from readings), 0, 'pending: sees no readings');
select is((select count(*)::int from alerts), 0, 'pending: sees no alerts');
select is((select count(*)::int from room_overview), 0, 'pending: dashboard is empty');
select is((select count(*)::int from profiles), 1, 'pending: sees only their own profile');
select is((select status::text from profiles), 'pending', 'pending: can read their own status');
select throws_ok(format('select pair_device(%L)', :'code_a'), '42501', null, 'pending: cannot pair');
select throws_ok(format('select * from lookup_pairing_code(%L)', :'code_a'), '42501', null, 'pending: cannot look up a QR code');
select throws_ok(format('select cancel_class(%L)', :'room_a'), '42501', null, 'pending: cannot cancel a class');
select throws_ok($$update profiles set status = 'approved', role = 'admin'$$, '42501', null,
  'pending: cannot approve themselves or change role');
reset role;

select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
set local role authenticated;
select is((select count(*)::int from rooms), 0, 'rejected: sees no rooms');
select throws_ok(format('select pair_device(%L)', :'code_a'), '42501', null, 'rejected: cannot pair');
reset role;

select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
set local role authenticated;
select is((select count(*)::int from readings), 0, 'off: sees no readings');
select throws_ok(format('select pair_device(%L)', :'code_a'), '42501', null, 'off: cannot pair');
select throws_ok(format('select cancel_class(%L)', :'room_a'), '42501', null, 'off: cannot cancel a class');
reset role;

-- anon has nothing
set local role anon;
select throws_ok('select count(*) from rooms', '42501', null, 'anon: no table access');
select throws_ok(format('select pair_device(%L)', :'code_a'), '42501', null, 'anon: cannot call RPCs');
reset role;

-- ---------------------------------------------------- approved teacher
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is((select count(*)::int from rooms), 0, 'teacher: sees no rooms before pairing');
select is((select room_name from lookup_pairing_code(:'code_a')), 'Room 204', 'teacher: QR lookup names the room');
select is((select count(*)::int from lookup_pairing_code('NOTAREALCODE')), 0, 'teacher: unknown code finds nothing');
select throws_ok($$select pair_device('NOTAREALCODE')$$, 'P0002', null, 'teacher: invalid code is refused');
select lives_ok(format('select pair_device(%L)', :'code_a'), 'teacher: pairs with Room 204');
select lives_ok(format('select pair_device(%L)', lower(:'code_a')), 'teacher: scanning again is harmless');
select is((select count(*)::int from pairings), 1, 'teacher: the pair is stored only once');
select is((select array_agg(name) from rooms), array['Room 204'], 'teacher: sees only the paired room');
select is((select count(*)::int from readings where room_id = :'room_b'), 0, 'teacher: no readings of unpaired rooms');
select is((select count(*)::int from room_overview), 1, 'teacher: overview has only the paired room');
select is((select count(*)::int from room_history(:'room_a', '2026-12-28 00:00+08', 10)), 1, 'teacher: history of a paired room');
select is((select count(*)::int from room_history(:'room_b', '2026-12-28 00:00+08', 10)), 0, 'teacher: no history of unpaired rooms');
select throws_ok('select key_hash from devices', '42501', null, 'teacher: device key hashes are not readable');
select throws_ok('select pairing_code from devices', '42501', null, 'teacher: pairing codes are not readable');
select throws_ok($$update profiles set role = 'admin'$$, '42501', null, 'teacher: cannot change own role');
select throws_ok($$insert into rooms (name) values ('Fake')$$, '42501', null, 'teacher: cannot create rooms directly');
select throws_ok(format('update rooms set heat_index_limit = 30 where id = %L', :'room_a'), '42501', null,
  'teacher: no direct table writes');
select throws_ok($$insert into readings (device_id, room_id, temperature_c, humidity_pct, heat_index_c, recorded_at)
  select id, room_id, 30, 50, 31, now() from devices$$, '42501', null, 'teacher: cannot insert readings');
select throws_ok(format('select app_private.ingest_readings(%L, %L::jsonb, true, %L)', :'dev_a', '[]', 'x'),
  '42501', null, 'teacher: cannot call the service ingest function');
select lives_ok(format($$select update_room_settings(%L, 40.5, '07:00', '17:00')$$, :'room_a'),
  'teacher: changes the limit and hours of a paired room');
select throws_ok(format($$select update_room_settings(%L, 40, '07:00', '17:00')$$, :'room_b'), '42501', null,
  'teacher: cannot change an unpaired room');
select throws_ok(format($$select update_room_settings(%L, 80, '07:00', '17:00')$$, :'room_a'), '22023', null,
  'teacher: an out-of-range limit is refused');
select throws_ok(format($$select update_room_settings(%L, 40, '17:00', '07:00')$$, :'room_a'), '22023', null,
  'teacher: monitoring must end after it starts');
select throws_ok(format('select review_account(%L, %L)',
  (select id from profiles limit 1), 'approved'), '42501', null, 'teacher: cannot approve accounts');
select throws_ok($$select register_push_token('ExponentPushToken[abcdefghijklmnop]')$$, '42501', null,
  'teacher: push tokens are for admin phones only');
reset role;
select is((select heat_index_limit from rooms where id = :'room_a'), 40.5::numeric, 'limit saved');
select is((select updated_by from rooms where id = :'room_a'),
  (select id from profiles where employee_no = 'T-1'), 'the change records who made it');

-- ---------------------------------------------------------------- admin
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select is((select count(*)::int from rooms), 2, 'admin: sees every room without pairing');
select is((select count(*)::int from readings), 2, 'admin: sees every reading');
select is((select count(*)::int from profiles), 6, 'admin: sees every account');
select throws_ok(format($$select update_room_settings(%L, 40, '07:00', '17:00')$$, :'room_a'), '42501', null,
  'admin: cannot change room settings');
select throws_ok(format('select cancel_class(%L)', :'room_a'), '42501', null, 'admin: cannot cancel classes');
select throws_ok(format('select pair_device(%L)', :'code_a'), '42501', null, 'admin: does not pair');
select lives_ok(format('select review_account(%L, %L)',
  (select id from profiles where employee_no = 'P-1'), 'approved'), 'admin: approves a pending request');
select throws_ok(format('select review_account(%L, %L)',
  (select id from profiles where employee_no = 'A-1'), 'off'), '42501', null, 'admin: cannot change own account');
select throws_ok(format('select review_account(%L, %L)',
  (select id from profiles where employee_no = 'T-2'), 'rejected'), '22023', null,
  'admin: an approved account is turned off, not rejected');
select lives_ok($$select register_push_token('ExponentPushToken[abcdefghijklmnop]')$$, 'admin: registers a push token');
select throws_ok($$select register_push_token('not a token')$$, '23514', null, 'admin: malformed tokens are refused');
reset role;
select is((select status::text from profiles where employee_no = 'P-1'), 'approved', 'approval saved');
select isnt((select reviewed_by from profiles where employee_no = 'P-1'), null, 'approval records the reviewer');

-- turning an account off removes access and pairings
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select review_account((select id from profiles where employee_no = 'T-1'), 'off');
reset role;
select is((select count(*)::int from pairings where teacher_id = (select id from profiles where employee_no = 'T-1')),
  0, 'turned-off account keeps no pairings');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select is((select count(*)::int from rooms), 0, 'turned-off teacher sees nothing');
reset role;

-- service-only wrappers are not callable from the app
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select throws_ok(format('select ingest_device_readings(%L, %L::jsonb, true, %L)', :'dev_a', '[]', 'x'),
  '42501', null, 'admin app session cannot call the device ingest wrapper');
select throws_ok('select * from admin_push_tokens()', '42501', null, 'app sessions cannot list push tokens');
reset role;
set local role anon;
select throws_ok(format('select ingest_device_readings(%L, %L::jsonb, true, %L)', :'dev_a', '[]', 'x'),
  '42501', null, 'anon cannot call the device ingest wrapper');
reset role;

select * from finish();
rollback;
