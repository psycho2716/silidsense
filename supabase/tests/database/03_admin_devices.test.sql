-- Device management from the app: only an approved admin, keys hashed,
-- friendly errors, and the readings path follows disable / new key.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select no_plan();

insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@school.test', 'authenticated', 'authenticated', '{"full_name":"Ana Admin"}'),
  ('00000000-0000-0000-0000-0000000000b1', 't1@school.test', 'authenticated', 'authenticated', '{"full_name":"Teo Teacher"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'pending@school.test', 'authenticated', 'authenticated', '{"full_name":"Pat Pending"}');
select app_private.promote_to_admin('admin@school.test');
update profiles set status = 'approved' where auth_user_id = '00000000-0000-0000-0000-0000000000b1';

create function pg_temp.login(p_uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;

-- ------------------------------------------------ not an admin: refused
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_ok($$select * from admin_add_room('Room 1')$$, '42501', null, 'teacher: cannot add a room');
select throws_ok($$select * from admin_devices()$$, '42501', null, 'teacher: cannot list devices with pairing codes');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
set local role authenticated;
select throws_ok($$select * from admin_add_room('Room 1')$$, '42501', null, 'pending account: cannot add a room');
reset role;
set local role anon;
select throws_ok($$select * from admin_add_room('Room 1')$$, '42501', null, 'anon: cannot call admin_add_room');
reset role;

-- ------------------------------------------------------------- admin
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select room_id as room_a, device_id as dev_a, device_key as key_a, pairing_code as code_a
  from admin_add_room('  Room 301 ', 'Science building', -78) \gset
select ok(:'key_a' ~ '^[0-9a-f]{64}$', 'admin: a new room returns a 64-character device key');
select ok(:'code_a' ~ '^[A-HJ-NP-Z2-9]{12}$', 'admin: and a 12-character pairing code');
select is((select name || '|' || building from rooms where id = :'room_a'), 'Room 301|Science building',
  'admin: the room name is trimmed');
select is((select signal_limit::int from admin_devices() where device_id = :'dev_a'), -78, 'admin: the signal limit is saved');
select is((select pairing_code from admin_devices() where device_id = :'dev_a'), :'code_a', 'admin: the list shows the pairing code');
select is((select paired_teachers from admin_devices() where device_id = :'dev_a'), 0, 'admin: and the number of paired teachers');
select throws_ok($$select * from admin_add_room('room 301')$$, '22023', 'A room with this name already exists',
  'admin: a duplicate name (any case) is refused with a clear message');
select throws_ok($$select * from admin_add_room('')$$, '22023', null, 'admin: an empty name is refused');
select throws_ok($$select * from admin_add_room('A name that is far too long for the LCD')$$, '22023', null, 'admin: a long name is refused');
select throws_ok($$select * from admin_add_room('Room 9', '', -20)$$, '22023', null, 'admin: an impossible signal limit is refused');
select throws_ok($$select key_hash from devices$$, '42501', null, 'admin: key hashes stay unreadable');

select room_id as room_b, device_id as dev_b from admin_add_room('Room 302') \gset
select throws_ok(format('select admin_update_device(%L, %L, %L, -75)', :'dev_b', 'ROOM 301', ''), '22023', null,
  'admin: renaming to another room''s name is refused');
select lives_ok(format('select admin_update_device(%L, %L, %L, -82)', :'dev_b', 'Room 302B', 'Annex'),
  'admin: renames a room and changes its signal limit');
select is((select name || '|' || building || '|' || signal_limit from admin_devices() where device_id = :'dev_b'),
  'Room 302B|Annex|-82', 'admin: the changes are saved');
select throws_ok($$select admin_update_device('00000000-0000-0000-0000-000000000000', 'X', '', -75)$$, 'P0002', null,
  'admin: an unknown device is reported');

select admin_rotate_pairing_code(:'dev_a') as code_a2 \gset
select isnt(:'code_a2'::text, :'code_a'::text, 'admin: a new pairing code replaces the old one');
select admin_set_device_disabled(:'dev_a', true);
select is((select disabled from admin_devices() where device_id = :'dev_a'), true, 'admin: disables a device');
select admin_rotate_device_key(:'dev_a') as key_a2 \gset
select isnt(:'key_a2'::text, :'key_a'::text, 'admin: a new device key replaces the old one');
select is((select disabled from admin_devices() where device_id = :'dev_a'), false, 'admin: a new key turns the device back on');
reset role;

-- The stored hash matches the new key only.
select is((select key_hash from devices where id = :'dev_a'), encode(sha256(convert_to(:'key_a2', 'UTF8')), 'hex'),
  'only the hash of the new key is stored');
select is((select count(*)::int from devices where key_hash = encode(sha256(convert_to(:'key_a', 'UTF8')), 'hex')), 0,
  'the old key no longer matches any device');

-- The teacher scans the old code: refused; the new code works.
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_ok(format('select pair_device(%L)', :'code_a'), 'P0002', null, 'teacher: the replaced QR code no longer pairs');
select lives_ok(format('select pair_device(%L)', :'code_a2'), 'teacher: the new QR code pairs');
reset role;

-- -------------------------------------------- remote reset and removal
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
set local role authenticated;
select throws_ok(format('select admin_reset_device(%L)', :'dev_a'), '42501', null, 'teacher: cannot reset a device');
select throws_ok(format('select admin_delete_device(%L)', :'dev_a'), '42501', null, 'teacher: cannot remove a device');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
set local role authenticated;
select admin_set_device_disabled(:'dev_a', true);
select throws_ok(format('select admin_reset_device(%L)', :'dev_a'), '55000', null, 'admin: a turned-off device cannot hear a reset');
select admin_set_device_disabled(:'dev_a', false);
select admin_reset_device(:'dev_a');
select ok((select reset_requested_at is not null from admin_devices() where device_id = :'dev_a'), 'admin: asks a device to reset');
select admin_rotate_device_key(:'dev_a') as key_a3 \gset
select ok((select reset_requested_at is null from admin_devices() where device_id = :'dev_a'), 'setting it up again clears the reset');
select admin_delete_device(:'dev_a');
select is((select count(*)::int from rooms where id = :'room_a'), 0, 'admin: removing a device removes its room');
select throws_ok(format('select admin_delete_device(%L)', :'dev_a'), 'P0002', null, 'admin: an unknown device is reported');
select throws_ok('select 1 from retired_device_keys', '42501', null, 'the app cannot read removed keys');
reset role;
select is((select count(*)::int from pairings where device_id = :'dev_a'), 0, 'and its pairings');
select is((select count(*)::int from retired_device_keys
  where key_hash = encode(extensions.digest(:'key_a3', 'sha256'), 'hex')), 1, 'its key is kept, to tell the device to reset');

select * from finish();
rollback;
