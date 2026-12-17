-- The student app's API: who gets a sign-in code, how often, and who the signed-in person is.

\set QUIET on
set client_min_messages = warning;
update public.staff set signed_out_at = null;

do $$
declare
  v_course uuid := (select id from public.courses order by name limit 1);
  v_s1 uuid;
  v_s2 uuid;
begin
  insert into public.students (student_code, full_name, phone, guardian_phone, course_id)
  values ('APP-0001', 'App Student One', '01711000001', '01811000009', v_course) returning id into v_s1;
  insert into public.students (student_code, full_name, phone, guardian_phone, course_id)
  values ('APP-0002', 'App Student Two', '01711000002', '01811000009', v_course) returning id into v_s2;
  insert into public.students (student_code, full_name, phone, status)
  values ('APP-0003', 'App Archived', '01711000003', 'archived');
  perform tests.keep('app1', v_s1);
  perform tests.keep('app2', v_s2);
  -- A guardian (both students' guardian number), a stranger, and student one (phone not confirmed).
  insert into auth.users (id, phone, phone_confirmed_at) values
    ('00000000-0000-0000-0000-0000000000c1', '8801811000009', now()),
    ('00000000-0000-0000-0000-0000000000c2', '8801999000000', now()),
    ('00000000-0000-0000-0000-0000000000c3', '8801711000001', null);
end $$;

-- Only the edge functions may ask.
select tests.login_anon();
select tests.throws($$select public.app_otp_check('01711000001', null)$$, 'permission denied%', 'anon cannot ask for a code here');
select tests.throws($$select public.app_otp_sms_allowed('01711000001')$$, 'permission denied%', 'nor allow an SMS');
select tests.throws($$select public.app_config()$$, 'permission denied%', 'nor read the app config directly');
select tests.logout();

set role service_role;
select tests.throws($$select public.app_otp_check('12345', null)$$, 'invalid_phone', 'a Bangladeshi mobile number only');
do $$
declare
  a jsonb := public.app_otp_check('+880 1711-000001', 'iphash1');
  u jsonb := public.app_otp_check('01999000001', 'iphash1');
begin
  perform tests.eq((a ->> 'send')::boolean, true, 'a student''s number gets a code');
  perform tests.eq(a ->> 'phone', '01711000001', 'normalized');
  perform tests.eq((u ->> 'send')::boolean, false, 'an unknown number does not');
  perform tests.eq(u ->> 'retry_after', a ->> 'retry_after', 'but the answer looks the same');
  perform tests.eq((public.app_otp_check('01811000009', null) ->> 'send')::boolean, false, 'not a guardian''s number');
  perform tests.eq((public.app_otp_check('01711000003', null) ->> 'send')::boolean, false, 'not an archived student''s');
end $$;
select tests.throws($$select public.app_otp_check('01711000001', 'iphash2')$$, 'too_many_requests', 'one code a minute');
-- Five an hour per number.
update public.app_otp_requests set created_at = created_at - interval '2 minutes' where phone = '01711000001';
do $$
begin
  for i in 1..4 loop
    perform public.app_otp_check('01711000001', null);
    update public.app_otp_requests set created_at = created_at - interval '2 minutes' where phone = '01711000001';
  end loop;
end $$;
select tests.throws($$select public.app_otp_check('01711000001', null)$$, 'too_many_requests', 'five an hour');
-- Twenty an hour per IP.
do $$
begin
  for i in 1..20 loop
    perform public.app_otp_check(format('0191100%s', lpad(i::text, 4, '0')), 'iphash9');
  end loop;
end $$;
select tests.throws($$select public.app_otp_check('01911009999', 'iphash9')$$, 'too_many_requests', 'twenty an hour per IP');

-- The SMS hook checks again.
select tests.eq(public.app_otp_sms_allowed('8801711000002'), true, 'hook: a student''s number');
select tests.eq(public.app_otp_sms_allowed('8801999000000'), false, 'hook: not an unknown number');
select tests.eq(public.app_otp_sms_allowed('nonsense'), false, 'hook: not nonsense');
do $$
begin
  for i in 1..5 loop perform public.app_otp_sms_allowed('8801711000002'); end loop;
end $$;
select tests.eq(public.app_otp_sms_allowed('8801711000002'), false, 'hook: six SMS an hour at most');

-- Code tries: eight per number in 15 minutes.
do $$
begin
  for i in 1..8 loop perform public.app_otp_verify_check('01711000002'); end loop;
end $$;
select tests.throws($$select public.app_otp_verify_check('01711000002')$$, 'too_many_requests', 'eight code tries per 15 minutes');
select tests.throws($$select public.app_otp_verify_check('x')$$, 'invalid_phone', 'a real number only');

select tests.eq((public.app_config() -> 'modules' ->> 'fees')::boolean, true, 'fees module on');
select tests.eq((public.app_config() ->> 'min_version')::integer, 1, 'min version');
reset role;

-- Who the signed-in person is.
select tests.login('00000000-0000-0000-0000-0000000000c1', 'aal1'); -- guardian
select tests.eq(public.app_me(), '[]'::jsonb, 'a guardian sees no one: the app is for students');
select tests.logout();
update auth.users set phone_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000000c3';
select tests.login('00000000-0000-0000-0000-0000000000c3', 'aal1'); -- student one, now confirmed
select tests.eq(jsonb_array_length(public.app_me()), 1, 'a student sees themself');
select tests.eq(public.app_me() -> 0 ->> 'student_code', 'APP-0001', 'their own record');
select tests.eq(public.app_me() -> 0 -> 'relation', null, 'no relation field');
select tests.logout();
update auth.users set phone_confirmed_at = null where id = '00000000-0000-0000-0000-0000000000c3';
select tests.login('00000000-0000-0000-0000-0000000000c2', 'aal1'); -- stranger
select tests.eq(public.app_me(), '[]'::jsonb, 'a stranger sees no one');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000c3', 'aal1'); -- phone not confirmed
select tests.eq(public.app_me(), '[]'::jsonb, 'an unconfirmed phone sees no one');
select tests.logout();

\echo '40_app_api: ok'
