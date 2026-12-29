-- Staff attendance: patterns, records worth a look, the day in short, and news at once.
--
--   * attendance_insight, attendance_trend: how a month goes against the one before, late and absent
--     by weekday, and what stands out in someone's times. Facts and numbers; the words are the app's.
--   * The principal's phone is woken by Firebase when there is something to tell. The message says
--     only "ask": no name and no time goes through Google. The app then asks as it does every 15
--     minutes anyway. The clock is the device, which calls every little while (attendance-in).

-- --- Tables ---------------------------------------------------------------------------------

-- The phones the principal is signed in on, by Firebase's address of the app there.
create table public.attendance_phones (
  token text primary key check (length(token) between 20 and 4096),
  user_id uuid not null references public.attendance_viewers (user_id) on delete cascade,
  saved_at timestamptz not null default now()
);
alter table public.attendance_phones enable row level security;
revoke all on public.attendance_phones from anon, authenticated;

alter table public.attendance_device
  -- A little after the office has ended: how many came, who was late, who was not there.
  add column tell_summary boolean not null default true,
  -- What the phones were woken for on push_day, to wake them once for each.
  add column push_day date,
  add column pushed text[] not null default '{}',
  add column push_looked_at timestamptz,
  -- Whether Firebase took the last message; null: never tried.
  add column push_ok boolean;

-- --- Sums -----------------------------------------------------------------------------------

-- The days of p_from to p_to added up, for one person or all. days: due and over (or seen).
-- came: minutes after midnight; inside and outside: minutes a day, of the days that are whole.
create function public._attendance_sum(p_from date, p_to date, p_person uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'days', count(*), 'on_time', count(*) filter (where r.status = 'on_time'), 'late', count(*) filter (where r.status = 'late'),
    'absent', count(*) filter (where r.status = 'absent'),
    'came', round(avg(extract(epoch from r.came) / 60) filter (where r.status in ('on_time', 'late'))),
    'whole', count(*) filter (where r.went is not null and r.inside_min is not null),
    'inside', round(avg(r.inside_min) filter (where r.went is not null)),
    'outside', round(avg(r.outside_min) filter (where r.went is not null)))
  from public._attendance_rows(p_from, least(p_to, public._attendance_now()::date), p_person) r
  where r.status not in ('off', 'ahead', 'waiting')
$$;

-- One person's last six months, up to the one p_month falls in; those before they came are left out.
create function public.attendance_trend(p_person uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_month date := least(date_trunc('month', p_month)::date, date_trunc('month', v_today)::date);
  v_from date;
begin
  perform public._attendance_viewer();
  select from_day into v_from from public.attendance_people where id = p_person;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_month is null or v_month < '2020-01-01' then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  return jsonb_build_object('months', coalesce((
    select jsonb_agg(public._attendance_sum(m::date, (m + interval '1 month - 1 day')::date, p_person) || jsonb_build_object('month', m::date) order by m)
    from generate_series(v_month::timestamp - interval '5 months', v_month::timestamp, interval '1 month') m
    where m + interval '1 month' > v_from), '[]'));
end
$$;

-- The month p_month falls in, against the one before. finds of a person, of both months unless said:
--   often_late     {n, of}        late on n of the of days they came
--   weekday_late   {dow, n, of}   on one weekday
--   weekday_absent {dow, n, of}
--   later          {from, to}     comes later than the month before (minutes after midnight)
--   outside_up     {from, to}     longer outside than the month before (minutes a day)
-- and those about the records, of this month:
--   no_leaving     {n, of}        days without a time of leaving
--   no_button      {n}            n records, none with a button, while others press them
--   wrong_button   {n}            days on which a button was pressed twice in a row: out, out
--   short_day      {n}            came, and was inside for less than an hour
--   odd_hour       {n, day, at}   seen three hours or more outside the office's time; the last one
create function public.attendance_insight(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now timestamp := public._attendance_now();
  v_today date := v_now::date;
  v_from date := date_trunc('month', p_month)::date;
  v_to date := least((date_trunc('month', p_month) + interval '1 month - 1 day')::date, v_today);
  v_before date := (date_trunc('month', p_month) - interval '1 month')::date;
  v_weekdays jsonb;
  v_people jsonb;
begin
  perform public._attendance_viewer();
  if v_from is null or v_from > v_today or v_from < '2020-01-01' then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  with r as materialized (
    select x.*, extract(dow from x.day)::integer as dow, x.day >= v_from as now, x.status in ('on_time', 'late') as here
    from public._attendance_rows(v_before, v_to) x where x.status not in ('off', 'ahead', 'waiting')
  ),
  -- By person and weekday; the row without a weekday is all of them.
  d as (
    select r.person_id, r.dow, count(*) filter (where r.here) as here, count(*) filter (where r.status = 'late') as late,
      count(*) as days, count(*) filter (where r.status = 'absent') as absent
    from r group by grouping sets ((r.person_id, r.dow), (r.person_id))
  ),
  m as (
    select r.person_id,
      count(r.came) filter (where r.here and r.now) as came_n, count(r.came) filter (where r.here and not r.now) as came_n0,
      round(avg(extract(epoch from r.came) / 60) filter (where r.here and r.now)) as came,
      round(avg(extract(epoch from r.came) / 60) filter (where r.here and not r.now)) as came0,
      count(r.outside_min) filter (where r.went is not null and r.now) as out_n, count(r.outside_min) filter (where r.went is not null and not r.now) as out_n0,
      round(avg(r.outside_min) filter (where r.went is not null and r.now)) as outside,
      round(avg(r.outside_min) filter (where r.went is not null and not r.now)) as outside0,
      count(*) filter (where r.now and r.no_out) as no_out, count(*) filter (where r.now and r.here and r.day < v_today) as here_n,
      count(*) filter (where r.now and r.here and r.went is not null and r.inside_min < 60) as short
    from r group by r.person_id
  ),
  t as materialized (
    select x.*, lag(x.kind) over (partition by x.person_id, x.day order by x.at, x.added) as before,
      (select h.starts from public.attendance_hours h where h.from_day <= x.day order by h.from_day desc limit 1) as starts,
      (select h.ends from public.attendance_hours h where h.from_day <= x.day order by h.from_day desc limit 1) as ends
    from public._attendance_times(v_from, v_to) x
    join public.attendance_people p on p.id = x.person_id and x.day >= p.from_day and (p.to_day is null or x.day <= p.to_day)
  ),
  w as (
    select t.person_id,
      count(distinct t.day) filter (where t.made = 'button' and (t.kind = 'out' and t.before = 'out' or t.kind = 'back' and t.before in ('came', 'back'))) as wrong,
      count(distinct t.day) filter (where t.made <> 'principal' and (t.starts - t.at >= interval '3 hours' or t.at - t.ends >= interval '3 hours')) as odd,
      max(t.day + t.at) filter (where t.made <> 'principal' and (t.starts - t.at >= interval '3 hours' or t.at - t.ends >= interval '3 hours')) as odd_at
    from t group by t.person_id
  ),
  b as (
    select p.id as person_id, count(*) as n, count(u.button) as pressed, sum(count(u.button)) over () / sum(count(*)) over () as share
    from public.attendance_people p
    join public.attendance_punches u on u.device_no = p.device_no and u.at >= greatest(v_from, p.from_day) and u.at < v_to + 1 and (p.to_day is null or u.at < p.to_day + 1)
    group by p.id
  ),
  finds as (
    select person_id, 1 as nth, jsonb_build_object('kind', 'often_late', 'n', late, 'of', here) as find from d
    where dow is null and late >= 5 and late * 2 >= here
    union all
    select x.person_id, 2, jsonb_build_object('kind', 'weekday_late', 'dow', x.dow, 'n', x.late, 'of', x.here)
    from (select distinct on (person_id) * from d where dow is not null and late >= 3 and late * 2 >= here order by person_id, late::numeric / here desc, late desc, dow) x
    join d a on a.person_id = x.person_id and a.dow is null and not (a.late >= 5 and a.late * 2 >= a.here)
    union all
    select x.person_id, 3, jsonb_build_object('kind', 'weekday_absent', 'dow', x.dow, 'n', x.absent, 'of', x.days)
    from (select distinct on (person_id) * from d where dow is not null and absent >= 3 and absent * 2 >= days order by person_id, absent::numeric / days desc, absent desc, dow) x
    join d a on a.person_id = x.person_id and a.dow is null and a.absent * 2 < a.days
    union all
    select person_id, 4, jsonb_build_object('kind', 'later', 'from', came0, 'to', came) from m where came_n >= 5 and came_n0 >= 5 and came - came0 >= 15
    union all
    select person_id, 5, jsonb_build_object('kind', 'outside_up', 'from', outside0, 'to', outside) from m
    where out_n >= 5 and out_n0 >= 5 and outside >= 30 and outside >= outside0 * 1.5
    union all
    select person_id, 6, jsonb_build_object('kind', 'no_leaving', 'n', no_out, 'of', here_n) from m where no_out >= 3 and no_out * 10 >= here_n * 3
    union all
    select person_id, 7, jsonb_build_object('kind', 'no_button', 'n', n) from b where n >= 5 and pressed = 0 and share >= 0.3
    union all
    select person_id, 8, jsonb_build_object('kind', 'wrong_button', 'n', wrong) from w where wrong >= 3
    union all
    select person_id, 9, jsonb_build_object('kind', 'short_day', 'n', short) from m where short >= 2
    union all
    select person_id, 10, jsonb_build_object('kind', 'odd_hour', 'n', odd, 'day', odd_at::date, 'at', to_char(odd_at, 'HH24:MI')) from w where odd >= 1
  )
  select
    (select jsonb_agg(jsonb_build_object('dow', x.dow, 'here', x.here, 'late', x.late, 'days', x.days, 'absent', x.absent) order by x.dow)
      from (select dow, sum(here) as here, sum(late) as late, sum(days) as days, sum(absent) as absent from d where dow is not null group by dow) x),
    (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'finds', f.finds) order by p.full_name, p.id)
      from (select person_id, jsonb_agg(find order by nth) as finds from finds group by person_id) f
      join public.attendance_people p on p.id = f.person_id and p.to_day is null)
  into v_weekdays, v_people;
  return jsonb_build_object('month', v_from, 'to', v_to, 'today', v_today,
    'now', public._attendance_sum(v_from, v_to), 'before', public._attendance_sum(v_before, v_from - 1),
    'weekdays', coalesce(v_weekdays, '[]'), 'people', coalesce(v_people, '[]'));
end
$$;

-- --- What is told ---------------------------------------------------------------------------

create or replace function public._attendance_tell_json()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('absent_at', to_char(tell_absent_at, 'HH24:MI'), 'cut_off', tell_cut_off,
    'out_min', tell_out_min, 'early', tell_early, 'no_out', tell_no_out, 'summary', tell_summary, 'push', coalesce(push_ok, false))
  from public.attendance_device
$$;

drop function public.attendance_save_tell(time, boolean, integer, boolean, boolean);
create function public.attendance_save_tell(p_absent_at time, p_cut_off boolean, p_out_min integer default null,
  p_early boolean default null, p_no_out boolean default null, p_summary boolean default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  if p_out_min <> 0 and p_out_min not between 5 and 480 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  update public.attendance_device
  set tell_absent_at = p_absent_at, tell_cut_off = coalesce(p_cut_off, false),
    tell_out_min = case when p_out_min is null then tell_out_min else nullif(p_out_min, 0) end,
    tell_early = coalesce(p_early, tell_early), tell_no_out = coalesce(p_no_out, tell_no_out),
    tell_summary = coalesce(p_summary, tell_summary)
  where id;
end
$$;

-- --- News at once ---------------------------------------------------------------------------

create function public.attendance_save_phone(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by uuid := public._attendance_viewer();
begin
  if p_token is null or length(p_token) not between 20 and 4096 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  insert into public.attendance_phones (token, user_id) values (p_token, v_by)
  on conflict (token) do update set user_id = excluded.user_id, saved_at = now();
  -- The newest few: an address changes when the app is installed again.
  delete from public.attendance_phones where token in (
    select token from public.attendance_phones order by saved_at desc, token offset 5);
end
$$;

-- For app-api's test-push: whether this phone is one of the principal's.
create function public.attendance_test_push(p_token text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_by uuid := public._attendance_viewer();
begin
  if not exists (select 1 from public.attendance_phones where token = p_token and user_id = v_by) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return true;
end
$$;

-- What there is to tell now, by the same rules as the app's (HeadData.kt).
create function public._attendance_news()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with n as (select public._attendance_now() as now),
  h as (select x.* from public.attendance_hours x, n where x.from_day <= n.now::date order by x.from_day desc limit 1),
  r as (select x.* from n, public._attendance_rows(n.now::date, n.now::date) x where x.status <> 'off')
  select coalesce(array_agg(k.key), '{}') from public.attendance_device d, n, h, lateral (
    select 'absent' as key where n.now::time >= d.tell_absent_at and exists (select 1 from r where status in ('waiting', 'absent'))
    union all
    select 'no_out' where d.tell_no_out and n.now::time between h.starts and h.ends and exists (select 1 from r)
    union all
    select 'out ' || r.person_id || ' ' || r.out_since from r
    where r.state = 'out' and n.now::time <= h.ends and n.now::time - r.out_since >= make_interval(mins => d.tell_out_min)
    union all
    select 'early ' || r.person_id || ' ' || r.went from r where d.tell_early and r.state = 'left' and r.early_min is not null
    union all
    select 'summary' where d.tell_summary and n.now::time - h.ends >= interval '10 minutes' and exists (select 1 from r)
  ) k
$$;

-- The phones to wake now, or none. Looked at when someone was seen, and else once a minute.
create function public.attendance_to_push(p_seen boolean)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_device public.attendance_device;
  v_news text[];
begin
  if not exists (select 1 from public.attendance_phones) then
    return '{}';
  end if;
  select * into v_device from public.attendance_device where id for update;
  if not coalesce(p_seen, false) and v_device.push_looked_at > now() - interval '1 minute' then
    return '{}';
  end if;
  v_news := public._attendance_news();
  update public.attendance_device
  set push_looked_at = now(), push_day = v_today,
    pushed = case when push_day = v_today then array(select unnest(pushed) union select unnest(v_news)) else v_news end
  where id;
  if v_news <@ (case when v_device.push_day = v_today then v_device.pushed else '{}' end) then
    return '{}';
  end if;
  return array(select token from public.attendance_phones);
end
$$;

-- p_gone: phones the app is no longer on.
create function public.attendance_push_done(p_ok boolean, p_gone text[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.attendance_phones where token = any (p_gone);
  update public.attendance_device set push_ok = p_ok where id and push_ok is distinct from p_ok;
$$;

-- --- Who may call what ----------------------------------------------------------------------

revoke execute on function public._attendance_sum(date, date, uuid) from public, anon, authenticated;
revoke execute on function public._attendance_news() from public, anon, authenticated;
revoke execute on function public.attendance_trend(uuid, date) from public, anon, authenticated;
revoke execute on function public.attendance_insight(date) from public, anon, authenticated;
revoke execute on function public.attendance_save_tell(time, boolean, integer, boolean, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.attendance_save_phone(text) from public, anon, authenticated;
revoke execute on function public.attendance_test_push(text) from public, anon, authenticated;
revoke execute on function public.attendance_to_push(boolean) from public, anon, authenticated;
revoke execute on function public.attendance_push_done(boolean, text[]) from public, anon, authenticated;
grant execute on function public.attendance_trend(uuid, date) to authenticated;
grant execute on function public.attendance_insight(date) to authenticated;
grant execute on function public.attendance_save_tell(time, boolean, integer, boolean, boolean, boolean) to authenticated;
grant execute on function public.attendance_save_phone(text) to authenticated;
grant execute on function public.attendance_test_push(text) to authenticated;
grant execute on function public.attendance_to_push(boolean) to service_role;
grant execute on function public.attendance_push_done(boolean, text[]) to service_role;
