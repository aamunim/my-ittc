-- Staff attendance: the principal as one of the staff.

\set QUIET on
set client_min_messages = warning;

-- A Tuesday whose clock the test sets.
create temp table clock (at time);
insert into clock values ('11:25');
grant select on clock to public;
create or replace function public._attendance_now() returns timestamp language sql stable set search_path = '' as $$ select date '2027-03-02' + (select at from pg_temp.clock) $$;
delete from public.attendance_hours where from_day > '2000-01-01';
update public.attendance_hours set starts = '09:00', ends = '17:00', late_after = 10;
update public.attendance_device set key_hash = repeat('a', 64), guess = true, once_min = 2, out_ask = true, out_late_ask = true, out_grace_min = 5, tell_late_back = true,
  tell_out_min = 30, tell_early = true, tell_no_out = true, tell_absent_at = '10:15', staff_ask = true;
update public.attendance_people set to_day = '2027-02-01' where to_day is null;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000691', 'p-69@principal.invalid'),
  ('00000000-0000-0000-0000-000000000692', 'e-69@staff-app.invalid');
delete from public.attendance_viewers;
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000691', 'Test Principal', 'p69@example.com', false);
insert into public.attendance_people (full_name, post, device_no, from_day) select 'S' || i, '', '69' || i, '2027-02-20' from generate_series(1, 2) i;
create temp table p as select full_name as n, id from public.attendance_people where full_name ~ '^S\d$';
grant select on p to public;
insert into public.attendance_staff (person_id, user_id, login, must_change) select id, '00000000-0000-0000-0000-000000000692', '01710000069', false from p where n = 'S2';
insert into public.attendance_phones (token, user_id) values (repeat('g', 30), '00000000-0000-0000-0000-000000000691');
create function pg_temp.look(p_no text, p_at time) returns void language sql as $$
  select public.attendance_receive(repeat('a', 64), jsonb_build_array(jsonb_build_object('no', p_no, 'at', date '2027-03-02' + p_at)), false) $$;
create function pg_temp.keys(p_n text) returns bigint language sql as $$ select count(*) from unnest(public._attendance_news()) k where k like '%' || (select id from p where n = p_n) || '%' $$;
select pg_temp.look('691', '08:52'), pg_temp.look('692', '08:55'), pg_temp.look('691', '11:20');

-- Not said yet who they are.
select tests.eq(cardinality(public.attendance_outs_to_push()), 0, 'nobody to ask');
select tests.login('00000000-0000-0000-0000-000000000691', 'aal1');
select tests.eq(public.attendance_day() -> 'me', 'null'::jsonb, 'nobody yet');
select tests.throws($$select public.attendance_my_day()$$, 'not_found', 'no day of their own yet');
select public.attendance_mark(id, '2027-02-24', null, 'leave', null, null, 'Fever', 'medical') from p where n = 'S1';
select public.attendance_mark(id, '2027-02-24', null, 'leave', null, null, 'Cold', 'medical') from p where n = 'S2';
select tests.throws($$select public.attendance_save_me('00000000-0000-0000-0000-000000000691')$$, 'not_found', 'one of the list');
select public.attendance_save_me(id) from p where n = 'S2';
select tests.eq(jsonb_path_query_array(public.attendance_month('2027-02-01'), '$.self[*].name'), '["S2"]'::jsonb, 'picked by mistake');
select public.attendance_save_me(id) from p where n = 'S1';
select tests.eq(jsonb_path_query_array(public.attendance_month('2027-02-01'), '$.self[*].name'), '["S1"]'::jsonb, 'what was written before is theirs, and the other''s is not any more');
select tests.eq(public.attendance_day() ->> 'me', id::text, 'who they are') from p where n = 'S1';
select tests.eq(public.attendance_settings() ->> 'me', id::text, 'in the settings too') from p where n = 'S1';
select tests.eq(jsonb_path_query_array(public.attendance_tasks(), '$.people[*].name'), '["S2"]'::jsonb, 'no tasks for themselves');
select tests.logout();
select tests.login('00000000-0000-0000-0000-000000000692', 'aal1');
select tests.throws($$select public.attendance_save_me((select id from p where n = 'S2'))$$, 'not_principal', 'not for the staff');
select tests.logout();

-- Going out.
select tests.eq(public.attendance_outs_to_push(), array[repeat('g', 30)], 'the principal''s own phone is woken');
update clock set at = '12:10';
select pg_temp.look('692', '11:30');
select tests.eq(pg_temp.keys('S1') || ' ' || pg_temp.keys('S2'), '0 1', 'out too long: told of the others only');
select tests.login('00000000-0000-0000-0000-000000000691', 'aal1');
select tests.eq((x ->> 'out') || (x ->> 'needs'), '11:20why', 'asked why') from (select public.attendance_my_day() -> 'outings' -> 0 as x) q;
select public.attendance_my_out('11:20', 'Bank', '', '12:30');
select tests.eq((x ->> 'reason') || (x ->> 'until') || coalesce(x ->> 'denied', '-'), 'Bank12:30-', 'written, and nobody has to allow it') from (select public.attendance_my_day() -> 'outings' -> 0 as x) q;
select tests.logout();
update clock set at = '12:50';
select tests.eq(pg_temp.keys('S1'), 0::bigint, 'late back: not told of themselves');
select pg_temp.look('691', '12:50');
select tests.login('00000000-0000-0000-0000-000000000691', 'aal1');
select public.attendance_my_out_late('11:20', 'Traffic');
select tests.logout();
update clock set at = '14:01';
select pg_temp.look('691', '14:00');
select tests.login('00000000-0000-0000-0000-000000000691', 'aal1');
select tests.throws($$select public.attendance_my_not_out('14:00', ' ')$$, 'reason_needed', 'what happened has to be written');
select public.attendance_my_not_out('14:00', 'Only looked');
select tests.eq(jsonb_array_length(public.attendance_my_day() -> 'outings'), 1, 'it counts at once');
select tests.eq(public.attendance_my_day() -> 'day' ->> 'state', 'in', 'inside');
select tests.logout();
select tests.eq((select count(*) from public.attendance_punches where device_no = '691' and at = '2027-03-02 14:00'), 1::bigint, 'the device''s record stays');

-- One of the staff still asks.
select tests.login('00000000-0000-0000-0000-000000000692', 'aal1');
select public.attendance_my_not_out('11:30');
select tests.logout();
select tests.login('00000000-0000-0000-0000-000000000691', 'aal1');
select tests.eq((select count(*) from jsonb_array_elements(public.attendance_day() -> 'outings') x where x ->> 'denied' = 'asked'), 1::bigint, 'asked, without a reason too');
select public.attendance_answer_out((x ->> 'id')::bigint, true) from jsonb_array_elements(public.attendance_day() -> 'outings') x where x ->> 'denied' = 'asked';

-- What they set for themselves is marked; for others not.
select public.attendance_mark(id, '2027-03-01', '2027-03-01', 'duty', null, null, 'Board office') from p;
select public.attendance_add_time(id, '2027-03-02', '08:40', 'in', 'The device was off') from p;
select tests.eq((select string_agg(concat_ws(' ', x ->> 'name', x ->> 'from', x ->> 'what', x ->> 'at', x ->> 'why'), ', ' order by n) from jsonb_array_elements(public.attendance_month('2027-03-01') -> 'self') with ordinality e(x, n)),
  'S1 2027-03-01 duty Board office, S1 2027-03-02 time 08:40 The device was off, S1 2027-03-02 not_out 14:00 Only looked', 'by themselves');
select tests.eq((select string_agg(n || (d ->> 'by_self') || (e -> 'times' -> 0 ->> 'by_self'), ' ' order by n) from p, lateral (select public.attendance_person(id, '2027-03-01') -> 'days' -> 0 as d, public.attendance_person(id, '2027-03-01') -> 'days' -> 1 as e) q),
  'S1truetrue S2falsefalse', 'on the day''s page');
select public.attendance_mark(id, '2027-03-01', null, 'device') from p where n = 'S1';
select tests.eq(jsonb_array_length(public.attendance_month('2027-03-01') -> 'self'), 2, 'taken back');
select public.attendance_mark(id, '2027-03-01', null, 'present', '09:00', '17:05', 'Forgot') from p where n = 'S1';
select tests.eq((d ->> 'by_self') || (d -> 'times' -> 0 ->> 'by_self') || (d ->> 'went'), 'truetrue17:05', 'a whole day corrected') from p, lateral (select public.attendance_person(id, '2027-03-01') -> 'days' -> 0 as d) q where n = 'S1';
select public.attendance_remove_person(id) from p where n = 'S1';
select tests.eq(public.attendance_day() -> 'me', 'null'::jsonb, 'off the list');
select tests.throws($$select public.attendance_my_day()$$, 'not_found', 'nor a day of their own');
select tests.logout();

-- Their account goes: what was marked stays so.
update public.attendance_people set to_day = null where full_name = 'S1';
delete from public.attendance_viewers;
delete from auth.users where id = '00000000-0000-0000-0000-000000000691';
select tests.eq(jsonb_array_length(public._attendance_self_json('2027-03-01', '2027-03-31')), 3, 'marked for good');
