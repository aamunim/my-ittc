-- Campuses and academic sessions from the panel. Runs after 01-31.

\set QUIET on
set client_min_messages = warning;

-- Only a super admin adds a campus.
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.throws($$insert into public.campuses (code, name) values ('NORTH', 'North')$$, '%row-level security%', 'accounts cannot add a campus');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1'); -- super admin
insert into public.campuses (code, name, address) values ('NORTH', 'North campus', 'Road 1');
select tests.throws($$update public.campuses set active = false where code = 'MAIN'$$, 'default_campus', 'the first campus stays on');
select tests.throws($$update public.campuses set code = 'X' where code = 'NORTH'$$, 'permission denied%', 'codes are not editable');
update public.campuses set phone = '01700000000' where code = 'NORTH';
select tests.logout();

-- A course moved to the new campus takes its students along; a new student follows the course.
select tests.login('00000000-0000-0000-0000-0000000000a2');
create temp table t_course as
  select c.id, (select count(*) from public.students s where s.course_id = c.id) as n
  from public.courses c where exists (select 1 from public.students s where s.course_id = c.id) limit 1;
update public.courses set campus_id = (select id from public.campuses where code = 'NORTH') where id = (select id from t_course);
select tests.eq((select count(*) from public.students s where s.course_id = (select id from t_course)
                   and s.campus_id = (select id from public.campuses where code = 'NORTH')), (select n from t_course),
  'students moved with their course');
select tests.ok(not exists (select 1 from public.students s join public.courses c on c.id = s.course_id where s.campus_id <> c.campus_id),
  'every student is on their course''s campus');
update public.courses set campus_id = public.default_campus_id() where id = (select id from t_course);
select tests.ok(not exists (select 1 from public.students s where s.course_id = (select id from t_course) and s.campus_id <> public.default_campus_id()),
  'and back');
select tests.logout();

-- A closed campus takes no new course.
select tests.login('00000000-0000-0000-0000-0000000000a1');
update public.campuses set active = false where code = 'NORTH';
select tests.throws($$insert into public.courses (name, campus_id) values ('Closed', (select id from public.campuses where code = 'NORTH'))$$, 'campus_closed', 'no course on a closed campus');
select tests.logout();

-- One current session; a new batch gets it.
select tests.login('00000000-0000-0000-0000-0000000000a2');
insert into public.academic_sessions (name, starts_on, ends_on, is_current) values ('2026', '2026-01-01', '2026-12-31', true);
insert into public.academic_sessions (name, starts_on, ends_on, is_current) values ('2027', '2027-01-01', '2027-12-31', true);
select tests.eq((select array_agg(name order by name) from public.academic_sessions where is_current), array['2027'], 'only the latest is current');
insert into public.batches (course_id, name) values ((select id from t_course), 'Session test batch');
select tests.eq((select s.name from public.batches b join public.academic_sessions s on s.id = b.academic_session_id where b.name = 'Session test batch'),
  '2027', 'a new batch gets the current session');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws($$insert into public.academic_sessions (name) values ('x')$$, '%row-level security%', 'a cashier cannot add a session');
select tests.logout();

\echo '32_campuses_sessions: ok'
