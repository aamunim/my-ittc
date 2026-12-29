-- Staff attendance from the college's face terminal, for the principal's eyes only.
--
--   * The terminal sends each face it knows to the edge function attendance-in ("HTTP Listening" on
--     the device). Only its number, name and time are kept, never a picture. These records are never
--     changed: a correction is a row of its own beside them.
--   * The principal reads and corrects it in the MY ITTC app, through app-api. The staff of the
--     panel, super admins included, have no way to it here: they only make the principal's sign-in
--     and the device's address (staff_attendance_*).
--   * It has nothing to do with the website or the LMS, nor with the panel's own staff list.
--
-- Everything is by the wall clock in Dhaka.

-- --- Tables ---------------------------------------------------------------------------------

-- Who signs in to see it: one person at a time. The Auth account has a random address, so the
-- app's limits cannot be passed by asking Supabase Auth directly; email is the name they type.
create table public.attendance_viewers (
  user_id uuid primary key,
  full_name text not null check (btrim(full_name) <> '' and length(full_name) <= 100),
  email text not null check (email = lower(btrim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+$' and length(email) <= 200),
  must_change boolean not null default true,
  failed_count integer not null default 0 check (failed_count >= 0),
  locked_until timestamptz,
  password_set_at timestamptz not null default now(),
  last_login_at timestamptz
);
create unique index attendance_viewers_one on public.attendance_viewers ((true));

-- The device, and what the app should tell the principal by itself.
create table public.attendance_device (
  id boolean primary key default true check (id),
  -- sha256 of the secret in the address the device sends to.
  key_hash text,
  key_set_at timestamptz,
  -- Anything heard from it; beats: it also calls when there is nothing to report, so silence
  -- means it is cut off.
  seen_at timestamptz,
  beats boolean not null default false,
  tell_absent_at time,
  tell_cut_off boolean not null default true
);
insert into public.attendance_device (id, tell_absent_at) values (true, '10:15');

-- Office time, from a day on: changing it does not change the days before.
create table public.attendance_hours (
  from_day date primary key,
  starts time not null,
  late_after integer not null check (late_after between 0 and 180),
  ends time not null,
  -- extract(dow): 0 Sunday to 6 Saturday.
  weekly_off integer[] not null check (weekly_off <@ array[0, 1, 2, 3, 4, 5, 6] and cardinality(weekly_off) <= 6),
  check (ends > starts)
);
insert into public.attendance_hours values ('2000-01-01', '09:00', 10, '17:00', array[5]);

create table public.attendance_holidays (
  day date primary key,
  title text not null check (btrim(title) <> '' and length(title) <= 80)
);

create table public.attendance_people (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (btrim(full_name) <> '' and length(full_name) <= 100),
  post text not null default '' check (length(post) <= 60),
  phone text check (phone ~ '^\+?[0-9]{3,15}$'),
  -- "Employee ID" on the device.
  device_no text check (btrim(device_no) <> '' and length(device_no) <= 40),
  -- The first and last day that count.
  from_day date not null,
  to_day date,
  created_at timestamptz not null default now()
);
create unique index attendance_people_device on public.attendance_people (device_no) where to_day is null;

-- As the device sent them.
create table public.attendance_punches (
  id bigint generated always as identity primary key,
  device_no text not null check (length(device_no) between 1 and 40),
  name text check (length(name) <= 100),
  at timestamp not null,
  received_at timestamptz not null default now(),
  unique (device_no, at)
);
create index attendance_punches_at on public.attendance_punches (at);

-- What the principal wrote about a day. The latest row counts; 'device' goes back to the device's.
create table public.attendance_marks (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.attendance_people (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('present', 'leave', 'duty', 'device')),
  came time,
  went time,
  why text not null default '' check (length(why) <= 200),
  -- The last day of the leave or duty this day is part of.
  until date,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  check (went is null or came is null or went > came),
  check (kind = 'present' or (came is null and went is null))
);
create index attendance_marks_day on public.attendance_marks (person_id, day, id desc);

-- No policies: only the functions below reach these.
alter table public.attendance_viewers enable row level security;
revoke all on public.attendance_viewers from anon, authenticated;
alter table public.attendance_device enable row level security;
revoke all on public.attendance_device from anon, authenticated;
alter table public.attendance_hours enable row level security;
revoke all on public.attendance_hours from anon, authenticated;
alter table public.attendance_holidays enable row level security;
revoke all on public.attendance_holidays from anon, authenticated;
alter table public.attendance_people enable row level security;
revoke all on public.attendance_people from anon, authenticated;
alter table public.attendance_punches enable row level security;
revoke all on public.attendance_punches from anon, authenticated;
alter table public.attendance_marks enable row level security;
revoke all on public.attendance_marks from anon, authenticated;

-- Who may see it is on record; what they see is not.
create trigger attendance_viewers_audit
  after insert or delete on public.attendance_viewers
  for each row execute function public.audit_trigger('user_id');

-- --- Reading a day --------------------------------------------------------------------------

create function public._attendance_now()
returns timestamp
language sql
stable
set search_path = ''
as $$ select (now() at time zone 'Asia/Dhaka')::timestamp $$;

-- One row for each person and day they are on the list, to the minute. status:
--   off      a weekly holiday or another one (off_why); time is still shown if they came
--   on_time, late (late_min after the start), duty (outside work), leave, absent
--   waiting  today, not seen yet; absent once the office has ended
--   ahead    a day still to come
-- went: the last time seen, when at least ten minutes after the first (people often look twice).
create type public._attendance_row as (
  person_id uuid, day date, status text, came time, went time, late_min integer,
  corrected boolean, why text, until date, off_why text
);
create function public._attendance_rows(p_from date, p_to date, p_person uuid default null)
returns setof public._attendance_row
language sql
stable
security definer
set search_path = ''
as $$
  with t as (select public._attendance_now() as now),
  days as (
    select d::date as day, h.starts, h.late_after, h.ends,
      coalesce(hol.title, case when extract(dow from d)::integer = any (h.weekly_off) then 'Weekly holiday' end) as off_why
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
    cross join lateral (
      select * from public.attendance_hours x where x.from_day <= d::date order by x.from_day desc limit 1
    ) h
    left join public.attendance_holidays hol on hol.day = d::date
  ),
  seen as (
    select p.id, x.at::date as day, min(x.at) as first, max(x.at) as last
    from public.attendance_people p
    join public.attendance_punches x on x.device_no = p.device_no
    where x.at >= p_from and x.at < p_to + 1 and (p_person is null or p.id = p_person)
    group by p.id, x.at::date
  ),
  joined as (
    select p.id, d.*, m.kind, m.why, m.until,
      coalesce(case when m.kind = 'present' then m.came end, date_trunc('minute', s.first)::time) as came,
      coalesce(case when m.kind = 'present' then m.went end,
        case when s.last >= s.first + interval '10 minutes' then date_trunc('minute', s.last)::time end) as went
    from public.attendance_people p
    join days d on d.day >= p.from_day and (p.to_day is null or d.day <= p.to_day)
    left join seen s on s.id = p.id and s.day = d.day
    left join lateral (
      select * from public.attendance_marks k where k.person_id = p.id and k.day = d.day order by k.id desc limit 1
    ) m on m.kind <> 'device'
    where p_person is null or p.id = p_person
  ),
  told as (
    select b.*, t.now, case
      when b.off_why is not null then 'off'
      when b.kind in ('leave', 'duty') then b.kind
      when b.came > b.starts + make_interval(mins => b.late_after) then 'late'
      when b.came is not null or b.kind = 'present' then 'on_time'
      when b.day > t.now::date then 'ahead'
      when b.day = t.now::date and t.now::time < b.ends then 'waiting'
      else 'absent'
    end as status
    from joined b, t
  )
  select id, day, status, came, case when went > came then went end,
    case when status = 'late' then (extract(epoch from came - starts) / 60)::integer end,
    kind is not null, why, until, off_why
  from told
$$;

create function public._attendance_device_json()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  -- ok: heard from lately; cut_off: it calls regularly and has stopped; quiet: it only calls when
  -- someone comes, so silence says nothing; none: not set up, or never heard from.
  select jsonb_build_object(
    'state', case
      when d.seen_at is null then 'none'
      when d.seen_at > now() - interval '15 minutes' then 'ok'
      when d.beats then 'cut_off'
      else 'quiet'
    end,
    'seen', to_char(d.seen_at at time zone 'Asia/Dhaka', 'YYYY-MM-DD"T"HH24:MI'))
  from public.attendance_device d
$$;

-- --- The principal --------------------------------------------------------------------------

-- Raises unless the signed-in person is the principal, with a password of their own.
create function public._attendance_viewer()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.attendance_viewers;
begin
  select * into v from public.attendance_viewers where user_id = auth.uid();
  if not found then
    raise exception 'not_principal' using errcode = '42501';
  end if;
  if v.must_change then
    raise exception 'password_change_required' using errcode = 'P0001';
  end if;
  return v.user_id;
end
$$;

-- Who is signed in: { name, email, must_change }, or null when not the principal.
create function public.attendance_me()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('name', full_name, 'email', email, 'must_change', must_change)
  from public.attendance_viewers where user_id = auth.uid()
$$;

create function public._attendance_hours_json(p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('starts', to_char(starts, 'HH24:MI'), 'late_after', late_after,
    'ends', to_char(ends, 'HH24:MI'), 'weekly_off', to_jsonb(weekly_off))
  from public.attendance_hours where from_day <= p_day order by from_day desc limit 1
$$;

create function public._attendance_row_json(r public._attendance_row)
returns jsonb
language sql
stable
set search_path = ''
as $$ select jsonb_build_object(
  'day', r.day, 'status', r.status, 'came', to_char(r.came, 'HH24:MI'), 'went', to_char(r.went, 'HH24:MI'),
  'late_min', r.late_min, 'corrected', r.corrected, 'why', r.why, 'until', r.until, 'off_why', r.off_why) $$;

-- Everyone on one day (today when null).
create function public.attendance_day(p_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_day date := coalesce(p_day, v_today);
begin
  perform public._attendance_viewer();
  if v_day > v_today or v_day < '2020-01-01' then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'day', v_day, 'today', v_today, 'device', public._attendance_device_json(),
    'hours', public._attendance_hours_json(v_day),
    'off_why', coalesce((select title from public.attendance_holidays where day = v_day),
      case when extract(dow from v_day)::integer in (
        select jsonb_array_elements_text(public._attendance_hours_json(v_day) -> 'weekly_off')::integer) then 'Weekly holiday' end),
    'tell', (select jsonb_build_object('absent_at', to_char(tell_absent_at, 'HH24:MI'), 'cut_off', tell_cut_off)
      from public.attendance_device),
    'people', coalesce((
      select jsonb_agg(public._attendance_row_json(r) || jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post)
        order by r.came nulls last, p.full_name)
      from public._attendance_rows(v_day, v_day) r join public.attendance_people p on p.id = r.person_id), '[]'));
end
$$;

-- Totals for each person in the month p_month falls in, up to today.
create function public.attendance_month(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_from date := date_trunc('month', p_month)::date;
  v_to date := least((date_trunc('month', p_month) + interval '1 month - 1 day')::date, v_today);
begin
  perform public._attendance_viewer();
  if v_from is null or v_from > v_today or v_from < '2020-01-01' then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  return jsonb_build_object('month', v_from, 'to', v_to, 'today', v_today, 'people', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.name) from (
      select p.id, p.full_name as name, p.post,
        count(*) filter (where r.status <> 'off') as days,
        count(*) filter (where r.status = 'on_time') as on_time,
        count(*) filter (where r.status = 'late') as late,
        count(*) filter (where r.status = 'absent') as absent,
        count(*) filter (where r.status = 'leave') as leave,
        count(*) filter (where r.status = 'duty') as duty,
        coalesce(sum(r.late_min), 0) as late_min
      from public._attendance_rows(v_from, v_to) r join public.attendance_people p on p.id = r.person_id
      group by p.id
    ) x), '[]'));
end
$$;

-- One person's month, day by day (days still to come too: leave may be given ahead).
create function public.attendance_person(p_person uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_from date := date_trunc('month', p_month)::date;
  v_person public.attendance_people;
begin
  perform public._attendance_viewer();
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
      select jsonb_agg(public._attendance_row_json(r) order by r.day)
      from public._attendance_rows(v_from, (v_from + interval '1 month - 1 day')::date, p_person) r), '[]'));
end
$$;

-- A correction, or leave or outside duty for some days. Holidays in between are left alone.
-- kind 'device' takes the principal's word back.
create function public.attendance_mark(p_person uuid, p_from date, p_to date, p_kind text,
  p_came time default null, p_went time default null, p_why text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by uuid := public._attendance_viewer();
  v_today date := public._attendance_now()::date;
  v_to date := coalesce(p_to, p_from);
  v_present boolean := p_kind = 'present';
begin
  if not exists (select 1 from public.attendance_people where id = p_person) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_kind is null or p_kind not in ('present', 'leave', 'duty', 'device') then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if p_from is null or v_to < p_from or v_to > p_from + 180 or p_from < '2020-01-01' or v_to > v_today + 366
     or (v_present and v_to > v_today) then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  if v_present and p_went <= p_came then
    raise exception 'invalid_time' using errcode = '22023';
  end if;
  if p_kind <> 'device' and btrim(coalesce(p_why, '')) = '' then
    raise exception 'reason_needed' using errcode = '22023';
  end if;
  insert into public.attendance_marks (person_id, day, kind, came, went, why, until, created_by)
  select p_person, r.day, p_kind, case when v_present then p_came end, case when v_present then p_went end,
    left(btrim(coalesce(p_why, '')), 200), v_to, v_by
  from public._attendance_rows(p_from, v_to, p_person) r
  where r.status <> 'off';
  if not found then
    raise exception 'no_working_day' using errcode = 'P0001';
  end if;
end
$$;

-- --- The principal's settings ---------------------------------------------------------------

create function public.attendance_settings()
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
    'tell', (select jsonb_build_object('absent_at', to_char(tell_absent_at, 'HH24:MI'), 'cut_off', tell_cut_off)
      from public.attendance_device),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'title', title) order by day)
      from public.attendance_holidays where day >= date_trunc('year', v_today)::date), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'post', post, 'phone', phone,
        'device_no', device_no) order by full_name)
      from public.attendance_people where to_day is null), '[]'),
    -- Numbers the device sent in the last 30 days that are nobody's on the list.
    'unknown', coalesce((select jsonb_agg(jsonb_build_object('device_no', x.device_no, 'name', x.name) order by x.device_no) from (
        select u.device_no, max(u.name) as name from public.attendance_punches u
        where u.at > public._attendance_now() - interval '30 days'
          and not exists (select 1 from public.attendance_people p where p.device_no = u.device_no
            and (p.to_day is null or u.at::date <= p.to_day))
        group by u.device_no order by u.device_no limit 100) x), '[]'));
end
$$;

create function public.attendance_save_hours(p_starts time, p_late_after integer, p_ends time, p_weekly_off integer[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  if p_starts is null or p_ends is null or p_ends <= p_starts then
    raise exception 'invalid_time' using errcode = '22023';
  end if;
  if p_late_after is null or p_late_after not between 0 and 180 or p_weekly_off is null
     or not p_weekly_off <@ array[0, 1, 2, 3, 4, 5, 6] or cardinality(p_weekly_off) > 6 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  insert into public.attendance_hours (from_day, starts, late_after, ends, weekly_off)
  values (public._attendance_now()::date, p_starts, p_late_after, p_ends, p_weekly_off)
  on conflict (from_day) do update set starts = excluded.starts, late_after = excluded.late_after,
    ends = excluded.ends, weekly_off = excluded.weekly_off;
end
$$;

create function public.attendance_save_tell(p_absent_at time, p_cut_off boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  update public.attendance_device set tell_absent_at = p_absent_at, tell_cut_off = coalesce(p_cut_off, false) where id;
end
$$;

-- p_title null takes the holiday away.
create function public.attendance_save_holiday(p_from date, p_to date, p_title text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_to date := coalesce(p_to, p_from);
begin
  perform public._attendance_viewer();
  if p_from is null or v_to < p_from or v_to > p_from + 90 or p_from < '2020-01-01'
     or v_to > public._attendance_now()::date + 800 then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  if p_title is null then
    delete from public.attendance_holidays where day between p_from and v_to;
    return;
  end if;
  if btrim(p_title) = '' or length(btrim(p_title)) > 80 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  insert into public.attendance_holidays (day, title)
  select d::date, btrim(p_title) from generate_series(p_from::timestamp, v_to::timestamp, interval '1 day') d
  on conflict (day) do update set title = excluded.title;
end
$$;

-- Adds someone (p_id null) or changes them. A new person counts from the first day the device
-- saw their number, or from today.
create function public.attendance_save_person(p_id uuid, p_name text, p_post text, p_phone text, p_device_no text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_name text := regexp_replace(btrim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_no text := nullif(btrim(coalesce(p_device_no, '')), '');
  v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'), '');
begin
  perform public._attendance_viewer();
  if v_name = '' or length(v_name) > 100 or length(coalesce(p_post, '')) > 60 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  if v_phone !~ '^\+?[0-9]{3,15}$' then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if length(v_no) > 40 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.attendance_people (full_name, post, phone, device_no, from_day)
    values (v_name, btrim(coalesce(p_post, '')), v_phone, v_no, coalesce((
      select min(u.at)::date from public.attendance_punches u
      where u.device_no = v_no and u.at::date > coalesce(
        (select max(p.to_day) from public.attendance_people p where p.device_no = v_no), '-infinity')), v_today));
  else
    update public.attendance_people
    set full_name = v_name, post = btrim(coalesce(p_post, '')), phone = v_phone, device_no = v_no
    where id = p_id and to_day is null;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  end if;
exception when unique_violation then
  raise exception 'device_no_taken' using errcode = '23505';
end
$$;

-- Off the list from tomorrow; the days until now stay in the reports.
create function public.attendance_remove_person(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  update public.attendance_people set to_day = greatest(public._attendance_now()::date, from_day)
  where id = p_id and to_day is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end
$$;

-- --- Signing in (app-api, with the service key) ---------------------------------------------

-- As app_password_begin does for students: { email, try_id }, email null when there is no
-- such sign-in (locked_for too when it has just been locked). The try is counted before Supabase Auth is asked; the IP's allowance is shared
-- with the students' sign-in.
create function public.attendance_login_begin(p_email text, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ip text := coalesce(p_ip_hash, 'none');
  v public.attendance_viewers;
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
  select * into v from public.attendance_viewers where email = lower(btrim(coalesce(p_email, ''))) for update;
  if found and v.locked_until > now() then
    raise exception 'account_locked' using errcode = 'P0001',
      detail = format('retry_after=%s', ceil(extract(epoch from (v.locked_until - now())))::integer);
  end if;
  if found then
    select u.email into v_email from auth.users u
    where u.id = v.user_id and u.deleted_at is null and (u.banned_until is null or u.banned_until < now());
  end if;
  insert into public.app_password_tries (ip_hash, student_code, ok)
  values (v_ip, '@principal', case when v_email is null then false end)
  returning id into v_try;
  if v_email is null then
    return jsonb_build_object('email', null, 'try_id', v_try);
  end if;
  -- Tries sent side by side cannot slip past the lock.
  if v.failed_count >= 5 then
    update public.attendance_viewers set failed_count = 0, locked_until = now() + interval '15 minutes' where user_id = v.user_id;
    update public.app_password_tries set ok = false where id = v_try;
    return jsonb_build_object('email', null, 'try_id', v_try, 'locked_for', 900);
  end if;
  update public.attendance_viewers set failed_count = failed_count + 1 where user_id = v.user_id;
  return jsonb_build_object('email', v_email, 'try_id', v_try);
end
$$;

-- After Auth answered: { must_change, name, locked_for }. The fifth wrong one in a row locks the
-- sign-in for 15 minutes.
create function public.attendance_login_result(p_try_id bigint, p_ok boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_viewers;
  v_locked integer;
begin
  update public.app_password_tries set ok = coalesce(p_ok, false)
  where id = p_try_id and ok is null and student_code = '@principal';
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v from public.attendance_viewers for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_ok then
    update public.attendance_viewers set failed_count = 0, locked_until = null, last_login_at = now() where user_id = v.user_id;
  elsif v.failed_count >= 5 then
    update public.attendance_viewers set failed_count = 0, locked_until = now() + interval '15 minutes' where user_id = v.user_id;
    v_locked := 900;
  end if;
  return jsonb_build_object('must_change', v.must_change, 'name', v.full_name, 'locked_for', v_locked);
end
$$;

-- The principal chose a password of their own.
create function public.attendance_password_changed(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.attendance_viewers set must_change = false, password_set_at = now() where user_id = p_user_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end
$$;

-- --- The device (attendance-in, with the service key) ----------------------------------------

-- p_beat: it only called to say it is there. p_events: [{ no, name, at }], at as the device's clock shows it. A clock that is ahead, or was
-- reset by a power cut, would put the record on a wrong day, so then the time it arrived is taken.
-- Answers how many were new; raises not_found for an address that is not (or no longer) in use.
create function public.attendance_receive(p_key_hash text, p_events jsonb, p_beat boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamp := date_trunc('second', public._attendance_now());
  v_new integer;
begin
  if not exists (select 1 from public.attendance_device where key_hash = p_key_hash) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.attendance_punches (device_no, name, at)
  select btrim(e ->> 'no'), left(nullif(btrim(e ->> 'name'), ''), 100),
    case when (e ->> 'at')::timestamp between v_now - interval '90 days' and v_now + interval '5 minutes'
      then (e ->> 'at')::timestamp else v_now end
  from jsonb_array_elements(p_events) e
  where length(btrim(e ->> 'no')) between 1 and 40
  on conflict (device_no, at) do nothing;
  get diagnostics v_new = row_count;
  -- It calls every few seconds when idle: once a minute is enough to write down.
  update public.attendance_device
  set seen_at = now(), beats = beats or coalesce(p_beat, false)
  where id and (seen_at is null or seen_at < now() - interval '1 minute' or (not beats and p_beat));
  return v_new;
end
$$;

-- --- The panel (super admin) ----------------------------------------------------------------

-- The sign-in and the device, without any attendance.
create function public.staff_attendance_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  return jsonb_build_object(
    'viewer', (select jsonb_build_object('user_id', user_id, 'name', full_name, 'email', email, 'must_change', must_change,
      'last_login_at', last_login_at) from public.attendance_viewers),
    'device_set', (select key_hash is not null from public.attendance_device),
    'device', public._attendance_device_json());
end
$$;

-- Links the Auth account the panel's server made with the service key. The one before it, if
-- another, stops at once; its id comes back so that the server can delete the account.
create function public.staff_attendance_viewer_saved(p_user_id uuid, p_name text, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old uuid;
begin
  perform public.require_staff_role('super_admin');
  perform public._require_fresh_mfa();
  if not exists (select 1 from auth.users u where u.id = p_user_id and u.email like '%@principal.invalid' and u.deleted_at is null)
     or exists (select 1 from public.staff where user_id = p_user_id) then
    raise exception 'not_a_principal_account' using errcode = '22023';
  end if;
  select user_id into v_old from public.attendance_viewers for update;
  delete from public.attendance_viewers where user_id = v_old;
  insert into public.attendance_viewers (user_id, full_name, email)
  values (p_user_id, btrim(p_name), lower(btrim(p_email)));
  begin
    delete from auth.sessions where user_id in (p_user_id, v_old);
  exception when insufficient_privilege or undefined_table then
    raise warning 'attendance: could not end the sessions';
  end;
  return case when v_old <> p_user_id then v_old end;
end
$$;

-- A new address for the device: the old one stops at once.
create function public.staff_attendance_device_key(p_key_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  perform public._require_fresh_mfa();
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  update public.attendance_device set key_hash = p_key_hash, key_set_at = now(), seen_at = null, beats = false where id;
end
$$;

-- --- Who may call what ----------------------------------------------------------------------

revoke execute on function public._attendance_now() from public, anon, authenticated;
revoke execute on function public._attendance_rows(date, date, uuid) from public, anon, authenticated;
revoke execute on function public._attendance_device_json() from public, anon, authenticated;
revoke execute on function public._attendance_viewer() from public, anon, authenticated;
revoke execute on function public.attendance_me() from public, anon, authenticated;
revoke execute on function public._attendance_hours_json(date) from public, anon, authenticated;
revoke execute on function public._attendance_row_json(public._attendance_row) from public, anon, authenticated;
revoke execute on function public.attendance_day(date) from public, anon, authenticated;
revoke execute on function public.attendance_month(date) from public, anon, authenticated;
revoke execute on function public.attendance_person(uuid, date) from public, anon, authenticated;
revoke execute on function public.attendance_mark(uuid, date, date, text, time, time, text) from public, anon, authenticated;
revoke execute on function public.attendance_settings() from public, anon, authenticated;
revoke execute on function public.attendance_save_hours(time, integer, time, integer[]) from public, anon, authenticated;
revoke execute on function public.attendance_save_tell(time, boolean) from public, anon, authenticated;
revoke execute on function public.attendance_save_holiday(date, date, text) from public, anon, authenticated;
revoke execute on function public.attendance_save_person(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.attendance_remove_person(uuid) from public, anon, authenticated;
revoke execute on function public.attendance_login_begin(text, text) from public, anon, authenticated;
revoke execute on function public.attendance_login_result(bigint, boolean) from public, anon, authenticated;
revoke execute on function public.attendance_password_changed(uuid) from public, anon, authenticated;
revoke execute on function public.attendance_receive(text, jsonb, boolean) from public, anon, authenticated;
revoke execute on function public.staff_attendance_status() from public, anon, authenticated;
revoke execute on function public.staff_attendance_viewer_saved(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.staff_attendance_device_key(text) from public, anon, authenticated;
grant execute on function public.attendance_me() to authenticated;
grant execute on function public.attendance_day(date) to authenticated;
grant execute on function public.attendance_month(date) to authenticated;
grant execute on function public.attendance_person(uuid, date) to authenticated;
grant execute on function public.attendance_mark(uuid, date, date, text, time, time, text) to authenticated;
grant execute on function public.attendance_settings() to authenticated;
grant execute on function public.attendance_save_hours(time, integer, time, integer[]) to authenticated;
grant execute on function public.attendance_save_tell(time, boolean) to authenticated;
grant execute on function public.attendance_save_holiday(date, date, text) to authenticated;
grant execute on function public.attendance_save_person(uuid, text, text, text, text) to authenticated;
grant execute on function public.attendance_remove_person(uuid) to authenticated;
grant execute on function public.attendance_login_begin(text, text) to service_role;
grant execute on function public.attendance_login_result(bigint, boolean) to service_role;
grant execute on function public.attendance_password_changed(uuid) to service_role;
grant execute on function public.attendance_receive(text, jsonb, boolean) to service_role;
grant execute on function public.staff_attendance_status() to authenticated;
grant execute on function public.staff_attendance_viewer_saved(uuid, text, text) to authenticated;
grant execute on function public.staff_attendance_device_key(text) to authenticated;
