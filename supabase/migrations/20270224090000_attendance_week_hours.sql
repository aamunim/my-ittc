-- Staff attendance: every day of the week may have its own office time.

-- Seven each, 0 Sunday first; without them every day is as [starts] and [ends].
alter table public.attendance_hours
  add column day_starts time[],
  add column day_ends time[],
  add constraint attendance_hours_days_check check (
    (day_starts is null) = (day_ends is null)
    and (day_starts is null or cardinality(day_starts) = 7 and cardinality(day_ends) = 7
      and array_position(day_starts, null) is null and array_position(day_ends, null) is null));

-- The rules of one day, its own times in [starts] and [ends].
create function public._attendance_hours_on(p_day date)
returns setof public.attendance_hours
language sql
stable
rows 1
security definer
set search_path = ''
as $$
  select from_day, coalesce(day_starts[extract(dow from p_day)::integer + 1], starts), late_after,
    coalesce(day_ends[extract(dow from p_day)::integer + 1], ends), weekly_off, day_starts, day_ends
  from public.attendance_hours where from_day <= p_day order by from_day desc limit 1
$$;

create or replace function public._attendance_hours_json(p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('starts', to_char(h.starts, 'HH24:MI'), 'late_after', h.late_after,
    'ends', to_char(h.ends, 'HH24:MI'), 'weekly_off', to_jsonb(h.weekly_off),
    'days', (select jsonb_agg(jsonb_build_object('starts', to_char(coalesce(h.day_starts[i], h.starts), 'HH24:MI'), 'ends', to_char(coalesce(h.day_ends[i], h.ends), 'HH24:MI')) order by i) from generate_series(1, 7) i))
  from public._attendance_hours_on(p_day) h
$$;

create function public.attendance_save_week(p_starts time[], p_ends time[], p_late_after integer, p_weekly_off integer[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  if p_starts is null or p_ends is null or cardinality(p_starts) <> 7 or cardinality(p_ends) <> 7
     or exists (select 1 from unnest(p_starts, p_ends) u(s, e) where u.s is null or u.e is null or u.e <= u.s) then
    raise exception 'invalid_time' using errcode = '22023';
  end if;
  if p_late_after is null or p_late_after not between 0 and 180 or p_weekly_off is null
     or not p_weekly_off <@ array[0, 1, 2, 3, 4, 5, 6] or (select count(distinct o) from unnest(p_weekly_off) o) > 6 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  insert into public.attendance_hours (from_day, starts, late_after, ends, weekly_off, day_starts, day_ends)
  values (public._attendance_now()::date, p_starts[1], p_late_after, p_ends[1], array(select distinct o from unnest(p_weekly_off) o order by o), p_starts, p_ends)
  on conflict (from_day) do update set starts = excluded.starts, late_after = excluded.late_after,
    ends = excluded.ends, weekly_off = excluded.weekly_off, day_starts = excluded.day_starts, day_ends = excluded.day_ends;
end
$$;

-- An app from before shows one time for all days, that of today: sent back as it was, each day keeps its own.
create or replace function public.attendance_save_hours(p_starts time, p_late_after integer, p_ends time, p_weekly_off integer[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_hours;
begin
  perform public._attendance_viewer();
  if p_starts is null or p_ends is null or p_ends <= p_starts then
    raise exception 'invalid_time' using errcode = '22023';
  end if;
  if p_late_after is null or p_late_after not between 0 and 180 or p_weekly_off is null
     or not p_weekly_off <@ array[0, 1, 2, 3, 4, 5, 6] or cardinality(p_weekly_off) > 6 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  select * into v from public._attendance_hours_on(public._attendance_now()::date);
  if (p_starts, p_ends) is distinct from (v.starts, v.ends) then
    v.day_starts := null;
    v.day_ends := null;
  end if;
  insert into public.attendance_hours (from_day, starts, late_after, ends, weekly_off, day_starts, day_ends)
  values (public._attendance_now()::date, p_starts, p_late_after, p_ends, p_weekly_off, v.day_starts, v.day_ends)
  on conflict (from_day) do update set starts = excluded.starts, late_after = excluded.late_after,
    ends = excluded.ends, weekly_off = excluded.weekly_off, day_starts = excluded.day_starts, day_ends = excluded.day_ends;
end
$$;

-- From here on, as before but by the time of each day.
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
      coalesce(hol.title, case when extract(dow from d)::integer = any (h.weekly_off) then 'Weekly holiday' end) as off_why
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
    select h.ends into v_ends from public._attendance_hours_on(r.day) h;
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
    cross join lateral public._attendance_hours_on(l.day) h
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

-- Who is not here is told of only once the office has begun: a day may start after the hour set for it.
create or replace function public._attendance_news()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with n as (select public._attendance_now() as now),
  h as (select x.* from n, public._attendance_hours_on(n.now::date) x),
  r as (select x.* from n, public._attendance_rows(n.now::date, n.now::date) x where x.status <> 'off'),
  o as (select x.* from n, public._attendance_outing_json(n.now::date) x where x.open)
  select coalesce(array_agg(k.key), '{}') from public.attendance_device d, n, h, lateral (
    select 'absent' as key where n.now::time >= d.tell_absent_at
      and (d.tell_absent_at >= h.starts or n.now::time - h.starts >= make_interval(mins => h.late_after)) and exists (select 1 from r where status in ('waiting', 'absent'))
    union all
    select 'no_out' where d.tell_no_out and n.now::time between h.starts and h.ends and exists (select 1 from r)
    union all
    select 'out ' || r.person_id || ' ' || r.out_since from r
    where r.state = 'out' and n.now::time <= h.ends and n.now::time - r.out_since >= make_interval(mins => d.tell_out_min)
      and not exists (select 1 from o where o.person_id = r.person_id and (o.planned or o.info -> 'not_back' = 'true'))
    union all
    select 'late_back ' || o.person_id || ' ' || o.out_at from o where d.tell_late_back and o.planned and o.late_min is not null
    union all
    select 'early ' || r.person_id || ' ' || r.went from r where d.tell_early and r.state = 'left' and r.early_min is not null
      and not exists (select 1 from o where o.person_id = r.person_id and o.planned)
    union all
    select 'summary' where d.tell_summary and n.now::time - h.ends >= interval '10 minutes' and exists (select 1 from r)
  ) k
$$;

-- Coming later than the month before is measured from the start of each day, so that new office time is not taken for it.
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
    from public._attendance_rows(v_before, v_to) x cross join lateral public._attendance_hours_on(x.day) h where x.status not in ('off', 'ahead', 'waiting')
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
      (select h.starts from public._attendance_hours_on(x.day) h) as starts,
      (select h.ends from public._attendance_hours_on(x.day) h) as ends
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

revoke execute on function public._attendance_hours_on(date) from public, anon, authenticated;
revoke execute on function public.attendance_save_week(time[], time[], integer, integer[]) from public, anon, authenticated;
grant execute on function public.attendance_save_week(time[], time[], integer, integer[]) to authenticated;
