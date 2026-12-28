-- Device management from the app (admin only). Until now rooms and devices
-- were registered in the SQL editor; these functions let an approved admin
-- do the same from the Devices tab. Every one checks app_private.is_admin().
-- The device key is still returned only once and only its hash is stored.

-- Admin: every room and its device, including the pairing code (for the QR
-- sticker) and how many teachers are paired.
create or replace function public.admin_devices()
returns table (room_id uuid, device_id uuid, name text, building text, pairing_code text,
  bluetooth_id text, signal_limit smallint, disabled boolean, last_seen_at timestamptz,
  sensor_ok boolean, firmware text, paired_teachers int, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then
    raise exception 'Only an admin can manage devices' using errcode = '42501';
  end if;
  return query
    select r.id, d.id, r.name, r.building, d.pairing_code, d.bluetooth_id, d.signal_limit,
           d.disabled, d.last_seen_at, d.sensor_ok, d.firmware,
           (select count(*)::int from public.pairings p where p.device_id = d.id), d.created_at
    from public.rooms r join public.devices d on d.room_id = r.id
    order by r.name;
end $$;

create or replace function app_private.check_room_fields(p_name text, p_building text, p_signal_limit int)
returns void language plpgsql immutable set search_path = '' as $$
begin
  if p_name is null or char_length(btrim(p_name)) not between 1 and 24 then
    raise exception 'The room name must be 1 to 24 characters' using errcode = '22023';
  end if;
  if char_length(coalesce(p_building, '')) > 60 then
    raise exception 'The building must be 60 characters or fewer' using errcode = '22023';
  end if;
  if p_signal_limit is null or p_signal_limit not between -100 and -30 then
    raise exception 'The signal limit must be between -100 and -30 dBm' using errcode = '22023';
  end if;
end $$;

-- Admin: register a room and its device. The device key comes back ONCE.
create or replace function public.admin_add_room(p_name text, p_building text default '', p_signal_limit int default -75)
returns table (room_id uuid, device_id uuid, device_key text, pairing_code text)
language plpgsql security definer set search_path = '' as $$
declare v_room uuid; v_key text; v_code text;
begin
  if not app_private.is_admin() then
    raise exception 'Only an admin can add rooms' using errcode = '42501';
  end if;
  perform app_private.check_room_fields(p_name, p_building, p_signal_limit);
  if exists (select 1 from public.rooms r where lower(r.name) = lower(btrim(p_name))) then
    raise exception 'A room with this name already exists' using errcode = '22023';
  end if;
  select c.room_id, c.device_key, c.pairing_code into v_room, v_key, v_code
    from app_private.create_room_with_device(btrim(p_name), btrim(coalesce(p_building, '')), p_signal_limit::smallint) c;
  update public.rooms set updated_by = app_private.my_profile_id(), updated_at = now() where id = v_room;
  return query select v_room, d.id, v_key, v_code from public.devices d where d.room_id = v_room;
end $$;

-- Admin: rename a room, change its building or its signal limit.
create or replace function public.admin_update_device(p_device_id uuid, p_name text, p_building text, p_signal_limit int)
returns void language plpgsql security definer set search_path = '' as $$
declare v_room uuid;
begin
  if not app_private.is_admin() then
    raise exception 'Only an admin can manage devices' using errcode = '42501';
  end if;
  perform app_private.check_room_fields(p_name, p_building, p_signal_limit);
  select d.room_id into v_room from public.devices d where d.id = p_device_id;
  if v_room is null then
    raise exception 'Device not found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.rooms r where lower(r.name) = lower(btrim(p_name)) and r.id <> v_room) then
    raise exception 'A room with this name already exists' using errcode = '22023';
  end if;
  update public.rooms set name = btrim(p_name), building = btrim(coalesce(p_building, '')),
         updated_by = app_private.my_profile_id(), updated_at = now()
   where id = v_room;
  update public.devices set signal_limit = p_signal_limit::smallint where id = p_device_id;
end $$;

-- Admin: board replaced. New key, same room, sticker and pairings; re-enables it.
create or replace function public.admin_rotate_device_key(p_device_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_key text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  if not app_private.is_admin() then
    raise exception 'Only an admin can manage devices' using errcode = '42501';
  end if;
  update public.devices set key_hash = encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), disabled = false
   where id = p_device_id;
  if not found then raise exception 'Device not found' using errcode = 'P0002'; end if;
  return v_key;
end $$;

-- Admin: QR sticker leaked. New pairing code; existing pairings keep working.
create or replace function public.admin_rotate_pairing_code(p_device_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare v_code text := app_private.new_pairing_code();
begin
  if not app_private.is_admin() then
    raise exception 'Only an admin can manage devices' using errcode = '42501';
  end if;
  update public.devices set pairing_code = v_code where id = p_device_id;
  if not found then raise exception 'Device not found' using errcode = 'P0002'; end if;
  return v_code;
end $$;

-- Admin: device lost or stolen: refuse its readings (true) or allow again (false).
create or replace function public.admin_set_device_disabled(p_device_id uuid, p_disabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then
    raise exception 'Only an admin can manage devices' using errcode = '42501';
  end if;
  update public.devices set disabled = coalesce(p_disabled, false) where id = p_device_id;
  if not found then raise exception 'Device not found' using errcode = 'P0002'; end if;
end $$;

revoke all on function app_private.check_room_fields(text, text, int) from public, anon, authenticated, service_role;
revoke all on function public.admin_devices(), public.admin_add_room(text, text, int),
  public.admin_update_device(uuid, text, text, int), public.admin_rotate_device_key(uuid),
  public.admin_rotate_pairing_code(uuid), public.admin_set_device_disabled(uuid, boolean)
  from public, anon;
grant execute on function public.admin_devices(), public.admin_add_room(text, text, int),
  public.admin_update_device(uuid, text, text, int), public.admin_rotate_device_key(uuid),
  public.admin_rotate_pairing_code(uuid), public.admin_set_device_disabled(uuid, boolean)
  to authenticated;
