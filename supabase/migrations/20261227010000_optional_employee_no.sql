-- The school has no employee numbers: sign-up needs only a full name (and the email).
-- The column stays for schools that do use one; empty means none.
alter table public.profiles alter column employee_no drop not null;
alter table public.profiles drop constraint profiles_employee_no_check;
alter table public.profiles add constraint profiles_employee_no_check
  check (employee_no is null or char_length(btrim(employee_no)) between 1 and 40);

create or replace function app_private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
  v_emp text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'employee_no', '')), '');
begin
  if char_length(v_name) < 2 then
    raise exception 'Full name is required' using errcode = '22023';
  end if;
  insert into public.profiles (auth_user_id, full_name, employee_no, role, status)
  values (new.id, left(v_name, 120), left(v_emp, 40), 'teacher', 'pending');
  return new;
end $$;
