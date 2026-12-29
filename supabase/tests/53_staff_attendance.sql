-- Staff attendance: the device writes, the principal alone reads and corrects.

\set QUIET on
set client_min_messages = warning;

create temp table n as select public._attendance_now() as now, public._attendance_now()::date as today;
grant select on n to public;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-000000000531', 'p-1@principal.invalid'),
  ('00000000-0000-0000-0000-000000000532', 'p-2@principal.invalid'),
  ('00000000-0000-0000-0000-000000000533', 'someone@example.com');

-- The panel's part: a super admin, with a fresh code.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.staff_attendance_status()$$, '%', 'accounts cannot see the set-up');
select tests.throws($$select public.staff_attendance_viewer_saved('00000000-0000-0000-0000-000000000531', 'P', 'p@example.com')$$, '%', 'accounts cannot make the sign-in');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.eq(public.staff_attendance_status() -> 'viewer', 'null'::jsonb, 'nobody yet');
select tests.throws($$select public.staff_attendance_viewer_saved('00000000-0000-0000-0000-000000000533', 'P', 'p@example.com')$$,
  'not_a_principal_account', 'only an account made for it');
select tests.eq(public.staff_attendance_viewer_saved('00000000-0000-0000-0000-000000000532', 'Old Principal', 'old@example.com'), null::uuid, 'the first');
select tests.eq(public.staff_attendance_viewer_saved('00000000-0000-0000-0000-000000000531', 'Test Principal', ' P@Example.com '),
  '00000000-0000-0000-0000-000000000532'::uuid, 'the new one takes the place');
select public.staff_attendance_device_key(repeat('a', 64));
select tests.eq(public.staff_attendance_status() ->> 'device_set', 'true', 'the device has an address');
select tests.throws($$select public.attendance_day()$$, 'not_principal', 'a super admin does not see attendance');
select tests.throws($$select count(*) from public.attendance_punches$$, 'permission denied%', 'nor the table');
select tests.logout();

-- Signing in.
select tests.throws($$select public.attendance_receive(repeat('b', 64), '[]', true)$$, 'not_found', 'an unknown address');
select tests.eq(public.attendance_login_begin('nobody@example.com', 'ip1') -> 'email', 'null'::jsonb, 'an unknown email');
do $$
declare v jsonb;
begin
  for i in 1..5 loop
    v := public.attendance_login_begin('p@example.com', 'ip1');
    v := public.attendance_login_result((v ->> 'try_id')::bigint, false);
  end loop;
  perform tests.eq(v ->> 'locked_for', '900', 'the fifth wrong password locks');
end $$;
select tests.throws($$select public.attendance_login_begin('p@example.com', 'ip1')$$, 'account_locked', 'locked');
update public.attendance_viewers set locked_until = null;
select tests.eq((public.attendance_login_result((public.attendance_login_begin('P@example.com', 'ip1') ->> 'try_id')::bigint, true)) ->> 'must_change',
  'true', 'the office''s password must be changed');
select tests.login('00000000-0000-0000-0000-000000000531', 'aal1');
select tests.throws($$select public.attendance_day()$$, 'password_change_required', 'not before it is');
select tests.logout();
select public.attendance_password_changed('00000000-0000-0000-0000-000000000531');

-- The device: yesterday on time and twice, the day before late; a wild clock counts as now.
update public.attendance_hours set weekly_off = '{}';
select tests.eq(public.attendance_receive(repeat('a', 64), jsonb_build_array(
  jsonb_build_object('no', '7', 'name', 'From Device', 'at', (today - 1) + time '09:10:00'),
  jsonb_build_object('no', '7', 'name', 'From Device', 'at', (today - 1) + time '09:10:00'),
  jsonb_build_object('no', '7', 'at', (today - 1) + time '09:12:00'),
  jsonb_build_object('no', '7', 'at', (today - 2) + time '09:24:30'),
  jsonb_build_object('no', '7', 'at', (today - 2) + time '17:04:00'),
  jsonb_build_object('no', '9', 'name', 'Clock Gone', 'at', '1970-01-01T00:00:00')), false), 5, 'a repeat is one record') from n;
select tests.eq(public.attendance_receive(repeat('a', 64), '[]', true), 0, 'a heartbeat');

select tests.login('00000000-0000-0000-0000-000000000531', 'aal1');
select tests.eq(jsonb_array_length(public.attendance_settings() -> 'unknown'), 2, 'numbers nobody has yet');
select public.attendance_save_person(null, ' Sample  Teacher ', 'Teacher', '01700-000001', '7');
select public.attendance_save_person(null, 'Sample Clerk', 'Office', null, null);
select tests.throws($$select public.attendance_save_person(null, 'Other', '', null, '7')$$, 'device_no_taken', 'one number, one person');
select tests.eq(jsonb_array_length(public.attendance_settings() -> 'unknown'), 1, 'one is matched');
select tests.logout();
create temp table w as select id, full_name, from_day from public.attendance_people;
grant select on w to public;
select tests.eq((select from_day from w where full_name = 'Sample Teacher'), (select today - 2 from n), 'counts from the first record');

select tests.login('00000000-0000-0000-0000-000000000531', 'aal1');
create function pg_temp.row_of(p_name text, p_day date) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.attendance_day(p_day) -> 'people') x where x ->> 'name' = p_name $$;
select tests.eq(pg_temp.row_of('Sample Teacher', today - 1) ->> 'status', 'on_time', 'ten minutes are allowed') from n;
select tests.eq(pg_temp.row_of('Sample Teacher', today - 1) -> 'went', 'null'::jsonb, 'looking twice is not leaving') from n;
select tests.eq(pg_temp.row_of('Sample Teacher', today - 2) ->> 'late_min', '24', 'late from the start') from n;
select tests.eq(pg_temp.row_of('Sample Teacher', today - 2) ->> 'went', '17:04', 'left') from n;
select tests.eq(pg_temp.row_of('Sample Clerk', today - 1), null::jsonb, 'not on the list then') from n;
select tests.eq(pg_temp.row_of('Sample Clerk', today) ->> 'status', case when now::time < '17:00' then 'waiting' else 'absent' end, 'not here') from n;

-- Corrections stand beside the record.
select tests.throws(format('select public.attendance_mark(%L, %L, null, ''present'')', id, today - 1), 'reason_needed', 'a reason') from w, n where full_name = 'Sample Teacher';
select tests.throws(format('select public.attendance_mark(%L, %L, null, ''present'', ''10:00'', ''09:00'', ''x'')', id, today - 1), 'invalid_time', 'left before coming') from w, n where full_name = 'Sample Teacher';
select tests.throws(format('select public.attendance_mark(%L, %L, null, ''present'', null, null, ''x'')', id, today + 1), 'invalid_day', 'not here tomorrow yet') from w, n where full_name = 'Sample Teacher';
select public.attendance_mark(id, today - 1, null, 'present', null, '17:00', 'Forgot to look') from w, n where full_name = 'Sample Teacher';
select tests.eq(pg_temp.row_of('Sample Teacher', today - 1) ->> 'came', '09:10', 'the device''s time stays') from n;
select tests.eq(pg_temp.row_of('Sample Teacher', today - 1) ->> 'went', '17:00', 'the principal''s is added') from n;
select tests.eq(pg_temp.row_of('Sample Teacher', today - 1) ->> 'corrected', 'true', 'and shown as corrected') from n;
select public.attendance_mark(id, today - 1, null, 'device') from w, n where full_name = 'Sample Teacher';
select tests.eq(pg_temp.row_of('Sample Teacher', today - 1) ->> 'corrected', 'false', 'taken back') from n;
select public.attendance_mark(id, today, today + 2, 'leave', null, null, 'Ill') from w, n where full_name = 'Sample Clerk';
select tests.eq(pg_temp.row_of('Sample Clerk', today) ->> 'status', 'leave', 'on leave') from n;

-- A holiday, and new office time that leaves the past alone.
select public.attendance_save_holiday(today - 1, null, 'Test Day') from n;
select tests.eq(pg_temp.row_of('Sample Teacher', today - 1) ->> 'status', 'off', 'a holiday') from n;
select tests.throws(format('select public.attendance_mark(%L, %L, null, ''leave'', null, null, ''x'')', id, today - 1), 'no_working_day', 'no leave on a holiday') from w, n where full_name = 'Sample Teacher';
select public.attendance_save_holiday(today - 1, null, null) from n;
select public.attendance_save_hours('10:00', 0, '16:00', array[5]);
select tests.eq(pg_temp.row_of('Sample Teacher', today - 2) ->> 'status', 'late', 'the past keeps its hours') from n;
select tests.eq(public.attendance_settings() -> 'hours' ->> 'starts', '10:00', 'new hours');
select tests.throws($$select public.attendance_save_hours('10:00', 0, '09:00', array[5])$$, 'invalid_time', 'ends after it starts');

-- The month, and one person's days.
select tests.eq((select sum((x ->> 'on_time')::int + (x ->> 'late')::int + (x ->> 'absent')::int + (x ->> 'leave')::int + (x ->> 'duty')::int)
    <= sum((x ->> 'days')::int) from jsonb_array_elements(public.attendance_month(today) -> 'people') x), true, 'the totals fit the days') from n;
select tests.eq(public.attendance_person(id, today - 2) -> 'person' ->> 'phone', '01700000001', 'one person') from w, n where full_name = 'Sample Teacher';
select tests.throws($$select public.attendance_month(date '2100-01-01')$$, 'invalid_day', 'no month to come');
select tests.eq(public.attendance_day() -> 'device' ->> 'state', 'ok', 'the device was heard from');
select public.attendance_remove_person(id) from w where full_name = 'Sample Teacher';
select tests.eq(pg_temp.row_of('Sample Teacher', today - 2) ->> 'status', 'late', 'the past stays') from n;
select tests.logout();
update public.attendance_device set seen_at = now() - interval '1 hour';
select tests.eq(public._attendance_device_json() ->> 'state', 'cut_off', 'it used to call and stopped');

-- Someone else signed in, and nobody.
select tests.login('00000000-0000-0000-0000-000000000532', 'aal1');
select tests.throws($$select public.attendance_month(current_date)$$, 'not_principal', 'the one before sees nothing');
select tests.eq(public.attendance_me(), null::jsonb, 'and is nobody');
select tests.logout();
select tests.login_anon();
select tests.throws($$select public.attendance_day()$$, 'permission denied%', 'anon');
select tests.logout();
select tests.eq((select count(*) from public.audit_log where table_name like 'attendance%' and table_name <> 'attendance_viewers'), 0::bigint, 'no attendance in the panel''s log');

delete from public.attendance_people;
delete from public.attendance_punches;
delete from public.attendance_viewers;
delete from public.attendance_hours where from_day > '2000-01-01';
update public.attendance_hours set weekly_off = array[5];

\echo '53_staff_attendance: ok'
