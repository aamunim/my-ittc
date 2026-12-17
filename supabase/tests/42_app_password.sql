-- The student app: signing in with the roll number and a password, the switches, the lock.

\set QUIET on
set client_min_messages = warning;
update public.staff set signed_out_at = null;

do $$
declare
  v_course uuid := (select id from public.courses order by name limit 1);
  v_s uuid;
  v_t uuid;
begin
  insert into public.students (student_code, full_name, phone, course_id)
  values ('PW-0001', 'Password Student', '01711000071', v_course) returning id into v_s;
  insert into public.students (student_code, full_name, phone, course_id)
  values ('PW-0002', 'Password Student Two', '01711000072', v_course) returning id into v_t;
  perform tests.keep('pw1', v_s);
  perform tests.keep('pw2', v_t);
  insert into auth.users (id, email) values
    ('00000000-0000-0000-0000-0000000000e1', v_s || '@students.invalid'),
    ('00000000-0000-0000-0000-0000000000e2', v_t || '@students.invalid');
  -- The same student's phone, signed in with the SMS code.
  insert into auth.users (id, phone, phone_confirmed_at) values
    ('00000000-0000-0000-0000-0000000000e3', '8801711000071', now());
  insert into public.app_student_logins (student_id, user_id) values
    (v_s, '00000000-0000-0000-0000-0000000000e1'),
    (v_t, '00000000-0000-0000-0000-0000000000e2');
end $$;

-- Only the edge function may ask.
select tests.login_anon();
select tests.throws($$select public.app_password_begin('PW-0001', null)$$, 'permission denied%', 'anon cannot begin a password sign-in');
select tests.throws($$select public.app_password_result(1, true)$$, 'permission denied%', 'nor report one');
select tests.throws($$select * from public.app_student_logins$$, 'permission denied%', 'nor read the links');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000e1', 'aal1');
select tests.throws($$select public.app_password_begin('PW-0001', null)$$, 'permission denied%', 'nor a signed-in student');
select tests.throws($$select public.app_password_result(1, true)$$, 'permission denied%', 'nor report one as a student');
select tests.throws($$select public.app_password_changed('PW-0001')$$, 'permission denied%', 'nor skip choosing a password');
select tests.logout();

-- Off by default: nothing changes until the office turns it on.
set role service_role;
select tests.eq(public.app_config() -> 'login', '{"password": false, "otp": true}'::jsonb, 'off by default, SMS code only');
select tests.throws($$select public.app_password_begin('PW-0001', null)$$, 'password_login_off', 'password sign-in refused while off');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000e1', 'aal1');
select tests.eq(public.app_me(), '[]'::jsonb, 'a password user sees nothing while it is off');
select tests.logout();

update public.app_settings set app_password_login = true;
set role service_role;
select tests.eq(public.app_config() -> 'login', '{"password": true, "otp": true}'::jsonb, 'on, SMS code kept as a second way');
do $$
declare
  b jsonb := public.app_password_begin(' pw-0001 ', 'ip1');
  u jsonb := public.app_password_begin('NOBODY-1', 'ip1');
begin
  perform tests.eq(b ->> 'email', tests.id('pw1') || '@students.invalid', 'any case: the address to sign in with');
  perform tests.eq(u -> 'email', 'null'::jsonb, 'an unknown roll number: no address');
  perform tests.ok(u ? 'try_id', 'same shape');
  perform tests.eq((public.app_password_result((b ->> 'try_id')::bigint, true) ->> 'must_change')::boolean, true, 'the office''s password must be changed');
  perform tests.throws(format('select public.app_password_result(%s, true)', b ->> 'try_id'), 'not_found', 'a try is answered once');
end $$;
select tests.throws($$select public.app_password_begin('bad code!', null)$$, 'invalid_login', 'a roll number only');
reset role;

-- Must change first: sees nothing, but knows why.
select tests.login('00000000-0000-0000-0000-0000000000e1', 'aal1');
select tests.eq(public.app_me(), '[]'::jsonb, 'nothing before choosing a password');
select tests.eq(public.app_login_state(), jsonb_build_object('kind', 'password', 'student_code', 'PW-0001', 'must_change', true), 'login state says why');
select tests.logout();
set role service_role;
select public.app_password_changed('pw-0001');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000e1', 'aal1');
select tests.eq(public.app_login_state() ->> 'must_change', 'false', 'changed');
select tests.eq(jsonb_array_length(public.app_me()), 1, 'now sees themself');
select tests.eq(public.app_me() -> 0 ->> 'student_code', 'PW-0001', 'their own record only');
select tests.eq((select count(*)::integer from public.my_student_ids()), 1, 'one student');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000e3', 'aal1');
select tests.eq(public.app_login_state(), '{"kind": "phone"}'::jsonb, 'an SMS user is a phone user');
select tests.logout();
set role service_role;
select tests.throws($$select public.app_password_changed('NOBODY-1')$$, 'not_found', 'no link, nothing to mark');
reset role;

-- Five wrong in a row lock the roll number for 15 minutes; a right one clears the count.
create function pg_temp.try(p_ok boolean) returns jsonb language sql as $$
  select public.app_password_result((public.app_password_begin('PW-0002', 'ip2') ->> 'try_id')::bigint, p_ok)
$$;
grant execute on function pg_temp.try(boolean) to service_role;
set role service_role;
do $$
declare
  r jsonb;
begin
  for i in 1..3 loop perform pg_temp.try(false); end loop;
  perform pg_temp.try(true);
  for i in 1..4 loop
    r := pg_temp.try(false);
    perform tests.eq(r -> 'locked_for', 'null'::jsonb, format('wrong try %s: not locked yet', i));
  end loop;
  r := pg_temp.try(false);
  perform tests.eq((r ->> 'locked_for')::integer, 900, 'the fifth wrong in a row locks');
end $$;
select tests.throws($$select public.app_password_begin('PW-0002', 'ip2')$$, 'account_locked', 'locked');
reset role;
select tests.ok((select locked_until > now() + interval '14 minutes' from public.app_student_logins where student_id = tests.id('pw2')), 'for 15 minutes');
update public.app_student_logins set locked_until = now() - interval '1 second' where student_id = tests.id('pw2');
set role service_role;
select tests.eq(public.app_password_begin('PW-0002', 'ip2') ->> 'email', tests.id('pw2') || '@students.invalid', 'open again after the lock');
-- Tries side by side: each is counted before Auth answers, so the sixth is refused.
do $$
begin
  for i in 1..4 loop perform public.app_password_begin('PW-0002', 'ip3'); end loop;
end $$;
select tests.throws($$select public.app_password_begin('PW-0002', 'ip3')$$, 'account_locked', 'the sixth open try is refused');
reset role;
update public.app_student_logins set locked_until = null, failed_count = 0 where student_id = tests.id('pw2');

-- Stopped, archived, deleted: no address.
update public.app_student_logins set enabled = false where student_id = tests.id('pw2');
set role service_role;
select tests.eq(public.app_password_begin('PW-0002', null) -> 'email', 'null'::jsonb, 'stopped by the office');
reset role;
update public.app_student_logins set enabled = true where student_id = tests.id('pw2');
update auth.users set deleted_at = now() where id = '00000000-0000-0000-0000-0000000000e2';
set role service_role;
select tests.eq(public.app_password_begin('PW-0002', null) -> 'email', 'null'::jsonb, 'auth user deleted');
reset role;
update auth.users set deleted_at = null where id = '00000000-0000-0000-0000-0000000000e2';

-- Thirty failed tries an hour per IP; right ones do not count.
set role service_role;
do $$
begin
  for i in 1..40 loop
    perform public.app_password_result((public.app_password_begin('PW-0001', 'ip7') ->> 'try_id')::bigint, true);
  end loop;
  for i in 1..30 loop perform public.app_password_begin(format('X-%s', i), 'ip9'); end loop;
end $$;
select tests.eq(public.app_password_begin('PW-0001', 'ip7') ->> 'email', tests.id('pw1') || '@students.invalid', 'forty right sign-ins from one Wi-Fi are fine');
select tests.throws($$select public.app_password_begin('PW-0001', 'ip9')$$, 'too_many_requests', 'thirty failed tries an hour per IP');
select tests.eq(public.app_password_begin('PW-0001', 'ip8') ->> 'email', tests.id('pw1') || '@students.invalid', 'another IP is fine');
do $$
begin
  -- Some earlier tries in this file had no IP too.
  for i in 1..30 loop
    begin
      perform public.app_password_begin(format('Y-%s', i), null);
    exception when others then
      perform tests.eq(sqlerrm, 'too_many_requests', 'the shared allowance runs out');
    end;
  end loop;
end $$;
select tests.throws($$select public.app_password_begin('PW-0001', null)$$, 'too_many_requests', 'callers without an IP share one allowance');
reset role;
update public.app_student_logins set locked_until = null, failed_count = 0;
delete from public.app_password_tries;

-- SMS code off while password is on: no codes, and SMS sessions see nothing.
update public.app_settings set app_otp_with_password = false;
set role service_role;
select tests.eq(public.app_config() -> 'login', '{"password": true, "otp": false}'::jsonb, 'password only');
select tests.throws($$select public.app_otp_check('01711000072', null)$$, 'otp_login_off', 'no code asked');
select tests.eq(public.app_otp_sms_allowed('8801711000072'), false, 'hook sends none');
select tests.throws($$select public.app_otp_verify_check('01711000072')$$, 'otp_login_off', 'no code checked');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000e3', 'aal1');
select tests.eq(public.app_me(), '[]'::jsonb, 'an SMS session sees nothing');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000e1', 'aal1');
select tests.eq(jsonb_array_length(public.app_me()), 1, 'a password session still does');
select tests.logout();

-- Password sign-in off again: the SMS code is back whatever the second switch says, and
-- password sessions see nothing.
update public.app_settings set app_password_login = false;
set role service_role;
select tests.eq(public.app_config() -> 'login', '{"password": false, "otp": true}'::jsonb, 'off: SMS code as before');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000e3', 'aal1');
select tests.eq(jsonb_array_length(public.app_me()), 1, 'SMS session sees the student again');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000e1', 'aal1');
select tests.eq(public.app_me(), '[]'::jsonb, 'password session sees nothing');
select tests.logout();
update public.app_settings set app_otp_with_password = true;

-- An archived student's link opens nothing.
update public.app_settings set app_password_login = true;
update public.students set status = 'archived' where id = tests.id('pw1');
set role service_role;
select tests.eq(public.app_password_begin('PW-0001', null) -> 'email', 'null'::jsonb, 'archived: no address');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000e1', 'aal1');
select tests.eq(public.app_me(), '[]'::jsonb, 'archived: sees nothing');
select tests.logout();
update public.students set status = 'active' where id = tests.id('pw1');
update public.app_settings set app_password_login = false;

\echo '42_app_password: ok'
