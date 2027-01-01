-- Staff attendance: anyone may have an office time of their own.
--
--   * Each day of the week its start and end, and the days they do not come. Without it, or once it
--     is taken back, theirs is the office's. The minutes allowed for being late are the same for all.
--   * As with the office's, a change counts from its day on; the days before keep what they had.
--   * The other holidays are everybody's.

create table public.attendance_person_hours (
  person_id uuid not null references public.attendance_people (id) on delete cascade,
  from_day date not null,
  -- Seven each, 0 Sunday first. All null: as the office from this day on.
  starts time[],
  ends time[],
  weekly_off integer[],
  primary key (person_id, from_day),
  check ((starts is null) = (ends is null) and (starts is null) = (weekly_off is null)
    and (starts is null or cardinality(starts) = 7 and cardinality(ends) = 7 and weekly_off <@ array[0, 1, 2, 3, 4, 5, 6]
      and array_position(starts, null) is null and array_position(ends, null) is null))
);
alter table public.attendance_person_hours enable row level security;
revoke all on public.attendance_person_hours from anon, authenticated;

-- As _attendance_hours_on, for one person.
create function public._attendance_hours_of(p_person uuid, p_day date)
returns setof public.attendance_hours
language sql
stable
rows 1
security definer
set search_path = ''
as $$
  select h.from_day, coalesce(o.starts[extract(dow from p_day)::integer + 1], h.starts), h.late_after,
    coalesce(o.ends[extract(dow from p_day)::integer + 1], h.ends), coalesce(o.weekly_off, h.weekly_off),
    coalesce(o.starts, h.day_starts), coalesce(o.ends, h.day_ends)
  from public._attendance_hours_on(p_day) h
  left join lateral (select * from public.attendance_person_hours x where x.person_id = p_person and x.from_day <= p_day order by x.from_day desc limit 1) o on true
$$;

create function public._attendance_has_hours(p_person uuid, p_day date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select x.starts is not null from public.attendance_person_hours x where x.person_id = p_person and x.from_day <= p_day order by x.from_day desc limit 1), false)
$$;

create function public._attendance_hours_json_of(p_person uuid, p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('starts', to_char(h.starts, 'HH24:MI'), 'late_after', h.late_after,
    'ends', to_char(h.ends, 'HH24:MI'), 'weekly_off', to_jsonb(h.weekly_off),
    'days', (select jsonb_agg(jsonb_build_object('starts', to_char(coalesce(h.day_starts[i], h.starts), 'HH24:MI'), 'ends', to_char(coalesce(h.day_ends[i], h.ends), 'HH24:MI')) order by i) from generate_series(1, 7) i))
  from public._attendance_hours_of(p_person, p_day) h
$$;

create function public._attendance_off_of(p_person uuid, p_day date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select title from public.attendance_holidays where day = p_day),
    (select case when extract(dow from p_day)::integer = any (h.weekly_off) then 'Weekly holiday' end from public._attendance_hours_of(p_person, p_day) h))
$$;

-- From the first who starts to the last who ends, the office's own time with them: when a phone has something to ask.
create function public._attendance_reach_json(p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with h as materialized (
    select * from public._attendance_hours_on(p_day)
    union all
    select x.* from public.attendance_people p cross join lateral public._attendance_hours_of(p.id, p_day) x
    where p.to_day is null and public._attendance_has_hours(p.id, p_day)
  ),
  d as (
    select i, bool_or(i <> all (h.weekly_off)) as open,
      -- Of a day nobody works, whatever it is set to.
      coalesce(min(coalesce(h.day_starts[i + 1], h.starts)) filter (where i <> all (h.weekly_off)), min(coalesce(h.day_starts[i + 1], h.starts))) as starts,
      coalesce(max(coalesce(h.day_ends[i + 1], h.ends)) filter (where i <> all (h.weekly_off)), max(coalesce(h.day_ends[i + 1], h.ends))) as ends
    from h, generate_series(0, 6) i group by i
  )
  select jsonb_build_object('starts', (select to_char(starts, 'HH24:MI') from d where i = extract(dow from p_day)::integer),
    'ends', (select to_char(ends, 'HH24:MI') from d where i = extract(dow from p_day)::integer), 'late_after', (select min(late_after) from h),
    'weekly_off', (select coalesce(jsonb_agg(i order by i) filter (where not open), '[]') from d),
    'days', (select jsonb_agg(jsonb_build_object('starts', to_char(starts, 'HH24:MI'), 'ends', to_char(ends, 'HH24:MI')) order by i) from d))
$$;

-- All three null: as the office again.
create function public.attendance_save_own_hours(p_person uuid, p_starts time[], p_ends time[], p_weekly_off integer[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  if not exists (select 1 from public.attendance_people where id = p_person and to_day is null) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_starts is not null or p_ends is not null or p_weekly_off is not null then
    if p_starts is null or p_ends is null or cardinality(p_starts) <> 7 or cardinality(p_ends) <> 7
       or exists (select 1 from unnest(p_starts, p_ends) u(s, e) where u.s is null or u.e is null or u.e <= u.s) then
      raise exception 'invalid_time' using errcode = '22023';
    end if;
    if p_weekly_off is null or not p_weekly_off <@ array[0, 1, 2, 3, 4, 5, 6] or (select count(distinct o) from unnest(p_weekly_off) o) > 6 then
      raise exception 'invalid_request' using errcode = '22023';
    end if;
  end if;
  insert into public.attendance_person_hours (person_id, from_day, starts, ends, weekly_off)
  values (p_person, public._attendance_now()::date, p_starts, p_ends, case when p_starts is not null then array(select distinct o from unnest(p_weekly_off) o order by o) end)
  on conflict (person_id, from_day) do update set starts = excluded.starts, ends = excluded.ends, weekly_off = excluded.weekly_off;
end
$$;

-- From here on, as before but by each person's own time.
create or replace function public._attendance_rows(p_from date, p_to date, p_person uuid default null)
returns setof public._attendance_day_row
language sql
stable
security definer
set search_path = ''
as $$
  with t as (select public._attendance_now() as now),
  days as (
    select d::date as day, h.starts, h.late_after, h.ends,
      h.weekly_off, hol.title
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
    cross join lateral public._attendance_hours_on(d::date) h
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
    select p.id, d.day, coalesce(own.starts[extract(dow from d.day)::integer + 1], d.starts) as starts, d.late_after,
      coalesce(own.ends[extract(dow from d.day)::integer + 1], d.ends) as ends,
      coalesce(d.title, case when extract(dow from d.day)::integer = any (coalesce(own.weekly_off, d.weekly_off)) then 'Weekly holiday' end) as off_why, m.kind, m.why, m.until, s.came, s.went, s.last_kind, s.last_at, s.outs, s.whole, s.inside, s.outside,
      coalesce(s.added, false) as added, s.why as added_why
    from public.attendance_people p
    join days d on d.day >= p.from_day and (p.to_day is null or d.day <= p.to_day)
    left join lateral (
      select * from public.attendance_person_hours o where o.person_id = p.id and o.from_day <= d.day order by o.from_day desc limit 1
    ) own on true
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

create or replace function public._attendance_times(p_from date, p_to date, p_person uuid default null)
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
        and not exists (select 1 from public.attendance_outs o where o.person_id = p.id and o.day = u.at::date and o.denied = 'yes'
          and date_trunc('minute', u.at)::time between o.out_at and o.out_at + make_interval(mins => v_once))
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
    select h.ends into v_ends from public._attendance_hours_of(r.person_id, r.day) h;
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

create or replace function public._attendance_outings(p_from date, p_to date, p_person uuid default null)
returns table(person_id uuid, day date, out_at time, back_at time, gone boolean, min integer, id bigint, reason text, note text, until time, not_back boolean, more integer, late_min integer, late_reason text, late_note text, denied text, denied_why text)
language sql
stable
security definer
set search_path = ''
as $$
  with t as (select public._attendance_now() as now, (select out_grace_min from public.attendance_device) as grace),
  looks as (
    select x.*, lag(x.kind) over w as before, row_number() over w as nth
    from public._attendance_times(p_from, p_to, p_person) x
    where x.kind <> 'seen'
    window w as (partition by x.person_id, x.day order by x.at, x.added)
  ),
  went as (
    select l.person_id, l.day, l.at, h.ends,
      (select min(b.at) from looks b where b.person_id = l.person_id and b.day = l.day and b.nth > l.nth and b.kind = 'back') as back,
      (select k.kind from looks k where k.person_id = l.person_id and k.day = l.day order by k.nth desc limit 1) = 'left' as gone
    from looks l
    join public._attendance_rows(p_from, p_to, p_person) r on r.person_id = l.person_id and r.day = l.day and r.status in ('on_time', 'late')
    cross join lateral public._attendance_hours_of(l.person_id, l.day) h
    where l.kind in ('out', 'left') and l.before in ('came', 'back') and l.at < h.ends - make_interval(mins => h.late_after)
  ),
  over as (
    select w.*, t.grace, greatest(w.at, least(coalesce(w.back, case when w.day = t.now::date then date_trunc('minute', t.now)::time else w.ends end), w.ends)) as till
    from went w, t
  )
  select w.person_id, w.day, w.at, w.back, w.back is null and w.gone, (extract(epoch from w.till - w.at) / 60)::integer,
    o.id, o.reason, coalesce(o.note, ''), o.until, coalesce(o.not_back, false), coalesce(o.more, 0),
    case when w.till - o.until > make_interval(mins => w.grace) then (extract(epoch from w.till - o.until) / 60)::integer end,
    o.late_reason, coalesce(o.late_note, ''), o.denied, coalesce(o.denied_why, '')
  from over w
  left join lateral (
    -- A time added since may have moved it.
    select * from public.attendance_outs a
    where a.person_id = w.person_id and a.day = w.day and (a.out_at = w.at or (a.out_at > w.at and (w.back is null or a.out_at < w.back)))
    order by a.out_at desc limit 1
  ) o on true
$$;

create or replace function public.attendance_insight(p_month date)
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
    select x.*, extract(epoch from x.came - h.starts) / 60 as after, extract(dow from x.day)::integer as dow, x.day >= v_from as now, x.status in ('on_time', 'late') as here
    from public._attendance_rows(v_before, v_to) x cross join lateral public._attendance_hours_of(x.person_id, x.day) h where x.status not in ('off', 'ahead', 'waiting')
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
      round(avg(r.after) filter (where r.here and r.now)) - round(avg(r.after) filter (where r.here and not r.now)) as later,
      count(r.outside_min) filter (where r.went is not null and r.now) as out_n, count(r.outside_min) filter (where r.went is not null and not r.now) as out_n0,
      round(avg(r.outside_min) filter (where r.went is not null and r.now)) as outside,
      round(avg(r.outside_min) filter (where r.went is not null and not r.now)) as outside0,
      count(*) filter (where r.now and r.no_out) as no_out, count(*) filter (where r.now and r.here and r.day < v_today) as here_n,
      count(*) filter (where r.now and r.here and r.went is not null and r.inside_min < 60) as short
    from r group by r.person_id
  ),
  t as materialized (
    select x.*, lag(x.kind) over (partition by x.person_id, x.day order by x.at, x.added) as before,
      (select h.starts from public._attendance_hours_of(x.person_id, x.day) h) as starts,
      (select h.ends from public._attendance_hours_of(x.person_id, x.day) h) as ends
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
    select person_id, 4, jsonb_build_object('kind', 'later', 'from', came0, 'to', came) from m where came_n >= 5 and came_n0 >= 5 and came > came0 and later >= 15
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

create or replace function public._attendance_news()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with n as (select public._attendance_now() as now),
  h as (select x.* from n, public._attendance_hours_on(n.now::date) x),
  -- From [missed] on they are missed: theirs may begin after the hour set for it.
  r as (select x.*, o.ends, case when d.tell_absent_at < o.starts then o.starts + make_interval(mins => o.late_after) else d.tell_absent_at end as missed
    from n, public.attendance_device d, public._attendance_rows(n.now::date, n.now::date) x cross join lateral public._attendance_hours_of(x.person_id, x.day) o where x.status <> 'off' and x.person_id is distinct from public._attendance_self()),
  o as (select x.* from n, public._attendance_outing_json(n.now::date) x where x.open and x.person_id is distinct from public._attendance_self())
  select coalesce(array_agg(k.key), '{}') from public.attendance_device d, n, h, lateral (
    -- Once more for those whose day begins later.
    select distinct 'absent' || case when r.missed > case when d.tell_absent_at < h.starts then h.starts + make_interval(mins => h.late_after) else d.tell_absent_at end then ' ' || to_char(r.missed, 'HH24:MI') else '' end as key
    from r where n.now::time >= r.missed and r.status in ('waiting', 'absent')
    union all
    select 'no_out' where d.tell_no_out and n.now::time between h.starts and h.ends and exists (select 1 from r)
    union all
    select 'out ' || r.person_id || ' ' || r.out_since from r
    where r.state = 'out' and n.now::time <= r.ends and n.now::time - r.out_since >= make_interval(mins => d.tell_out_min)
      and not exists (select 1 from o where o.person_id = r.person_id and (o.planned or o.info -> 'not_back' = 'true'))
    union all
    select 'late_back ' || o.person_id || ' ' || o.out_at from o where d.tell_late_back and o.planned and o.late_min is not null
    union all
    select 'early ' || r.person_id || ' ' || r.went from r where d.tell_early and r.state = 'left' and r.early_min is not null
      and not exists (select 1 from o where o.person_id = r.person_id and o.planned)
    union all
    select 'summary' where d.tell_summary and n.now::time - (select max(ends) from r) >= interval '10 minutes'
  ) k
$$;

create or replace function public._attendance_row_json(r public._attendance_day_row)
returns jsonb
language sql
stable
set search_path = ''
as $$ select jsonb_build_object(
  'day', r.day, 'status', r.status, 'came', to_char(r.came, 'HH24:MI'), 'went', to_char(r.went, 'HH24:MI'),
  'late_min', r.late_min, 'corrected', r.corrected, 'why', r.why, 'until', r.until, 'off_why', r.off_why,
  'marked', r.marked, 'by_self', r.marked and (
    select k.by_self from public.attendance_marks k where k.person_id = r.person_id and k.day = r.day order by k.id desc limit 1), 'inside_min', r.inside_min, 'outside_min', r.outside_min, 'outs', r.outs, 'early_min', r.early_min,
  'state', r.state, 'out_since', to_char(r.out_since, 'HH24:MI'), 'no_out', r.no_out,
  'leave_kind', case when r.status = 'leave' then (
    select coalesce(k.leave_kind, 'casual') from public.attendance_marks k where k.person_id = r.person_id and k.day = r.day order by k.id desc limit 1) end)
  -- Their own time that day.
  || coalesce((select jsonb_build_object('starts', to_char(h.starts, 'HH24:MI'), 'ends', to_char(h.ends, 'HH24:MI')) from public._attendance_hours_of(r.person_id, r.day) h), '{}') $$;

-- Leave is counted by the days each of them works.
create or replace function public._attendance_leave_days(p_person uuid, p_from date, p_to date)
returns table (day date, kind text, why text, said timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.day, coalesce(m.leave_kind, 'casual'), m.why, m.created_at
  from (
    select distinct on (k.day) k.* from public.attendance_marks k
    where k.person_id = p_person and k.day between p_from and p_to order by k.day, k.id desc
  ) m
  join public.attendance_people p on p.id = m.person_id
  where m.kind = 'leave' and m.day >= p.from_day and (p.to_day is null or m.day <= p.to_day)
    and public._attendance_off_of(m.person_id, m.day) is null
$$;

create or replace function public._attendance_leave_count_json(p_person uuid, p_from date, p_to date, p_leave_kind text)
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
      select g::date as day, public._attendance_off_of(p_person, g::date) as why from generate_series(p_from::timestamp, v_to::timestamp, interval '1 day') g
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

create or replace function public._attendance_asks_json()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'person', p.id, 'name', p.full_name, 'post', p.post, 'kind', a.kind,
    'from', a.from_day, 'to', a.to_day, 'why', a.why,
    'days', (select count(*) from generate_series(a.from_day::timestamp, a.to_day::timestamp, interval '1 day') g
      where public._attendance_off_of(p.id, g::date) is null),
    -- What is left of that leave this year, null when none is set; and who else is away on one of the days.
    'left', (select (l ->> 'due')::integer - (l ->> 'taken')::integer from (select public._attendance_leave_json(p.id, extract(year from a.from_day)::integer) -> a.kind as l) x),
    'others', coalesce((select jsonb_agg(o.full_name order by o.full_name) from public.attendance_people o where o.id <> p.id and o.to_day is null and exists (
      select 1 from (select distinct on (k.day) k.day, k.kind from public.attendance_marks k
        where k.person_id = o.id and k.day between a.from_day and a.to_day order by k.day, k.id desc) m where m.kind in ('leave', 'duty'))), '[]')) order by a.id), '[]')
  from public.attendance_leave_asks a join public.attendance_people p on p.id = a.person_id
  where a.answer is null and p.to_day is null
$$;

create or replace function public._attendance_self_json(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with marked as (
    select distinct on (k.person_id, k.day) k.* from public.attendance_marks k where k.day between p_from and p_to order by k.person_id, k.day, k.id desc
  ),
  x as (
    -- The days given at once are one.
    select m.person_id, min(m.day) as day, max(m.day) as till, null::time as at, m.kind as what, m.leave_kind, null::text as button, m.why
    from marked m where m.by_self and m.kind <> 'device' and public._attendance_off_of(m.person_id, m.day) is null group by m.person_id, m.created_at, m.kind, m.leave_kind, m.why
    union all
    select a.person_id, a.day, a.day, a.at, 'time', null, a.button, a.why from public.attendance_added a where a.by_self and a.day between p_from and p_to
    union all
    select o.person_id, o.day, o.day, o.out_at, 'not_out', null, null, o.denied_why from public.attendance_outs o where o.by_self and o.denied = 'yes' and o.day between p_from and p_to
  )
  select coalesce(jsonb_agg(jsonb_build_object('name', p.full_name, 'from', x.day, 'to', x.till, 'what', x.what, 'leave_kind', x.leave_kind,
    'at', to_char(x.at, 'HH24:MI'), 'button', x.button, 'why', x.why) order by x.day, x.at nulls first, p.full_name), '[]')
  from x join public.attendance_people p on p.id = x.person_id
  where x.day >= p.from_day and (p.to_day is null or x.day <= p.to_day)
$$;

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
    'day', v_day, 'today', v_today, 'me', public._attendance_self(), 'now', to_char(public._attendance_now(), 'HH24:MI'), 'device', public._attendance_device_json(),
    'hours', public._attendance_hours_json(v_day),
    'reach', public._attendance_reach_json(v_day),
    -- A holiday of the week only when nobody works on it.
    'off_why', coalesce((select title from public.attendance_holidays where day = v_day), (
      select case when count(*) filter (where r.status <> 'off') = 0 and (count(*) > 0 or public._attendance_off(v_day) is not null) then 'Weekly holiday' end
      from public._attendance_rows(v_day, v_day) r)),
    'tell', public._attendance_tell_json(),
    'outings', coalesce((select jsonb_agg(o.info order by o.out_at) from public._attendance_outing_json(v_day) o), '[]'),
    'out_rules', public._attendance_out_rules(),
    'asks', public._attendance_asks_json(),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', p.full_name, 'title', t.title, 'backs', t.backs) order by t.sent_at), '[]')
      from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id where t.state = 'sent' and p.to_day is null),
    -- More time asked for.
    'times', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', p.full_name, 'title', t.title, 'due', t.due, 'more', public._attendance_more_json(t)) order by t.more_at), '[]')
      from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id where t.more = 'asked' and t.state in ('open', 'back') and p.to_day is null),
    'no_out', case when v_last is not null then jsonb_build_object('day', v_last, 'names', coalesce((
      select jsonb_agg(p.full_name order by p.full_name)
      from public._attendance_rows(v_last, v_last) r join public.attendance_people p on p.id = r.person_id where r.no_out and p.id is distinct from public._attendance_self()), '[]')) end,
    'people', coalesce((
      select jsonb_agg(public._attendance_row_json(r) || jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post, 'phone', p.phone,
          -- Of those nobody has seen today: when they come as a rule, in minutes after midnight, by at least five days of the last thirty.
          'usual', case when v_day = v_today and r.status in ('waiting', 'absent') then (
            select case when count(b.came) >= 5 then round(avg(extract(epoch from b.came) / 60))::integer end
            from public._attendance_rows(v_today - 30, v_today - 1, p.id) b where b.status in ('on_time', 'late')) end)
        order by r.came nulls last, p.full_name)
      from public._attendance_rows(v_day, v_day) r join public.attendance_people p on p.id = r.person_id), '[]'));
end
$$;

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
    'today', v_today, 'me', public._attendance_self(), 'device', public._attendance_device_json(), 'hours', public._attendance_hours_json(v_today), 'reach', public._attendance_reach_json(v_today),
    'tell', public._attendance_tell_json(),
    'out_rules', public._attendance_out_rules(),
    'looks', (select jsonb_build_object('once_min', once_min, 'guess', guess) from public.attendance_device),
    -- Of today's records: how many came with a button.
    'pressed', (select jsonb_build_object('all', count(*), 'button', count(button)) from public.attendance_punches where at >= v_today),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'title', title) order by day)
      from public.attendance_holidays where day >= date_trunc('year', v_today)::date), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'post', post, 'phone', phone,
        'device_no', device_no, 'web', web_email,
        -- Null: as the office.
        'hours', case when public._attendance_has_hours(p.id, v_today) then public._attendance_hours_json_of(p.id, v_today) end,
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

create or replace function public.attendance_my_day()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_person uuid := public._attendance_mine();
  v_now timestamp := public._attendance_now();
  v_today date := v_now::date;
begin
  perform public._attendance_tasks_next();
  return jsonb_build_object(
    'today', v_today, 'now', to_char(v_now, 'HH24:MI'),
    'person', (select jsonb_build_object('id', id, 'name', full_name, 'post', post, 'web', web_email) from public.attendance_people where id = v_person),
    'hours', public._attendance_hours_json_of(v_person, v_today),
    'off_why', public._attendance_off_of(v_person, v_today),
    -- With every time in and out.
    'day', (select public._attendance_row_json(r) || jsonb_build_object('times', coalesce((
        select jsonb_agg(public._attendance_time_json(t) order by t.at, t.added) from public._attendance_times(v_today, v_today, v_person) t), '[]')) from public._attendance_rows(v_today, v_today, v_person) r),
    'outings', coalesce((select jsonb_agg(o.info order by o.out_at) from public._attendance_outing_json(v_today, v_person) o), '[]'),
    'out_rules', public._attendance_out_rules(),
    'leave', public._attendance_leave_json(v_person, extract(year from v_today)::integer),
    -- What is still to be done, and what was approved lately, for the news.
    'tasks', coalesce((
      select jsonb_agg(public._attendance_task_json(t) order by t.due, t.id) from public.attendance_tasks t
      where t.person_id = v_person and (t.state <> 'done' or t.answered_at > v_now - interval '3 days')), '[]'),
    'answers', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'from', a.from_day, 'to', a.to_day, 'answer', a.answer, 'answer_why', a.answer_why) order by a.id desc)
      from public.attendance_leave_asks a
      where a.person_id = v_person and a.answer in ('allowed', 'refused') and a.answered_at > now() - interval '7 days'), '[]'));
end
$$;

create or replace function public.attendance_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_id uuid;
begin
  if exists (select 1 from public.attendance_viewers where user_id = auth.uid()) then
    perform public._attendance_viewer();
    return (select jsonb_build_object('today', v_today, 'kind', 'principal', 'name', v.full_name, 'login', v.email,
        'hours', public._attendance_hours_json(v_today), 'last_login_at', v.last_login_at, 'password_set_at', v.password_set_at,
        'people', (select count(*) from public.attendance_people where to_day is null))
      from public.attendance_viewers v where v.user_id = auth.uid());
  end if;
  v_id := public._attendance_mine();
  return (select jsonb_build_object('today', v_today, 'kind', 'staff', 'id', p.id, 'name', p.full_name, 'post', p.post,
      'login', s.login, 'phone', p.phone, 'device_no', p.device_no, 'from_day', p.from_day,
      'hours', public._attendance_hours_json_of(p.id, v_today), 'last_login_at', s.last_login_at, 'password_set_at', s.password_set_at,
      'month', (select jsonb_build_object('on_time', count(*) filter (where r.status = 'on_time'), 'late', count(*) filter (where r.status = 'late'),
          'absent', count(*) filter (where r.status = 'absent'), 'leave', count(*) filter (where r.status = 'leave'), 'duty', count(*) filter (where r.status = 'duty'))
        from public._attendance_rows(date_trunc('month', v_today)::date, v_today, p.id) r))
    from public.attendance_people p join public.attendance_staff s on s.person_id = p.id where p.id = v_id);
end
$$;

create or replace function public.attendance_facts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamp := public._attendance_now();
  v_today date := v_now::date;
  v_month date := date_trunc('month', v_today)::date;
  v_before date := (date_trunc('month', v_today) - interval '1 month')::date;
begin
  perform public._attendance_viewer();
  perform public._attendance_voice_count();
  perform public._attendance_tasks_next();
  return (
    with rows as materialized (select r.* from public._attendance_rows(least(v_before, v_today - 13), v_today) r),
    sums as (
      select r.person_id, date_trunc('month', r.day)::date as month, jsonb_build_object(
        'days', count(*) filter (where r.status not in ('off', 'waiting')), 'on_time', count(*) filter (where r.status = 'on_time'), 'late', count(*) filter (where r.status = 'late'),
        'absent', count(*) filter (where r.status = 'absent'), 'leave', count(*) filter (where r.status = 'leave'), 'duty', count(*) filter (where r.status = 'duty'),
        'late_min', coalesce(sum(r.late_min), 0), 'inside_min', coalesce(sum(r.inside_min), 0), 'outs', coalesce(sum(r.outs), 0)) as j
      from rows r group by 1, 2)
    select jsonb_build_object(
      'now', to_char(v_now, 'YYYY-MM-DD"T"HH24:MI'), 'hours', public._attendance_hours_json(v_today), 'off_why', public._attendance_off(v_today),
      'month', v_month, 'before', v_before, 'ahead', public._attendance_ahead(14),
      'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post,
        'hours', case when public._attendance_has_hours(p.id, v_today) then public._attendance_hours_json_of(p.id, v_today) end,
        'today', (select jsonb_build_object('status', r.status, 'came', to_char(r.came, 'HH24:MI'), 'went', to_char(r.went, 'HH24:MI'), 'late_min', r.late_min,
          'out_since', to_char(r.out_since, 'HH24:MI')) from rows r where r.person_id = p.id and r.day = v_today),
        'month', (select s.j from sums s where s.person_id = p.id and s.month = v_month),
        'before', (select s.j from sums s where s.person_id = p.id and s.month = v_before),
        'days', coalesce((select jsonb_object_agg(r.day, r.status) from rows r where r.person_id = p.id and r.day between v_today - 13 and v_today - 1), '{}'),
        'casual_left', (select (l ->> 'due')::integer - (l ->> 'taken')::integer from (select public._attendance_leave_json(p.id, extract(year from v_today)::integer) -> 'casual' as l) x),
        'tasks', coalesce((select jsonb_agg(jsonb_build_object('title', t.title, 'due', t.due, 'state', t.state, 'sent', t.first_sent_at::date) order by t.due desc, t.id desc)
          from (select * from public.attendance_tasks k where k.person_id = p.id and (k.state <> 'done' or k.due >= v_month) order by k.due desc, k.id desc limit 12) t), '[]')
        ) order by p.full_name, p.id) from public.attendance_people p where p.to_day is null), '[]')));
end
$$;

revoke execute on function public._attendance_hours_of(uuid, date) from public, anon, authenticated;
revoke execute on function public._attendance_has_hours(uuid, date) from public, anon, authenticated;
revoke execute on function public._attendance_hours_json_of(uuid, date) from public, anon, authenticated;
revoke execute on function public._attendance_off_of(uuid, date) from public, anon, authenticated;
revoke execute on function public._attendance_reach_json(date) from public, anon, authenticated;
revoke execute on function public.attendance_save_own_hours(uuid, time[], time[], integer[]) from public, anon, authenticated;
grant execute on function public.attendance_save_own_hours(uuid, time[], time[], integer[]) to authenticated;
