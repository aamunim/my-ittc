-- The panel's side of the app's password sign-in: who may see and change it, the link checks,
-- the audit log.

\set QUIET on
set client_min_messages = warning;
update public.staff set signed_out_at = null;

do $$
declare
  v_course uuid := (select id from public.courses order by name limit 1);
  v_batch uuid;
  v_s uuid;
begin
  insert into public.batches (course_id, name) values (v_course, 'App Login Batch') returning id into v_batch;
  insert into public.students (student_code, full_name, phone, course_id, batch_id)
  values ('AL-0001', 'Login Student', '01711000081', v_course, v_batch) returning id into v_s;
  perform tests.keep('al1', v_s);
  insert into public.students (student_code, full_name, course_id, batch_id)
  values ('AL-0002', 'Login Student Two', v_course, v_batch) returning id into v_s;
  perform tests.keep('al2', v_s);
  insert into public.students (student_code, full_name, course_id, batch_id, status)
  values ('AL-0003', 'Login Archived', v_course, v_batch, 'archived') returning id into v_s;
  perform tests.keep('al3', v_s);
  perform tests.keep('albatch', v_batch);
  -- Auth users the panel's server would make: two student ones and one that is not.
  insert into auth.users (id, email) values
    ('00000000-0000-0000-0000-0000000000f1', 'k3h9q2m7x8@students.invalid'),
    ('00000000-0000-0000-0000-0000000000f2', 'p4w8z1n6r5@students.invalid'),
    ('00000000-0000-0000-0000-0000000000f3', 'someone@example.org');
end $$;

-- Who may set a password.
select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws(format('select public.staff_app_login_target(%L)', tests.id('al1')), '%', 'a cashier may not set passwords');
select tests.throws(format('select public.staff_app_login_saved(%L, %L)', tests.id('al1'), '00000000-0000-0000-0000-0000000000f1'), '%', 'nor link one');
select tests.eq(public.staff_app_login(tests.id('al1')), null::jsonb, 'but may see there is none');
select tests.logout();
select tests.login_anon();
select tests.throws(format('select public.staff_app_login(%L)', tests.id('al1')), 'permission denied%', 'anon sees nothing');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.eq(public.staff_app_login_target(tests.id('al1')), jsonb_build_object('student_code', 'AL-0001', 'user_id', null), 'no Auth user yet');
select tests.throws(format('select public.staff_app_login_target(%L)', tests.id('al3')), 'student_archived', 'not for an archived student');
select tests.throws(format('select public.staff_app_login_saved(%L, %L)', tests.id('al1'), '00000000-0000-0000-0000-0000000000f3'), 'not_a_student_account', 'only a student Auth user');
select tests.throws(format('select public.staff_app_login_saved(%L, %L)', tests.id('al1'), '00000000-0000-0000-0000-0000000000a1'), 'not_a_student_account', 'never a staff account');
select public.staff_app_login_saved(tests.id('al1'), '00000000-0000-0000-0000-0000000000f1');
select tests.eq(public.staff_app_login_target(tests.id('al1')) ->> 'user_id', '00000000-0000-0000-0000-0000000000f1', 'linked');
select tests.throws(format('select public.staff_app_login_saved(%L, %L)', tests.id('al2'), '00000000-0000-0000-0000-0000000000f1'), 'not_a_student_account', 'one Auth user, one student');
select tests.throws(format('select public.staff_app_login_saved(%L, %L)', tests.id('al1'), '00000000-0000-0000-0000-0000000000f2'), 'login_exists', 'a student keeps their Auth user');
do $$
declare
  v jsonb := public.staff_app_login(tests.id('al1'));
begin
  perform tests.eq((v ->> 'enabled')::boolean, true, 'enabled');
  perform tests.eq((v ->> 'must_change')::boolean, true, 'must choose their own');
  perform tests.eq(v ->> 'password_set_by', 'Accounts One', 'who set it');
end $$;
select tests.logout();

-- The student chose their own and then got locked; setting again starts over.
update public.app_student_logins set must_change = false, failed_count = 3, locked_until = now() + interval '10 minutes'
where student_id = tests.id('al1');
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.ok(public.staff_app_login(tests.id('al1')) ->> 'locked_until' is not null, 'shows the lock');
select public.staff_app_login_unlock(tests.id('al1'));
select tests.eq(public.staff_app_login(tests.id('al1')) -> 'locked_until', 'null'::jsonb, 'unlocked');
select public.staff_app_login_saved(tests.id('al1'), '00000000-0000-0000-0000-0000000000f1');
select tests.eq((public.staff_app_login(tests.id('al1')) ->> 'must_change')::boolean, true, 'a new office password: must change again');
select public.staff_app_login_enable(tests.id('al1'), false);
select tests.eq((public.staff_app_login(tests.id('al1')) ->> 'enabled')::boolean, false, 'stopped');
select public.staff_app_login_enable(tests.id('al1'), false); -- no change, no log
do $$
declare
  r record;
begin
  select * into r from public.staff_batch_app_logins(tests.id('albatch')) where student_code = 'AL-0001';
  perform tests.eq(r.has_login, true, 'batch list: has a login');
  perform tests.eq(r.enabled, false, 'batch list: stopped');
  perform tests.eq((select count(*)::integer from public.staff_batch_app_logins(tests.id('albatch'))), 2, 'batch list: archived left out');
  perform tests.eq((select has_login from public.staff_batch_app_logins(tests.id('albatch')) where student_code = 'AL-0002'), false, 'batch list: none yet');
end $$;
select public.staff_app_login_enable(tests.id('al1'), true);
select tests.ok((public.app_login_overview() ->> 'with_password')::integer >= 1, 'overview counts it');
select tests.logout();

-- A reset ends the account's sessions (a lost phone does not come back).
insert into auth.sessions (user_id) values ('00000000-0000-0000-0000-0000000000f1'), ('00000000-0000-0000-0000-0000000000f1');
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.staff_app_login_saved(tests.id('al1'), '00000000-0000-0000-0000-0000000000f1');
select tests.logout();
select tests.eq((select count(*)::integer from auth.sessions where user_id = '00000000-0000-0000-0000-0000000000f1'), 0, 'sessions ended');

-- The Auth account deleted in the dashboard: the student can be given a new one.
update auth.users set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000f1';
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.eq(public.staff_app_login_target(tests.id('al1')) -> 'user_id', 'null'::jsonb, 'a deleted account counts as none');
select tests.throws(format('select public.staff_app_login_saved(%L, %L)', tests.id('al2'), '00000000-0000-0000-0000-0000000000f1'), 'not_a_student_account', 'a deleted account cannot be linked');
select public.staff_app_login_saved(tests.id('al1'), '00000000-0000-0000-0000-0000000000f2');
select tests.eq(public.staff_app_login_target(tests.id('al1')) ->> 'user_id', '00000000-0000-0000-0000-0000000000f2', 'relinked to the new account');
select tests.logout();

-- The audit log has each change, without any password.
do $$
begin
  perform tests.eq(
    (select array_agg(new_data ->> 'event' order by id) from public.audit_log
     where action = 'APP_LOGIN' and row_id = tests.id('al1')::text),
    array['password_set', 'unlocked', 'password_set', 'disabled', 'enabled', 'password_set', 'password_set'],
    'every change logged once');
  perform tests.ok(
    not exists (select 1 from public.audit_log where action = 'APP_LOGIN' and new_data::text ilike '%password"%'),
    'no password in the log');
  perform tests.eq(
    (select actor from public.audit_log where action = 'APP_LOGIN' and row_id = tests.id('al1')::text order by id limit 1),
    '00000000-0000-0000-0000-0000000000a2'::uuid, 'with who did it');
end $$;

\echo '43_app_login_panel: ok'
