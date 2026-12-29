-- Staff attendance: answers by voice, more time, and what helps the principal to decide.

\set QUIET on
set client_min_messages = warning;

create temp table n as select x::date as today from public._attendance_now() x;
grant select on n to public;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000601', 'p-60@principal.invalid'), ('00000000-0000-0000-0000-000000000602', 'e-61@staff-app.invalid'), ('00000000-0000-0000-0000-000000000603', 'e-62@staff-app.invalid');
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000601', 'Test Principal', 'p60@example.com', false);
insert into public.attendance_people (full_name, post, phone, from_day) select 'Q' || i, '', '0170000008' || i, today - 40 from n, generate_series(1, 2) i;
create temp table p as select full_name as n, id from public.attendance_people where full_name in ('Q1', 'Q2');
grant select on p to public;
create function pg_temp.id(t text) returns uuid language sql as $$ select id from p where n = t $$;
grant execute on function pg_temp.id(text) to public;
insert into public.attendance_staff (person_id, user_id, login, must_change) values
  (pg_temp.id('Q1'), '00000000-0000-0000-0000-000000000602', '01700000081', false), (pg_temp.id('Q2'), '00000000-0000-0000-0000-000000000603', '01700000082', false);
insert into public.attendance_voices (made_at) select x from public._attendance_now() x;
create temp table v as select id from public.attendance_voices where person_id is null;
grant select on v to public;

select tests.login('00000000-0000-0000-0000-000000000601', 'aal1');
select public.attendance_give_tasks(jsonb_build_array(jsonb_build_object('people', jsonb_build_array(pg_temp.id('Q1')), 'title', 'Once', 'due', today + 1),
  jsonb_build_object('people', jsonb_build_array(pg_temp.id('Q1')), 'title', 'Weekly', 'due', today + 1, 'weekly', true)), v.id, true) from n, v;
create temp table t as select x ->> 'title' as n, (x ->> 'id')::bigint as id from jsonb_array_elements(public.attendance_tasks() -> 'tasks') x;
grant select on t to public;
create function pg_temp.t(p text) returns bigint language sql as $$ select id from t where n = p $$;
grant execute on function pg_temp.t(text) to public;
select tests.logout();

-- Somebody else's task and voices stay closed.
select tests.login('00000000-0000-0000-0000-000000000603', 'aal1');
select tests.throws((select format('select public.attendance_my_new_voice(%s)', pg_temp.t('Once'))), 'not_found', 'not their task');
select tests.throws((select format('select public.attendance_my_more_time(%s, %L, %L)', pg_temp.t('Once'), today + 3, 'x') from n), 'not_found', 'nor its time');
select tests.throws((select format('select public.attendance_voice_file(%L)', id) from v), 'not_found', 'nor what was said of it');
select tests.throws((select format('select public.attendance_answer_time(%s, true, null)', pg_temp.t('Once'))), 'not_principal', 'only the principal answers');
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000602', 'aal1');
select tests.eq(public.attendance_voice_file(id), id || '.m4a', 'the principal let them hear it') from v;
select tests.eq(public.attendance_my_task(pg_temp.t('Once')) -> 'voice' ->> 'id', id::text, 'and it is on the task') from v;
create temp table r1 as select public.attendance_my_new_voice(pg_temp.t('Once')) as j;
create temp table r2 as select public.attendance_my_new_voice(pg_temp.t('Once')) as j;
grant select on r1, r2 to public;
select tests.eq(r1.j -> 'gone', '[]'::jsonb, 'the first answer') from r1;
select tests.eq(r2.j -> 'gone' ->> 0, r1.j ->> 'id' || '.m4a', 'a new one takes its place') from r1, r2;
select tests.eq(public.attendance_voice_file((j ->> 'id')::uuid), j ->> 'id' || '.m4a', 'they hear their own') from r2;
select tests.throws((select format('select public.attendance_voice(%L)', j ->> 'id') from r2), 'not_principal', 'the principal''s words are not read this way');
select tests.logout();
select public.attendance_voice_heard((j ->> 'id')::uuid, 2, '[{"t":"হবে","s":0,"e":1,"sure":true}]') from r2;

select tests.login('00000000-0000-0000-0000-000000000601', 'aal1');
select tests.eq(public.attendance_task(pg_temp.t('Once')) -> 'reply' ->> 'text', 'হবে', 'the principal reads the answer');
select tests.eq(public.attendance_voice_file((j ->> 'id')::uuid), j ->> 'id' || '.m4a', 'and hears it') from r2;
select tests.eq(jsonb_array_length(public.attendance_voices() -> 'voices'), 0, 'it is no speech of the principal''s');
select tests.throws((select format('select public.attendance_answer_time(%s, true, null)', pg_temp.t('Once'))), 'already_answered', 'nothing was asked');
select tests.logout();

-- More time.
select tests.login('00000000-0000-0000-0000-000000000602', 'aal1');
select tests.throws((select format('select public.attendance_my_more_time(%s, %L, %L)', pg_temp.t('Once'), today + 1, 'x') from n), 'invalid_day', 'a later day');
select tests.throws((select format('select public.attendance_my_more_time(%s, %L, %L)', pg_temp.t('Once'), today + 3, ' ') from n), 'reason_needed', 'and why');
select tests.throws((select format('select public.attendance_my_more_time(%s, %L, %L)', pg_temp.t('Weekly'), today + 8, 'x') from n), 'week_over', 'not past the next one');
select public.attendance_my_more_time(pg_temp.t('Once'), today + 3, 'Books came late'), public.attendance_my_more_time(pg_temp.t('Weekly'), today + 7, 'Ill') from n;
select tests.throws((select format('select public.attendance_my_more_time(%s, %L, %L)', pg_temp.t('Once'), today + 4, 'x') from n), 'time_asked', 'once at a time');
select tests.eq(public.attendance_my_task(pg_temp.t('Once')) ->> 'due', (today + 1)::text, 'the day stays until the answer') from n;
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000601', 'aal1');
create temp table d as select public.attendance_day() as j;
select tests.eq((select string_agg(x ->> 'title' || ' ' || (x -> 'more' ->> 'why'), ', ' order by x ->> 'title') from jsonb_array_elements(j -> 'times') x), 'Once Books came late, Weekly Ill', 'what waits for the principal') from d;
select tests.ok(exists (select 1 from jsonb_array_elements(j -> 'people') x where x ->> 'phone' = '01700000081'), 'the numbers to call') from d;
select tests.eq(public.attendance_answer_time(pg_temp.t('Once'), false, 'Please hurry'), array[pg_temp.id('Q1')], 'whose phone is woken');
select public.attendance_answer_time(pg_temp.t('Weekly'), true, null);
select tests.eq(public.attendance_task(pg_temp.t('Once')) -> 'more' ->> 'answer', 'Please hurry', 'no, and why');
select tests.eq(public.attendance_task(pg_temp.t('Once')) ->> 'due', (today + 1)::text, 'and the same day') from n;
select tests.eq(public.attendance_task(pg_temp.t('Weekly')) ->> 'due', (today + 7)::text, 'yes moves it') from n;
select tests.eq(public.attendance_day() -> 'times', '[]'::jsonb, 'nothing waits');
select tests.logout();

-- A moved weekly task comes again from its first day.
update public.attendance_tasks set due = due - 9, was_due = was_due - 9 where id = pg_temp.t('Weekly');
select tests.login('00000000-0000-0000-0000-000000000602', 'aal1');
create temp table w as select x from jsonb_array_elements(public.attendance_my_tasks() -> 'tasks') x where x ->> 'title' = 'Weekly' and (x ->> 'id')::bigint <> pg_temp.t('Weekly');
select tests.eq((select array_agg(x ->> 'due') from w), array[(today + 6)::text], 'seven days after the first one, twice') from n;
-- Sent: the asking is over, and a finished answer can't be changed.
select public.attendance_my_more_time(pg_temp.t('Once'), today + 5, 'Again') from n;
select public.attendance_my_send_task(pg_temp.t('Once'), '');
select tests.eq(public.attendance_my_task(pg_temp.t('Once')) -> 'more', 'null'::jsonb, 'sent: no more time needed');
select tests.throws((select format('select public.attendance_my_remove_voice(%s)', pg_temp.t('Once'))), 'task_sent', 'the answer stays as sent');
select tests.logout();

-- Old recordings go, but not those of a task still open; removing the task takes its answer along.
update public.attendance_voices set made_at = made_at - interval '40 days';
select tests.eq(public.attendance_voices_old(), '{}'::text[], 'both belong to tasks that wait');
select tests.login('00000000-0000-0000-0000-000000000601', 'aal1');
select tests.eq(public.attendance_remove_task(pg_temp.t('Once')), array[j ->> 'id' || '.m4a'], 'its file goes too') from r2;
select tests.logout();
select tests.eq((select count(*)::integer from public.attendance_voices where person_id is not null), 0, 'and its row');

-- Leave asked for: what is left, and who else is away.
insert into public.attendance_leave_years (year, casual, medical) select extract(year from today + 10), 10, 14 from n on conflict (year) do update set casual = 10;
insert into public.attendance_leave_asks (person_id, kind, from_day, to_day, why) select pg_temp.id('Q1'), 'casual', today + 10, today + 11, 'Family' from n;
insert into public.attendance_marks (person_id, day, kind, until, created_by) select pg_temp.id('Q2'), today + 11, 'leave', today + 11, '00000000-0000-0000-0000-000000000601' from n;
select tests.login('00000000-0000-0000-0000-000000000601', 'aal1');
select tests.eq((public.attendance_day() -> 'asks' -> 0) ->> 'left', '10', 'days left');
select tests.eq(public.attendance_day() -> 'asks' -> 0 -> 'others', '["Q2"]'::jsonb, 'who else is away');
select tests.logout();
