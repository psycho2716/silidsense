-- The admin sets up and manages the classroom devices from the app:
--  * a device can be reset remotely (it wipes itself and shows its setup code);
--  * a room and its device can be removed;
--  * the alert settings (limit, monitoring hours) belong to the admin, so
--    teachers only watch, pair and get alerts.

-- Set while the admin wants the device to reset. The readings function tells
-- the device on its next upload; a new device key (setting it up) clears it.
alter table public.devices add column reset_requested_at timestamptz;
grant select (reset_requested_at) on public.devices to authenticated;

create or replace view public.room_overview with (security_invoker = true) as
select
  r.id as room_id, r.name, r.building, r.heat_index_limit,
  r.monitor_start, r.monitor_end,
  d.id as device_id, d.bluetooth_id, d.signal_limit, d.last_seen_at, d.sensor_ok, d.disabled,
  lr.temperature_c, lr.humidity_pct, lr.heat_index_c, lr.recorded_at,
  oa.id as open_alert_id, oa.alert_number as open_alert_number,
  oa.opened_at as open_alert_opened_at, oa.peak_heat_index_c as open_alert_peak,
  (oa.acknowledged_by is not null) as open_alert_acknowledged,
  app_private.class_cancelled(r.id) as class_cancelled,
  d.reset_requested_at
from public.rooms r
left join public.devices d on d.room_id = r.id
left join lateral (
  select x.temperature_c, x.humidity_pct, x.heat_index_c, x.recorded_at
  from public.readings x where x.room_id = r.id
  order by x.recorded_at desc limit 1) lr on true
left join lateral (
  select a.* from public.alerts a
  where a.room_id = r.id and a.closed_at is null and a.alert_number > 0
  order by a.opened_at desc limit 1) oa on true;

-- The return type gains a column, so the function is created again.
drop function public.admin_devices();
create function public.admin_devices()
returns table (room_id uuid, device_id uuid, name text, building text, pairing_code text,
               bluetooth_id text, signal_limit smallint, disabled boolean, last_seen_at timestamptz,
               sensor_ok boolean, firmware text, paired_teachers int, created_at timestamptz,
               reset_requested_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then
    raise exception 'Only an admin can manage devices' using errcode = '42501';
  end if;
  return query
    select r.id, d.id, r.name, r.building, d.pairing_code, d.bluetooth_id, d.signal_limit, d.disabled,
           d.last_seen_at, d.sensor_ok, d.firmware,
           (select count(*)::int from public.pairings p where p.device_id = d.id), d.created_at,
           d.reset_requested_at
    from public.rooms r join public.devices d on d.room_id = r.id
    order by r.name;
end $$;

create function public.admin_reset_device(p_device_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then
    raise exception 'Only an admin can manage devices' using errcode = '42501';
  end if;
  if exists (select 1 from public.devices where id = p_device_id and disabled) then
    raise exception 'Turn the device on first, then reset it' using errcode = '55000';
  end if;
  update public.devices set reset_requested_at = now() where id = p_device_id;
  if not found then raise exception 'Device not found' using errcode = 'P0002'; end if;
end $$;

-- A new key means the device is being set up again: forget the reset.
create or replace function app_private.clear_reset_on_new_key()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.key_hash is distinct from old.key_hash then
    new.reset_requested_at := null;
    new.last_seen_at := null;
  end if;
  return new;
end $$;
revoke all on function app_private.clear_reset_on_new_key() from public, anon, authenticated;
create trigger devices_clear_reset before update on public.devices
  for each row execute function app_private.clear_reset_on_new_key();

-- Keys of removed devices. A device still using one is told to reset, so a
-- removed device returns to its setup code on its own. No policies: only the
-- readings function (service role) and admin_delete_device see it.
create table public.retired_device_keys (
  key_hash text primary key,
  retired_at timestamptz not null default now()
);
alter table public.retired_device_keys enable row level security;
revoke all on public.retired_device_keys from anon, authenticated;
grant select on public.retired_device_keys to service_role;

-- Removes the room with its device, readings, alerts and pairings.
create function public.admin_delete_device(p_device_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then
    raise exception 'Only an admin can manage devices' using errcode = '42501';
  end if;
  insert into public.retired_device_keys (key_hash)
    select key_hash from public.devices where id = p_device_id
    on conflict do nothing;
  delete from public.rooms r using public.devices d where d.id = p_device_id and r.id = d.room_id;
  if not found then raise exception 'Device not found' using errcode = 'P0002'; end if;
end $$;

-- Alert settings: the admin, no longer the paired teacher.
create or replace function public.update_room_settings(
  p_room_id uuid, p_heat_index_limit numeric, p_monitor_start time, p_monitor_end time)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not app_private.is_admin() then
    raise exception 'Only an admin can change a room''s alert settings' using errcode = '42501';
  end if;
  if p_heat_index_limit is null or p_heat_index_limit < 27 or p_heat_index_limit > 60 then
    raise exception 'The limit must be between 27 and 60 °C' using errcode = '22023';
  end if;
  if p_monitor_start is null or p_monitor_end is null or p_monitor_end <= p_monitor_start then
    raise exception 'Monitoring must end after it starts' using errcode = '22023';
  end if;
  update public.rooms
     set heat_index_limit = round(p_heat_index_limit, 1),
         monitor_start = p_monitor_start, monitor_end = p_monitor_end,
         updated_by = app_private.my_profile_id(), updated_at = now()
   where id = p_room_id;
  if not found then raise exception 'Room not found' using errcode = 'P0002'; end if;
end $$;

revoke all on function public.admin_devices(), public.admin_reset_device(uuid),
  public.admin_delete_device(uuid) from public, anon;
grant execute on function public.admin_devices(), public.admin_reset_device(uuid),
  public.admin_delete_device(uuid) to authenticated;
