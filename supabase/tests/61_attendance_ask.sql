-- Staff attendance: the records a question is answered from.

\set QUIET on
set client_min_messages = warning;

delete from public.attendance_viewers;
create temp table n as select x::date as today, x as now from public._attendance_now() x;
grant select on n to public;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000611', 'p-61@principal.invalid'), ('00000000-0000-0000-0000-000000000612', 'e-63@staff-app.invalid');
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000611', 'Test Principal', 'p61@example.com', false);
insert into public.attendance_people (full_name, post, phone, from_day) select 'Z' || i, 'Office', '0170000007' || i, today - 70 from n, generate_series(1, 2) i;
create temp table p as select full_name as n, id from public.attendance_people where full_name in ('Z1', 'Z2');
grant select on p to public;
insert into public.attendance_staff (person_id, user_id, login, must_change) select id, '00000000-0000-0000-0000-000000000612', '01700000071', false from p where n = 'Z1';
insert into public.attendance_marks (person_id, day, kind, leave_kind, until, why, created_by) select id, today, 'leave', 'medical', today, 'Fever', '00000000-0000-0000-0000-000000000611' from p, n where n.today is not null and p.n = 'Z2';
insert into public.attendance_tasks (person_id, title, due, given_at) select id, 'Open one', today - 2, now from p, n where p.n = 'Z1';

select tests.login('00000000-0000-0000-0000-000000000612', 'aal1');
select tests.throws($$select public.attendance_facts()$$, 'not_principal', 'nobody else asks about the office');
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000611', 'aal1');
create temp table f as select public.attendance_facts() as j, public.attendance_month(today) as m from n;
create temp table z as select x ->> 'name' as n, x from f, jsonb_array_elements(j -> 'people') x where x ->> 'name' in ('Z1', 'Z2');
select tests.eq((select count(*)::integer from z), 2, 'everyone on the list');
select tests.ok(j::text !~ '0170000007|Fever|medical', 'no numbers to call, no reasons, no kind of leave') from f;
select tests.eq((select x -> 'tasks' -> 0 ->> 'title' from z where n = 'Z1'), 'Open one', 'what they have to do');
select tests.eq((select (x -> 'month' ->> 'absent')::integer from z where n = 'Z1'), (select (y ->> 'absent')::integer from jsonb_array_elements(m -> 'people') y where y ->> 'name' = 'Z1'), 'the same numbers as in the report') from f;
select tests.eq((select count(*)::integer from z, jsonb_object_keys(x -> 'days') where n = 'Z1'), 13, 'the last two weeks, day by day');
select tests.logout();
delete from public.attendance_viewers;

\echo '61_attendance_ask: ok'
