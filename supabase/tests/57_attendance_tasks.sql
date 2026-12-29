-- Staff attendance: tasks the principal gives.

\set QUIET on
set client_min_messages = warning;

create temp table n as select x::date as today from public._attendance_now() x;
grant select on n to public;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000571', 'p-71@principal.invalid'),
  ('00000000-0000-0000-0000-000000000572', 'e-72@staff-app.invalid'), ('00000000-0000-0000-0000-000000000573', 'e-73@staff-app.invalid');
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000571', 'Test Principal', 'p71@example.com', false);
insert into public.attendance_people (full_name, post, phone, from_day) select 'T' || i, '', '0170000000' || i, today - 40 from n, generate_series(1, 2) i;
create temp table p as select full_name as n, id from public.attendance_people where full_name in ('T1', 'T2');
grant select on p to public;
insert into public.attendance_staff (person_id, user_id, login, must_change)
  select id, case n when 'T1' then '00000000-0000-0000-0000-000000000572' else '00000000-0000-0000-0000-000000000573' end::uuid, '0170000000' || right(n, 1), false from p;

select tests.ok((select not public and file_size_limit = 1048576 from storage.buckets where id = 'task-photos'), 'the bucket is private');

select tests.login('00000000-0000-0000-0000-000000000571', 'aal1');
create function pg_temp.id(t text) returns uuid language sql as $$ select id from p where n = t $$;
select tests.throws(format('select public.attendance_give_task(array[%L]::uuid[], '' '', null, %L, false, false)', pg_temp.id('T1'), today), 'title_needed', 'a title') from n;
select tests.throws(format('select public.attendance_give_task(array[%L]::uuid[], ''x'', null, %L, false, false)', pg_temp.id('T1'), today - 1), 'invalid_day', 'not for yesterday') from n;
select tests.throws(format('select public.attendance_give_task(''{}'', ''x'', null, %L, false, false)', today), 'invalid_request', 'for somebody') from n;
select tests.throws(format('select public.attendance_give_task(array[%L]::uuid[], ''x'', null, %L, false, false)', gen_random_uuid(), today), 'not_found', 'on the list') from n;
select tests.eq(cardinality(public.attendance_give_task(array[pg_temp.id('T1'), pg_temp.id('T2'), pg_temp.id('T1')], ' Exam hall ', array['Benches', ' ', 'Lights'], today, true, true)), 2, 'one each') from n;
create temp table l as select public.attendance_tasks() -> 'tasks' as v;
grant select on l to public;
select tests.eq(jsonb_array_length(v), 2, 'two tasks') from l;
select tests.eq((v -> 0 ->> 'name') || (v -> 0 ->> 'title') || (v -> 0 ->> 'things') || (v -> 0 ->> 'ticked') || (v -> 0 ->> 'late'), 'T1Exam hall200', 'as given') from l;
create temp table t as select (v -> 0 ->> 'id')::bigint as one, (v -> 1 ->> 'id')::bigint as two from l;
grant select on t to public;
select tests.throws((select format('select public.attendance_answer_task(%s, true, null)', one) from t), 'already_answered', 'nothing sent yet');
select tests.throws($$select public.attendance_my_tasks()$$, 'not_principal', 'the principal has none');
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000572', 'aal1');
select tests.throws($$select public.attendance_tasks()$$, 'not_principal', 'not everyone''s');
select tests.throws((select format('select public.attendance_my_task(%s)', two) from t), 'not_found', 'not another''s');
select tests.throws((select format('select public.attendance_my_photo(%s)', two) from t), 'not_found', 'no photo on another''s');
select tests.throws($$select public.attendance_my_tick(-1, true)$$, 'not_found', 'nothing to tick');
create temp table w as select public.attendance_my_task(one) -> 'list' as v from t;
select public.attendance_my_tick((v -> 0 ->> 'id')::bigint, true) from w;
select tests.throws((select format('select public.attendance_my_send_task(%s, null)', one) from t), 'not_ticked', 'every thing first');
select public.attendance_my_tick((v -> 1 ->> 'id')::bigint, true) from w;
select tests.throws((select format('select public.attendance_my_send_task(%s, null)', one) from t), 'photo_needed', 'then the photo');
create temp table f as select public.attendance_my_photo(one) as path from t;
grant select on f to public;
select tests.ok(path ~ ('^' || one || '/[0-9a-f-]{36}\.jpg$'), 'a place for it') from f, t;
select tests.eq(public.attendance_photo(substring(path from '/(.{36})')::uuid), path, 'their own photo') from f;
select public.attendance_my_send_task(one, ' All ready ') from t;
select tests.throws((select format('select public.attendance_my_tick(%s, false)', v -> 0 ->> 'id') from w), 'task_sent', 'sent is sent');
select tests.throws((select format('select public.attendance_my_remove_photo(%L)', substring(path from '/(.{36})')) from f), 'task_sent', 'the photo too');
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000573', 'aal1');
select tests.throws((select format('select public.attendance_photo(%L)', substring(path from '/(.{36})')) from f), 'not_found', 'not another''s photo');
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000571', 'aal1');
select tests.eq(public.attendance_day() -> 'tasks' -> 0 ->> 'name', 'T1', 'waits for the principal');
select tests.eq(public.attendance_photo(substring(path from '/(.{36})')::uuid), path, 'the principal sees it') from f;
select tests.eq(public.attendance_answer_task(one, false, 'One light is off'), array[pg_temp.id('T1')], 'sent back') from t;
select tests.logout();
select tests.login('00000000-0000-0000-0000-000000000572', 'aal1');
select tests.eq((x ->> 'state') || (x ->> 'backs') || (x ->> 'answer'), 'back1One light is off', 'they hear why') from (select public.attendance_my_day() -> 'tasks' -> 0 as x) y;
select tests.eq(public.attendance_my_remove_photo(substring(path from '/(.{36})')::uuid), array[path], 'the photo is taken away') from f;
select public.attendance_my_photo(one), public.attendance_my_send_task(one, '') from t;
select tests.logout();
select tests.login('00000000-0000-0000-0000-000000000571', 'aal1');
select public.attendance_answer_task(one, true, '') from t;
select tests.eq((select string_agg(x ->> 'name' || (x ->> 'given') || (x ->> 'on_time') || (x ->> 'late') || (x ->> 'not_yet'), ' ' order by x ->> 'name') from jsonb_array_elements(public.attendance_task_month(today) -> 'people') x), 'T11100 T21001', 'the month') from n;
select tests.logout();

-- Eighteen days on (as if it had been due then), the next has come, once.
update public.attendance_tasks set due = due - 18;
select tests.login('00000000-0000-0000-0000-000000000572', 'aal1');
select public.attendance_my_tasks();
select tests.eq((select string_agg((e ->> 'due')::date - today || (e ->> 'state') || (e ->> 'ticked') || (e ->> 'things'), ' ' order by e ->> 'due') from jsonb_array_elements(public.attendance_my_tasks() -> 'tasks') e), '-18done22 3open02', 'the next one, not begun') from n;
select tests.logout();
select tests.login('00000000-0000-0000-0000-000000000571', 'aal1');
select tests.eq((select (e ->> 'late')::integer from jsonb_array_elements(public.attendance_tasks() -> 'tasks') e where (e ->> 'id')::bigint = (select two from t)), 18, 'late by eighteen days');
select public.attendance_end_weekly(one) from t;
select tests.eq(cardinality(public.attendance_remove_task(one)), 1, 'the photos to delete') from t;
select tests.logout();
update public.attendance_tasks set due = due - 7 where person_id = (select id from p where n = 'T1');
select tests.login('00000000-0000-0000-0000-000000000572', 'aal1');
select tests.eq(jsonb_array_length(public.attendance_my_tasks() -> 'tasks'), 1, 'it does not come again');
select tests.logout();

delete from public.attendance_people;
delete from public.attendance_viewers;

\echo '57_attendance_tasks: ok'
