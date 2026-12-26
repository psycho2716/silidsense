-- SilidSense: classroom heat index monitoring
-- Seven tables (profiles, rooms, devices, pairings, readings, alerts,
-- push_tokens), Row Level Security, and the only write paths the app has:
-- RPC functions that check the caller's role, status and pairings.
--
-- Times are stored in UTC (timestamptz) and shown in Asia/Manila.
-- Monitoring hours are local Asia/Manila times, Monday to Friday.

create extension if not exists pgcrypto with schema extensions;

-- Private helpers live in a schema the Data API does not expose.
create schema if not exists app_private;
revoke all on schema app_private from public;
grant usage on schema app_private to authenticated, service_role;

-- ------------------------------------------------------------------ types
create type public.user_role as enum ('teacher', 'admin');
create type public.account_status as enum ('pending', 'approved', 'rejected', 'off');

-- ----------------------------------------------------------------- tables
create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  employee_no text not null check (char_length(btrim(employee_no)) between 1 and 40),
  role public.user_role not null default 'teacher',
  status public.account_status not null default 'pending',
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.profiles is 'Teacher and admin accounts. Personal information under RA 10173.';
create unique index profiles_employee_no_key on public.profiles (lower(btrim(employee_no)));

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 24),
  building text not null default '' check (char_length(building) <= 60),
  heat_index_limit numeric(4, 1) not null default 42.0
    check (heat_index_limit between 27.0 and 60.0),
  monitor_start time not null default '06:00',
  monitor_end time not null default '18:00',
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint rooms_monitor_window check (monitor_end > monitor_start)
);

create table public.devices (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null unique references public.rooms (id) on delete cascade,
  -- SHA-256 (hex) of the device key; the key itself is never stored.
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  -- Random code printed in the room's QR sticker. Replaceable.
  pairing_code text not null unique check (pairing_code ~ '^[A-Z2-9]{12}$'),
  -- Identifier the device broadcasts over Bluetooth (8 hex digits).
  bluetooth_id text not null unique check (bluetooth_id ~ '^[0-9a-f]{8}$'),
  -- Weakest signal (dBm) that still counts as "in this room".
  signal_limit smallint not null default -75 check (signal_limit between -100 and -30),
  disabled boolean not null default false,
  last_seen_at timestamptz,
  sensor_ok boolean,
  firmware text check (char_length(firmware) <= 20),
  created_at timestamptz not null default now()
);

create table public.pairings (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles (id) on delete cascade,
  device_id uuid not null references public.devices (id) on delete cascade,
  paired_at timestamptz not null default now(),
  constraint pairings_teacher_device_key unique (teacher_id, device_id)
);
create index pairings_device_idx on public.pairings (device_id);

create table public.readings (
  id bigint generated always as identity primary key,
  device_id uuid not null references public.devices (id) on delete cascade,
  room_id uuid not null references public.rooms (id) on delete cascade,
  temperature_c numeric(5, 2) not null check (temperature_c between 0 and 60),
  humidity_pct numeric(5, 2) not null check (humidity_pct between 0 and 100),
  heat_index_c numeric(4, 1) not null,
  recorded_at timestamptz not null,
  received_at timestamptz not null default now(),
  -- One reading per device and timestamp: resending after a Wi-Fi drop is safe.
  constraint readings_device_recorded_key unique (device_id, recorded_at)
);
create index readings_room_time_idx on public.readings (room_id, recorded_at desc);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  -- Number given by the device (Unix time of opening). Negative numbers are
  -- records created by a class cancellation when no device alert was open.
  alert_number bigint not null,
  peak_heat_index_c numeric(4, 1) not null,
  opened_at timestamptz not null,
  acknowledged_by uuid references public.profiles (id) on delete set null,
  acknowledged_at timestamptz,
  action_note text check (char_length(action_note) <= 500),
  class_cancelled_by uuid references public.profiles (id) on delete set null,
  class_cancelled_at timestamptz,
  class_resumed_by uuid references public.profiles (id) on delete set null,
  class_resumed_at timestamptz,
  closed_at timestamptz,
  admin_notified_at timestamptz,
  admin_closed_notified_at timestamptz,
  constraint alerts_room_number_key unique (room_id, alert_number)
);
create index alerts_room_opened_idx on public.alerts (room_id, opened_at desc);
create index alerts_open_idx on public.alerts (room_id) where closed_at is null;

create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  expo_token text not null unique
    check (expo_token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$'),
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create index push_tokens_profile_idx on public.push_tokens (profile_id);

-- Foreign-key indexes (advisor: unindexed_foreign_keys)
create index profiles_reviewed_by_idx on public.profiles (reviewed_by);
create index rooms_updated_by_idx on public.rooms (updated_by);
create index readings_device_idx on public.readings (device_id);
create index alerts_ack_idx on public.alerts (acknowledged_by);
create index alerts_cancelled_by_idx on public.alerts (class_cancelled_by);
create index alerts_resumed_by_idx on public.alerts (class_resumed_by);

-- ------------------------------------------------------- helper functions
-- The current time. Tests (connected directly as postgres) may pin it with
-- `set app.clock_override = '...'`; API requests arrive as the
-- "authenticator" session user and always get the real time.
create or replace function app_private.clock()
returns timestamptz language plpgsql stable set search_path = '' as $$
declare v text := current_setting('app.clock_override', true);
begin
  if session_user = 'postgres' and v is not null and v <> '' then
    return v::timestamptz;
  end if;
  return now();
end $$;

-- SECURITY DEFINER so policies can look up the caller's own profile without
-- recursive RLS. They only ever answer about auth.uid().
create or replace function app_private.my_profile_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p
  where p.auth_user_id = (select auth.uid()) and p.status = 'approved'
$$;

create or replace function app_private.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.auth_user_id = (select auth.uid()) and p.status = 'approved' and p.role = 'admin')
$$;

create or replace function app_private.my_teacher_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select p.id from public.profiles p
  where p.auth_user_id = (select auth.uid()) and p.status = 'approved' and p.role = 'teacher'
$$;

create or replace function app_private.is_paired_room(p_room_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.pairings pr
    join public.devices d on d.id = pr.device_id
    join public.profiles p on p.id = pr.teacher_id
    where d.room_id = p_room_id
      and p.auth_user_id = (select auth.uid())
      and p.status = 'approved' and p.role = 'teacher')
$$;

-- Is "now" inside the room's monitoring hours (Asia/Manila, Mon-Fri)?
create or replace function app_private.in_monitoring_hours(p_room_id uuid, p_at timestamptz default app_private.clock())
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select extract(isodow from (p_at at time zone 'Asia/Manila')) between 1 and 5
       and (p_at at time zone 'Asia/Manila')::time >= r.monitor_start
       and (p_at at time zone 'Asia/Manila')::time < r.monitor_end
    from public.rooms r where r.id = p_room_id), false)
$$;

-- Start of today's monitoring window, as a timestamptz.
create or replace function app_private.today_window_start(p_room_id uuid, p_at timestamptz default app_private.clock())
returns timestamptz language sql stable security definer set search_path = '' as $$
  select (((p_at at time zone 'Asia/Manila')::date + r.monitor_start) at time zone 'Asia/Manila')
  from public.rooms r where r.id = p_room_id
$$;

-- CLASS CANCELLED holds until Resume class or the end of monitoring hours.
create or replace function app_private.class_cancelled(p_room_id uuid, p_at timestamptz default app_private.clock())
returns boolean language sql stable security definer set search_path = '' as $$
  select app_private.in_monitoring_hours(p_room_id, p_at) and exists (
    select 1 from public.alerts a
    where a.room_id = p_room_id
      and a.class_cancelled_at is not null
      and a.class_resumed_at is null
      and a.class_cancelled_at >= app_private.today_window_start(p_room_id, p_at))
$$;

revoke all on all functions in schema app_private from public;
grant execute on function app_private.my_profile_id(), app_private.is_admin(),
  app_private.my_teacher_id(), app_private.is_paired_room(uuid),
  app_private.in_monitoring_hours(uuid, timestamptz), app_private.clock(),
  app_private.today_window_start(uuid, timestamptz),
  app_private.class_cancelled(uuid, timestamptz)
  to authenticated, service_role;

-- -------------------------------------------------- new account -> profile
-- Everyone who signs up becomes a *pending teacher*. Nobody can register as
-- an admin; the first admin is promoted by the project team (see below).
create or replace function app_private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_emp text := btrim(coalesce(new.raw_user_meta_data ->> 'employee_no', ''));
begin
  if char_length(v_name) < 2 or char_length(v_emp) < 1 then
    raise exception 'Full name and employee number are required' using errcode = '22023';
  end if;
  insert into public.profiles (auth_user_id, full_name, employee_no, role, status)
  values (new.id, left(v_name, 120), left(v_emp, 40), 'teacher', 'pending');
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app_private.handle_new_user();

-- ------------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.devices enable row level security;
alter table public.pairings enable row level security;
alter table public.readings enable row level security;
alter table public.alerts enable row level security;
alter table public.push_tokens enable row level security;

-- No direct writes from the app: every change goes through an RPC below.
revoke all on public.profiles, public.rooms, public.devices, public.pairings,
  public.readings, public.alerts, public.push_tokens from anon, authenticated;

grant select on public.profiles, public.rooms, public.pairings, public.readings,
  public.alerts, public.push_tokens to authenticated;
-- Never expose key hashes or pairing codes through the API.
grant select (id, room_id, bluetooth_id, signal_limit, disabled, last_seen_at,
  sensor_ok, firmware, created_at) on public.devices to authenticated;
grant delete on public.push_tokens to authenticated;

-- profiles: you see your own row (even while pending, to show the status);
-- an approved admin sees every account.
create policy profiles_select on public.profiles for select to authenticated
  using (auth_user_id = (select auth.uid()) or (select app_private.is_admin()));

-- rooms / devices / readings / alerts: approved admin sees all rooms;
-- an approved teacher sees only the rooms they are paired with.
create policy rooms_select on public.rooms for select to authenticated
  using ((select app_private.is_admin()) or app_private.is_paired_room(id));

create policy devices_select on public.devices for select to authenticated
  using ((select app_private.is_admin()) or app_private.is_paired_room(room_id));

create policy readings_select on public.readings for select to authenticated
  using ((select app_private.is_admin()) or app_private.is_paired_room(room_id));

create policy alerts_select on public.alerts for select to authenticated
  using ((select app_private.is_admin()) or app_private.is_paired_room(room_id));

create policy pairings_select on public.pairings for select to authenticated
  using (teacher_id = (select app_private.my_teacher_id()) or (select app_private.is_admin()));

create policy push_tokens_select on public.push_tokens for select to authenticated
  using (profile_id = (select app_private.my_profile_id()));
create policy push_tokens_delete on public.push_tokens for delete to authenticated
  using (profile_id = (select app_private.my_profile_id()));

-- ------------------------------------------------------------- dashboard
-- One row per room: settings, latest reading, open alert and class status.
-- security_invoker: the caller's RLS applies (admin: all, teacher: paired).
create or replace view public.room_overview with (security_invoker = true) as
select
  r.id as room_id, r.name, r.building, r.heat_index_limit,
  r.monitor_start, r.monitor_end,
  d.id as device_id, d.bluetooth_id, d.signal_limit, d.last_seen_at, d.sensor_ok, d.disabled,
  lr.temperature_c, lr.humidity_pct, lr.heat_index_c, lr.recorded_at,
  oa.id as open_alert_id, oa.alert_number as open_alert_number,
  oa.opened_at as open_alert_opened_at, oa.peak_heat_index_c as open_alert_peak,
  (oa.acknowledged_by is not null) as open_alert_acknowledged,
  app_private.class_cancelled(r.id) as class_cancelled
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

revoke all on public.room_overview from anon;
grant select on public.room_overview to authenticated;

-- ----------------------------------------------------------------- RPCs
-- Teacher: see the room behind a scanned QR code before confirming.
create or replace function public.lookup_pairing_code(p_code text)
returns table (device_id uuid, room_id uuid, room_name text, building text, already_paired boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_teacher uuid := app_private.my_teacher_id();
begin
  if v_teacher is null then
    raise exception 'Only approved teacher accounts can pair rooms' using errcode = '42501';
  end if;
  return query
    select d.id, r.id, r.name, r.building,
           exists (select 1 from public.pairings p where p.device_id = d.id and p.teacher_id = v_teacher)
    from public.devices d join public.rooms r on r.id = d.room_id
    where d.pairing_code = upper(btrim(p_code)) and not d.disabled;
end $$;

-- Teacher: pair with a room. Scanning the same code twice changes nothing.
create or replace function public.pair_device(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_teacher uuid := app_private.my_teacher_id();
  v_device uuid;
begin
  if v_teacher is null then
    raise exception 'Only approved teacher accounts can pair rooms' using errcode = '42501';
  end if;
  select d.id into v_device from public.devices d
  where d.pairing_code = upper(btrim(p_code)) and not d.disabled;
  if v_device is null then
    raise exception 'This QR code is not a SilidSense room' using errcode = 'P0002';
  end if;
  insert into public.pairings (teacher_id, device_id) values (v_teacher, v_device)
  on conflict (teacher_id, device_id) do nothing;
  return v_device;
end $$;

create or replace function public.unpair_device(p_device_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_teacher uuid := app_private.my_teacher_id();
begin
  if v_teacher is null then
    raise exception 'Only approved teacher accounts can unpair rooms' using errcode = '42501';
  end if;
  delete from public.pairings where teacher_id = v_teacher and device_id = p_device_id;
end $$;

-- Teacher (paired): heat index limit and monitoring hours. Admins cannot.
create or replace function public.update_room_settings(
  p_room_id uuid, p_heat_index_limit numeric, p_monitor_start time, p_monitor_end time)
returns void language plpgsql security definer set search_path = '' as $$
declare v_teacher uuid := app_private.my_teacher_id();
begin
  if v_teacher is null or not app_private.is_paired_room(p_room_id) then
    raise exception 'Only a teacher paired with this room can change its settings' using errcode = '42501';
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
         updated_by = v_teacher, updated_at = now()
   where id = p_room_id;
end $$;

-- Teacher (paired): acknowledge an alert and optionally note the action.
create or replace function public.acknowledge_alert(p_alert_id uuid, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_teacher uuid := app_private.my_teacher_id();
  v_room uuid;
begin
  select a.room_id into v_room from public.alerts a where a.id = p_alert_id;
  if v_teacher is null or v_room is null or not app_private.is_paired_room(v_room) then
    raise exception 'Only a teacher paired with this room can respond to its alert' using errcode = '42501';
  end if;
  if p_note is not null and char_length(p_note) > 500 then
    raise exception 'The note is too long' using errcode = '22023';
  end if;
  update public.alerts
     set acknowledged_by = coalesce(acknowledged_by, v_teacher),
         acknowledged_at = coalesce(acknowledged_at, now()),
         action_note = coalesce(nullif(btrim(p_note), ''), action_note)
   where id = p_alert_id;
end $$;

-- Teacher (paired): cancel the current class. Allowed only while the room's
-- latest reading (within the last 5 minutes) is at the Danger level
-- (>= 42 C), during monitoring hours. Returns the alert row used.
create or replace function public.cancel_class(p_room_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_teacher uuid := app_private.my_teacher_id();
  v_hi numeric;
  v_at timestamptz;
  v_alert uuid;
begin
  if v_teacher is null or not app_private.is_paired_room(p_room_id) then
    raise exception 'Only a teacher paired with this room can cancel its class' using errcode = '42501';
  end if;
  select x.heat_index_c, x.recorded_at into v_hi, v_at from public.readings x
  where x.room_id = p_room_id order by x.recorded_at desc limit 1;
  if v_hi is null or v_at < app_private.clock() - interval '5 minutes' then
    raise exception 'No recent reading for this room' using errcode = '55000';
  end if;
  if v_hi < 42 then
    raise exception 'Class can be cancelled only at the Danger level (42 °C and above)' using errcode = '55000';
  end if;
  if not app_private.in_monitoring_hours(p_room_id) then
    raise exception 'Outside monitoring hours' using errcode = '55000';
  end if;
  if app_private.class_cancelled(p_room_id) then
    raise exception 'The class is already cancelled' using errcode = '55000';
  end if;

  select a.id into v_alert from public.alerts a
  where a.room_id = p_room_id and a.closed_at is null
  order by a.opened_at desc limit 1;
  if v_alert is null then
    insert into public.alerts (room_id, alert_number, peak_heat_index_c, opened_at)
    values (p_room_id, -floor(extract(epoch from app_private.clock()))::bigint, v_hi, app_private.clock())
    on conflict (room_id, alert_number) do update set peak_heat_index_c = excluded.peak_heat_index_c
    returning id into v_alert;
  end if;
  update public.alerts
     set class_cancelled_by = v_teacher, class_cancelled_at = app_private.clock(),
         class_resumed_by = null, class_resumed_at = null,
         acknowledged_by = coalesce(acknowledged_by, v_teacher),
         acknowledged_at = coalesce(acknowledged_at, app_private.clock())
   where id = v_alert;
  return v_alert;
end $$;

create or replace function public.resume_class(p_room_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare v_teacher uuid := app_private.my_teacher_id();
begin
  if v_teacher is null or not app_private.is_paired_room(p_room_id) then
    raise exception 'Only a teacher paired with this room can resume its class' using errcode = '42501';
  end if;
  update public.alerts
     set class_resumed_by = v_teacher, class_resumed_at = app_private.clock()
   where room_id = p_room_id and class_cancelled_at is not null and class_resumed_at is null;
end $$;

-- Admin: approve, reject or turn off a teacher account.
create or replace function public.review_account(p_profile_id uuid, p_decision public.account_status)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_admin uuid;
  v_target public.profiles%rowtype;
begin
  if not app_private.is_admin() then
    raise exception 'Only an admin can review accounts' using errcode = '42501';
  end if;
  v_admin := app_private.my_profile_id();
  select * into v_target from public.profiles where id = p_profile_id;
  if v_target.id is null then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;
  if v_target.id = v_admin or v_target.role <> 'teacher' then
    raise exception 'Admins can only review teacher accounts' using errcode = '42501';
  end if;
  if p_decision = 'pending' then
    raise exception 'Choose approved, rejected or off' using errcode = '22023';
  end if;
  if p_decision = 'rejected' and v_target.status <> 'pending' then
    raise exception 'Only pending requests can be rejected; turn the account off instead' using errcode = '22023';
  end if;
  update public.profiles
     set status = p_decision, reviewed_by = v_admin, reviewed_at = now()
   where id = p_profile_id;
  -- A turned-off or rejected account keeps no pairings.
  if p_decision in ('off', 'rejected') then
    delete from public.pairings where teacher_id = p_profile_id;
  end if;
end $$;

-- Admin phones that receive push alerts.
create or replace function public.register_push_token(p_token text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_profile uuid;
begin
  if not app_private.is_admin() then
    raise exception 'Only admin phones receive push alerts' using errcode = '42501';
  end if;
  v_profile := app_private.my_profile_id();
  insert into public.push_tokens (profile_id, expo_token, last_used_at)
  values (v_profile, p_token, now())
  on conflict (expo_token) do update
    set profile_id = excluded.profile_id, last_used_at = now();
end $$;

revoke all on function public.lookup_pairing_code(text), public.pair_device(text),
  public.unpair_device(uuid), public.update_room_settings(uuid, numeric, time, time),
  public.acknowledge_alert(uuid, text), public.cancel_class(uuid), public.resume_class(uuid),
  public.review_account(uuid, public.account_status), public.register_push_token(text)
  from public, anon;
grant execute on function public.lookup_pairing_code(text), public.pair_device(text),
  public.unpair_device(uuid), public.update_room_settings(uuid, numeric, time, time),
  public.acknowledge_alert(uuid, text), public.cancel_class(uuid), public.resume_class(uuid),
  public.review_account(uuid, public.account_status), public.register_push_token(text)
  to authenticated;

-- --------------------------------------------- readings ingest (service)
-- Called only by the readings Edge Function (service role) after it has
-- matched the device key. Saves readings (idempotent per timestamp), mirrors
-- the device's alert state and returns the room's settings and what the
-- admin should be told.
create or replace function app_private.ingest_readings(
  p_device_id uuid, p_readings jsonb, p_sensor_ok boolean, p_firmware text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_room public.rooms%rowtype;
  v_dev public.devices%rowtype;
  r jsonb;
  v_at timestamptz;
  v_num bigint;
  v_open boolean;
  v_hi numeric;
  v_inserted int;
  v_accepted int := 0;
  v_dupes int := 0;
  v_notify jsonb := '[]'::jsonb;
  v_latest numeric;
  v_latest_at timestamptz;
  a record;
begin
  select * into v_dev from public.devices where id = p_device_id and not disabled;
  if v_dev.id is null then
    raise exception 'Unknown or disabled device' using errcode = '42501';
  end if;
  select * into v_room from public.rooms where id = v_dev.room_id;

  for r in select value from jsonb_array_elements(coalesce(p_readings, '[]'::jsonb))
           order by (value ->> 'recorded_at')::bigint
  loop
    v_at := to_timestamp((r ->> 'recorded_at')::bigint);
    v_hi := (r ->> 'heat_index_c')::numeric;
    v_num := coalesce((r ->> 'alert_number')::bigint, 0);
    v_open := coalesce((r ->> 'alert_open')::boolean, false);

    insert into public.readings (device_id, room_id, temperature_c, humidity_pct, heat_index_c, recorded_at)
    values (v_dev.id, v_room.id, (r ->> 'temperature_c')::numeric, (r ->> 'humidity_pct')::numeric,
            v_hi, v_at)
    on conflict (device_id, recorded_at) do nothing;
    get diagnostics v_inserted = row_count;
    if v_inserted = 0 then
      v_dupes := v_dupes + 1;
      continue;  -- already processed
    end if;
    v_accepted := v_accepted + 1;

    if v_num > 0 and v_open then
      insert into public.alerts (room_id, alert_number, peak_heat_index_c, opened_at)
      values (v_room.id, v_num, v_hi, v_at)
      on conflict (room_id, alert_number) do update
        set peak_heat_index_c = greatest(public.alerts.peak_heat_index_c, excluded.peak_heat_index_c);
      -- Any other open alert of the room is stale (device restarted).
      update public.alerts set closed_at = v_at
       where room_id = v_room.id and closed_at is null and alert_number <> v_num;
    elsif v_num > 0 then
      update public.alerts set closed_at = v_at,
             peak_heat_index_c = greatest(peak_heat_index_c, v_hi)
       where room_id = v_room.id and alert_number = v_num and closed_at is null;
    else
      update public.alerts set closed_at = v_at
       where room_id = v_room.id and closed_at is null;
    end if;
  end loop;

  update public.devices
     set last_seen_at = now(), sensor_ok = p_sensor_ok, firmware = left(p_firmware, 20)
   where id = v_dev.id;

  select x.heat_index_c, x.recorded_at into v_latest, v_latest_at from public.readings x
   where x.room_id = v_room.id order by x.recorded_at desc limit 1;

  -- Admin notifications: only during monitoring hours, and only once the
  -- device has caught up with its offline backlog (latest reading within
  -- 3 minutes), so an alert that opened and closed while the device was
  -- offline produces none.
  if app_private.in_monitoring_hours(v_room.id)
     and v_latest_at >= app_private.clock() - interval '3 minutes' then
    for a in select * from public.alerts
              where room_id = v_room.id and closed_at is null and alert_number > 0
                and admin_notified_at is null
    loop
      v_notify := v_notify || jsonb_build_object('alert_id', a.id, 'kind', 'opened',
        'heat_index_c', coalesce(v_latest, a.peak_heat_index_c));
    end loop;
    for a in select * from public.alerts
              where room_id = v_room.id and closed_at is not null and alert_number > 0
                and admin_notified_at is not null and admin_closed_notified_at is null
    loop
      v_notify := v_notify || jsonb_build_object('alert_id', a.id, 'kind', 'closed',
        'heat_index_c', v_latest);
    end loop;
  end if;

  return jsonb_build_object(
    'room_id', v_room.id,
    'room_name', v_room.name,
    'heat_index_limit', v_room.heat_index_limit,
    'monitor_start', to_char(v_room.monitor_start, 'HH24:MI'),
    'monitor_end', to_char(v_room.monitor_end, 'HH24:MI'),
    'class_cancelled', app_private.class_cancelled(v_room.id),
    'bluetooth_id', v_dev.bluetooth_id,
    'accepted', v_accepted,
    'duplicates', v_dupes,
    'server_time', floor(extract(epoch from app_private.clock()))::bigint,
    'notify', v_notify);
end $$;

-- Tokens of approved admins, for the Edge Functions.
create or replace function app_private.admin_push_tokens()
returns table (expo_token text) language sql stable security definer set search_path = '' as $$
  select t.expo_token from public.push_tokens t
  join public.profiles p on p.id = t.profile_id
  where p.role = 'admin' and p.status = 'approved'
$$;

revoke all on function app_private.ingest_readings(uuid, jsonb, boolean, text),
  app_private.admin_push_tokens() from public, authenticated;
grant execute on function app_private.ingest_readings(uuid, jsonb, boolean, text),
  app_private.admin_push_tokens() to service_role;

-- ---------------------------------------------- project-team operations
-- Run from the SQL editor / psql as postgres (not reachable from the app).

-- Register a room and its device. Returns the device key ONCE (enter it on
-- the device's setup page), the pairing code for the QR sticker and the
-- Bluetooth id.
create or replace function app_private.create_room_with_device(
  p_name text, p_building text default '', p_signal_limit smallint default -75)
returns table (room_id uuid, device_key text, pairing_code text, bluetooth_id text)
language plpgsql security definer set search_path = '' as $$
declare
  v_room uuid;
  v_key text := encode(extensions.gen_random_bytes(32), 'hex');
  v_code text := app_private.new_pairing_code();
  v_bt text := encode(extensions.gen_random_bytes(4), 'hex');
begin
  insert into public.rooms (name, building) values (btrim(p_name), coalesce(p_building, ''))
  returning id into v_room;
  insert into public.devices (room_id, key_hash, pairing_code, bluetooth_id, signal_limit)
  values (v_room, encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), v_code, v_bt, p_signal_limit);
  return query select v_room, v_key, v_code, v_bt;
end $$;

create or replace function app_private.new_pairing_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- no 0/O/1/I
  b bytea := extensions.gen_random_bytes(12);
  v_out text := '';
begin
  for i in 0..11 loop
    v_out := v_out || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return v_out;
end $$;

-- Replacing a broken board: the new ESP32 takes over the same device record
-- with a new key. Sticker and pairings stay valid.
create or replace function app_private.rotate_device_key(p_room_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_key text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  update public.devices d set key_hash = encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), disabled = false
   from public.rooms r where r.id = d.room_id and r.name = p_room_name;
  if not found then raise exception 'Room not found'; end if;
  return v_key;
end $$;

-- A leaked QR code: print a new sticker; existing pairings keep working.
create or replace function app_private.rotate_pairing_code(p_room_name text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_code text := app_private.new_pairing_code();
begin
  update public.devices d set pairing_code = v_code
   from public.rooms r where r.id = d.room_id and r.name = p_room_name;
  if not found then raise exception 'Room not found'; end if;
  return v_code;
end $$;

-- A lost device can be disabled without affecting the others.
create or replace function app_private.set_device_disabled(p_room_name text, p_disabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.devices d set disabled = p_disabled
   from public.rooms r where r.id = d.room_id and r.name = p_room_name;
  if not found then raise exception 'Room not found'; end if;
end $$;

-- The first admin (and a second one if needed) is set by the project team.
create or replace function app_private.promote_to_admin(p_email text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles p set role = 'admin', status = 'approved', reviewed_at = now()
   from auth.users u where u.id = p.auth_user_id and lower(u.email) = lower(btrim(p_email));
  if not found then raise exception 'No account with that email'; end if;
  delete from public.pairings where teacher_id in (
    select p.id from public.profiles p join auth.users u on u.id = p.auth_user_id
    where lower(u.email) = lower(btrim(p_email)));
end $$;

revoke all on function app_private.create_room_with_device(text, text, smallint),
  app_private.new_pairing_code(), app_private.rotate_device_key(text),
  app_private.rotate_pairing_code(text), app_private.set_device_disabled(text, boolean),
  app_private.promote_to_admin(text), app_private.handle_new_user()
  from public, authenticated, service_role;

-- --------------------------------------------------------------- realtime
-- Live dashboard: new readings and alert changes (RLS applies per user).
alter publication supabase_realtime add table public.readings, public.alerts;

-- ------------------------------------------- service-only API wrappers
-- supabase-js can call only exposed schemas, so the Edge Functions reach the
-- private helpers through these. Only service_role may execute them.
create or replace function public.ingest_device_readings(
  p_device_id uuid, p_readings jsonb, p_sensor_ok boolean, p_firmware text)
returns jsonb language sql security definer set search_path = '' as $$
  select app_private.ingest_readings(p_device_id, p_readings, p_sensor_ok, p_firmware)
$$;

create or replace function public.admin_push_tokens()
returns table (expo_token text) language sql stable security definer set search_path = '' as $$
  select t.expo_token from app_private.admin_push_tokens() t
$$;

revoke all on function public.ingest_device_readings(uuid, jsonb, boolean, text),
  public.admin_push_tokens() from public, anon, authenticated;
grant execute on function public.ingest_device_readings(uuid, jsonb, boolean, text),
  public.admin_push_tokens() to service_role;

-- ------------------------------------------------------- history chart
-- Heat index history in buckets (day: 10 min, week: 1 h, month: 6 h).
-- SECURITY INVOKER: the caller's RLS decides which rooms they can read.
create or replace function public.room_history(p_room_id uuid, p_from timestamptz, p_bucket_minutes int)
returns table (bucket timestamptz, max_heat_index_c numeric, avg_heat_index_c numeric,
               avg_temperature_c numeric, avg_humidity_pct numeric, readings bigint)
language sql stable security invoker set search_path = '' as $$
  select date_bin(make_interval(mins => greatest(1, least(p_bucket_minutes, 1440))), r.recorded_at, p_from) as bucket,
         max(r.heat_index_c), round(avg(r.heat_index_c), 1), round(avg(r.temperature_c), 1),
         round(avg(r.humidity_pct), 1), count(*)
  from public.readings r
  where r.room_id = p_room_id and r.recorded_at >= p_from
    and r.recorded_at >= now() - interval '400 days'
  group by 1 order by 1
$$;
revoke all on function public.room_history(uuid, timestamptz, int) from public, anon;
grant execute on function public.room_history(uuid, timestamptz, int) to authenticated;

-- ------------------------------------------------------ data retention
-- Readings older than p_days are deleted (alerts and accounts are kept).
-- Run by the project team, or schedule it (see README, pg_cron).
create or replace function app_private.purge_old_readings(p_days int default 365)
returns bigint language plpgsql security definer set search_path = '' as $$
declare n bigint;
begin
  if p_days < 30 then raise exception 'Keep at least 30 days of readings'; end if;
  delete from public.readings where recorded_at < now() - make_interval(days => p_days);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function app_private.purge_old_readings(int) from public, authenticated, service_role;
