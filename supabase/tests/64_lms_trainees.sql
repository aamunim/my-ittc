-- The website's LMS reads its trainees, also with the IP list on.

\set QUIET on
set client_min_messages = warning;
update public.staff set signed_out_at = null;
create function pg_temp.sid() returns uuid language sql as $$ select md5('00000000-0000-0000-0000-0000000000a1' || 'session')::uuid $$;
delete from public.staff_sessions where session_id = pg_temp.sid();
select set_config('t.n', (select count(*)::text from public.students), false);
select set_config('t.late', (select count(distinct i.student_id)::text from public.installment_balances i where status = 'overdue' and balance > 0), false);
select set_config('t.sum', (select coalesce(sum(balance), 0)::text from public.installment_balances where status = 'overdue' and balance > 0), false);
select set_config('t.batches', (select count(*)::text from public.batches), false);

select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.eq(public.lms_trainees(), null, 'a session never checked');
select public.staff_session_check('192.0.2.9', 'Browser (website)');
select tests.eq(jsonb_array_length(public.lms_trainees() -> 'students'), current_setting('t.n')::integer, 'every student');
select tests.eq(jsonb_array_length(public.lms_trainees() -> 'batches'), current_setting('t.batches')::integer, 'every batch');
select tests.eq((select count(*)::integer from jsonb_array_elements(public.lms_trainees() -> 'students') s where s -> 'late' <> '[]'), current_setting('t.late')::integer, 'those with overdue instalments');
select tests.eq((select coalesce(sum((l ->> 'balance')::numeric), 0) from jsonb_array_elements(public.lms_trainees() -> 'students') s, jsonb_array_elements(s -> 'late') l), current_setting('t.sum')::numeric, 'what is overdue');
select tests.eq((select string_agg(k, ' ' order by k) from jsonb_object_keys(public.lms_trainees() -> 'students' -> 0) k), 'balance batch course full_name id late status student_code', 'nothing else about them');

select public.add_allowed_ip('203.0.113.78/32', 'LMS test');
select public.set_ip_lock(true, '203.0.113.78');
select tests.eq(public.is_staff(), false, 'the list is on: a website session is not the panel''s');
select tests.eq((select count(*)::integer from public.students), 0, 'and reads no table');
select tests.eq(jsonb_array_length(public.lms_trainees() -> 'students'), current_setting('t.n')::integer, 'but the LMS gets its trainees');

reset role;
update public.app_settings set ip_lock_website = true;
set role authenticated;
select tests.eq(public.lms_trainees(), null, 'the website is on the list too: not from elsewhere');
reset role;
update public.staff_sessions set ip = '203.0.113.78' where session_id = pg_temp.sid();
set role authenticated;
select tests.ok(public.lms_trainees() is not null, 'from a listed address');

reset role;
update public.app_settings set ip_lock_website = false;
update public.staff_sessions set locked_at = now() where session_id = pg_temp.sid();
set role authenticated;
select tests.eq(public.lms_trainees(), null, 'locked');
reset role;
update public.staff_sessions set locked_at = null, last_seen_at = now() - interval '1 day' where session_id = pg_temp.sid();
set role authenticated;
select tests.eq(public.lms_trainees(), null, 'idle too long');
reset role;
update public.staff_sessions set last_seen_at = now() where session_id = pg_temp.sid();
update public.staff set signed_out_at = now() + interval '1 minute' where user_id = '00000000-0000-0000-0000-0000000000a1';
set role authenticated;
select tests.eq(public.lms_trainees(), null, 'signed out everywhere');
reset role;
update public.staff set signed_out_at = null, active = false where user_id = '00000000-0000-0000-0000-0000000000a1';
set role authenticated;
select tests.eq(public.lms_trainees(), null, 'no longer staff');
reset role;
update public.staff set active = true where user_id = '00000000-0000-0000-0000-0000000000a1';
update public.app_settings set ip_lock_enabled = false;
delete from public.ip_allowlist where label = 'LMS test';
delete from public.staff_sessions where session_id = pg_temp.sid();
select tests.logout();

\echo '64_lms_trainees: ok'
