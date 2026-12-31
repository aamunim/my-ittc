-- Staff attendance: casual and medical leave, a year's days and what is left.

\set QUIET on
set client_min_messages = warning;

-- A set day: in the first days of a year, those below are more than a year ahead, which is refused.
create or replace function public._attendance_now() returns timestamp language sql stable set search_path = '' as $$ select timestamp '2026-12-29 12:00' $$;
-- Next year, whose days are all still to come or this side of a year from now.
create temp table n as select extract(year from x)::integer as y, x::date as today,
  (select min(d)::date from generate_series(date_trunc('year', x) + interval '1 year', date_trunc('year', x) + interval '1 year 6 days', interval '1 day') d where extract(dow from d) = 4) as thu
  from public._attendance_now() x;
grant select on n to public;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000551', 'p-51@principal.invalid');
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000551', 'Test Principal', 'p51@example.com', false);
insert into public.attendance_people (full_name, post, device_no, from_day) select 'L' || i, '', 'l' || i, make_date(y, 1, 1) from n, generate_series(1, 2) i;
create temp table p as select full_name as n, id from public.attendance_people where full_name in ('L1', 'L2');
grant select on p to public;


select tests.login('00000000-0000-0000-0000-000000000551', 'aal1');
create function pg_temp.id(t text) returns uuid language sql as $$ select id from p where n = t $$;
create function pg_temp.of(t text, k text, yr integer) returns text language sql as $$
  select concat_ws(' ', coalesce(x -> k ->> 'due', '-'), x -> k ->> 'taken') from jsonb_array_elements(public.attendance_leave(yr) -> 'people') x where x ->> 'name' = t $$;
select tests.eq(pg_temp.of('L1', 'casual', y), '- 0', 'no number said yet') from n;
select public.attendance_save_leave(y, 10, 14) from n;
select tests.eq(pg_temp.of('L1', 'casual', y + 1) || ', ' || pg_temp.of('L1', 'medical', y + 1), '10 0, 14 0', 'a number stays for the years after') from n;

-- Thursday to Sunday, with the Friday off.
create temp table c as select public.attendance_leave_count(pg_temp.id('L1'), thu, thu + 3, 'casual') as v from n;
select tests.eq(jsonb_array_length(v -> 'days'), 3, 'three working days') from c;
select tests.eq(v -> 'off' -> 0 ->> 'title', 'Weekly holiday', 'and the Friday') from c;
select tests.eq(v -> 'years', jsonb_build_array(jsonb_build_object('year', y + 1, 'due', 10, 'taken', 0, 'days', 3)), 'what it would use') from c, n;
select public.attendance_mark(pg_temp.id('L1'), thu, thu + 3, 'leave', null, null, 'Wedding', 'casual') from n;
select tests.eq(pg_temp.of('L1', 'casual', y + 1) || ', ' || pg_temp.of('L1', 'casual', y), '10 3, 10 0', 'taken from its own year') from n;
select tests.eq(public.attendance_leave_count(pg_temp.id('L1'), thu, thu + 3, 'casual') -> 'years' -> 0 ->> 'taken', '0', 'the same days are not counted twice') from n;
select tests.eq((public.attendance_leave_person(pg_temp.id('L1'), y + 1) -> 'leaves') - 'x', jsonb_build_array(jsonb_build_object('from', thu, 'to', thu + 3, 'days', 3, 'kind', 'casual', 'why', 'Wedding')), 'one leave, not three') from n;
select tests.eq((select string_agg(d ->> 'leave_kind', ' ') from jsonb_array_elements(public.attendance_person(pg_temp.id('L1'), thu) -> 'days') d), 'casual casual casual', 'the days say it') from n;

-- One of them was medical after all, one is taken back, and an app from before gives leave.
select public.attendance_mark(pg_temp.id('L1'), thu, thu, 'leave', null, null, 'Fever', 'medical'), public.attendance_mark(pg_temp.id('L1'), thu + 3, thu + 3, 'device') from n;
select tests.eq(pg_temp.of('L1', 'casual', y + 1) || ', ' || pg_temp.of('L1', 'medical', y + 1), '10 1, 14 1', 'the latest word counts') from n;
select public.attendance_mark(pg_temp.id('L1'), thu + 4, thu + 4, 'leave', null, null, 'Old app') from n;
select tests.eq(pg_temp.of('L1', 'casual', y + 1), '10 2', 'casual when not said') from n;
-- A holiday declared later gives the day back.
select public.attendance_save_holiday(thu + 4, thu + 4, 'Test day') from n;
select tests.eq(pg_temp.of('L1', 'casual', y + 1), '10 1', 'no leave on a holiday') from n;

-- One's own number, and what was taken before.
select public.attendance_save_leave_person(pg_temp.id('L2'), y, 5, null, 2, 1) from n;
select tests.eq(pg_temp.of('L2', 'casual', y) || ', ' || pg_temp.of('L2', 'medical', y), '5 2, 14 1', 'of one''s own') from n;
select tests.eq(pg_temp.of('L2', 'casual', y + 1) || ', ' || pg_temp.of('L2', 'medical', y + 1), '5 0, 14 0', 'the days before are of one year alone') from n;
select public.attendance_save_leave(y + 1, 12, 14) from n;
select tests.eq(pg_temp.of('L1', 'casual', y) || ', ' || pg_temp.of('L1', 'casual', y + 1) || ', ' || pg_temp.of('L2', 'casual', y + 1), '10 0, 12 1, 5 0', 'a new number leaves this year alone') from n;
-- Absent until today, apart from leave.
select tests.eq((v ->> 'absent')::int + (v ->> 'leave')::int > 0 or today <= make_date(y, 1, 2), true, 'days not at work') from (select public.attendance_leave_person(pg_temp.id('L1'), y) as v from n) x, n;

select tests.throws(format('select public.attendance_leave(%s)', y + 2), 'invalid_day', 'not so far ahead') from n;
select tests.throws(format('select public.attendance_save_leave(%s, -1, 5)', y), 'invalid_request', 'no less than nothing') from n;
select tests.throws(format('select public.attendance_mark(%L, %L, %L, ''leave'', null, null, ''x'', ''sick'')', pg_temp.id('L1'), thu, thu), 'invalid_request', 'two kinds') from n;
select tests.throws($$select public._attendance_leave_json(gen_random_uuid(), 2026)$$, 'permission denied%', 'the inside is closed');
select tests.throws($$select * from public.attendance_leave_people$$, 'permission denied%', 'the tables are closed');
select tests.logout();
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000552', 'p-52@example.com');
select tests.login('00000000-0000-0000-0000-000000000552', 'aal1');
select tests.throws(format('select public.attendance_leave(%s)', y), 'not_principal', 'for the principal alone') from n;
select tests.logout();

delete from public.attendance_viewers;
delete from public.attendance_people;
delete from public.attendance_holidays;
delete from public.attendance_leave_years;
-- As it was, for the tests after this one.
create or replace function public._attendance_now() returns timestamp language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Dhaka')::timestamp $$;

\echo '55_attendance_leave: ok'
