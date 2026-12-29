-- Staff attendance: a sign-in of one's own for the staff, and asking for leave.
--
--   * The principal gives each person a sign-in in the app: their mobile number and a first password,
--     which they change at once. Signed in, they see their own days and leave and nobody else's
--     (attendance_my_*); every one of those functions finds the person by who is signed in.
--   * They may ask for leave. It counts only once the principal allows it, as a leave the principal
--     gave (attendance_mark).

-- --- Tables ---------------------------------------------------------------------------------

-- As attendance_viewers: the Auth account has a random address, so the app's limits cannot be
-- passed by asking Supabase Auth directly. login is the mobile number they type.
create table public.attendance_staff (
  person_id uuid primary key references public.attendance_people (id) on delete cascade,
  user_id uuid not null unique,
  login text not null unique check (login ~ '^01[3-9][0-9]{8}$'),
  must_change boolean not null default true,
  failed_count integer not null default 0 check (failed_count >= 0),
  locked_until timestamptz,
  password_set_at timestamptz not null default now(),
  last_login_at timestamptz
);

-- The phones they are signed in on, by Firebase's address of the app there.
create table public.attendance_staff_phones (
  token text primary key check (length(token) between 20 and 4096),
  person_id uuid not null references public.attendance_staff (person_id) on delete cascade,
  saved_at timestamptz not null default now()
);

create table public.attendance_leave_asks (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.attendance_people (id) on delete cascade,
  kind text not null check (kind in ('casual', 'medical')),
  from_day date not null,
  to_day date not null check (to_day >= from_day),
  why text not null check (btrim(why) <> '' and length(why) <= 200),
  asked_at timestamptz not null default now(),
  -- Null: the principal has not answered. back: they took it back themselves.
  answer text check (answer in ('allowed', 'refused', 'back')),
  answer_why text not null default '' check (length(answer_why) <= 200),
  answered_at timestamptz,
  check ((answer is null) = (answered_at is null))
);
create index attendance_leave_asks_person on public.attendance_leave_asks (person_id, id desc);
create index attendance_leave_asks_open on public.attendance_leave_asks (id) where answer is null;

alter table public.attendance_staff enable row level security;
revoke all on public.attendance_staff from anon, authenticated;
alter table public.attendance_staff_phones enable row level security;
revoke all on public.attendance_staff_phones from anon, authenticated;
alter table public.attendance_leave_asks enable row level security;
revoke all on public.attendance_leave_asks from anon, authenticated;

alter table public.attendance_device
  add column staff_ask boolean not null default true;

-- --- Who is signed in -----------------------------------------------------------------------

-- "01XXXXXXXXX", or null when it is no mobile number of Bangladesh.
create function public._attendance_login(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when d ~ '^(88)?01[3-9][0-9]{8}$' then '0' || right(d, 10) end
  from (select regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g') as d) x
$$;

-- The person who is signed in, on the list and with a password of their own; else it raises.
create function public._attendance_mine()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.attendance_staff;
begin
  select s.* into v from public.attendance_staff s join public.attendance_people p on p.id = s.person_id
  where s.user_id = auth.uid() and p.to_day is null;
  if not found then
    raise exception 'not_principal' using errcode = '42501';
  end if;
  if v.must_change then
    raise exception 'password_change_required' using errcode = 'P0001';
  end if;
  return v.person_id;
end
$$;

-- Who is signed in: { name, email, must_change, kind }, or null. email: what they sign in with.
create or replace function public.attendance_me()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('name', full_name, 'email', email, 'must_change', must_change, 'kind', 'principal')
  from public.attendance_viewers where user_id = auth.uid()
  union all
  select jsonb_build_object('name', p.full_name, 'email', s.login, 'must_change', s.must_change, 'kind', 'staff')
  from public.attendance_staff s join public.attendance_people p on p.id = s.person_id
  where s.user_id = auth.uid() and p.to_day is null
$$;

-- --- Signing in (app-api, with the service key) ---------------------------------------------

-- As attendance_login_begin, for a mobile number; person too, for the result.
create function public.attendance_staff_login_begin(p_login text, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ip text := coalesce(p_ip_hash, 'none');
  v public.attendance_staff;
  v_email text;
  v_first timestamptz;
  v_try bigint;
begin
  select min(created_at) into v_first from (
    select created_at from public.app_password_tries
    where ip_hash = v_ip and ok is not true and created_at > now() - interval '1 hour'
    order by created_at desc limit 30
  ) t having count(*) >= 30;
  if v_first is not null then
    raise exception 'too_many_requests' using errcode = 'P0001',
      detail = format('retry_after=%s', greatest(60, ceil(extract(epoch from (v_first + interval '1 hour' - now())))::integer));
  end if;
  select s.* into v from public.attendance_staff s where s.login = public._attendance_login(p_login) for update;
  if found and v.locked_until > now() then
    raise exception 'account_locked' using errcode = 'P0001',
      detail = format('retry_after=%s', ceil(extract(epoch from (v.locked_until - now())))::integer);
  end if;
  if v.person_id is not null then
    select u.email into v_email from auth.users u join public.attendance_people p on p.id = v.person_id and p.to_day is null
    where u.id = v.user_id and u.deleted_at is null and (u.banned_until is null or u.banned_until < now());
  end if;
  insert into public.app_password_tries (ip_hash, student_code, ok)
  values (v_ip, '@staff', case when v_email is null then false end)
  returning id into v_try;
  if v_email is null then
    return jsonb_build_object('email', null, 'try_id', v_try);
  end if;
  -- Tries sent side by side cannot slip past the lock.
  if v.failed_count >= 5 then
    update public.attendance_staff set failed_count = 0, locked_until = now() + interval '15 minutes' where person_id = v.person_id;
    update public.app_password_tries set ok = false where id = v_try;
    return jsonb_build_object('email', null, 'try_id', v_try, 'locked_for', 900);
  end if;
  update public.attendance_staff set failed_count = failed_count + 1 where person_id = v.person_id;
  return jsonb_build_object('email', v_email, 'try_id', v_try, 'person', v.person_id);
end
$$;

create function public.attendance_staff_login_result(p_try_id bigint, p_ok boolean, p_person uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_staff;
  v_locked integer;
begin
  update public.app_password_tries set ok = coalesce(p_ok, false)
  where id = p_try_id and ok is null and student_code = '@staff';
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v from public.attendance_staff where person_id = p_person for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_ok then
    update public.attendance_staff set failed_count = 0, locked_until = null, last_login_at = now() where person_id = v.person_id;
  elsif v.failed_count >= 5 then
    update public.attendance_staff set failed_count = 0, locked_until = now() + interval '15 minutes' where person_id = v.person_id;
    v_locked := 900;
  end if;
  return jsonb_build_object('must_change', v.must_change, 'locked_for', v_locked,
    'name', (select full_name from public.attendance_people where id = v.person_id));
end
$$;

-- The principal, or one of the staff, chose a password of their own.
create or replace function public.attendance_password_changed(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.attendance_viewers set must_change = false, password_set_at = now() where user_id = p_user_id;
  if not found then
    update public.attendance_staff set must_change = false, password_set_at = now() where user_id = p_user_id;
  end if;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end
$$;

-- --- The principal gives and takes sign-ins -------------------------------------------------

-- May this person have one? Asked before app-api makes the Auth account.
create function public.attendance_sign_in_ready(p_person uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_login text;
begin
  perform public._attendance_viewer();
  select coalesce(public._attendance_login(phone), '') into v_login from public.attendance_people where id = p_person and to_day is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_login = '' then
    raise exception 'phone_needed' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.attendance_staff where login = v_login and person_id <> p_person) then
    raise exception 'phone_taken' using errcode = '23505';
  end if;
  return v_login;
end
$$;

-- Links the account app-api made with the service key. The one before it stops at once; its id
-- comes back, to be deleted.
create function public.attendance_sign_in_saved(p_person uuid, p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_login text := public.attendance_sign_in_ready(p_person);
  v_old uuid;
begin
  if not exists (select 1 from auth.users u where u.id = p_user_id and u.email like '%@staff-app.invalid' and u.deleted_at is null)
     or exists (select 1 from public.attendance_staff where user_id = p_user_id) then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  delete from public.attendance_staff where person_id = p_person returning user_id into v_old;
  insert into public.attendance_staff (person_id, user_id, login) values (p_person, p_user_id, v_login);
  return v_old;
end
$$;

-- The account's id comes back, to be deleted.
create function public.attendance_take_sign_in(p_person uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old uuid;
begin
  perform public._attendance_viewer();
  delete from public.attendance_staff where person_id = p_person returning user_id into v_old;
  if v_old is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_old;
end
$$;

-- A new mobile number is what they sign in with from then on; off the list, no sign-in is left.
create function public._attendance_staff_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_login text := public._attendance_login(new.phone);
begin
  if new.to_day is not null then
    delete from public.attendance_staff where person_id = new.id;
  elsif exists (select 1 from public.attendance_staff where person_id = new.id and login is distinct from v_login) then
    if v_login is null then
      raise exception 'phone_needed' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.attendance_staff where login = v_login) then
      raise exception 'phone_taken' using errcode = 'P0001';
    end if;
    update public.attendance_staff set login = v_login where person_id = new.id;
  end if;
  return null;
end
$$;
create trigger attendance_people_staff
  after update of phone, to_day on public.attendance_people
  for each row execute function public._attendance_staff_follow();

-- --- What both may read ---------------------------------------------------------------------

create function public._attendance_person_json(p_person uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month - 1 day')::date;
  v_person public.attendance_people;
begin
  select * into v_person from public.attendance_people where id = p_person;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_from is null or v_from < '2020-01-01' or v_from > v_today + 366 then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  return jsonb_build_object('month', v_from, 'today', v_today,
    'person', jsonb_build_object('id', v_person.id, 'name', v_person.full_name, 'post', v_person.post, 'phone', v_person.phone,
      'device_no', v_person.device_no, 'from_day', v_person.from_day, 'to_day', v_person.to_day),
    'days', coalesce((
      with times as (
        select t.day, jsonb_agg(public._attendance_time_json(t) order by t.at, t.added) as list
        from public._attendance_times(v_from, v_to, p_person) t group by t.day
      )
      select jsonb_agg(public._attendance_row_json(r) || jsonb_build_object('times', coalesce(x.list, '[]')) order by r.day)
      from public._attendance_rows(v_from, v_to, p_person) r left join times x on x.day = r.day), '[]'));
end
$$;

create or replace function public.attendance_person(p_person uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  return public._attendance_person_json(p_person, p_month);
end
$$;

create function public._attendance_leave_person_json(p_person uuid, p_year integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_year integer := public._attendance_leave_year(p_year);
  v_today date := public._attendance_now()::date;
  v_from date := make_date(v_year, 1, 1);
  v_to date := make_date(v_year, 12, 31);
  v_person public.attendance_people;
begin
  select * into v_person from public.attendance_people where id = p_person;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return jsonb_build_object('year', v_year, 'today', v_today,
      'person', jsonb_build_object('id', v_person.id, 'name', v_person.full_name, 'post', v_person.post, 'to_day', v_person.to_day))
    || public._attendance_leave_json(p_person, v_year)
    || (select jsonb_build_object('absent', count(*) filter (where r.status = 'absent'), 'leave', count(*) filter (where r.status = 'leave'))
        from public._attendance_rows(v_from, least(v_to, v_today), p_person) r)
    || jsonb_build_object('leaves', coalesce((
      select jsonb_agg(to_jsonb(x) order by x."from" desc) from (
        select min(d.day) as "from", max(d.day) as "to", count(*) as days, d.kind, d.why
        from public._attendance_leave_days(p_person, v_from, v_to) d
        group by d.said, d.kind, d.why
      ) x), '[]'));
end
$$;

create or replace function public.attendance_leave_person(p_person uuid, p_year integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  return public._attendance_leave_person_json(p_person, p_year);
end
$$;

create function public._attendance_leave_count_json(p_person uuid, p_from date, p_to date, p_leave_kind text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_to date := coalesce(p_to, p_from);
  v_person public.attendance_people;
begin
  select * into v_person from public.attendance_people where id = p_person;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_leave_kind is null or p_leave_kind not in ('casual', 'medical') then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if p_from is null or v_to < p_from or v_to > p_from + 180 or p_from < '2020-01-01' or v_to > public._attendance_now()::date + 366 then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  return (
    with d as (
      select g::date as day, public._attendance_off(g::date) as why from generate_series(p_from::timestamp, v_to::timestamp, interval '1 day') g
      where g::date >= v_person.from_day and (v_person.to_day is null or g::date <= v_person.to_day)
    ),
    y as (select extract(year from day)::integer as year, count(*) as days from d where why is null group by 1)
    select jsonb_build_object(
      'days', coalesce((select jsonb_agg(day order by day) from d where why is null), '[]'),
      'off', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'title', why) order by day) from d where why is not null), '[]'),
      'years', coalesce((
        select jsonb_agg(jsonb_build_object('year', y.year, 'days', y.days, 'due', j.v -> 'due', 'taken', (j.v ->> 'taken')::integer - (
          select count(*) from public._attendance_leave_days(p_person, greatest(p_from, make_date(y.year, 1, 1)), least(v_to, make_date(y.year, 12, 31))) k
          where k.kind = p_leave_kind)) order by y.year)
        from y cross join lateral (select public._attendance_leave_json(p_person, y.year) -> p_leave_kind as v) j), '[]')));
end
$$;

create or replace function public.attendance_leave_count(p_person uuid, p_from date, p_to date, p_leave_kind text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  return public._attendance_leave_count_json(p_person, p_from, p_to, p_leave_kind);
end
$$;

-- What was asked and is not answered, for the principal. days: the working days.
create function public._attendance_asks_json()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'person', p.id, 'name', p.full_name, 'post', p.post, 'kind', a.kind,
    'from', a.from_day, 'to', a.to_day, 'why', a.why,
    'days', (select count(*) from generate_series(a.from_day::timestamp, a.to_day::timestamp, interval '1 day') g
      where public._attendance_off(g::date) is null)) order by a.id), '[]')
  from public.attendance_leave_asks a join public.attendance_people p on p.id = a.person_id
  where a.answer is null and p.to_day is null
$$;

-- As before, and what was asked.
create or replace function public.attendance_day(p_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_day date := coalesce(p_day, v_today);
  v_last date;
begin
  perform public._attendance_viewer();
  if v_day > v_today or v_day < '2020-01-01' then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  if v_day = v_today then
    select max(u.at)::date into v_last from public.attendance_punches u
    join public.attendance_people p on p.device_no = u.device_no
    where u.at < v_today and u.at >= v_today - 14 and u.at::date >= p.from_day and (p.to_day is null or u.at::date <= p.to_day);
  end if;
  return jsonb_build_object(
    'day', v_day, 'today', v_today, 'now', to_char(public._attendance_now(), 'HH24:MI'), 'device', public._attendance_device_json(),
    'hours', public._attendance_hours_json(v_day),
    'off_why', coalesce((select title from public.attendance_holidays where day = v_day),
      case when extract(dow from v_day)::integer in (
        select jsonb_array_elements_text(public._attendance_hours_json(v_day) -> 'weekly_off')::integer) then 'Weekly holiday' end),
    'tell', public._attendance_tell_json(),
    'asks', public._attendance_asks_json(),
    'no_out', case when v_last is not null then jsonb_build_object('day', v_last, 'names', coalesce((
      select jsonb_agg(p.full_name order by p.full_name)
      from public._attendance_rows(v_last, v_last) r join public.attendance_people p on p.id = r.person_id where r.no_out), '[]')) end,
    'people', coalesce((
      select jsonb_agg(public._attendance_row_json(r) || jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post)
        order by r.came nulls last, p.full_name)
      from public._attendance_rows(v_day, v_day) r join public.attendance_people p on p.id = r.person_id), '[]'));
end
$$;

-- As before, and who has a sign-in of their own.
create or replace function public.attendance_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
begin
  perform public._attendance_viewer();
  return jsonb_build_object(
    'today', v_today, 'device', public._attendance_device_json(), 'hours', public._attendance_hours_json(v_today),
    'tell', public._attendance_tell_json(),
    'looks', (select jsonb_build_object('once_min', once_min, 'guess', guess) from public.attendance_device),
    -- Of today's records: how many came with a button.
    'pressed', (select jsonb_build_object('all', count(*), 'button', count(button)) from public.attendance_punches where at >= v_today),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'title', title) order by day)
      from public.attendance_holidays where day >= date_trunc('year', v_today)::date), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'post', post, 'phone', phone,
        'device_no', device_no,
        'sign_in', (select jsonb_build_object('must_change', s.must_change, 'last_login_at', s.last_login_at)
          from public.attendance_staff s where s.person_id = p.id)) order by full_name)
      from public.attendance_people p where to_day is null), '[]'),
    -- Numbers the device sent in the last 30 days that are nobody's on the list.
    'unknown', coalesce((select jsonb_agg(jsonb_build_object('device_no', x.device_no, 'name', x.name) order by x.device_no) from (
        select u.device_no, max(u.name) as name from public.attendance_punches u
        where u.at > public._attendance_now() - interval '30 days'
          and not exists (select 1 from public.attendance_people p where p.device_no = u.device_no
            and (p.to_day is null or u.at::date <= p.to_day))
        group by u.device_no order by u.device_no limit 100) x), '[]'));
end
$$;

-- As before, with what was asked.
create or replace function public.attendance_leave(p_year integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_year integer := public._attendance_leave_year(p_year);
  v_rule public.attendance_leave_years;
begin
  perform public._attendance_viewer();
  select * into v_rule from public.attendance_leave_years where year <= v_year order by year desc limit 1;
  return jsonb_build_object('year', v_year, 'today', public._attendance_now()::date,
    'casual', v_rule.casual, 'medical', v_rule.medical,
    'asks', public._attendance_asks_json(), 'staff_ask', (select staff_ask from public.attendance_device),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post, 'to_day', p.to_day) || public._attendance_leave_json(p.id, v_year)
        order by p.full_name, p.id)
      from public.attendance_people p
      where p.from_day <= make_date(v_year, 12, 31) and (p.to_day is null or p.to_day >= make_date(v_year, 1, 1))), '[]'));
end
$$;

-- --- The staff's own ------------------------------------------------------------------------

-- Today, and what is new for them. day: null when not on the list yet. answers: leave the
-- principal answered in the last week.
create function public.attendance_my_day()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_person uuid := public._attendance_mine();
  v_now timestamp := public._attendance_now();
  v_today date := v_now::date;
begin
  return jsonb_build_object(
    'today', v_today, 'now', to_char(v_now, 'HH24:MI'),
    'person', (select jsonb_build_object('id', id, 'name', full_name, 'post', post) from public.attendance_people where id = v_person),
    'hours', public._attendance_hours_json(v_today),
    'off_why', public._attendance_off(v_today),
    'day', (select public._attendance_row_json(r) from public._attendance_rows(v_today, v_today, v_person) r),
    'leave', public._attendance_leave_json(v_person, extract(year from v_today)::integer),
    'answers', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'from', a.from_day, 'to', a.to_day, 'answer', a.answer, 'answer_why', a.answer_why) order by a.id desc)
      from public.attendance_leave_asks a
      where a.person_id = v_person and a.answer in ('allowed', 'refused') and a.answered_at > now() - interval '7 days'), '[]'));
end
$$;

create function public.attendance_my_month(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return public._attendance_person_json(public._attendance_mine(), p_month);
end
$$;

-- As attendance_leave_person, with asks: the last twenty of any year. open: they may ask.
create function public.attendance_my_leave(p_year integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_person uuid := public._attendance_mine();
begin
  return public._attendance_leave_person_json(v_person, p_year) || jsonb_build_object(
    'open', (select staff_ask from public.attendance_device),
    'asks', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'from', a.from_day, 'to', a.to_day, 'why', a.why,
        'answer', a.answer, 'answer_why', a.answer_why) order by a.id desc)
      from (select * from public.attendance_leave_asks where person_id = v_person and answer is distinct from 'back' order by id desc limit 20) a), '[]'));
end
$$;

create function public.attendance_my_count(p_from date, p_to date, p_leave_kind text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return public._attendance_leave_count_json(public._attendance_mine(), p_from, p_to, p_leave_kind);
end
$$;

create function public.attendance_my_ask(p_from date, p_to date, p_leave_kind text, p_why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid := public._attendance_mine();
  v_to date := coalesce(p_to, p_from);
  v_count jsonb;
begin
  if not (select staff_ask from public.attendance_device) then
    raise exception 'asks_closed' using errcode = 'P0001';
  end if;
  if btrim(coalesce(p_why, '')) = '' then
    raise exception 'reason_needed' using errcode = '22023';
  end if;
  -- Leave for an illness may be asked for afterwards, but not for long ago.
  if p_from < public._attendance_now()::date - 31 then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  v_count := public._attendance_leave_count_json(v_person, p_from, v_to, p_leave_kind);
  if jsonb_array_length(v_count -> 'days') = 0 then
    raise exception 'no_working_day' using errcode = 'P0001';
  end if;
  -- One at a time, so that a button pressed twice asks once.
  perform 1 from public.attendance_people where id = v_person for update;
  if exists (select 1 from public.attendance_leave_asks where person_id = v_person and answer is null and from_day <= v_to and to_day >= p_from)
     or (select count(*) from public.attendance_leave_asks where person_id = v_person and answer is null) >= 5 then
    raise exception 'already_asked' using errcode = 'P0001';
  end if;
  insert into public.attendance_leave_asks (person_id, kind, from_day, to_day, why)
  values (v_person, p_leave_kind, p_from, v_to, left(btrim(p_why), 200));
end
$$;

create function public.attendance_my_ask_back(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid := public._attendance_mine();
begin
  update public.attendance_leave_asks set answer = 'back', answered_at = now() where id = p_id and person_id = v_person and answer is null;
  if not found then
    raise exception 'already_answered' using errcode = 'P0002';
  end if;
end
$$;

create function public.attendance_my_phone(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid := public._attendance_mine();
begin
  if p_token is null or length(p_token) not between 20 and 4096 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  -- The phone was the principal's a while ago.
  delete from public.attendance_phones where token = p_token;
  insert into public.attendance_staff_phones (token, person_id) values (p_token, v_person)
  on conflict (token) do update set person_id = excluded.person_id, saved_at = now();
  delete from public.attendance_staff_phones where token in (
    select token from public.attendance_staff_phones where person_id = v_person order by saved_at desc, token offset 3);
end
$$;

-- --- The principal answers ------------------------------------------------------------------

-- The person comes back, for app-api to wake their phone.
create function public.attendance_answer_leave(p_id bigint, p_allow boolean, p_why text)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_leave_asks;
begin
  perform public._attendance_viewer();
  if p_allow is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  select * into v from public.attendance_leave_asks where id = p_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.answer is not null then
    raise exception 'already_answered' using errcode = 'P0001';
  end if;
  if p_allow then
    perform public.attendance_mark(v.person_id, v.from_day, v.to_day, 'leave', null, null, v.why, v.kind);
  end if;
  update public.attendance_leave_asks
  set answer = case when p_allow then 'allowed' else 'refused' end, answer_why = left(btrim(coalesce(p_why, '')), 200), answered_at = now()
  where id = p_id;
  return array[v.person_id];
end
$$;

create function public.attendance_save_leave_ask(p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  if p_on is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  update public.attendance_device set staff_ask = p_on where id;
end
$$;

-- --- News at once ---------------------------------------------------------------------------

-- The phones of these staff, or (null) the principal's.
create function public.attendance_phones_of(p_people uuid[])
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_people is null then array(select token from public.attendance_phones)
    else array(select token from public.attendance_staff_phones where person_id = any (p_people)) end
$$;

create or replace function public.attendance_push_done(p_ok boolean, p_gone text[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.attendance_phones where token = any (p_gone);
  delete from public.attendance_staff_phones where token = any (p_gone);
  update public.attendance_device set push_ok = p_ok where id and push_ok is distinct from p_ok;
$$;

-- --- Who may call what ----------------------------------------------------------------------

revoke execute on function public._attendance_login(text) from public, anon, authenticated;
revoke execute on function public._attendance_mine() from public, anon, authenticated;
revoke execute on function public._attendance_staff_follow() from public, anon, authenticated;
revoke execute on function public._attendance_person_json(uuid, date) from public, anon, authenticated;
revoke execute on function public._attendance_leave_person_json(uuid, integer) from public, anon, authenticated;
revoke execute on function public._attendance_leave_count_json(uuid, date, date, text) from public, anon, authenticated;
revoke execute on function public._attendance_asks_json() from public, anon, authenticated;
revoke execute on function public.attendance_staff_login_begin(text, text) from public, anon, authenticated;
revoke execute on function public.attendance_staff_login_result(bigint, boolean, uuid) from public, anon, authenticated;
revoke execute on function public.attendance_phones_of(uuid[]) from public, anon, authenticated;
revoke execute on function public.attendance_sign_in_ready(uuid) from public, anon, authenticated;
revoke execute on function public.attendance_sign_in_saved(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.attendance_take_sign_in(uuid) from public, anon, authenticated;
revoke execute on function public.attendance_my_day() from public, anon, authenticated;
revoke execute on function public.attendance_my_month(date) from public, anon, authenticated;
revoke execute on function public.attendance_my_leave(integer) from public, anon, authenticated;
revoke execute on function public.attendance_my_count(date, date, text) from public, anon, authenticated;
revoke execute on function public.attendance_my_ask(date, date, text, text) from public, anon, authenticated;
revoke execute on function public.attendance_my_ask_back(bigint) from public, anon, authenticated;
revoke execute on function public.attendance_my_phone(text) from public, anon, authenticated;
revoke execute on function public.attendance_answer_leave(bigint, boolean, text) from public, anon, authenticated;
revoke execute on function public.attendance_save_leave_ask(boolean) from public, anon, authenticated;
grant execute on function public.attendance_staff_login_begin(text, text) to service_role;
grant execute on function public.attendance_staff_login_result(bigint, boolean, uuid) to service_role;
grant execute on function public.attendance_phones_of(uuid[]) to service_role;
grant execute on function public.attendance_sign_in_ready(uuid) to authenticated;
grant execute on function public.attendance_sign_in_saved(uuid, uuid) to authenticated;
grant execute on function public.attendance_take_sign_in(uuid) to authenticated;
grant execute on function public.attendance_my_day() to authenticated;
grant execute on function public.attendance_my_month(date) to authenticated;
grant execute on function public.attendance_my_leave(integer) to authenticated;
grant execute on function public.attendance_my_count(date, date, text) to authenticated;
grant execute on function public.attendance_my_ask(date, date, text, text) to authenticated;
grant execute on function public.attendance_my_ask_back(bigint) to authenticated;
grant execute on function public.attendance_my_phone(text) to authenticated;
grant execute on function public.attendance_answer_leave(bigint, boolean, text) to authenticated;
grant execute on function public.attendance_save_leave_ask(boolean) to authenticated;
