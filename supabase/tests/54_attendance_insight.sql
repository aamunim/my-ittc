-- Staff attendance: patterns, records worth a look, and waking the principal's phone.

\set QUIET on
set client_min_messages = warning;

create temp table n as select x.now, x.now::date as today, (date_trunc('month', x.now) - interval '2 months')::date as m0,
  (date_trunc('month', x.now) - interval '1 month')::date as m1, date_trunc('month', x.now)::date as m2 from (select public._attendance_now() as now) x;
grant select on n to public;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000541', 'p-41@principal.invalid');
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000541', 'Test Principal', 'p41@example.com', false);
insert into public.attendance_people (full_name, post, device_no, from_day) select 'Q' || i, '', 'q' || i, m0 from n, generate_series(1, 6) i;

-- Two whole months, 09:00 to 17:00, Fridays off.
create temp table days as select d::date as day, extract(dow from d)::integer as dow, d >= m1 as now from n, generate_series(m0::timestamp, m2 - interval '1 day', interval '1 day') d where extract(dow from d) <> 5;
grant select on days to public;
create function pg_temp.look(p_no text, p_at time, p_button text, p_days text default 'true') returns void language plpgsql as $$
begin
  execute format('insert into public.attendance_punches (device_no, at, button) select %L, day + %L::time, %L from days where %s', p_no, p_at, p_button, p_days);
end $$;
-- Q1: late on Sundays, otherwise as one should.
select pg_temp.look('q1', '09:40', 'in', 'dow = 0'), pg_temp.look('q1', '08:50', 'in', 'dow <> 0'), pg_temp.look('q1', '17:02', 'out');
-- Q2: no buttons, later than the month before, and longer outside.
select pg_temp.look('q2', '08:30', null, 'not now'), pg_temp.look('q2', '08:55', null, 'now'), pg_temp.look('q2', '13:00', null),
  pg_temp.look('q2', '13:20', null, 'not now'), pg_temp.look('q2', '14:10', null, 'now'), pg_temp.look('q2', '17:01', null);
-- Q3: never leaves.
select pg_temp.look('q3', '08:58', 'in');
-- Q4: not there on Sundays; gone after half an hour on three days.
select pg_temp.look('q4', '08:58', 'in', 'dow <> 0'), pg_temp.look('q4', '09:28', 'out', 'dow <> 0 and now and extract(day from day) <= 4'),
  pg_temp.look('q4', '17:01', 'out', 'dow <> 0 and not (now and extract(day from day) <= 4)');
-- Q5: always late; presses the wrong button.
select pg_temp.look('q5', '09:30', 'in'), pg_temp.look('q5', '12:00', 'in'), pg_temp.look('q5', '17:01', 'out');
-- Q6: once far too late in the evening.
select pg_temp.look('q6', '08:58', 'in'), pg_temp.look('q6', '17:01', 'out'), pg_temp.look('q6', '22:15', 'in', 'day = (select max(day) from days)');

select tests.login('00000000-0000-0000-0000-000000000541', 'aal1');
create temp table i as select public.attendance_insight(m1) as v from n;
create function pg_temp.finds(p_name text) returns text language sql as $$
  select string_agg(f ->> 'kind', ' ' order by o) from i, jsonb_array_elements(i.v -> 'people') p, jsonb_array_elements(p -> 'finds') with ordinality x(f, o) where p ->> 'name' = p_name $$;
create function pg_temp.find(p_name text, p_kind text) returns jsonb language sql as $$
  select f - 'kind' from i, jsonb_array_elements(i.v -> 'people') p, jsonb_array_elements(p -> 'finds') f where p ->> 'name' = p_name and f ->> 'kind' = p_kind $$;
select tests.eq(pg_temp.finds('Q1'), 'weekday_late', 'late on one weekday');
select tests.eq((pg_temp.find('Q1', 'weekday_late') ->> 'dow') || ((pg_temp.find('Q1', 'weekday_late') -> 'n') = (pg_temp.find('Q1', 'weekday_late') -> 'of')), '0true', 'every Sunday');
select tests.eq(pg_temp.finds('Q2'), 'later outside_up no_button', 'against the month before');
select tests.eq(pg_temp.find('Q2', 'later') || pg_temp.find('Q2', 'outside_up'), '{"from": 20, "to": 70}'::jsonb, 'minutes outside');
select tests.eq(pg_temp.find('Q2', 'later'), '{"from": 510, "to": 535}'::jsonb, 'the time of coming');
select tests.eq(pg_temp.finds('Q3'), 'no_leaving', 'never leaves');
select tests.eq(split_part(pg_temp.finds('Q4'), ' ', 1), 'weekday_absent', 'absent on one weekday');
select tests.eq(pg_temp.find('Q4', 'short_day') ->> 'n', (select count(*)::text from days where now and dow <> 0 and extract(day from day) <= 4), 'soon gone');
select tests.eq(pg_temp.finds('Q5'), 'often_late wrong_button', 'often late is not said of a weekday too');
select tests.eq(pg_temp.find('Q6', 'odd_hour') ->> 'at', '22:15', 'at an odd hour');
select tests.eq((select sum((w ->> 'days')::int) from i, jsonb_array_elements(i.v -> 'weekdays') w), (select 6 * count(*) from days), 'every working day is under its weekday');
select tests.eq((v -> 'before' ->> 'came') is not null and (v -> 'now' ->> 'days')::int = 6 * (select count(*) from days where now), true, 'the two months') from i;
select tests.throws($$select public.attendance_trend(gen_random_uuid(), '2026-12-01')$$, 'not_found', 'nobody');
select tests.throws(format('select public.attendance_insight(%L)', m2 + 60), 'invalid_day', 'not a month to come') from n;
select tests.throws($$select public._attendance_news()$$, 'permission denied%', 'the inside is closed');
select tests.logout();
create temp table who as select id from public.attendance_people where full_name = 'Q2';
grant select on who to public;
select tests.login('00000000-0000-0000-0000-000000000541', 'aal1');
select tests.eq((select string_agg(m ->> 'came', ' ') from jsonb_array_elements(public.attendance_trend(who.id, n.m1) -> 'months') m), '510 535', 'one person, from when they came') from n, who;

-- The phone.
select tests.throws($$select public.attendance_save_phone('short')$$, 'invalid_request', 'not an address');
select tests.throws(format('select public.attendance_test_push(%L)', repeat('a', 40)), 'not_found', 'a phone that is not saved');
select public.attendance_save_phone(repeat(chr(96 + i), 40)) from generate_series(1, 7) i;
select tests.logout();
select tests.eq((select count(*) from public.attendance_phones), 5::bigint, 'the newest five');
delete from public.attendance_phones where token <> (select max(token) from public.attendance_phones);

-- Woken once for each thing there is to tell. The office is open since a minute past midnight, whenever this runs.
delete from public.attendance_people where full_name <> 'Q1';
delete from public.attendance_hours where from_day > '2000-01-01';
insert into public.attendance_hours select today, '00:00', 0, '23:59', '{}' from n;
update public.attendance_device set tell_absent_at = null, tell_out_min = null, tell_early = false, tell_no_out = false, tell_summary = false, pushed = '{}', push_day = null, push_looked_at = null;
select tests.eq(public.attendance_to_push(true), '{}'::text[], 'nothing to tell');
update public.attendance_device set tell_absent_at = '00:00';
select tests.eq(public.attendance_to_push(false), '{}'::text[], 'looked at a moment ago');
select tests.eq(cardinality(public.attendance_to_push(true)), 1, 'somebody is not here');
select tests.eq(public.attendance_to_push(true), '{}'::text[], 'told once');
insert into public.attendance_punches (device_no, at, button) select 'q1', now - interval '2 hours', 'break_out' from n where now::time > '03:00';
update public.attendance_device set tell_out_min = 60, push_looked_at = now() - interval '2 minutes';
select tests.eq(cardinality(public.attendance_to_push(false)), 1, 'out too long') from n where now::time > '03:00' and now::time < '23:58';
update public.attendance_device set push_day = push_day - 1;
select tests.eq(cardinality(public.attendance_to_push(true)), 1, 'a new day starts anew') from n where now::time > '03:00' and now::time < '23:58';
select public.attendance_push_done(true, array[(select max(token) from public.attendance_phones)]);
select tests.eq((select push_ok from public.attendance_device) and not exists (select 1 from public.attendance_phones), true, 'a phone that is gone');
select tests.eq(public.attendance_to_push(true), '{}'::text[], 'nobody to wake');

delete from public.attendance_people;
delete from public.attendance_punches;
delete from public.attendance_viewers;
delete from public.attendance_hours where from_day > '2000-01-01';
update public.attendance_device set tell_out_min = 45, tell_early = true, tell_no_out = true, tell_summary = true;

\echo '54_attendance_insight: ok'
