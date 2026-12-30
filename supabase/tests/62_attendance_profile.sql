-- Staff attendance: one's own profile.

\set QUIET on
set client_min_messages = warning;

delete from public.attendance_viewers;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000621', 'p-62@principal.invalid'), ('00000000-0000-0000-0000-000000000622', 'e-64@staff-app.invalid'),
  ('00000000-0000-0000-0000-000000000623', 'x-62@example.com');
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000621', 'Test Principal', 'p62@example.com', false);
insert into public.attendance_people (full_name, post, phone, device_no, from_day) select 'Y' || i, 'Office', '0170000008' || i, 'y' || i, public._attendance_now()::date - 70 from generate_series(1, 2) i;
insert into public.attendance_staff (person_id, user_id, login, must_change) select id, '00000000-0000-0000-0000-000000000622', '01700000085', true from public.attendance_people where full_name = 'Y1';

select tests.login('00000000-0000-0000-0000-000000000621', 'aal1');
select tests.eq((select concat_ws(' ', x ->> 'kind', x ->> 'name', x ->> 'login') from public.attendance_profile() x), 'principal Test Principal p62@example.com', 'the principal''s');
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000622', 'aal1');
select tests.throws($$select public.attendance_profile()$$, 'password_change_required', 'their own password first');
select tests.logout();
update public.attendance_staff set must_change = false where login = '01700000085';
select tests.login('00000000-0000-0000-0000-000000000622', 'aal1');
create temp table f as select x, public.attendance_my_month(date_trunc('month', (x ->> 'today')::date)::date) as m from public.attendance_profile() x;
select tests.eq((select concat_ws(' ', x ->> 'kind', x ->> 'name', x ->> 'post', x ->> 'login', x ->> 'device_no') from f), 'staff Y1 Office 01700000085 y1', 'one''s own');
select tests.eq((select (x -> 'month' ->> 'absent')::integer from f), (select count(*)::integer from f, jsonb_array_elements(m -> 'days') d where d ->> 'status' = 'absent'), 'the same count as in the month');
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000623', 'aal1');
select tests.throws($$select public.attendance_profile()$$, 'not_principal', 'nobody else has one');
select tests.logout();

delete from public.attendance_people where full_name in ('Y1', 'Y2');
delete from public.attendance_viewers;

\echo '62_attendance_profile: ok'
