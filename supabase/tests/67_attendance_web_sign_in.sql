-- One sign-in: the email of the website's staff sign-in opens one's own attendance.

\set QUIET on
set client_min_messages = warning;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000671', 'p-67@principal.invalid'),
  ('00000000-0000-0000-0000-000000000672', 'e-67@staff-app.invalid'),
  ('00000000-0000-0000-0000-000000000673', 'Clerk67@example.com'),
  ('00000000-0000-0000-0000-000000000674', 'other67@example.com');
delete from public.attendance_viewers;
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000671', 'Test Principal', 'p67@example.com', false);
insert into public.staff (user_id, full_name, role) values ('00000000-0000-0000-0000-000000000673', 'Test Clerk', 'cashier'), ('00000000-0000-0000-0000-000000000674', 'Test Other', 'cashier');
insert into public.attendance_people (full_name, post, phone, device_no, from_day) values ('W1', '', '01720000001', '671', current_date), ('W2', '', '01720000002', '672', current_date);
create temp table w as select full_name as n, id from public.attendance_people where full_name ~ '^W\d$';
grant select on w to public;
insert into public.attendance_staff (person_id, user_id, login) select id, '00000000-0000-0000-0000-000000000672', '01720000001' from w where n = 'W1';

select tests.eq(public.attendance_login_begin('clerk67@example.com', 'ip67'), '{"email": null, "try_id": null}'::jsonb, 'not linked: no way in, and no wrong try');
select tests.eq((select count(*) from public.app_password_tries where ip_hash = 'ip67'), 0::bigint, 'nothing counted');

select tests.login('00000000-0000-0000-0000-000000000671', 'aal1');
select tests.throws($$select public.attendance_save_web((select id from w where n = 'W1'), 'nobody67@example.com')$$, 'web_unknown', 'only an email of the website''s staff');
select public.attendance_save_web(id, ' CLERK67@example.com ') from w where n = 'W1';
select tests.throws($$select public.attendance_save_web((select id from w where n = 'W2'), 'clerk67@example.com')$$, 'web_taken', 'one person each');
select tests.throws($$select public.attendance_save_web(gen_random_uuid(), 'other67@example.com')$$, 'not_found', 'somebody on the list');
select tests.eq((select p ->> 'web' from jsonb_array_elements(public.attendance_settings() -> 'people') p where p ->> 'name' = 'W1'), 'clerk67@example.com', 'the principal sees it');
select tests.logout();

create temp table t as select public.attendance_login_begin('Clerk67@example.com', 'ip67') as v;
select tests.eq((v ->> 'email') || ' ' || (v ->> 'web'), 'e-67@staff-app.invalid clerk67@example.com', 'the password is the website''s, the account the attendance''s') from t;
select tests.eq(v ->> 'person', (select id::text from w where n = 'W1'), 'theirs') from t;
select public.attendance_staff_login_result((v ->> 'try_id')::bigint, true, (v ->> 'person')::uuid) from t;

-- The office's first password still stands: only the way by the website goes past it.
select tests.login('00000000-0000-0000-0000-000000000672', 'aal1');
select tests.throws($$select public.attendance_my_day()$$, 'password_change_required', 'with the first password they choose their own');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000672", "role": "authenticated", "aal": "aal1", "amr": [{"method": "password", "timestamp": 1}]}', false);
select tests.throws($$select public.attendance_my_day()$$, 'password_change_required', 'and so it says');
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000672", "role": "authenticated", "aal": "aal1", "amr": [{"method": "otp", "timestamp": 1}]}', false);
select tests.eq(public.attendance_my_day() -> 'person' ->> 'web', 'clerk67@example.com', 'by the website''s email it opens');
select tests.eq(public.attendance_me() ->> 'web', 'clerk67@example.com', 'and the website is told it');
select tests.throws($$select public.attendance_save_web((select id from w where n = 'W1'), '')$$, 'not_principal', 'only the principal links');
select tests.logout();

do $$
begin
  for i in 1..5 loop
    perform public.attendance_login_begin('clerk67@example.com', 'ip67');
  end loop;
end $$;
select tests.ok((public.attendance_login_begin('clerk67@example.com', 'ip67') ->> 'locked_for') = '900', 'five wrong ones lock it');
select tests.throws($$select public.attendance_staff_login_begin('01720000001', 'ip67')$$, 'account_locked', 'with the mobile number too');
update public.attendance_staff set failed_count = 0, locked_until = null;
update public.staff set active = false where user_id = '00000000-0000-0000-0000-000000000673';
select tests.eq(public.attendance_login_begin('clerk67@example.com', 'ip67b') ->> 'email', null, 'nobody''s once they are off the website''s staff');

select tests.login('00000000-0000-0000-0000-000000000671', 'aal1');
select public.attendance_save_web(id, '') from w where n = 'W1';
select tests.logout();
select tests.eq((select web_email from public.attendance_people p join w on w.id = p.id where n = 'W1'), null, 'and taken off again');

-- The principal's own email may be a website sign-in of theirs as well.
select tests.eq(public.attendance_login_begin('p67@example.com', 'ip67c') -> 'also', null, 'nobody of the website has it');
update auth.users set email = 'P67@example.com' where id = '00000000-0000-0000-0000-000000000674';
select tests.eq(public.attendance_login_begin(' P67@example.com', 'ip67c') - 'try_id', '{"email": "p-67@principal.invalid", "also": "p67@example.com"}'::jsonb, 'the website''s password opens it too');
update public.attendance_viewers set must_change = true;
select tests.eq(public.attendance_login_begin('p67@example.com', 'ip67c') -> 'also', null, 'not before they chose their own password');
update public.attendance_viewers set must_change = false;
update public.staff set active = false where user_id = '00000000-0000-0000-0000-000000000674';
select tests.eq(public.attendance_login_begin('p67@example.com', 'ip67c') -> 'also', null, 'nor once they are off the website''s staff');
select tests.eq((select failed_count from public.attendance_viewers), 4, 'every try counts');

delete from public.attendance_viewers;
delete from public.attendance_people where full_name ~ '^W\d$';
delete from public.app_password_tries where ip_hash like 'ip67%';
delete from public.staff where user_id in ('00000000-0000-0000-0000-000000000673', '00000000-0000-0000-0000-000000000674');
