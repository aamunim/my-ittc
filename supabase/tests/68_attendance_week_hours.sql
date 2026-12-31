-- Staff attendance: each day of the week its own office time.

\set QUIET on
set client_min_messages = warning;

create temp table clock (at timestamp);
-- A Thursday.
insert into clock values ('2027-04-01 12:00');
grant select on clock to public;
create or replace function public._attendance_now() returns timestamp language sql stable set search_path = '' as $$ select at from pg_temp.clock $$;
delete from public.attendance_hours where from_day > '2000-01-01';
update public.attendance_hours set starts = '09:00', late_after = 10, ends = '17:00', weekly_off = '{}', day_starts = null, day_ends = null;
delete from public.attendance_people;
delete from public.attendance_holidays;
update public.attendance_device set key_hash = repeat('a', 64), guess = true, once_min = 2, tell_absent_at = '10:15', tell_out_min = null, tell_early = false, tell_no_out = false, tell_summary = true;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000681', 'p-68@principal.invalid');
delete from public.attendance_viewers;
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000681', 'Test Principal', 'p68@example.com', false);
insert into public.attendance_people (full_name, post, phone, device_no, from_day) values ('W1', '', '01710000681', '681', '2027-03-01'), ('W2', '', '01710000682', '682', '2027-03-01');
create temp table p as select full_name as n, id from public.attendance_people where full_name ~ '^W\d$';
grant select on p to public;
create function pg_temp.look(p_no text, p_at timestamp, p_button text default null) returns void language sql as $$
  select public.attendance_receive(repeat('a', 64), jsonb_build_array(jsonb_build_object('no', p_no, 'at', p_at, 'button', p_button)), false) $$;
create function pg_temp.of(p_n text, p_day date) returns public._attendance_day_row language sql as $$
  select r from p, public._attendance_rows(p_day, p_day, p.id) r where p.n = p_n $$;

select tests.login('00000000-0000-0000-0000-000000000681', 'aal1');
select tests.eq(jsonb_array_length(public.attendance_settings() -> 'hours' -> 'days'), 7, 'seven days, alike until set');
select tests.eq(public.attendance_settings() -> 'hours' -> 'days' -> 5 ->> 'starts', '09:00', 'as the week was');
-- Friday and Saturday from two in the afternoon, Tuesday closed.
select public.attendance_save_week(array['09:00','09:00','09:00','09:00','09:00','14:00','14:30']::time[], array['17:00','17:00','17:00','17:00','17:00','18:00','19:00']::time[], 10, array[2, 2]);
select tests.eq(h ->> 'starts' || (h ->> 'ends') || (h -> 'days' -> 5 ->> 'starts') || (h -> 'days' -> 6 ->> 'ends') || (h ->> 'weekly_off'), '09:0017:0014:0019:00[2]', 'today''s own, and every day''s') from (select public.attendance_settings() -> 'hours' as h) x;
select tests.throws($$select public.attendance_save_week(array['09:00']::time[], array['17:00']::time[], 10, '{}')$$, 'invalid_time', 'all seven');
select tests.throws($$select public.attendance_save_week(array_fill('09:00'::time, array[7]), array['17:00','17:00','17:00','17:00','17:00','09:00','17:00']::time[], 10, '{}')$$, 'invalid_time', 'each ends after it starts');
select tests.throws($$select public.attendance_save_week(array_fill('09:00'::time, array[7]), array_fill('17:00'::time, array[7]), 10, array[0,1,2,3,4,5,6])$$, 'invalid_request', 'some day is open');
-- An app from before: a change of something else leaves the days alone.
select public.attendance_save_hours('09:00', 15, '17:00', array[2]);
select tests.eq(public.attendance_settings() -> 'hours' -> 'days' -> 5 ->> 'starts', '14:00', 'the days stay');
select tests.logout();
select tests.eq((select starts from public._attendance_hours_on('2027-03-26')), '09:00'::time, 'the Friday before keeps its time');

-- The Friday.
update clock set at = '2027-04-02 10:30';
select tests.eq(public._attendance_news(), '{}'::text[], 'nobody is missed before the office begins');
select tests.eq((pg_temp.of('W2', '2027-04-02')).status, 'waiting', 'nor absent');
update clock set at = '2027-04-02 14:14';
select tests.eq(public._attendance_news(), '{}'::text[], 'nor in the minutes allowed');
select pg_temp.look('681', '2027-04-02 14:10');
update clock set at = '2027-04-02 14:15';
select tests.eq(public._attendance_news(), array['absent'], 'then it is told');
select tests.eq((pg_temp.of('W1', '2027-04-02')).status, 'on_time', 'by Friday''s start');
select pg_temp.look('682', '2027-04-02 14:20');
select tests.eq((pg_temp.of('W2', '2027-04-02')).status || (pg_temp.of('W2', '2027-04-02')).late_min, 'late20', 'late by Friday''s start');
update clock set at = '2027-04-02 17:35';
select pg_temp.look('682', '2027-04-02 17:30', 'out');
select tests.eq((pg_temp.of('W2', '2027-04-02')).early_min, 30, 'early by Friday''s end');
select tests.eq((select count(*) from public._attendance_outings('2027-04-02', '2027-04-02')), 1::bigint, 'and out before it');
select tests.eq(public._attendance_news(), '{}'::text[], 'the day is not over at five');
update clock set at = '2027-04-02 18:10';
select tests.ok('summary' = any (public._attendance_news()), 'but after six');

-- A new time for a month is not coming later.
update clock set at = '2027-05-01 08:00';
select tests.login('00000000-0000-0000-0000-000000000681', 'aal1');
select public.attendance_save_week(array_fill('10:00'::time, array[7]), array_fill('15:00'::time, array[7]), 10, '{}');
select tests.logout();
-- Sundays to Thursdays.
update clock set at = '2027-04-15 20:00';
select pg_temp.look('681', d + time '09:00'), pg_temp.look('682', d + time '09:00') from generate_series(timestamp '2027-04-04', '2027-04-15', '1 day') d where extract(dow from d) < 5;
update clock set at = '2027-05-13 20:00';
select pg_temp.look('681', d + time '10:00'), pg_temp.look('682', d + time '10:30') from generate_series(timestamp '2027-05-02', '2027-05-13', '1 day') d where extract(dow from d) < 5;
select tests.login('00000000-0000-0000-0000-000000000681', 'aal1');
create function pg_temp.later(p_n text) returns bigint language sql as $$
  select count(*) from jsonb_array_elements(public.attendance_insight('2027-05-01') -> 'people') x, jsonb_array_elements(x -> 'finds') f where x ->> 'name' = p_n and f ->> 'kind' = 'later' $$;
select tests.eq(pg_temp.later('W1'), 0::bigint, 'on time by the new hours');
select tests.eq(pg_temp.later('W2'), 1::bigint, 'later by the new hours');
-- One time for all again.
select public.attendance_save_hours('08:00', 10, '16:00', '{}');
select tests.eq(public.attendance_settings() -> 'hours' -> 'days' -> 5 ->> 'starts', '08:00', 'an app from before sets all days');
select tests.logout();
select tests.login_anon();
select tests.throws($$select public.attendance_save_week('{}', '{}', 0, '{}')$$, 'permission denied%', 'anon');
select tests.logout();

-- As it was, for the tests after this one.
create or replace function public._attendance_now() returns timestamp language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Dhaka')::timestamp $$;
update public.attendance_device set tell_absent_at = null, tell_summary = false;
delete from public.attendance_viewers;
delete from public.attendance_people where full_name ~ '^W\d$';

\echo '68_attendance_week_hours: ok'
