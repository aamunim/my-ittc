-- Staff attendance: why somebody went out, and until when.

\set QUIET on
set client_min_messages = warning;

-- A Monday whose clock the test sets.
create temp table clock (at time);
insert into clock values ('11:25');
grant select on clock to public;
create or replace function public._attendance_now() returns timestamp language sql stable set search_path = '' as $$ select date '2027-03-01' + (select at from pg_temp.clock) $$;
delete from public.attendance_hours where from_day > '2000-01-01';
update public.attendance_device set key_hash = repeat('a', 64), guess = true, once_min = 2;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000661', 'p-66@principal.invalid'),
  ('00000000-0000-0000-0000-000000000662', 'e-66@staff-app.invalid');
delete from public.attendance_viewers;
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000661', 'Test Principal', 'p66@example.com', false);
insert into public.attendance_people (full_name, post, phone, device_no, from_day) select 'O' || i, '', '0171000000' || i, '66' || i, '2027-02-01' from generate_series(1, 3) i;
create temp table p as select full_name as n, id from public.attendance_people where full_name ~ '^O\d$';
grant select on p to public;
insert into public.attendance_staff (person_id, user_id, login, must_change) select id, '00000000-0000-0000-0000-000000000662', '01710000001', false from p where n = 'O1';
insert into public.attendance_staff_phones (token, person_id) select repeat('f', 30), id from p where n = 'O1';
create function pg_temp.look(p_no text, p_at time, p_button text default null) returns void language sql as $$
  select public.attendance_receive(repeat('a', 64), jsonb_build_array(jsonb_build_object('no', p_no, 'at', date '2027-03-01' + p_at, 'button', p_button)), false) $$;
select pg_temp.look('661', '08:52'), pg_temp.look('662', '08:55'), pg_temp.look('663', '08:58');
select tests.eq(cardinality(public.attendance_outs_to_push()), 0, 'coming is nothing to write about');
select pg_temp.look('661', '11:20');
select tests.eq(cardinality(public.attendance_outs_to_push()), 1, 'going out wakes their phone');

create function pg_temp.mine() returns jsonb language sql as $$ select public.attendance_my_day() -> 'outings' -> -1 $$;
grant execute on function pg_temp.mine() to public;
select tests.login('00000000-0000-0000-0000-000000000662', 'aal1');
select tests.eq((x ->> 'out') || (x ->> 'needs') || (x ->> 'min'), '11:20why5', 'asked why') from pg_temp.mine() x;
select tests.eq(public.attendance_my_day() -> 'out_rules' -> 'reasons' ->> 1, 'Bank', 'reasons to pick from');
select tests.throws($$select public.attendance_my_out('11:20', ' ', '', '12:20')$$, 'reason_needed', 'a reason');
select tests.throws($$select public.attendance_my_out('11:20', 'Bank')$$, 'until_needed', 'and until when');
select tests.throws($$select public.attendance_my_out('11:20', 'Bank', '', '11:25')$$, 'until_passed', 'a time to come');
select tests.throws($$select public.attendance_my_out('11:21', 'Bank', '', '12:20')$$, 'not_found', 'only a real going out');
select tests.throws($$select public.attendance_answer_out(1, true)$$, 'not_principal', 'the principal answers');
select tests.throws($$select public.attendance_out_month('2027-03-01')$$, 'not_principal', 'not everyone''s');
select public.attendance_my_out('11:20', 'Bank', '', '23:58');
select tests.eq(coalesce(x ->> 'late_min', '-'), '-', 'the minutes allowed do not go round midnight') from pg_temp.mine() x;
select public.attendance_my_out('11:20', ' Bank ', ' Salary ', '12:20');
select tests.eq((x ->> 'reason') || (x ->> 'note') || (x ->> 'until') || coalesce(x ->> 'needs', '-') || (x ->> 'more'), 'BankSalary12:20-0', 'written') from pg_temp.mine() x;
select tests.logout();
update clock set at = '12:22';
select tests.eq(public._attendance_news() && array(select 'late_back ' || id || ' 11:20:00' from p where n = 'O1'), false, 'some minutes are allowed');
select tests.eq((select count(*) from unnest(public._attendance_news()) k where k like 'out %'), 0::bigint, 'who said until when is not out too long');
select tests.login('00000000-0000-0000-0000-000000000662', 'aal1');
select public.attendance_my_out('11:20', 'Bank', 'Salary', '12:40');
select tests.eq((x ->> 'until') || (x ->> 'more'), '12:401', 'more time, counted') from pg_temp.mine() x;
select public.attendance_my_out('11:20', 'Bank', 'Salaries', '12:40');
select tests.eq((x ->> 'note') || (x ->> 'more'), 'Salaries1', 'other words are not more time') from pg_temp.mine() x;
select tests.logout();
update clock set at = '12:50';
select tests.ok(public._attendance_news() @> array(select 'late_back ' || id || ' 11:20:00' from p where n = 'O1'), 'the principal hears who is late back');
select tests.login('00000000-0000-0000-0000-000000000662', 'aal1');
select tests.eq((x ->> 'late_min') || coalesce(x ->> 'needs', '-'), '10-', 'late, but not asked before they are back') from pg_temp.mine() x;
select tests.throws($$select public.attendance_my_out('11:20', 'Bank', '', '13:30')$$, 'out_late', 'too late for more time');
select tests.throws($$select public.attendance_my_out('11:20', 'Bank', '', null, true)$$, 'out_late', 'nor for not coming back');
select tests.throws($$select public.attendance_my_out_late('11:20', 'Traffic')$$, 'invalid_request', 'still out');
select tests.logout();
update clock set at = '13:05';
select pg_temp.look('661', '13:05');
select tests.eq(cardinality(public.attendance_outs_to_push()), 1, 'back late wakes their phone');
select tests.login('00000000-0000-0000-0000-000000000662', 'aal1');
select tests.eq((x ->> 'back') || (x ->> 'late_min') || (x ->> 'needs') || (x ->> 'min'), '13:0525late105', 'asked why it took longer') from pg_temp.mine() x;
select public.attendance_my_out_late('11:20', 'Traffic', 'Rain');
select tests.eq((x ->> 'late_reason') || (x ->> 'late_note') || coalesce(x ->> 'needs', '-'), 'TrafficRain-', 'written') from pg_temp.mine() x;
select tests.logout();

-- A look by mistake.
update clock set at = '14:01';
select pg_temp.look('661', '14:00');
select tests.login('00000000-0000-0000-0000-000000000662', 'aal1');
select public.attendance_my_not_out('14:00', 'Only looked');
select tests.eq((x ->> 'denied') || coalesce(x ->> 'needs', '-'), 'asked-', 'waits for the principal') from pg_temp.mine() x;
select tests.throws($$select public.attendance_my_not_out('14:00')$$, 'already_answered', 'once');
select tests.logout();
select tests.login('00000000-0000-0000-0000-000000000661', 'aal1');
create temp table d as select (x ->> 'id')::bigint as id, x ->> 'name' as name from jsonb_array_elements(public.attendance_day() -> 'outings') x where x ->> 'denied' = 'asked';
select tests.eq(name, 'O1', 'the principal sees who') from d;
select tests.eq(public.attendance_answer_out(id, true), array(select p.id from p where n = 'O1'), 'agreed') from d;
select tests.throws(format('select public.attendance_answer_out(%s, false)', id), 'already_answered', 'once') from d;
select tests.eq(jsonb_array_length(public.attendance_day() -> 'outings'), 1, 'it is no going out any more');
select tests.eq((select x ->> 'state' from jsonb_array_elements(public.attendance_day() -> 'people') x where x ->> 'name' = 'O1'), 'in', 'they are inside');
select tests.eq((select count(*) from public.attendance_times('2027-03-01') t, jsonb_array_elements(t -> 'times') x where x ->> 'at' = '14:00'), 0::bigint, 'nor in the list of times');
select tests.logout();
select tests.eq((select count(*) from public.attendance_punches where device_no = '661' and at = '2027-03-01 14:00'), 1::bigint, 'the device''s record stays');

-- Leaving by the button, before the end; and late in the day.
update clock set at = '15:00';
select pg_temp.look('662', '14:30', 'out');
select tests.login('00000000-0000-0000-0000-000000000661', 'aal1');
select tests.eq((x ->> 'gone') || (x ->> 'needs'), 'truewhy', 'leaving early is asked about too') from jsonb_array_elements(public.attendance_day() -> 'outings') x where x ->> 'name' = 'O2';
select public.attendance_save_outs(true, false, 0, true, array[' Bank ', 'Bank', '', 'Field work']);
select tests.eq(public.attendance_settings() -> 'out_rules' -> 'reasons', '["Bank", "Field work"]'::jsonb, 'own reasons');
select tests.throws($$select public.attendance_save_outs(true, true, 5, true, array[' '])$$, 'invalid_request', 'one reason at least');
select tests.throws($$select public.attendance_save_outs(true, true, 61, true, array['x'])$$, 'invalid_request', 'an hour at most');
select tests.logout();
update clock set at = '17:30';
select pg_temp.look('663', '16:55'), pg_temp.look('661', '17:05');
select tests.login('00000000-0000-0000-0000-000000000661', 'aal1');
create temp table m as select public.attendance_out_month('2027-03-15') as v;
select tests.throws($$select public.attendance_out_month('2027-04-01')$$, 'invalid_day', 'no month to come');
select tests.eq(v -> 'people' -> 0, jsonb_build_object('id', (select id from p where n = 'O1'), 'name', 'O1', 'times', 1, 'min', 105, 'late', 1, 'none', 0), 'by person') from m;
select tests.eq((v -> 'people' -> 1 ->> 'name') || (v -> 'people' -> 1 ->> 'min') || (v -> 'people' -> 1 ->> 'none'), 'O21501', 'until the end of the office') from m;
select tests.eq(jsonb_array_length(v -> 'outings'), 2, 'the last minutes and the leaving are none') from m;
select tests.eq((v -> 'reasons' -> 0 ->> 'reason') || (v -> 'reasons' -> 1 ->> 'times'), 'Bank1', 'no reason comes last') from m;
select tests.eq(jsonb_array_length(public.attendance_person(id, '2027-03-01') -> 'days' -> 0 -> 'outings'), 1, 'on the day''s page') from p where n = 'O1';
select tests.logout();

select tests.login_anon();
select tests.throws($$select public.attendance_my_out('11:20', 'x')$$, 'permission denied%', 'anon');
select tests.logout();

-- As it was, for the tests after this one.
create or replace function public._attendance_now() returns timestamp language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Dhaka')::timestamp $$;
update public.attendance_device set out_grace_min = 5, out_late_ask = true, out_reasons = array['Office work', 'Bank', 'Doctor', 'Personal', 'Prayer'];
delete from public.attendance_viewers;
