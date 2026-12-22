-- The student app's helpline numbers: set by a super admin, read by students only.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.throws($$insert into public.app_helplines (title, phone) values ('Principal', '01700000000')$$,
  '%row-level security%', 'only a super admin adds a number');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1'); -- super admin
insert into public.app_helplines (title, name, phone, sort_order) values
  ('Registrar', null, '01700000002', 2), ('Principal', 'Test Person', '+8801700000001', 1);
insert into public.app_helplines (title, phone, active) values ('Developer', '01700000003', false);
select tests.throws($$insert into public.app_helplines (title, phone) values ('Bad', 'call me')$$,
  '%check constraint%', 'a number is digits');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1'); -- a student
select tests.eq(public.app_helplines() -> 0 ->> 'title', 'Principal', 'in the office''s order');
select tests.eq(jsonb_array_length(public.app_helplines()), 2, 'only the ones switched on');
select tests.eq((select count(*) from public.app_helplines), 0::bigint, 'the table itself is for staff');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000d3', 'aal1'); -- a stranger
select tests.eq(public.app_helplines(), '[]'::jsonb, 'a stranger gets none');
select tests.logout();

select tests.login_anon();
select tests.throws($$select public.app_helplines()$$, 'permission denied%', 'anon gets none');
select tests.logout();

delete from public.app_helplines;

\echo '47_app_helplines: ok'
