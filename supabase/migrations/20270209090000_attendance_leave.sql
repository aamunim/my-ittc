-- Staff attendance: how much leave each person has a year, casual and medical, and what is left.
--
--   * A day of leave is a mark of the principal's, as before, and now says its kind. Holidays use
--     up no leave. A leave day is a day not at work too; the two are counted apart.
--   * The days a year are the same for everyone, or a number of one's own. A number counts from its
--     year on, so changing it leaves the years before alone.
--   * Nothing is refused for want of days: the app warns, and the principal decides.

-- --- Tables ---------------------------------------------------------------------------------

-- Null on a leave given before there were kinds: casual.
alter table public.attendance_marks
  add column leave_kind text check (leave_kind in ('casual', 'medical'));

-- Days a year for everyone, from this year on. Null: not said.
create table public.attendance_leave_years (
  year integer primary key check (year between 2020 and 2200),
  casual integer check (casual between 0 and 366),
  medical integer check (medical between 0 and 366)
);

create table public.attendance_leave_people (
  person_id uuid not null references public.attendance_people (id) on delete cascade,
  year integer not null check (year between 2020 and 2200),
  -- One's own number, from this year on. Null: as everyone.
  casual integer check (casual between 0 and 366),
  medical integer check (medical between 0 and 366),
  -- Taken in this year alone, before the app was in use.
  before_casual integer not null default 0 check (before_casual between 0 and 366),
  before_medical integer not null default 0 check (before_medical between 0 and 366),
  primary key (person_id, year)
);

alter table public.attendance_leave_years enable row level security;
revoke all on public.attendance_leave_years from anon, authenticated;
alter table public.attendance_leave_people enable row level security;
revoke all on public.attendance_leave_people from anon, authenticated;

-- --- Reading --------------------------------------------------------------------------------

-- Why nobody is due that day; null on a working day. The same as in _attendance_rows.
create function public._attendance_off(p_day date)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select title from public.attendance_holidays where day = p_day),
    (select case when extract(dow from p_day)::integer = any (h.weekly_off) then 'Weekly holiday' end
     from public.attendance_hours h where h.from_day <= p_day order by h.from_day desc limit 1))
$$;

-- Every working day of leave of one person, days still to come too.
create function public._attendance_leave_days(p_person uuid, p_from date, p_to date)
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
    and public._attendance_off(m.day) is null
$$;

-- { casual, medical }, each { due, own, before, taken }. due: the days of that year, null when not
-- said; own: when it is not everyone's; before: taken before the app, which taken holds too.
create function public._attendance_leave_json(p_person uuid, p_year integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with every as (select (select y from public.attendance_leave_years y where y.year <= p_year order by y.year desc limit 1) as y),
  own as (select (select o from public.attendance_leave_people o where o.person_id = p_person and o.year <= p_year order by o.year desc limit 1) as o),
  used as (
    select count(*) filter (where d.kind = 'casual')::integer as casual, count(*) filter (where d.kind = 'medical')::integer as medical
    from public._attendance_leave_days(p_person, make_date(p_year, 1, 1), make_date(p_year, 12, 31)) d
  ),
  b as (
    select case when (own.o).year = p_year then (own.o).before_casual else 0 end as casual,
      case when (own.o).year = p_year then (own.o).before_medical else 0 end as medical
    from own
  )
  select jsonb_build_object(
    'casual', jsonb_build_object('due', coalesce((own.o).casual, (every.y).casual), 'own', (own.o).casual,
      'before', b.casual, 'taken', used.casual + b.casual),
    'medical', jsonb_build_object('due', coalesce((own.o).medical, (every.y).medical), 'own', (own.o).medical,
      'before', b.medical, 'taken', used.medical + b.medical))
  from every, own, used, b
$$;

create function public._attendance_leave_year(p_year integer)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_now integer := extract(year from public._attendance_now());
begin
  if p_year is null or p_year not between 2020 and v_now + 1 then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  return p_year;
end
$$;

-- Everyone's leave in a year.
create function public.attendance_leave(p_year integer)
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
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post, 'to_day', p.to_day) || public._attendance_leave_json(p.id, v_year)
        order by p.full_name, p.id)
      from public.attendance_people p
      where p.from_day <= make_date(v_year, 12, 31) and (p.to_day is null or p.to_day >= make_date(v_year, 1, 1))), '[]'));
end
$$;

-- One person's leave in a year. absent and leave: days until today they were not at work, without
-- leave and with it. leaves: each time leave was given, with the working days that still stand.
create function public.attendance_leave_person(p_person uuid, p_year integer)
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
  perform public._attendance_viewer();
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

-- What leave for these days would use up, before it is given. days: the working days; off: the
-- others; years: for each year the days are in, { year, due, taken, days }, where taken leaves out
-- what these days already are.
create function public.attendance_leave_count(p_person uuid, p_from date, p_to date, p_leave_kind text)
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
  perform public._attendance_viewer();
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

-- A day also says what kind of leave it was.
create or replace function public._attendance_row_json(r public._attendance_day_row)
returns jsonb
language sql
stable
set search_path = ''
as $$ select jsonb_build_object(
  'day', r.day, 'status', r.status, 'came', to_char(r.came, 'HH24:MI'), 'went', to_char(r.went, 'HH24:MI'),
  'late_min', r.late_min, 'corrected', r.corrected, 'why', r.why, 'until', r.until, 'off_why', r.off_why,
  'marked', r.marked, 'inside_min', r.inside_min, 'outside_min', r.outside_min, 'outs', r.outs, 'early_min', r.early_min,
  'state', r.state, 'out_since', to_char(r.out_since, 'HH24:MI'), 'no_out', r.no_out,
  'leave_kind', case when r.status = 'leave' then (
    select coalesce(k.leave_kind, 'casual') from public.attendance_marks k where k.person_id = r.person_id and k.day = r.day order by k.id desc limit 1) end) $$;

-- --- Writing --------------------------------------------------------------------------------

-- As before, with the kind of a leave (casual when an app from before does not say).
drop function public.attendance_mark(uuid, date, date, text, time, time, text);
create function public.attendance_mark(p_person uuid, p_from date, p_to date, p_kind text,
  p_came time default null, p_went time default null, p_why text default '', p_leave_kind text default null)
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
  if p_kind is null or p_kind not in ('present', 'leave', 'duty', 'device') or p_leave_kind not in ('casual', 'medical') then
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
  insert into public.attendance_marks (person_id, day, kind, came, went, why, until, created_by, leave_kind)
  select p_person, r.day, p_kind, case when v_present then p_came end, case when v_present then p_went end,
    left(btrim(coalesce(p_why, '')), 200), v_to, v_by, case when p_kind = 'leave' then coalesce(p_leave_kind, 'casual') end
  from public._attendance_rows(p_from, v_to, p_person) r
  where r.status <> 'off';
  if not found then
    raise exception 'no_working_day' using errcode = 'P0001';
  end if;
end
$$;

-- The days a year for everyone, from p_year on.
create function public.attendance_save_leave(p_year integer, p_casual integer, p_medical integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  perform public._attendance_leave_year(p_year);
  if p_casual not between 0 and 366 or p_medical not between 0 and 366 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  insert into public.attendance_leave_years (year, casual, medical) values (p_year, p_casual, p_medical)
  on conflict (year) do update set casual = excluded.casual, medical = excluded.medical;
end
$$;

-- One person's own numbers from p_year on (null: as everyone), and what they took that year before
-- the app was in use.
create function public.attendance_save_leave_person(p_person uuid, p_year integer, p_casual integer, p_medical integer,
  p_before_casual integer, p_before_medical integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  perform public._attendance_leave_year(p_year);
  if not exists (select 1 from public.attendance_people where id = p_person) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_casual not between 0 and 366 or p_medical not between 0 and 366
     or p_before_casual not between 0 and 366 or p_before_medical not between 0 and 366 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  insert into public.attendance_leave_people (person_id, year, casual, medical, before_casual, before_medical)
  values (p_person, p_year, p_casual, p_medical, coalesce(p_before_casual, 0), coalesce(p_before_medical, 0))
  on conflict (person_id, year) do update set casual = excluded.casual, medical = excluded.medical,
    before_casual = excluded.before_casual, before_medical = excluded.before_medical;
end
$$;

-- --- Who may call what ----------------------------------------------------------------------

revoke execute on function public._attendance_off(date) from public, anon, authenticated;
revoke execute on function public._attendance_leave_days(uuid, date, date) from public, anon, authenticated;
revoke execute on function public._attendance_leave_json(uuid, integer) from public, anon, authenticated;
revoke execute on function public._attendance_leave_year(integer) from public, anon, authenticated;
revoke execute on function public.attendance_leave(integer) from public, anon, authenticated;
revoke execute on function public.attendance_leave_person(uuid, integer) from public, anon, authenticated;
revoke execute on function public.attendance_leave_count(uuid, date, date, text) from public, anon, authenticated;
revoke execute on function public.attendance_mark(uuid, date, date, text, time, time, text, text) from public, anon, authenticated;
revoke execute on function public.attendance_save_leave(integer, integer, integer) from public, anon, authenticated;
revoke execute on function public.attendance_save_leave_person(uuid, integer, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.attendance_leave(integer) to authenticated;
grant execute on function public.attendance_leave_person(uuid, integer) to authenticated;
grant execute on function public.attendance_leave_count(uuid, date, date, text) to authenticated;
grant execute on function public.attendance_mark(uuid, date, date, text, time, time, text, text) to authenticated;
grant execute on function public.attendance_save_leave(integer, integer, integer) to authenticated;
grant execute on function public.attendance_save_leave_person(uuid, integer, integer, integer, integer, integer) to authenticated;
