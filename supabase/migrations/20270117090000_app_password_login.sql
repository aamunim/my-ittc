-- The student app, part three: signing in with the roll number (student_code) and a password,
-- besides the SMS code.
--
-- The office sets a first password for each student on the panel (a later change). That makes a
-- Supabase Auth user for the student, with a random address that nobody reads or mails
-- (<random>@students.invalid, not guessable, so Auth cannot be asked without app-api and the
-- limits here), and links it here. The password itself lives only in
-- Supabase Auth, hashed; this database never sees it. On the first sign-in the student has to
-- choose their own password before they see anything.
--
-- Two switches on the panel: password sign-in (off by default, so nothing changes until the
-- office turns it on), and, while it is on, whether the SMS code stays as a second way in. With
-- password sign-in off the app signs in with the SMS code only, as before.
--
-- Roll numbers are easy to guess, so wrong passwords are counted: five in a row lock that roll
-- number for 15 minutes, and one IP may fail at most 30 times an hour.

alter table public.app_settings
  add column app_password_login boolean not null default false,
  add column app_otp_with_password boolean not null default true;
-- Super Admins switch them on the panel (the table's own row policy decides who may).
grant update (app_password_login, app_otp_with_password) on public.app_settings to authenticated;

-- Whether each way in is open now. With password sign-in off, the SMS code always is.
create function public._app_login_methods()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'password', a.app_password_login,
    'otp', not a.app_password_login or a.app_otp_with_password
  )
  from public.app_settings a
$$;
revoke execute on function public._app_login_methods() from public, anon, authenticated;

create table public.app_student_logins (
  student_id uuid primary key references public.students (id) on delete cascade,
  user_id uuid not null unique,
  -- The office can stop one student's password sign-in without deleting it.
  enabled boolean not null default true,
  -- Set when the office sets a password; cleared when the student chooses their own.
  must_change boolean not null default true,
  failed_count integer not null default 0 check (failed_count >= 0),
  locked_until timestamptz,
  password_set_at timestamptz not null default now(),
  password_set_by uuid,
  changed_at timestamptz,
  last_login_at timestamptz
);
alter table public.app_student_logins enable row level security;
revoke all on public.app_student_logins from anon, authenticated;

-- Password tries, for the hourly limit per IP (sha256 of it, as for codes). ok is null until
-- Supabase Auth has answered.
create table public.app_password_tries (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  student_code text not null,
  ok boolean,
  created_at timestamptz not null default now()
);
create index app_password_tries_ip on public.app_password_tries (ip_hash, created_at);
alter table public.app_password_tries enable row level security;
revoke all on public.app_password_tries from anon, authenticated;

-- app-api, before asking Supabase Auth to check a password. Answers { email, try_id }: the
-- address to sign in with, or null when the roll number has no password sign-in (unknown, not
-- set, stopped, or the student archived). app-api then answers "wrong roll number or password"
-- without asking Auth, the same answer as for a wrong password. Raises password_login_off,
-- too_many_requests (this IP) or account_locked (this roll number), with retry_after in the
-- detail.
--
-- The try is counted here, before Auth is asked, so tries sent side by side cannot slip past
-- the lock: a right password takes it back (app_password_result).
create function public.app_password_begin(p_code text, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(btrim(coalesce(p_code, '')));
  -- Without an IP, all such callers share one allowance.
  v_ip text := coalesce(p_ip_hash, 'none');
  v_login public.app_student_logins;
  v_email text;
  v_first timestamptz;
  v_try bigint;
begin
  if not (public._app_login_methods() ->> 'password')::boolean then
    raise exception 'password_login_off' using errcode = 'P0001';
  end if;
  if v_code !~ '^[A-Z0-9][A-Z0-9._/-]{0,39}$' then
    raise exception 'invalid_login' using errcode = '22023';
  end if;
  delete from public.app_password_tries where created_at < now() - interval '2 days';

  -- Failed (or still open) tries only: students on one Wi-Fi signing in rightly do not count.
  select min(created_at) into v_first from (
    select created_at from public.app_password_tries
    where ip_hash = v_ip and ok is not true and created_at > now() - interval '1 hour'
    order by created_at desc limit 30
  ) t having count(*) >= 30;
  if v_first is not null then
    raise exception 'too_many_requests' using errcode = 'P0001',
      detail = format('retry_after=%s', greatest(60, ceil(extract(epoch from (v_first + interval '1 hour' - now())))::integer));
  end if;

  select l.* into v_login
  from public.app_student_logins l
  join public.students s on s.id = l.student_id
  where upper(s.student_code) = v_code and s.status <> 'archived' and l.enabled
  for update of l;
  if found and v_login.locked_until > now() then
    raise exception 'account_locked' using errcode = 'P0001',
      detail = format('retry_after=%s', ceil(extract(epoch from (v_login.locked_until - now())))::integer);
  end if;
  if found then
    select u.email into v_email
    from auth.users u
    where u.id = v_login.user_id and u.deleted_at is null and (u.banned_until is null or u.banned_until < now());
  end if;
  insert into public.app_password_tries (ip_hash, student_code, ok)
  values (v_ip, v_code, case when v_email is null then false end)
  returning id into v_try;
  if v_email is null then
    return jsonb_build_object('email', null, 'try_id', v_try);
  end if;
  if v_login.failed_count >= 5 then
    update public.app_student_logins
    set failed_count = 0, locked_until = now() + interval '15 minutes'
    where student_id = v_login.student_id;
    update public.app_password_tries set ok = false where id = v_try;
    raise exception 'account_locked' using errcode = 'P0001', detail = 'retry_after=900';
  end if;
  update public.app_student_logins set failed_count = failed_count + 1 where student_id = v_login.student_id;
  return jsonb_build_object('email', v_email, 'try_id', v_try);
end
$$;

-- app-api, after Supabase Auth answered the try begun above. A right password clears the count
-- (the try included); a wrong one stays counted, and the fifth wrong in a row locks the roll
-- number for 15 minutes. Answers { must_change, locked_for } (locked_for: seconds, when this try
-- locked it).
create function public.app_password_result(p_try_id bigint, p_ok boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_login public.app_student_logins;
begin
  update public.app_password_tries set ok = coalesce(p_ok, false)
  where id = p_try_id and ok is null
  returning student_code into v_code;
  if v_code is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select l.* into v_login
  from public.app_student_logins l
  join public.students s on s.id = l.student_id
  where upper(s.student_code) = v_code
  for update of l;
  if not found then
    return jsonb_build_object('must_change', false, 'locked_for', null);
  end if;
  if p_ok then
    update public.app_student_logins
    set failed_count = 0, locked_until = null, last_login_at = now()
    where student_id = v_login.student_id;
    return jsonb_build_object('must_change', v_login.must_change, 'locked_for', null);
  end if;
  if v_login.failed_count >= 5 and (v_login.locked_until is null or v_login.locked_until <= now()) then
    update public.app_student_logins
    set failed_count = 0, locked_until = now() + interval '15 minutes'
    where student_id = v_login.student_id;
    return jsonb_build_object('must_change', v_login.must_change, 'locked_for', 900);
  end if;
  return jsonb_build_object('must_change', v_login.must_change, 'locked_for', null);
end
$$;

-- The signed-in person: how they signed in, and whether they still have to choose a password.
-- { kind: 'password', student_code, must_change } for a password user; { kind: 'phone' } else.
create function public.app_login_state()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object('kind', 'password', 'student_code', s.student_code, 'must_change', l.must_change)
     from public.app_student_logins l
     join public.students s on s.id = l.student_id
     where l.user_id = auth.uid()),
    jsonb_build_object('kind', 'phone'))
$$;

-- app-api, once Supabase Auth has taken the student's new password (and the old one was
-- checked): their own password from now on. Only app-api may say so: a student holding the
-- office's password must not be able to skip choosing their own.
create function public.app_password_changed(p_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.app_student_logins l
  set must_change = false, changed_at = now(), failed_count = 0, locked_until = null
  from public.students s
  where s.id = l.student_id and upper(s.student_code) = upper(btrim(coalesce(p_code, ''))) and l.enabled;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end
$$;

-- An SMS code goes only where it is a way in.
create or replace function public.app_otp_check(p_phone text, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := public.normalize_bd_phone(p_phone);
  v_known boolean;
  v_last timestamptz;
  v_wait integer;
begin
  if not (public._app_login_methods() ->> 'otp')::boolean then
    raise exception 'otp_login_off' using errcode = 'P0001';
  end if;
  if v_phone is null then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  delete from public.app_otp_requests where created_at < now() - interval '2 days';

  if p_ip_hash is not null and (select count(*) from public.app_otp_requests
      where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too_many_requests' using errcode = 'P0001', detail = 'retry_after=3600';
  end if;
  select max(created_at) into v_last from public.app_otp_requests where phone = v_phone and kind = 'ask';
  if v_last > now() - interval '60 seconds' then
    v_wait := ceil(extract(epoch from (v_last + interval '60 seconds' - now())))::integer;
    raise exception 'too_many_requests' using errcode = 'P0001', detail = format('retry_after=%s', v_wait);
  end if;
  if (select count(*) from public.app_otp_requests
      where phone = v_phone and kind = 'ask' and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'too_many_requests' using errcode = 'P0001', detail = 'retry_after=3600';
  end if;

  v_known := public._phone_known(v_phone);
  insert into public.app_otp_requests (phone, ip_hash, kind, known) values (v_phone, p_ip_hash, 'ask', v_known);
  return jsonb_build_object('send', v_known, 'phone', v_phone, 'retry_after', 60);
end
$$;

create or replace function public.app_otp_sms_allowed(p_phone text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := public.normalize_bd_phone(p_phone);
  v_known boolean := public._phone_known(v_phone);
begin
  if v_phone is null or not (public._app_login_methods() ->> 'otp')::boolean then
    return false;
  end if;
  if (select count(*) from public.app_otp_requests
      where phone = v_phone and kind = 'sms' and created_at > now() - interval '1 hour') >= 6 then
    return false;
  end if;
  insert into public.app_otp_requests (phone, kind, known) values (v_phone, 'sms', v_known);
  return v_known;
end
$$;

create or replace function public.app_otp_verify_check(p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := public.normalize_bd_phone(p_phone);
begin
  if not (public._app_login_methods() ->> 'otp')::boolean then
    raise exception 'otp_login_off' using errcode = 'P0001';
  end if;
  if v_phone is null then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if (select count(*) from public.app_otp_requests
      where phone = v_phone and kind = 'verify' and created_at > now() - interval '15 minutes') >= 8 then
    raise exception 'too_many_requests' using errcode = 'P0001', detail = 'retry_after=900';
  end if;
  insert into public.app_otp_requests (phone, kind, known) values (v_phone, 'verify', public._phone_known(v_phone));
end
$$;

-- Students a signed-in user may see. By phone (the SMS code) while that way in is open; by the
-- password link while password sign-in is on, the link is not stopped and the student has
-- chosen their own password. Turning a way in off on the panel shuts the sessions made through
-- it too, not only new sign-ins. Deleted, banned and anonymous users get nothing; archived
-- students are hidden.
create or replace function public.my_student_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select u.id, public.normalize_bd_phone(u.phone) as phone, u.phone_confirmed_at
    from auth.users u
    where u.id = auth.uid()
      and u.deleted_at is null
      and (u.banned_until is null or u.banned_until < now())
      and not coalesce(u.is_anonymous, false)
  ), ways as (
    select public._app_login_methods() as m
  )
  select s.id
  from me
  cross join ways
  join public.students s on s.phone = me.phone
  where me.phone_confirmed_at is not null
    and me.phone is not null
    and (ways.m ->> 'otp')::boolean
    and s.status <> 'archived'
  union
  select s.id
  from me
  cross join ways
  join public.app_student_logins l on l.user_id = me.id
  join public.students s on s.id = l.student_id
  where (ways.m ->> 'password')::boolean
    and l.enabled
    and not l.must_change
    and s.status <> 'archived'
$$;

-- The app's config, now with the ways in.
create or replace function public.app_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'min_version', a.app_min_version,
    'institution', jsonb_build_object('name_bn', a.institution_name_bn, 'name_en', a.institution_name_en),
    'modules', jsonb_build_object('fees', true, 'academic', false),
    'login', public._app_login_methods()
  )
  from public.app_settings a
$$;

revoke execute on function public.app_password_begin(text, text) from public, anon, authenticated;
revoke execute on function public.app_password_result(bigint, boolean) from public, anon, authenticated;
revoke execute on function public.app_password_changed(text) from public, anon, authenticated;
grant execute on function public.app_password_begin(text, text) to service_role;
grant execute on function public.app_password_result(bigint, boolean) to service_role;
grant execute on function public.app_password_changed(text) to service_role;
revoke execute on function public.app_login_state() from public, anon;
grant execute on function public.app_login_state() to authenticated;
