-- Staff attendance: the month as a line of days, when somebody usually comes, and one's own times of today.

\set QUIET on
set client_min_messages = warning;

create temp table n as select x.now, x.now::date as today, (date_trunc('month', x.now) - interval '1 month')::date as m1, date_trunc('month', x.now)::date as m2 from (select public._attendance_now() as now) x;
grant select on n to public;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000651', 'p-651@principal.invalid'), ('00000000-0000-0000-0000-000000000652', 'e-652@staff-app.invalid');
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000651', 'Test Principal', 'p651@example.com', false);
insert into public.attendance_people (full_name, post, device_no, phone, from_day)
  select 'L1', '', 'l1', '01700000651', m1 - 60 from n union all select 'L2', '', 'l2', null, m1 + 9 from n union all select 'L3', '', 'l3', null, m1 - 60 from n;
create temp table p as select full_name as n, id from public.attendance_people where full_name in ('L1', 'L2', 'L3');
grant select on p to public;
create temp table o as select d::date as day, public._attendance_off(d::date) is not null as off from n, generate_series(m1::timestamp, today, interval '1 day') d;
grant select on o to public;

-- L1 and L2 come every day until yesterday: at 08:50, on the 12th of last month late, on a holiday in the afternoon. L3 came four times lately.
insert into public.attendance_punches (device_no, at, button)
  select 'l' || i, d + case when d::date = m1 + 11 then time '09:40' when d::date in (select day from o where off) then time '14:50' else time '08:50' end, 'in'
  from n, generate_series(1, 2) i, generate_series(m1::timestamp, today - interval '1 day', interval '1 day') d
  union all select 'l3', today - i + time '08:30', 'in' from n, generate_series(1, 4) i;

select tests.login('00000000-0000-0000-0000-000000000651', 'aal1');
create temp table l as select x ->> 'name' as name, x ->> 'line' as line, x as v from n, jsonb_array_elements(public.attendance_month(m1) -> 'people') x where x ->> 'name' in ('L1', 'L2', 'L3');
select tests.eq((select string_agg(length(line)::text, ',') from l), (select repeat((m2 - m1) || ',', 2) || (m2 - m1) from n), 'a letter for every day');
select tests.eq((select left(line, 9) from l where name = 'L2'), '---------', 'nothing before they were on the list');
select tests.eq((select bool_and(length(line) - length(replace(line, 'o', '')) = (v ->> 'on_time')::int and length(line) - length(replace(line, 'l', '')) = (v ->> 'late')::int
  and length(line) - length(replace(line, 'a', '')) = (v ->> 'absent')::int) from l), true, 'as many as are counted');
select tests.eq((select bool_and(substr(line, extract(day from day)::int, 1) = case when off then '-' when day = m1 + 11 then 'l' else 'o' end)
  from l, n, o where name = 'L1' and day < m2), true, 'each on its day');
select tests.logout();

-- Not here today: when they come as a rule, if that is known.
select tests.login('00000000-0000-0000-0000-000000000651', 'aal1');
create temp table u as select x ->> 'name' as name, x -> 'usual' as usual, x ->> 'status' as status from jsonb_array_elements(public.attendance_day() -> 'people') x where x ->> 'name' in ('L1', 'L3');
select tests.eq(usual::text, '530', 'at 08:50 as a rule') from n, u where name = 'L1' and status in ('waiting', 'absent') and not (m1 + 11 between today - 30 and today - 1);
select tests.eq((select usual from u where name = 'L3'), 'null'::jsonb, 'four days say nothing');
select tests.eq((select count(*) from n, jsonb_array_elements(public.attendance_day(today - 1) -> 'people') x where x -> 'usual' <> 'null'), 0::bigint, 'only of today');
select public.attendance_sign_in_saved((select id from p where n = 'L1'), '00000000-0000-0000-0000-000000000652');
select tests.logout();
select public.attendance_password_changed('00000000-0000-0000-0000-000000000652');

insert into public.attendance_punches (device_no, at, button) select 'l1', today + time '00:00', 'in' from n;
insert into public.attendance_punches (device_no, at, button) select 'l2', today + time '00:00', 'in' from n;
select tests.login('00000000-0000-0000-0000-000000000652', 'aal1');
select tests.eq((select string_agg((x ->> 'at') || ' ' || (x ->> 'kind'), ',') from jsonb_array_elements(public.attendance_my_day() -> 'day' -> 'times') x), '00:00 came', 'their own times, and only theirs');
select tests.logout();

delete from public.attendance_punches where device_no in ('l1', 'l2', 'l3');
delete from public.attendance_people;
delete from public.attendance_viewers;

\echo '65_attendance_look: ok'
