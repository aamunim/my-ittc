-- Staff attendance: what the principal says, written down.

\set QUIET on
set client_min_messages = warning;

create temp table n as select x::date as today from public._attendance_now() x;
grant select on n to public;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000581', 'p-81@principal.invalid'), ('00000000-0000-0000-0000-000000000582', 'e-82@staff-app.invalid');
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000581', 'Test Principal', 'p81@example.com', false);
insert into public.attendance_people (full_name, post, phone, from_day) select x, '', '0170000008' || i, today - 40 from n, unnest(array['V1', 'নমুনা নাম']) with ordinality u(x, i);
insert into public.attendance_staff (person_id, user_id, login, must_change) select id, '00000000-0000-0000-0000-000000000582', '01700000081', false from public.attendance_people where full_name = 'V1';

select tests.ok((select not public and allowed_mime_types = array['audio/mp4'] from storage.buckets where id = 'task-voices'), 'the bucket is private');

select tests.login('00000000-0000-0000-0000-000000000581', 'aal1');
create temp table v as select public.attendance_new_voice() as j;
grant select on v to public;
select tests.eq(j ->> 'names', '["নমুনা নাম"]', 'only names in Bangla letters') from v;
select tests.eq(public.attendance_voice((j ->> 'id')::uuid) -> 'heard', 'null'::jsonb, 'not written down yet') from v;
select tests.throws($$select public.attendance_voice_heard(gen_random_uuid(), 1, '[]')$$, 'permission denied for function attendance_voice_heard', 'only app-api says what was heard');
select tests.throws($$select public.attendance_voices_old()$$, 'permission denied for function attendance_voices_old', 'nor sweeps');
select tests.throws($$select public.attendance_voice(gen_random_uuid())$$, 'not_found', 'an unknown one');
select tests.throws($$select * from public.attendance_voices$$, 'permission denied for table attendance_voices', 'not the table itself');
select tests.logout();

select public.attendance_voice_heard((j ->> 'id')::uuid, 4.2, '[{"t":"এক ","s":0,"e":0.4,"sure":true}]') from v;

select tests.login('00000000-0000-0000-0000-000000000581', 'aal1');
select tests.eq(public.attendance_voice((j ->> 'id')::uuid) -> 'heard' -> 0 ->> 't', 'এক ', 'as heard') from v;
select public.attendance_save_voice((j ->> 'id')::uuid, ' দুই ') from v;
select tests.eq((public.attendance_voice((j ->> 'id')::uuid) ->> 'own') || (public.attendance_voice((j ->> 'id')::uuid) -> 'heard' -> 0 ->> 't'), 'দুইএক ', 'their own beside it, and what was heard as it was') from v;
select public.attendance_save_voice((j ->> 'id')::uuid, '  ') from v;
select tests.eq(public.attendance_voice((j ->> 'id')::uuid) -> 'own', 'null'::jsonb, 'back to what was heard') from v;
select tests.eq(public.attendance_voice_file((j ->> 'id')::uuid), (j ->> 'id') || '.m4a', 'where the file is') from v;
select tests.eq(public.attendance_voice_again((j ->> 'id')::uuid) ->> 'id', j ->> 'id', 'again') from v;
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000582', 'aal1');
select tests.throws($$select public.attendance_new_voice()$$, 'not_principal', 'the staff give no tasks');
select tests.throws((select format('select public.attendance_voice(%L)', j ->> 'id') from v), 'not_principal', 'nor read it');
select tests.throws((select format('select public.attendance_voice_file(%L)', j ->> 'id') from v), 'not_principal', 'nor hear it');
select tests.ok(public.attendance_dictate() ? 'names', 'but may speak instead of writing');
select tests.logout();

update public.attendance_voice_use set many = 200;
select tests.login('00000000-0000-0000-0000-000000000582', 'aal1');
select tests.throws($$select public.attendance_dictate()$$, 'too_many_requests', 'not without end');
select tests.logout();

select tests.eq(cardinality(public.attendance_voices_old()), 0, 'a new one stays');
update public.attendance_voices set made_at = made_at - interval '31 days';
select tests.eq(public.attendance_voices_old(), array[(j ->> 'id') || '.m4a'], 'an old one goes') from v;
select tests.eq((select count(*) from public.attendance_voices), 0::bigint, 'with its row');

delete from public.attendance_people;
delete from public.attendance_viewers;

\echo '58_attendance_voice: ok'
