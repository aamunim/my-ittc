-- Staff attendance: tasks made out of what the principal said.

\set QUIET on
set client_min_messages = warning;

create temp table n as select x::date as today from public._attendance_now() x;
grant select on n to public;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000591', 'p-91@principal.invalid'), ('00000000-0000-0000-0000-000000000592', 'e-92@staff-app.invalid');
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000591', 'Test Principal', 'p91@example.com', false);
insert into public.attendance_people (full_name, post, phone, from_day) select 'W' || i, '', '0170000009' || i, today - 40 from n, generate_series(1, 2) i;
create temp table p as select full_name as n, id from public.attendance_people where full_name in ('W1', 'W2');
grant select on p to public;
insert into public.attendance_staff (person_id, user_id, login, must_change) select id, '00000000-0000-0000-0000-000000000592', '01700000091', false from p where n = 'W1';
create function pg_temp.id(t text) returns uuid language sql as $$ select id from p where n = t $$;
grant execute on function pg_temp.id(text) to public;
insert into public.attendance_voices (made_at) select x from public._attendance_now() x;
create temp table v as select id from public.attendance_voices;
grant select on v to public;
-- W2 is on leave the day after tomorrow; W1's was taken back.
insert into public.attendance_marks (person_id, day, kind, until, created_by) select pg_temp.id('W2'), today + 2, 'leave', today + 2, '00000000-0000-0000-0000-000000000591' from n;
insert into public.attendance_marks (person_id, day, kind, until, created_by) select pg_temp.id('W1'), today + 2, k, today + 2, '00000000-0000-0000-0000-000000000591' from n, unnest(array['leave', 'device']) k;
insert into public.attendance_holidays (day, title) select today + 3, 'Closed' from n on conflict (day) do update set title = 'Closed';

select tests.login('00000000-0000-0000-0000-000000000591', 'aal1');
select tests.throws((select format('select public.attendance_voice_tasks(%L)', id) from v), 'nothing_said', 'nothing written down yet');
select tests.logout();
select public.attendance_voice_heard(id, 3, '[{"t":"এক ","s":0,"e":1,"sure":true},{"t":"দুই","s":1,"e":2,"sure":false}]') from v;

select tests.login('00000000-0000-0000-0000-000000000591', 'aal1');
create temp table a as select public.attendance_voice_tasks(id) as j, public.attendance_ahead() as h from v;
select tests.eq(j ->> 'text', 'এক দুই', 'the words as heard') from a;
select tests.eq((select string_agg(x ->> 'name', ',') from jsonb_array_elements(j -> 'people') x), 'W1,W2', 'whom it can be for') from a;
select tests.ok(j::text !~ '0170000009', 'no phone numbers') from a;
select tests.eq(h -> 'away', jsonb_build_array(jsonb_build_object('person', pg_temp.id('W2'), 'day', today + 2, 'kind', 'leave')), 'who is away, as it stands now') from a, n;
select tests.ok(exists (select 1 from jsonb_array_elements(h -> 'off') x where x ->> 'day' = (today + 3)::text and x ->> 'title' = 'Closed'), 'the closed days') from a, n;
select tests.eq(public.attendance_voices() -> 'voices' -> 0 ->> 'text', 'এক দুই', 'said and not given');
select tests.throws($$select public.attendance_voice_drafted(gen_random_uuid(), '', '{}')$$, 'permission denied for function attendance_voice_drafted', 'only app-api proposes');
select tests.logout();

select public.attendance_voice_drafted(id, 'other words', '{"tasks":[1]}') from v;
select tests.ok((select drafts is null from public.attendance_voices), 'not for words that changed meanwhile');
select public.attendance_voice_drafted(id, 'এক দুই', '{"tasks":[]}') from v;

select tests.login('00000000-0000-0000-0000-000000000591', 'aal1');
select tests.eq(public.attendance_voice(id) -> 'drafts', '{"tasks":[]}'::jsonb, 'kept beside the words') from v;
select public.attendance_save_voice(id, '') from v;
select tests.ok(public.attendance_voice(id) -> 'drafts' <> 'null', 'the same words keep them') from v;
select public.attendance_save_voice(id, 'তিন') from v;
select tests.eq(public.attendance_voice(id) -> 'drafts', 'null'::jsonb, 'other words do not') from v;

create function pg_temp.t(p_who text, p_day integer, p_more jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('people', jsonb_build_array(pg_temp.id(p_who)), 'title', 'Files', 'things', '["A"," "]'::jsonb, 'due', today + p_day, 'photo', false, 'weekly', false, 'said', 'এক') || p_more from n $$;
select tests.throws((select format('select public.attendance_give_tasks(%L, %L, true)', jsonb_build_array(pg_temp.t('W1', 1), pg_temp.t('W2', -1)), id) from v), 'invalid_day', 'one of them is wrong');
select tests.eq(jsonb_array_length(public.attendance_tasks() -> 'tasks'), 0, 'so none is given');
select tests.throws($$select public.attendance_give_tasks('[]', null, false)$$, 'invalid_request', 'at least one');
select tests.throws((select format('select public.attendance_give_tasks(%L, null, false)', jsonb_build_array(pg_temp.t('W1', 1, '{"photo":"x"}')))), 'invalid_request', 'yes or no only');
select tests.eq(cardinality(public.attendance_give_tasks(jsonb_build_array(pg_temp.t('W1', 1, '{"at":"12:00"}'), pg_temp.t('W1', 2), pg_temp.t('W2', 1, '{"at":null,"photo":null}')), id, true)), 2, 'each hears once') from v;
select tests.throws((select format('select public.attendance_give_tasks(%L, %L, true)', jsonb_build_array(pg_temp.t('W1', 1)), id) from v), 'already_given', 'not twice');
select tests.eq(public.attendance_voices() -> 'voices', '[]'::jsonb, 'nothing waits any more');
create temp table t as select x as j from jsonb_array_elements(public.attendance_tasks() -> 'tasks') x where x ->> 'at' is not null;
grant select on t to public;
select tests.eq(j ->> 'at', '12:00', 'by noon') from t;
select tests.throws((select format('select public.attendance_give_tasks(%L, gen_random_uuid(), true)', jsonb_build_array(pg_temp.t('W1', 1)))), 'not_found', 'of nothing that was said');
select tests.eq(cardinality(public.attendance_give_task(array[pg_temp.id('W1')], 'By hand', '{}', today, false, false)), 1, 'as before') from n;
-- The answer was lost and the button pressed again: once. Another task, day or person is its own.
select public.attendance_give_tasks(jsonb_build_array(pg_temp.t('W1', 4, '{"title":"Lost"}')), null, false);
select public.attendance_give_tasks(jsonb_build_array(pg_temp.t('W1', 4, '{"title":"Lost"}')), null, false);
select tests.eq((select count(*) from jsonb_array_elements(public.attendance_tasks() -> 'tasks') x where x ->> 'title' = 'Lost'), 1::bigint, 'pressed twice, given once');
select public.attendance_give_tasks(jsonb_build_array(pg_temp.t('W1', 5, '{"title":"Lost"}'), pg_temp.t('W2', 4, '{"title":"Lost"}'), pg_temp.t('W1', 4, '{"title":"Lost","things":["B"]}')), null, false);
select tests.eq((select count(*) from jsonb_array_elements(public.attendance_tasks() -> 'tasks') x where x ->> 'title' = 'Lost'), 4::bigint, 'the others are other tasks');
select public.attendance_remove_task((x ->> 'id')::bigint) from jsonb_array_elements(public.attendance_tasks() -> 'tasks') x where x ->> 'title' = 'Lost';

select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000592', 'aal1');
select tests.eq(public.attendance_my_task((j ->> 'id')::bigint) ->> 'said', 'এক', 'in the principal''s own words') from t;
select tests.throws($$select public.attendance_ahead()$$, 'not_principal', 'not who is away');
select tests.throws($$select public.attendance_voices()$$, 'not_principal', 'nor what was said');
select tests.logout();

update public.attendance_voices set made_at = made_at - interval '31 days';
select tests.eq(cardinality(public.attendance_voices_old()), 0, 'it stays while a task of it is not finished');
update public.attendance_tasks set state = 'done', sent_at = given_at;
select tests.eq(cardinality(public.attendance_voices_old()), 1, 'then it goes');
select tests.eq((select count(*) from public.attendance_tasks where voice_id is null), 4::bigint, 'and the tasks stay');

delete from public.attendance_people;
delete from public.attendance_viewers;
delete from public.attendance_holidays where title = 'Closed';

\echo '59_attendance_voice_tasks: ok'
