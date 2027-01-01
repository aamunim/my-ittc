-- The principal picked somebody else as themselves: a going out denied then is not said to be theirs any more.
\set ON_ERROR_STOP on

insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000711', 'head71@example.test');
insert into public.attendance_viewers (user_id, email, full_name, must_change) values ('00000000-0000-0000-0000-000000000711', 'head71@example.test', 'Head', false);
insert into public.attendance_people (full_name, device_no, from_day) values ('M1', '711', '2027-01-01'), ('M2', '712', '2027-01-01');
create temp table p as select full_name as n, id from public.attendance_people where full_name ~ '^M\d$';
grant select on p to public;

select tests.login('00000000-0000-0000-0000-000000000711', 'aal1');
select public.attendance_save_me(id) from p where n = 'M2';
select tests.logout();
insert into public.attendance_outs (person_id, day, out_at, by_self, denied, denied_why)
  select id, '2027-03-02', '14:00', true, null, '' from public.attendance_people where full_name = 'M2';
update public.attendance_outs set by_self = true where out_at = '14:00' and person_id in (select id from public.attendance_people where full_name = 'M2');
select tests.login('00000000-0000-0000-0000-000000000711', 'aal1');
select public.attendance_save_me(id) from p where n = 'M2';
select tests.logout();
select tests.eq((select o.by_self from public.attendance_outs o join public.attendance_people p on p.id = o.person_id where p.full_name = 'M2'), true, 'the same again changes nothing');
select tests.login('00000000-0000-0000-0000-000000000711', 'aal1');
select public.attendance_save_me(id) from p where n = 'M1';
select tests.logout();
select tests.eq((select o.by_self from public.attendance_outs o join public.attendance_people p on p.id = o.person_id where p.full_name = 'M2'), false, 'not their own any more');

-- As it was, for the tests after this one.
delete from public.attendance_viewers;
delete from public.attendance_people where full_name in ('M1', 'M2');
delete from auth.users where id = '00000000-0000-0000-0000-000000000711';

\echo '71_attendance_me_outs: ok'
