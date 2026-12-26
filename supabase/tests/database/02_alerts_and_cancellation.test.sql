-- Readings ingest, alert mirroring, admin notification rules, class
-- cancellation at the Danger level and monitoring hours.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

set app.clock_override = '2026-12-28 10:00:00+08';  -- Monday, 10:00 Manila

insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@school.test', 'authenticated', 'authenticated', '{"full_name":"Ana Admin","employee_no":"A-1"}'),
  ('00000000-0000-0000-0000-0000000000b1', 't1@school.test', 'authenticated', 'authenticated', '{"full_name":"Teo Teacher","employee_no":"T-1"}'),
  ('00000000-0000-0000-0000-0000000000b2', 't2@school.test', 'authenticated', 'authenticated', '{"full_name":"Tess Teacher","employee_no":"T-2"}');
select app_private.promote_to_admin('admin@school.test');
update profiles set status = 'approved';

select room_id as room_a, pairing_code as code_a from app_private.create_room_with_device('Room 204') \gset
select room_id as room_b, pairing_code as code_b from app_private.create_room_with_device('Room 205') \gset
select id as dev_a from devices where room_id = :'room_a' \gset
select id as dev_b from devices where room_id = :'room_b' \gset

create function pg_temp.login(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
-- a reading at Manila local time p_local
create function pg_temp.rd(p_local text, p_hi numeric, p_num bigint, p_open boolean) returns jsonb
language sql as $$
  select jsonb_build_object('recorded_at', extract(epoch from (p_local || '+08')::timestamptz)::bigint,
    'temperature_c', 33, 'humidity_pct', 70, 'heat_index_c', p_hi, 'alert_number', p_num, 'alert_open', p_open);
$$;

-- t1 paired with Room 204, t2 with Room 205
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select pair_device(:'code_a');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select pair_device(:'code_b');
reset role;

-- ------------------------------------------------------------ ingest
select app_private.ingest_readings(:'dev_a', jsonb_build_array(
  pg_temp.rd('2026-12-28 09:58:00', 41.5, 0, false),
  pg_temp.rd('2026-12-28 09:58:30', 42.1, 0, false)), true, '1.0.0') as r1 \gset
select is((:'r1'::jsonb ->> 'accepted')::int, 2, 'ingest: readings accepted');
select is((:'r1'::jsonb ->> 'heat_index_limit')::numeric, 42.0, 'reply carries the room limit');
select is(:'r1'::jsonb ->> 'room_name', 'Room 204', 'reply carries the room name');
select is((:'r1'::jsonb ->> 'class_cancelled')::boolean, false, 'reply carries the class status');
select is(:'r1'::jsonb ->> 'monitor_start', '06:00', 'reply carries the monitoring hours');
select ok((:'r1'::jsonb ->> 'bluetooth_id') ~ '^[0-9a-f]{8}$', 'reply carries the bluetooth id');

-- resend the same readings (Wi-Fi drop): nothing duplicated
select app_private.ingest_readings(:'dev_a', jsonb_build_array(
  pg_temp.rd('2026-12-28 09:58:00', 41.5, 0, false),
  pg_temp.rd('2026-12-28 09:58:30', 42.1, 0, false)), true, '1.0.0') as r2 \gset
select is((:'r2'::jsonb ->> 'duplicates')::int, 2, 'resend: counted as duplicates');
select is((select count(*)::int from readings where room_id = :'room_a'), 2, 'resend: no duplicate rows');

-- the device opens alert 1767000000 on its second reading at the limit
select app_private.ingest_readings(:'dev_a', jsonb_build_array(
  pg_temp.rd('2026-12-28 09:59:00', 42.3, 1767000000, true)), true, '1.0.0') as r3 \gset
select is((select count(*)::int from alerts where room_id = :'room_a' and closed_at is null), 1, 'alert opened');
select is(jsonb_array_length(:'r3'::jsonb -> 'notify'), 1, 'admin is to be notified once');
select is(:'r3'::jsonb -> 'notify' -> 0 ->> 'kind', 'opened', 'notification is an opening');
-- the Edge Function marks it after sending
update alerts set admin_notified_at = now() where room_id = :'room_a';
select app_private.ingest_readings(:'dev_a', jsonb_build_array(
  pg_temp.rd('2026-12-28 09:59:30', 43.0, 1767000000, true)), true, '1.0.0') as r4 \gset
select is(jsonb_array_length(:'r4'::jsonb -> 'notify'), 0, 'no repeat notification for the same alert');
select is((select peak_heat_index_c from alerts where room_id = :'room_a'), 43.0::numeric, 'peak heat index tracked');
select is((select count(*)::int from alerts where room_id = :'room_a'), 1, 'one hot spell, one alert');

-- ------------------------------------------------------ teacher response
select id as alert_a from alerts where room_id = :'room_a' \gset
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');  -- paired with the other room
set local role authenticated;
select is((select count(*)::int from alerts), 0, 'teacher in another room cannot see this alert');
select throws_ok(format('select acknowledge_alert(%L)', :'alert_a'), '42501', null,
  'teacher not paired with the room cannot acknowledge');
select throws_ok(format('select cancel_class(%L)', :'room_a'), '42501', null,
  'teacher not paired with the room cannot cancel its class');
reset role;

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select is((select count(*)::int from alerts where id = :'alert_a'), 1, 'admin sees the alert');
select throws_ok(format('select acknowledge_alert(%L)', :'alert_a'), '42501', null, 'admin cannot acknowledge a teacher''s alert');
select throws_ok(format('select resume_class(%L)', :'room_a'), '42501', null, 'admin cannot resume classes');
reset role;

select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select lives_ok(format('select acknowledge_alert(%L, %L)', :'alert_a', 'Opened windows, water break'),
  'paired teacher acknowledges');
reset role;
select is((select acknowledged_by from alerts where id = :'alert_a'),
  (select id from profiles where employee_no = 'T-1'), 'acknowledgement records who responded');
select isnt((select acknowledged_at from alerts where id = :'alert_a'), null, '... and when');
select is((select action_note from alerts where id = :'alert_a'), 'Opened windows, water break', 'action note saved');

-- ----------------------------------------------------- class cancellation
-- Room 205's latest reading is below Danger: cancel refused.
select app_private.ingest_readings(:'dev_b', jsonb_build_array(
  pg_temp.rd('2026-12-28 09:59:30', 41.9, 0, false)), true, '1.0.0');
select pg_temp.login('00000000-0000-0000-0000-0000000000b2');
set local role authenticated;
select throws_ok(format('select cancel_class(%L)', :'room_b'), '55000',
  'Class can be cancelled only at the Danger level (42 °C and above)', 'below 42 C: cancel refused');
reset role;

-- Room 204 is at 43.0 (Danger): the paired teacher cancels.
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select lives_ok(format('select cancel_class(%L)', :'room_a'), 'at Danger: paired teacher cancels the class');
select throws_ok(format('select cancel_class(%L)', :'room_a'), '55000', null, 'cannot cancel twice');
select is((select class_cancelled from room_overview where room_id = :'room_a'), true, 'overview shows CLASS CANCELLED');
reset role;
select is((select class_cancelled_by from alerts where id = :'alert_a'),
  (select id from profiles where employee_no = 'T-1'), 'cancellation records who');
select isnt((select class_cancelled_at from alerts where id = :'alert_a'), null, 'cancellation records when');

-- the device learns it with its next reading
select app_private.ingest_readings(:'dev_a', jsonb_build_array(
  pg_temp.rd('2026-12-28 10:00:00', 43.1, 1767000000, true)), true, '1.0.0') as r5 \gset
select is((:'r5'::jsonb ->> 'class_cancelled')::boolean, true, 'device is told the class is cancelled');

-- monitoring hours end: CLASS CANCELLED clears by itself
set app.clock_override = '2026-12-28 18:00:00+08';
select is(app_private.class_cancelled(:'room_a'), false, 'cancellation clears when monitoring hours end');
set app.clock_override = '2026-12-28 10:01:00+08';
select is(app_private.class_cancelled(:'room_a'), true, '... and holds during the day');
set app.clock_override = '2026-12-29 10:00:00+08';
select is(app_private.class_cancelled(:'room_a'), false, '... and does not carry over to the next day');
set app.clock_override = '2026-12-28 10:01:00+08';

-- resume
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select lives_ok(format('select resume_class(%L)', :'room_a'), 'paired teacher resumes the class');
select is((select class_cancelled from room_overview where room_id = :'room_a'), false, 'CLASS CANCELLED cleared');
reset role;

-- a stale reading cannot be used to cancel
set app.clock_override = '2026-12-28 10:20:00+08';
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_ok(format('select cancel_class(%L)', :'room_a'), '55000', 'No recent reading for this room',
  'cancel needs a reading from the last 5 minutes');
reset role;

-- outside monitoring hours: cancel refused
set app.clock_override = '2026-12-28 18:30:00+08';
select app_private.ingest_readings(:'dev_a', jsonb_build_array(
  pg_temp.rd('2026-12-28 18:29:30', 44.0, 1767000000, true)), true, '1.0.0');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_ok(format('select cancel_class(%L)', :'room_a'), '55000', 'Outside monitoring hours',
  'cancel refused outside monitoring hours');
reset role;

-- ---------------------------------------------------- closing and quiet
set app.clock_override = '2026-12-28 10:30:00+08';
select app_private.ingest_readings(:'dev_a', jsonb_build_array(
  pg_temp.rd('2026-12-28 10:30:00', 40.0, 1767000000, false)), true, '1.0.0') as r6 \gset
select isnt((select closed_at from alerts where id = :'alert_a'), null, 'device-reported close closes the alert');
select is(:'r6'::jsonb -> 'notify' -> 0 ->> 'kind', 'closed', 'admin gets one back-to-normal notice');
update alerts set admin_closed_notified_at = now() where id = :'alert_a';

-- Outside monitoring hours: recorded, but nobody is notified.
set app.clock_override = '2026-12-28 19:00:00+08';
select app_private.ingest_readings(:'dev_b', jsonb_build_array(
  pg_temp.rd('2026-12-28 18:59:00', 45.0, 1767040000, true)), true, '1.0.0') as r7 \gset
select is((select count(*)::int from alerts where room_id = :'room_b' and closed_at is null), 1,
  'outside hours: alert still recorded');
select is(jsonb_array_length(:'r7'::jsonb -> 'notify'), 0, 'outside hours: no admin notification');
-- Saturday
set app.clock_override = '2027-01-02 10:00:00+08';
select is(app_private.in_monitoring_hours(:'room_b'), false, 'Saturday is outside monitoring hours');
-- Next Monday morning, still open and never notified -> notify then
set app.clock_override = '2027-01-04 06:00:00+08';
select app_private.ingest_readings(:'dev_b', jsonb_build_array(
  pg_temp.rd('2027-01-04 06:00:00', 45.0, 1767040000, true)), true, '1.0.0') as r8 \gset
select is(jsonb_array_length(:'r8'::jsonb -> 'notify'), 1, 'still open when hours start: admin notified');

-- Offline backlog: an alert that opened and closed while offline -> no push
set app.clock_override = '2027-01-04 11:00:00+08';
select app_private.ingest_readings(:'dev_a', jsonb_build_array(
  pg_temp.rd('2027-01-04 10:10:00', 43.0, 1767500000, true),
  pg_temp.rd('2027-01-04 10:40:00', 39.0, 1767500000, false),
  pg_temp.rd('2027-01-04 10:59:30', 39.0, 0, false)), true, '1.0.0') as r9 \gset
select is((:'r9'::jsonb ->> 'accepted')::int, 3, 'backlog accepted in one batch');
select is(jsonb_array_length(:'r9'::jsonb -> 'notify'), 0, 'opened and closed while offline: no admin push');
select isnt((select closed_at from alerts where room_id = :'room_a' and alert_number = 1767500000), null,
  'backlog alert closed');

-- Backlog sent in two batches: the first batch (alert still open at its
-- end, but old) must not notify; the second closes it -> nothing at all.
select app_private.ingest_readings(:'dev_b', jsonb_build_array(
  pg_temp.rd('2027-01-04 10:12:00', 43.0, 1767600000, true)), true, '1.0.0') as r10 \gset
select is(jsonb_array_length(:'r10'::jsonb -> 'notify'), 0, 'old backlog batch with an open alert: no push yet');
select app_private.ingest_readings(:'dev_b', jsonb_build_array(
  pg_temp.rd('2027-01-04 10:50:00', 39.0, 1767600000, false),
  pg_temp.rd('2027-01-04 10:59:45', 39.0, 0, false)), true, '1.0.0') as r11 \gset
select is(jsonb_array_length(:'r11'::jsonb -> 'notify'), 0, 'closed before the device caught up: never pushed');
-- caught up and still open -> pushed
select app_private.ingest_readings(:'dev_b', jsonb_build_array(
  pg_temp.rd('2027-01-04 10:59:50', 43.0, 1767700000, true)), true, '1.0.0') as r12 \gset
select is(jsonb_array_length(:'r12'::jsonb -> 'notify'), 1, 'caught up and still open: admin pushed');

-- A device restart that lost its alert state closes the stale alert.
select app_private.ingest_readings(:'dev_b', jsonb_build_array(
  pg_temp.rd('2027-01-04 11:00:00', 30.0, 0, false)), true, '1.0.0');
select is((select count(*)::int from alerts where room_id = :'room_b' and closed_at is null), 0,
  'reading without an alert closes stale open alerts');

-- Disabled device is refused
update devices set disabled = true where id = :'dev_b';
select throws_ok(format('select app_private.ingest_readings(%L, %L::jsonb, true, %L)', :'dev_b', '[]', 'x'),
  '42501', null, 'disabled device is refused');

-- Key rotation keeps the device record and pairings
select app_private.rotate_device_key('Room 205') as newkey \gset
select is((select key_hash from devices where id = :'dev_b'),
  encode(sha256(convert_to(:'newkey', 'UTF8')), 'hex'), 'board replacement: new key on the same device');
select is((select disabled from devices where id = :'dev_b'), false, 'board replacement re-enables the device');
select is((select count(*)::int from pairings where device_id = :'dev_b'), 1, 'board replacement keeps pairings');
select app_private.rotate_pairing_code('Room 205') as newcode \gset
select isnt(:'newcode'::text, :'code_b'::text, 'a leaked QR code can be replaced');
select is((select count(*)::int from pairings where device_id = :'dev_b'), 1, 'new QR keeps existing pairings');

-- retention
select throws_ok('select app_private.purge_old_readings(5)', 'P0001', null, 'retention keeps at least 30 days');
select is(app_private.purge_old_readings(30), 0::bigint, 'nothing to purge yet');

select * from finish();
rollback;
