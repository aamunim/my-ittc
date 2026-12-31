-- Staff attendance: why somebody went out, and until when.
--
--   * Whoever goes out during office hours writes why and for how long; the time itself stays the
--     device's. Whoever leaves before the end is asked too ("not back today").
--   * Back later than they said, by more than the minutes allowed: they write why it took longer.
--   * More time can be asked for only before the time is over; nobody has to allow it, but it is counted.
--   * "I did not go out": the principal answers. Yes, and the look at the device is left out of the day
--     (_attendance_times); the device's own record stays.
--   * Only today is asked about. What was not written stays "no reason".

alter table public.attendance_device
  add column out_ask boolean not null default true,
  add column out_late_ask boolean not null default true,
  add column out_grace_min integer not null default 5 check (out_grace_min between 0 and 60),
  add column tell_late_back boolean not null default true,
  add column out_reasons text[] not null default '{Office work,Bank,Doctor,Personal,Prayer}' check (cardinality(out_reasons) between 1 and 12);

create table public.attendance_outs (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.attendance_people (id) on delete cascade,
  day date not null,
  -- The minute they went out, as it was when they wrote this.
  out_at time not null check (extract(second from out_at) = 0),
  reason text check (btrim(reason) <> '' and length(reason) <= 60),
  note text not null default '' check (length(note) <= 200),
  -- When they said they would be back; null with not_back, or when it was written after coming back.
  until time,
  not_back boolean not null default false,
  -- How many times more time was taken.
  more integer not null default 0,
  late_reason text check (btrim(late_reason) <> '' and length(late_reason) <= 60),
  late_note text not null default '' check (length(late_note) <= 200),
  -- "I did not go out": asked, then the principal's yes or no.
  denied text check (denied in ('asked', 'yes', 'no')),
  denied_why text not null default '' check (length(denied_why) <= 200),
  updated_at timestamptz not null default now(),
  unique (person_id, day, out_at),
  check (until is null or not not_back)
);
create index attendance_outs_day on public.attendance_outs (day);
alter table public.attendance_outs enable row level security;
revoke all on public.attendance_outs from anon, authenticated;

-- --- Reading --------------------------------------------------------------------------------

-- As before, without the looks the principal agreed were no going out.
CREATE OR REPLACE FUNCTION public._attendance_times(p_from date, p_to date, p_person uuid DEFAULT NULL::uuid)
 RETURNS SETOF _attendance_time
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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

-- Every going out of working days, and what was written about it.
--   gone       they pressed the button for leaving, and have not been seen since
--   min        until they came back, until now, or until the office ended
--   late_min   later than they said, by more than the minutes allowed
create function public._attendance_outings(p_from date, p_to date, p_person uuid default null)
returns table (person_id uuid, day date, out_at time, back_at time, gone boolean, min integer, id bigint, reason text, note text,
  until time, not_back boolean, more integer, late_min integer, late_reason text, late_note text, denied text, denied_why text)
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
    cross join lateral (select * from public.attendance_hours x where x.from_day <= l.day order by x.from_day desc limit 1) h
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

-- needs: what the person is still to write, today: why (they went out) or late (why it took longer).
create function public._attendance_outing_json(p_day date, p_person uuid default null)
returns table (person_id uuid, out_at time, open boolean, planned boolean, late_min integer, json jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select o.person_id, o.out_at, o.back_at is null, o.back_at is null and o.until is not null, o.late_min,
    jsonb_build_object('id', o.id, 'person', o.person_id, 'name', p.full_name, 'day', o.day, 'out', to_char(o.out_at, 'HH24:MI'), 'back', to_char(o.back_at, 'HH24:MI'),
      'gone', o.gone, 'min', o.min, 'reason', o.reason, 'note', o.note, 'until', to_char(o.until, 'HH24:MI'), 'not_back', o.not_back, 'more', o.more,
      'late_min', o.late_min, 'late_reason', o.late_reason, 'late_note', o.late_note, 'denied', o.denied, 'denied_why', o.denied_why,
      'needs', case
        when o.day <> public._attendance_now()::date or not d.out_ask or o.denied = 'asked' then null
        when o.reason is null then 'why'
        when d.out_late_ask and o.back_at is not null and o.late_min is not null and o.late_reason is null then 'late' end)
  from public._attendance_outings(p_day, p_day, p_person) o
  join public.attendance_people p on p.id = o.person_id
  cross join public.attendance_device d
$$;

create function public._attendance_out_rules()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('ask', out_ask, 'late_ask', out_late_ask, 'grace', out_grace_min, 'tell', tell_late_back, 'reasons', to_jsonb(out_reasons))
  from public.attendance_device
$$;

-- As before, with the goings out of the day.
CREATE OR REPLACE FUNCTION public.attendance_my_day()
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
    'hours', public._attendance_hours_json(v_today),
    'off_why', public._attendance_off(v_today),
    -- With every time in and out.
    'day', (select public._attendance_row_json(r) || jsonb_build_object('times', coalesce((
        select jsonb_agg(public._attendance_time_json(t) order by t.at, t.added) from public._attendance_times(v_today, v_today, v_person) t), '[]')) from public._attendance_rows(v_today, v_today, v_person) r),
    'outings', coalesce((select jsonb_agg(o.json order by o.out_at) from public._attendance_outing_json(v_today, v_person) o), '[]'),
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

CREATE OR REPLACE FUNCTION public.attendance_day(p_day date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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
    'outings', coalesce((select jsonb_agg(o.json order by o.out_at) from public._attendance_outing_json(v_day) o), '[]'),
    'out_rules', public._attendance_out_rules(),
    'asks', public._attendance_asks_json(),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', p.full_name, 'title', t.title, 'backs', t.backs) order by t.sent_at), '[]')
      from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id where t.state = 'sent' and p.to_day is null),
    -- More time asked for.
    'times', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', p.full_name, 'title', t.title, 'due', t.due, 'more', public._attendance_more_json(t)) order by t.more_at), '[]')
      from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id where t.more = 'asked' and t.state in ('open', 'back') and p.to_day is null),
    'no_out', case when v_last is not null then jsonb_build_object('day', v_last, 'names', coalesce((
      select jsonb_agg(p.full_name order by p.full_name)
      from public._attendance_rows(v_last, v_last) r join public.attendance_people p on p.id = r.person_id where r.no_out), '[]')) end,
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

CREATE OR REPLACE FUNCTION public._attendance_person_json(p_person uuid, p_month date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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
      ),
      outs as (
        select o.day, jsonb_agg(o.json order by o.out_at) as list from (
          select d.day, j.out_at, j.json from (select distinct day from times) d, lateral public._attendance_outing_json(d.day, p_person) j) o group by o.day
      )
      select jsonb_agg(public._attendance_row_json(r) || jsonb_build_object('times', coalesce(x.list, '[]'), 'outings', coalesce(o.list, '[]')) order by r.day)
      from public._attendance_rows(v_from, v_to, p_person) r left join times x on x.day = r.day left join outs o on o.day = r.day), '[]'));
end
$$;

CREATE OR REPLACE FUNCTION public.attendance_settings()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_today date := public._attendance_now()::date;
begin
  perform public._attendance_viewer();
  return jsonb_build_object(
    'today', v_today, 'device', public._attendance_device_json(), 'hours', public._attendance_hours_json(v_today),
    'tell', public._attendance_tell_json(),
    'out_rules', public._attendance_out_rules(),
    'looks', (select jsonb_build_object('once_min', once_min, 'guess', guess) from public.attendance_device),
    -- Of today's records: how many came with a button.
    'pressed', (select jsonb_build_object('all', count(*), 'button', count(button)) from public.attendance_punches where at >= v_today),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'title', title) order by day)
      from public.attendance_holidays where day >= date_trunc('year', v_today)::date), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'post', post, 'phone', phone,
        'device_no', device_no, 'web', web_email,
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

-- As before. Whoever said until when is told of only once they are later than that.
CREATE OR REPLACE FUNCTION public._attendance_news()
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  with n as (select public._attendance_now() as now),
  h as (select x.* from public.attendance_hours x, n where x.from_day <= n.now::date order by x.from_day desc limit 1),
  r as (select x.* from n, public._attendance_rows(n.now::date, n.now::date) x where x.status <> 'off'),
  o as (select x.* from n, public._attendance_outing_json(n.now::date) x where x.open)
  select coalesce(array_agg(k.key), '{}') from public.attendance_device d, n, h, lateral (
    select 'absent' as key where n.now::time >= d.tell_absent_at and exists (select 1 from r where status in ('waiting', 'absent'))
    union all
    select 'no_out' where d.tell_no_out and n.now::time between h.starts and h.ends and exists (select 1 from r)
    union all
    select 'out ' || r.person_id || ' ' || r.out_since from r
    where r.state = 'out' and n.now::time <= h.ends and n.now::time - r.out_since >= make_interval(mins => d.tell_out_min)
      and not exists (select 1 from o where o.person_id = r.person_id and (o.planned or o.json -> 'not_back' = 'true'))
    union all
    select 'late_back ' || o.person_id || ' ' || o.out_at from o where d.tell_late_back and o.planned and o.late_min is not null
    union all
    select 'early ' || r.person_id || ' ' || r.went from r where d.tell_early and r.state = 'left' and r.early_min is not null
      and not exists (select 1 from o where o.person_id = r.person_id and o.planned)
    union all
    select 'summary' where d.tell_summary and n.now::time - h.ends >= interval '10 minutes' and exists (select 1 from r)
  ) k
$$;

-- A month of goings out: by reason, by person, and each one.
create function public.attendance_out_month(p_month date)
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
  return (
    with o as materialized (
      select x.*, p.full_name as name from public._attendance_outings(v_from, v_to) x join public.attendance_people p on p.id = x.person_id
    )
    select jsonb_build_object('month', v_from, 'today', v_today,
      'reasons', coalesce((select jsonb_agg(jsonb_build_object('reason', r.reason, 'times', r.n, 'min', r.min) order by r.reason is null, r.n desc, r.reason)
        from (select reason, count(*) as n, sum(min) as min from o group by reason) r), '[]'),
      'people', coalesce((select jsonb_agg(jsonb_build_object('id', r.person_id, 'name', r.name, 'times', r.n, 'min', r.min, 'late', r.late, 'none', r.none) order by r.n desc, r.name)
        from (select person_id, name, count(*) as n, sum(min) as min, count(late_min) as late, count(*) filter (where reason is null) as none from o group by person_id, name) r), '[]'),
      'outings', coalesce((select jsonb_agg(jsonb_build_object('day', o.day, 'name', o.name, 'out', to_char(o.out_at, 'HH24:MI'), 'back', to_char(o.back_at, 'HH24:MI'), 'min', o.min,
          'reason', o.reason, 'note', o.note, 'until', to_char(o.until, 'HH24:MI'), 'not_back', o.not_back, 'more', o.more, 'late_min', o.late_min,
          'late_reason', o.late_reason, 'late_note', o.late_note) order by o.day, o.out_at, o.name) from o), '[]')));
end
$$;

-- --- Writing --------------------------------------------------------------------------------

-- The caller's going out today, at that minute.
create function public._attendance_my_outing(p_out time)
returns table (person uuid, at time, back_at time, id bigint, until time, not_back boolean, late_min integer, denied text, now time, grace integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_person uuid := public._attendance_mine();
  v_now timestamp := public._attendance_now();
begin
  -- One at a time: pressed twice, the second sees the first.
  perform 1 from public.attendance_people where id = v_person for update;
  return query select o.person_id, o.out_at, o.back_at, o.id, o.until, o.not_back, o.late_min, o.denied, date_trunc('minute', v_now)::time,
      (select out_grace_min from public.attendance_device)
    from public._attendance_outings(v_now::date, v_now::date, v_person) o where o.out_at = p_out;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end
$$;

-- Why, and until when; again to change it or to take more time.
create function public.attendance_my_out(p_out time, p_reason text, p_note text default '', p_until time default null, p_not_back boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
  v_until time := case when not coalesce(p_not_back, false) then date_trunc('minute', p_until)::time end;
  v_reason text := left(btrim(coalesce(p_reason, '')), 60);
  v_more integer := 0;
begin
  select * into o from public._attendance_my_outing(p_out);
  if v_reason = '' then
    raise exception 'reason_needed' using errcode = '22023';
  end if;
  if o.back_at is not null then
    -- Back already: what was said of the time stays.
    v_until := o.until;
    p_not_back := o.not_back;
  else
    if v_until is null and not coalesce(p_not_back, false) then
      raise exception 'until_needed' using errcode = '22023';
    end if;
    if (v_until is distinct from o.until or coalesce(p_not_back, false) <> o.not_back) then
      if o.until is not null and o.now - o.until > make_interval(mins => o.grace) then
        raise exception 'out_late' using errcode = 'P0001';
      end if;
      if v_until is not null and v_until <= o.now then
        raise exception 'until_passed' using errcode = '22023';
      end if;
      v_more := case when o.until is not null and (v_until > o.until or p_not_back) then 1 else 0 end;
    end if;
  end if;
  if o.id is null then
    insert into public.attendance_outs (person_id, day, out_at, reason, note, until, not_back)
    values (o.person, public._attendance_now()::date, o.at, v_reason, left(btrim(coalesce(p_note, '')), 200), v_until, coalesce(p_not_back, false));
  else
    update public.attendance_outs a
    set reason = v_reason, note = left(btrim(coalesce(p_note, '')), 200), until = v_until, not_back = coalesce(p_not_back, false),
      more = a.more + v_more, denied = case when a.denied = 'no' then 'no' end, updated_at = now()
    where a.id = o.id;
  end if;
end
$$;

-- Why it took longer.
create function public.attendance_my_out_late(p_out time, p_reason text, p_note text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
begin
  select * into o from public._attendance_my_outing(p_out);
  if o.back_at is null or o.late_min is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'reason_needed' using errcode = '22023';
  end if;
  update public.attendance_outs set late_reason = left(btrim(p_reason), 60), late_note = left(btrim(coalesce(p_note, '')), 200), updated_at = now() where id = o.id;
end
$$;

-- "I did not go out."
create function public.attendance_my_not_out(p_out time, p_why text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
begin
  select * into o from public._attendance_my_outing(p_out);
  if o.denied is not null then
    raise exception 'already_answered' using errcode = 'P0001';
  end if;
  if o.id is null then
    insert into public.attendance_outs (person_id, day, out_at, denied, denied_why)
    values (o.person, public._attendance_now()::date, o.at, 'asked', left(btrim(coalesce(p_why, '')), 200));
  else
    update public.attendance_outs set denied = 'asked', denied_why = left(btrim(coalesce(p_why, '')), 200), updated_at = now() where id = o.id;
  end if;
end
$$;

-- The principal's answer: whose phones hear of it.
create function public.attendance_answer_out(p_id bigint, p_ok boolean)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_outs;
begin
  perform public._attendance_viewer();
  if p_ok is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  select * into v from public.attendance_outs where id = p_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.denied is distinct from 'asked' then
    raise exception 'already_answered' using errcode = 'P0001';
  end if;
  update public.attendance_outs set denied = case when p_ok then 'yes' else 'no' end, updated_at = now() where id = p_id;
  return array[v.person_id];
end
$$;

create function public.attendance_save_outs(p_ask boolean, p_late_ask boolean, p_grace integer, p_tell boolean, p_reasons text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reasons text[] := array(select x from (select left(btrim(r), 60) as x, min(n) as n from unnest(p_reasons) with ordinality u(r, n) where btrim(r) <> '' group by 1) y order by n);
begin
  perform public._attendance_viewer();
  if p_ask is null or p_late_ask is null or p_tell is null or p_grace is null or p_grace not between 0 and 60 or cardinality(v_reasons) not between 1 and 12 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  update public.attendance_device set out_ask = p_ask, out_late_ask = p_late_ask, out_grace_min = p_grace, tell_late_back = p_tell, out_reasons = v_reasons where id;
end
$$;

-- Phones of the staff who looked at the device just now and have something to write.
create function public.attendance_outs_to_push()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array(
    select f.token from public.attendance_staff_phones f
    join public.attendance_people p on p.id = f.person_id
    where exists (select 1 from public.attendance_punches u where u.device_no = p.device_no and u.received_at > now() - interval '30 seconds' and u.at > public._attendance_now() - interval '10 minutes')
      and exists (select 1 from public._attendance_outing_json(public._attendance_now()::date, p.id) o where o.json ->> 'needs' is not null))
$$;

revoke execute on function public.attendance_out_month(date) from public, anon, authenticated;
revoke execute on function public.attendance_my_out(time, text, text, time, boolean) from public, anon, authenticated;
revoke execute on function public.attendance_my_out_late(time, text, text) from public, anon, authenticated;
revoke execute on function public.attendance_my_not_out(time, text) from public, anon, authenticated;
revoke execute on function public.attendance_answer_out(bigint, boolean) from public, anon, authenticated;
revoke execute on function public.attendance_save_outs(boolean, boolean, integer, boolean, text[]) from public, anon, authenticated;
revoke execute on function public._attendance_outings(date, date, uuid) from public, anon, authenticated;
revoke execute on function public._attendance_outing_json(date, uuid) from public, anon, authenticated;
revoke execute on function public._attendance_out_rules() from public, anon, authenticated;
revoke execute on function public._attendance_my_outing(time) from public, anon, authenticated;
revoke execute on function public.attendance_outs_to_push() from public, anon, authenticated;
grant execute on function public.attendance_out_month(date) to authenticated;
grant execute on function public.attendance_my_out(time, text, text, time, boolean) to authenticated;
grant execute on function public.attendance_my_out_late(time, text, text) to authenticated;
grant execute on function public.attendance_my_not_out(time, text) to authenticated;
grant execute on function public.attendance_answer_out(bigint, boolean) to authenticated;
grant execute on function public.attendance_save_outs(boolean, boolean, integer, boolean, text[]) to authenticated;
grant execute on function public.attendance_outs_to_push() to service_role;
