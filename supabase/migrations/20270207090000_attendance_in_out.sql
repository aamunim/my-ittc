-- Staff attendance: every time in and out of a day, not only the first and the last.
--
--   * The device's buttons (Check In, Check Out, Break Out, Break In) are kept with each record. A
--     look without one is guessed: the other of the one before it. The guess is made when reading,
--     never written down.
--   * The principal can add a time that was missed, or say what a record was. The records of the
--     device are still never changed.
--   * A day now also says how long someone was inside and outside, how often they went out, whether
--     they left early, and whether there is no time of leaving.

-- --- Tables ---------------------------------------------------------------------------------

-- in, out: Check In and Check Out (overtime too); null: no button was pressed.
alter table public.attendance_punches
  add column button text check (button in ('in', 'out', 'break_out', 'break_in'));

alter table public.attendance_device
  -- The same face again within so many minutes counts once.
  add column once_min integer not null default 2 check (once_min between 0 and 30),
  add column guess boolean not null default true,
  -- Someone is out longer than this; null: not told.
  add column tell_out_min integer default 45 check (tell_out_min between 5 and 480),
  add column tell_early boolean not null default true,
  -- The next working morning: who had no time of leaving.
  add column tell_no_out boolean not null default true;

-- Times the principal wrote. One at the minute of a record says what that record was.
create table public.attendance_added (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.attendance_people (id) on delete cascade,
  day date not null,
  at time not null check (extract(second from at) = 0),
  button text not null check (button in ('in', 'out', 'break_out', 'break_in')),
  why text not null check (btrim(why) <> '' and length(why) <= 200),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (person_id, day, at)
);
alter table public.attendance_added enable row level security;
revoke all on public.attendance_added from anon, authenticated;

-- --- Reading a day --------------------------------------------------------------------------

-- Every time of each person and day, in order. kind:
--   came, left    the first time in and the last time out
--   out, back     in between
--   seen          no button, and guessing is off
-- made: button, guess, or principal (added: the row to take back, null when it is part of a
-- correction of the whole day).
create type public._attendance_time as (
  person_id uuid, day date, at time, kind text, button text, made text, why text, added bigint
);
create function public._attendance_times(p_from date, p_to date, p_person uuid default null)
returns setof public._attendance_time
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now timestamp := public._attendance_now();
  v_once integer;
  v_guess boolean;
  r record;
  t public._attendance_time[] := '{}';
  x public._attendance_time;
  n integer := 0;
  v_ends time;
  v_in boolean;
begin
  select once_min, guess into v_once, v_guess from public.attendance_device;
  for r in
    with marked as (
      select distinct on (k.person_id, k.day) k.person_id, k.day, k.kind, k.came, k.went, k.why
      from public.attendance_marks k
      where k.day between p_from and p_to and (p_person is null or k.person_id = p_person)
      order by k.person_id, k.day, k.id desc
    ),
    listed as (
      select * from public.attendance_people p where p_person is null or p.id = p_person
    ),
    every as (
      select p.id as person_id, u.at::date as day, u.at::time as at, u.button, 'device' as made, null::text as why, null::bigint as added
      from listed p
      join public.attendance_punches u on u.device_no = p.device_no and u.at >= p_from and u.at < p_to + 1
      left join marked m on m.person_id = p.id and m.day = u.at::date and m.kind = 'present'
      where (m.came is null or date_trunc('minute', u.at)::time > m.came)
        and (m.went is null or date_trunc('minute', u.at)::time < m.went)
        and not exists (select 1 from public.attendance_added a
          where a.person_id = p.id and a.day = u.at::date and a.at = date_trunc('minute', u.at)::time)
      union all
      select a.person_id, a.day, a.at, a.button, 'principal', a.why, a.id
      from public.attendance_added a join listed p on p.id = a.person_id where a.day between p_from and p_to
      union all
      select m.person_id, m.day, m.came, 'in', 'principal', m.why, null from marked m join listed p on p.id = m.person_id
      where m.kind = 'present' and m.came is not null
      union all
      select m.person_id, m.day, m.went, 'out', 'principal', m.why, null from marked m join listed p on p.id = m.person_id
      where m.kind = 'present' and m.went is not null
    )
    select e.*, lead(e.day) over w is distinct from e.day as last
    from every e
    window w as (partition by e.person_id order by e.day, e.at, e.added)
    order by e.person_id, e.day, e.at, e.added
  loop
    if n > 0 and r.made = 'device' and r.at <= t[n].at + make_interval(mins => v_once) then
      -- Looked twice. A button pressed the second time is what was meant.
      if t[n].made <> 'principal' and r.button is not null then
        t[n].button := r.button;
        t[n].made := 'button';
      end if;
    else
      n := n + 1;
      t[n] := row(r.person_id, r.day, r.at, null, r.button,
        case when r.made = 'principal' then r.made when r.button is null then 'guess' else 'button' end, r.why, r.added);
    end if;
    continue when not r.last;

    -- The day is whole: which were in and which out.
    select h.ends into v_ends from public.attendance_hours h where h.from_day <= r.day order by h.from_day desc limit 1;
    v_in := null;
    for i in 1..n loop
      x := t[i];
      x.at := date_trunc('minute', x.at);
      -- A corrected coming or leaving stands in place of the device's.
      continue when i = 2 and t[1].made = 'principal' and t[1].added is null and t[1].button = 'in'
        and x.made <> 'principal' and coalesce(x.button, 'in') = 'in';
      continue when i > 1 and i = n - 1 and t[n].made = 'principal' and t[n].added is null and t[n].button = 'out'
        and x.button is null and v_in;
      if x.button is null and i > 1 and not v_guess then
        x.kind := case when i = n and x.at >= t[1].at + interval '10 minutes' then 'left' else 'seen' end;
      -- Whoever looks last after the office has ended is leaving, whatever was missed before.
      elsif x.button in ('in', 'break_in') or (x.button is null and v_in is not true and not (i = n and i > 1 and x.at >= v_ends)) then
        x.kind := case when v_in is null then 'came' else 'back' end;
        v_in := true;
      else
        v_in := false;
        -- The last one out is the leaving: by its button, or once the office has ended.
        x.kind := case when i = n and (x.button = 'out' or x.at >= v_ends
          or (x.button is null and (r.day < v_now::date or v_now::time >= v_ends))) then 'left' else 'out' end;
      end if;
      return next x;
    end loop;
    t := '{}';
    n := 0;
  end loop;
end
$$;

-- What a day adds up to. New:
--   marked       the whole day was corrected (kind 'device' takes that back); corrected: that, or a time was added
--   inside_min, outside_min  null when a time in or out is missing; today: until now
--   outs         times out, without the leaving
--   early_min    left before the end, by more than the minutes allowed for being late
--   state        today: in, out (since out_since) or left
--   no_out       a day that is over, without a time of leaving
-- A type of its own, since a function's columns cannot be added to: the two functions that give the
-- old one are made anew.
create type public._attendance_day_row as (
  person_id uuid, day date, status text, came time, went time, late_min integer,
  corrected boolean, why text, until date, off_why text,
  marked boolean, inside_min integer, outside_min integer, outs integer, early_min integer,
  state text, out_since time, no_out boolean
);
drop function public._attendance_rows(date, date, uuid);
drop function public._attendance_row_json(public._attendance_row);

create function public._attendance_rows(p_from date, p_to date, p_person uuid default null)
returns setof public._attendance_day_row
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
  times as (
    select x.*, lag(x.kind) over w as before, lead(x.at) over w as next,
      row_number() over w as nth, row_number() over (partition by x.person_id, x.day order by x.at desc, x.added desc nulls last) as from_end
    from public._attendance_times(p_from, p_to, p_person) x
    where x.kind <> 'seen'
    window w as (partition by x.person_id, x.day order by x.at, x.added)
  ),
  seen as (
    select x.person_id, x.day,
      max(x.at) filter (where x.kind = 'came' and x.nth = 1) as came,
      max(x.at) filter (where x.kind = 'left') as went,
      max(x.kind) filter (where x.from_end = 1) as last_kind,
      max(x.at) filter (where x.from_end = 1) as last_at,
      count(*) filter (where x.kind = 'out' and x.before is distinct from 'out')::integer as outs,
      -- Whole only from a coming to a leaving, or until now.
      bool_or(x.nth = 1 and x.kind = 'came') and (bool_or(x.kind = 'left') or x.day = (select now::date from t)) as whole,
      sum(extract(epoch from coalesce(x.next, greatest(x.at, (select now::time from t))) - x.at) / 60) filter (where x.kind in ('came', 'back')) as inside,
      sum(extract(epoch from coalesce(x.next, greatest(x.at, (select now::time from t))) - x.at) / 60) filter (where x.kind = 'out') as outside,
      bool_or(x.added is not null) as added,
      (array_agg(x.why order by x.added desc nulls last) filter (where x.added is not null))[1] as why
    from times x
    group by x.person_id, x.day
  ),
  joined as (
    select p.id, d.*, m.kind, m.why, m.until, s.came, s.went, s.last_kind, s.last_at, s.outs, s.whole, s.inside, s.outside,
      coalesce(s.added, false) as added, s.why as added_why
    from public.attendance_people p
    join days d on d.day >= p.from_day and (p.to_day is null or d.day <= p.to_day)
    left join seen s on s.person_id = p.id and s.day = d.day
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
      when b.last_kind is not null or b.kind = 'present' then 'on_time'
      when b.day > t.now::date then 'ahead'
      when b.day = t.now::date and t.now::time < b.ends then 'waiting'
      else 'absent'
    end as status
    from joined b, t
  )
  select id, day, status, came, went,
    case when status = 'late' then (extract(epoch from came - starts) / 60)::integer end,
    kind is not null or added, coalesce(why, added_why), until, off_why,
    kind is not null,
    case when whole then coalesce(floor(inside), 0)::integer end,
    case when whole then coalesce(floor(outside), 0)::integer end,
    coalesce(outs, 0),
    case when status in ('on_time', 'late') and went < ends - make_interval(mins => late_after) then (extract(epoch from ends - went) / 60)::integer end,
    case when day = now::date then case last_kind when 'left' then 'left' when 'out' then 'out' when 'came' then 'in' when 'back' then 'in' end end,
    case when day = now::date and last_kind = 'out' then last_at end,
    day < now::date and status in ('on_time', 'late') and last_kind is not null and went is null
  from told
$$;

create function public._attendance_row_json(r public._attendance_day_row)
returns jsonb
language sql
stable
set search_path = ''
as $$ select jsonb_build_object(
  'day', r.day, 'status', r.status, 'came', to_char(r.came, 'HH24:MI'), 'went', to_char(r.went, 'HH24:MI'),
  'late_min', r.late_min, 'corrected', r.corrected, 'why', r.why, 'until', r.until, 'off_why', r.off_why,
  'marked', r.marked, 'inside_min', r.inside_min, 'outside_min', r.outside_min, 'outs', r.outs, 'early_min', r.early_min,
  'state', r.state, 'out_since', to_char(r.out_since, 'HH24:MI'), 'no_out', r.no_out) $$;

create function public._attendance_time_json(t public._attendance_time)
returns jsonb
language sql
stable
set search_path = ''
as $$ select jsonb_build_object('at', to_char(t.at, 'HH24:MI'), 'kind', t.kind, 'button', t.button, 'made', t.made,
  'why', t.why, 'added', t.added) $$;

create function public._attendance_tell_json()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('absent_at', to_char(tell_absent_at, 'HH24:MI'), 'cut_off', tell_cut_off,
    'out_min', tell_out_min, 'early', tell_early, 'no_out', tell_no_out)
  from public.attendance_device
$$;

-- Everyone on one day (today when null). no_out: with today, who had no time of leaving on the
-- last day anyone was here.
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
    'no_out', case when v_last is not null then jsonb_build_object('day', v_last, 'names', coalesce((
      select jsonb_agg(p.full_name order by p.full_name)
      from public._attendance_rows(v_last, v_last) r join public.attendance_people p on p.id = r.person_id where r.no_out), '[]')) end,
    'people', coalesce((
      select jsonb_agg(public._attendance_row_json(r) || jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post)
        order by r.came nulls last, p.full_name)
      from public._attendance_rows(v_day, v_day) r join public.attendance_people p on p.id = r.person_id), '[]'));
end
$$;

-- Totals for each person in the month p_month falls in, up to today. The hours are of the days
-- whose times are whole; today is left out of them until it is over.
create or replace function public.attendance_month(p_month date)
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
        coalesce(sum(r.late_min), 0) as late_min,
        coalesce(sum(r.inside_min) filter (where r.went is not null), 0) as inside_min,
        coalesce(sum(r.outside_min) filter (where r.went is not null), 0) as outside_min,
        coalesce(sum(r.outs), 0) as outs,
        count(r.early_min) as early,
        count(*) filter (where r.no_out) as no_out
      from public._attendance_rows(v_from, v_to) r join public.attendance_people p on p.id = r.person_id
      group by p.id
    ) x), '[]'));
end
$$;

-- Every time in and out of a month, for the Excel file.
create function public.attendance_times(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_from date := date_trunc('month', p_month)::date;
begin
  perform public._attendance_viewer();
  if v_from is null or v_from > v_today or v_from < '2020-01-01' then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  return jsonb_build_object('month', v_from, 'times', coalesce((
    select jsonb_agg(public._attendance_time_json(t) || jsonb_build_object('name', p.full_name, 'day', t.day)
      order by t.day, p.full_name, p.id, t.at, t.added)
    from public._attendance_times(v_from, (v_from + interval '1 month - 1 day')::date) t
    join public.attendance_people p on p.id = t.person_id
    where t.day >= p.from_day and (p.to_day is null or t.day <= p.to_day)), '[]'));
end
$$;

-- One person's month, day by day (days still to come too: leave may be given ahead), with the
-- times of each day.
create or replace function public.attendance_person(p_person uuid, p_month date)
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
      with times as (
        select t.day, jsonb_agg(public._attendance_time_json(t) order by t.at, t.added) as list
        from public._attendance_times(v_from, v_to, p_person) t group by t.day
      )
      select jsonb_agg(public._attendance_row_json(r) || jsonb_build_object('times', coalesce(x.list, '[]')) order by r.day)
      from public._attendance_rows(v_from, v_to, p_person) r left join times x on x.day = r.day), '[]'));
end
$$;

-- --- The principal's words ------------------------------------------------------------------

-- A time that was missed, or what the record at that minute was.
create function public.attendance_add_time(p_person uuid, p_day date, p_at time, p_button text, p_why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by uuid := public._attendance_viewer();
  v_now timestamp := public._attendance_now();
  v_person public.attendance_people;
begin
  select * into v_person from public.attendance_people where id = p_person;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_button is null or p_button not in ('in', 'out', 'break_out', 'break_in') then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if p_day is null or p_day > v_now::date or p_day < v_person.from_day or p_day > v_person.to_day then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  if p_at is null or p_day + p_at > v_now then
    raise exception 'time_ahead' using errcode = '22023';
  end if;
  if btrim(coalesce(p_why, '')) = '' then
    raise exception 'reason_needed' using errcode = '22023';
  end if;
  insert into public.attendance_added (person_id, day, at, button, why, created_by)
  values (p_person, p_day, date_trunc('minute', p_at), p_button, left(btrim(p_why), 200), v_by)
  on conflict (person_id, day, at) do update
  set button = excluded.button, why = excluded.why, created_by = excluded.created_by, created_at = now();
end
$$;

create function public.attendance_remove_time(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  delete from public.attendance_added where id = p_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end
$$;

-- --- The principal's settings ---------------------------------------------------------------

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

create function public.attendance_save_looks(p_once_min integer, p_guess boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  if p_once_min is null or p_once_min not between 0 and 30 or p_guess is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  update public.attendance_device set once_min = p_once_min, guess = p_guess where id;
end
$$;

-- The last three are left as they are when null, for the app that does not know them yet.
-- p_out_min 0: not told.
drop function public.attendance_save_tell(time, boolean);
create function public.attendance_save_tell(p_absent_at time, p_cut_off boolean, p_out_min integer default null,
  p_early boolean default null, p_no_out boolean default null)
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
    tell_early = coalesce(p_early, tell_early), tell_no_out = coalesce(p_no_out, tell_no_out)
  where id;
end
$$;

-- --- The device (attendance-in, with the service key) ----------------------------------------

-- As before, and each event may say which button was pressed.
create or replace function public.attendance_receive(p_key_hash text, p_events jsonb, p_beat boolean)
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
  insert into public.attendance_punches (device_no, name, at, button)
  select btrim(e ->> 'no'), left(nullif(btrim(e ->> 'name'), ''), 100),
    case when (e ->> 'at')::timestamp between v_now - interval '90 days' and v_now + interval '5 minutes'
      then (e ->> 'at')::timestamp else v_now end,
    case when e ->> 'button' in ('in', 'out', 'break_out', 'break_in') then e ->> 'button' end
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

-- --- Who may call what ----------------------------------------------------------------------

revoke execute on function public._attendance_rows(date, date, uuid) from public, anon, authenticated;
revoke execute on function public._attendance_row_json(public._attendance_day_row) from public, anon, authenticated;
revoke execute on function public._attendance_times(date, date, uuid) from public, anon, authenticated;
revoke execute on function public._attendance_time_json(public._attendance_time) from public, anon, authenticated;
revoke execute on function public._attendance_tell_json() from public, anon, authenticated;
revoke execute on function public.attendance_times(date) from public, anon, authenticated;
revoke execute on function public.attendance_add_time(uuid, date, time, text, text) from public, anon, authenticated;
revoke execute on function public.attendance_remove_time(bigint) from public, anon, authenticated;
revoke execute on function public.attendance_save_looks(integer, boolean) from public, anon, authenticated;
revoke execute on function public.attendance_save_tell(time, boolean, integer, boolean, boolean) from public, anon, authenticated;
grant execute on function public.attendance_times(date) to authenticated;
grant execute on function public.attendance_add_time(uuid, date, time, text, text) to authenticated;
grant execute on function public.attendance_remove_time(bigint) to authenticated;
grant execute on function public.attendance_save_looks(integer, boolean) to authenticated;
grant execute on function public.attendance_save_tell(time, boolean, integer, boolean, boolean) to authenticated;
