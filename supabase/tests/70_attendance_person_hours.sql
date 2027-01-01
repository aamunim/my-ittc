-- Staff attendance: an office time of one's own.

\set QUIET on
set client_min_messages = warning;

create temp table clock (at timestamp);
-- A Thursday.
insert into clock values ('2027-04-01 08:00');
grant select on clock to public;
create or replace function public._attendance_now() returns timestamp language sql stable set search_path = '' as $$ select at from pg_temp.clock $$;
delete from public.attendance_hours where from_day > '2000-01-01';
update public.attendance_hours set starts = '09:00', late_after = 10, ends = '17:00', weekly_off = '{5}', day_starts = null, day_ends = null;
delete from public.attendance_people;
delete from public.attendance_holidays;
update public.attendance_device set key_hash = repeat('a', 64), guess = true, once_min = 2, tell_absent_at = '10:15', tell_out_min = null, tell_early = true, tell_no_out = false, tell_summary = true, out_ask = true;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000701', 'p-70@principal.invalid');
delete from public.attendance_viewers;
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000701', 'Test Principal', 'p70@example.com', false);
insert into public.attendance_people (full_name, post, phone, device_no, from_day) values ('H1', '', '01710000701', '701', '2027-03-01'), ('H2', '', '01710000702', '702', '2027-03-01');
create temp table p as select full_name as n, id from public.attendance_people where full_name ~ '^H\d$';
grant select on p to public;
create function pg_temp.look(p_no text, p_at timestamp, p_button text default null) returns void language sql as $$
  select public.attendance_receive(repeat('a', 64), jsonb_build_array(jsonb_build_object('no', p_no, 'at', p_at, 'button', p_button)), false) $$;
create function pg_temp.of(p_n text, p_day date) returns public._attendance_day_row language sql security definer as $$
  select r from p, public._attendance_rows(p_day, p_day, p.id) r where p.n = p_n $$;
create function pg_temp.id(p_n text) returns uuid language sql as $$ select id from p where n = p_n $$;
create function pg_temp.own(p_n text) returns jsonb language sql as $$
  select x -> 'hours' from jsonb_array_elements(public.attendance_settings() -> 'people') x where x ->> 'name' = p_n $$;
grant execute on function pg_temp.id(text), pg_temp.own(text), pg_temp.of(text, date) to public;

select tests.login('00000000-0000-0000-0000-000000000701', 'aal1');
select tests.eq(pg_temp.own('H2'), 'null'::jsonb, 'as the office until set');
select tests.eq(public.attendance_settings() -> 'reach', public.attendance_settings() -> 'hours', 'and nobody reaches beyond it');
-- H2 from two in the afternoon till eight, off on Mondays, here on Fridays.
select public.attendance_save_own_hours(pg_temp.id('H2'), array_fill('14:00'::time, array[7]), array_fill('20:00'::time, array[7]), array[1, 1]);
select tests.eq(h ->> 'starts' || (h ->> 'ends') || (h ->> 'weekly_off') || (h ->> 'late_after'), '14:0020:00[1]10', 'their own') from (select pg_temp.own('H2') as h) x;
select tests.eq(pg_temp.own('H1'), 'null'::jsonb, 'the others as before');
select tests.eq(h ->> 'starts' || (h ->> 'ends') || (h ->> 'weekly_off') || (h -> 'days' -> 5 ->> 'starts'), '09:0020:00[]14:00', 'from the first to the last') from (select public.attendance_settings() -> 'reach' as h) x;
select tests.throws($$select public.attendance_save_own_hours(pg_temp.id('H1'), array['09:00']::time[], array['17:00']::time[], '{}')$$, 'invalid_time', 'all seven');
select tests.throws($$select public.attendance_save_own_hours(pg_temp.id('H1'), null, null, '{}')$$, 'invalid_time', 'all or none');
select tests.throws($$select public.attendance_save_own_hours(pg_temp.id('H1'), array_fill('09:00'::time, array[7]), array_fill('09:00'::time, array[7]), '{}')$$, 'invalid_time', 'each ends after it starts');
select tests.throws($$select public.attendance_save_own_hours(pg_temp.id('H1'), array_fill('09:00'::time, array[7]), array_fill('17:00'::time, array[7]), array[0,1,2,3,4,5,6])$$, 'invalid_request', 'some day is open');
select tests.throws($$select public.attendance_save_own_hours(gen_random_uuid(), null, null, null)$$, 'not_found', 'nobody');
-- Leave: Friday counts for them, Monday does not.
select tests.eq(public.attendance_leave_count(pg_temp.id('H2'), '2027-04-02', '2027-04-05', 'casual') ->> 'days', '["2027-04-02", "2027-04-03", "2027-04-04"]', 'by their own days');
select tests.eq(public.attendance_leave_count(pg_temp.id('H1'), '2027-04-02', '2027-04-05', 'casual') ->> 'days', '["2027-04-03", "2027-04-04", "2027-04-05"]', 'and by the office''s');
select tests.logout();
select tests.eq((select starts from public._attendance_hours_of(pg_temp.id('H2'), '2027-03-31')), '09:00'::time, 'the days before keep theirs');

-- The Thursday. H1 came; H2 is not missed until their time.
select pg_temp.look('701', '2027-04-01 09:00');
update clock set at = '2027-04-01 10:30';
select tests.eq(public._attendance_news(), '{}'::text[], 'not missed in the morning');
update clock set at = '2027-04-01 14:10';
select tests.eq(public._attendance_news(), array['absent 14:10'], 'told of by itself');
update clock set at = '2027-04-01 16:00';
select pg_temp.look('702', '2027-04-01 14:30'), pg_temp.look('702', '2027-04-01 15:30');
select tests.eq((pg_temp.of('H2', '2027-04-01')).status || (pg_temp.of('H2', '2027-04-01')).late_min, 'late30', 'late by their start');
update clock set at = '2027-04-01 17:20';
select pg_temp.look('701', '2027-04-01 17:05'), pg_temp.look('702', '2027-04-01 17:10');
update clock set at = '2027-04-01 18:10';
select pg_temp.look('702', '2027-04-01 18:00');
select tests.eq((pg_temp.of('H1', '2027-04-01')).state, 'left', 'the office''s day is over');
select tests.eq((pg_temp.of('H2', '2027-04-01')).state, 'out', 'theirs is not');
select tests.eq((select count(*) from public._attendance_outings('2027-04-01', '2027-04-01', pg_temp.id('H2')) where not gone), 2::bigint, 'going out after five is asked about');
select tests.ok(not 'summary' = any (public._attendance_news()), 'the day in short waits for the last one');
update clock set at = '2027-04-01 20:10';
select pg_temp.look('702', '2027-04-01 18:30'), pg_temp.look('702', '2027-04-01 19:30', 'out');
select tests.eq((pg_temp.of('H2', '2027-04-01')).early_min, 30, 'early by their end');
select tests.ok('summary' = any (public._attendance_news()), 'and then it comes');

-- Friday: the office is closed, H2 works.
update clock set at = '2027-04-02 13:00';
select tests.login('00000000-0000-0000-0000-000000000701', 'aal1');
select tests.eq(public.attendance_day() ->> 'off_why', null, 'not a holiday of all');
select tests.eq((select string_agg((x ->> 'name') || (x ->> 'status') || (x ->> 'starts'), ' ' order by x ->> 'name') from jsonb_array_elements(public.attendance_day() -> 'people') x), 'H1off09:00 H2waiting14:00', 'each by their own');
-- As the office again from today on.
select public.attendance_save_own_hours(pg_temp.id('H2'), null, null, null);
select tests.eq(pg_temp.own('H2'), 'null'::jsonb, 'as the office again');
select tests.eq(public.attendance_day() ->> 'off_why', 'Weekly holiday', 'and everyone is off');
select tests.eq((pg_temp.of('H2', '2027-04-01')).status, 'late', 'yesterday stays by what it was');
select tests.logout();
select tests.login_anon();
select tests.throws($$select public.attendance_save_own_hours(null, null, null, null)$$, 'permission denied%', 'anon');
select tests.logout();

-- As it was, for the tests after this one.
create or replace function public._attendance_now() returns timestamp language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Dhaka')::timestamp $$;
update public.attendance_device set tell_absent_at = null, tell_summary = false, tell_early = false;
delete from public.attendance_viewers;
delete from public.attendance_people where full_name ~ '^H\d$';

\echo '70_attendance_person_hours: ok'
