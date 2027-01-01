-- Staff attendance: a sign-in of one's own for the staff, and asking for leave.

\set QUIET on
set client_min_messages = warning;

create temp table n as select extract(year from x)::integer as y, x::date as today, x::date + 7 + mod(11 - extract(dow from x)::integer, 7) as thu from public._attendance_now() x;
grant select on n to public;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000561', 'p-61@principal.invalid'),
  ('00000000-0000-0000-0000-000000000562', 'e-62@staff-app.invalid'), ('00000000-0000-0000-0000-000000000563', 'e-63@staff-app.invalid'),
  ('00000000-0000-0000-0000-000000000564', 'x64@example.com');
insert into public.attendance_viewers (user_id, full_name, email, must_change) values ('00000000-0000-0000-0000-000000000561', 'Test Principal', 'p61@example.com', false);
insert into public.attendance_people (full_name, post, device_no, phone, from_day)
  select 'S' || i, '', 's' || i, case i when 1 then '01700000001' when 2 then '+8801700000002' end, today - 40 from n, generate_series(1, 3) i;
create temp table p as select full_name as n, id from public.attendance_people where full_name in ('S1', 'S2', 'S3');
grant select on p to public;

select tests.login('00000000-0000-0000-0000-000000000561', 'aal1');
create function pg_temp.id(t text) returns uuid language sql as $$ select id from p where n = t $$;
select tests.eq(public.attendance_sign_in_ready(pg_temp.id('S2')), '01700000002', 'the number as it is typed');
select tests.throws($$select public.attendance_sign_in_ready(pg_temp.id('S3'))$$, 'phone_needed', 'no number, no sign-in');
select tests.throws($$select public.attendance_sign_in_saved(pg_temp.id('S1'), '00000000-0000-0000-0000-000000000564')$$, 'invalid_request', 'only an account made for it');
select public.attendance_sign_in_saved(pg_temp.id('S1'), '00000000-0000-0000-0000-000000000562');
select public.attendance_sign_in_saved(pg_temp.id('S2'), '00000000-0000-0000-0000-000000000563');
select tests.throws($$select public.attendance_save_person(pg_temp.id('S1'), 'S1', '', '01700000002', 's1')$$, 'phone_taken', 'two cannot sign in with one number');
select tests.throws($$select public.attendance_save_person(pg_temp.id('S1'), 'S1', '', null, 's1')$$, 'phone_needed', 'the sign-in needs its number');
select public.attendance_save_person(pg_temp.id('S1'), 'S1', '', '01700000009', 's1');
select tests.eq((select x -> 'sign_in' ->> 'must_change' from jsonb_array_elements(public.attendance_settings() -> 'people') x where x ->> 'name' = 'S1'), 'true', 'the list says who has one');
select tests.throws($$select public.attendance_my_day()$$, 'not_found', 'the principal has not said who of the staff they are');
select tests.logout();

-- Signing in: five wrong ones lock it.
set role service_role;
select tests.eq(public.attendance_staff_login_begin('01700000001', 'ip56') ->> 'email', null, 'the old number is no use');
create temp table t as select public.attendance_staff_login_begin('+880 1700-000009', 'ip56') as v;
select tests.eq(v ->> 'email', 'e-62@staff-app.invalid', 'the new one is') from t;
select tests.eq((public.attendance_staff_login_result((v ->> 'try_id')::bigint, true, (v ->> 'person')::uuid) - 'locked_for')::text, '{"name": "S1", "must_change": true}', 'in') from t;
select tests.throws($$select public.attendance_staff_login_result((v ->> 'try_id')::bigint, true, (v ->> 'person')::uuid) from t$$, 'not_found', 'a try counts once');
create temp table w (i integer, v jsonb);
do $$ declare x jsonb; begin for i in 1..5 loop
  x := public.attendance_staff_login_begin('01700000002', 'ip56');
  insert into w values (i, public.attendance_staff_login_result((x ->> 'try_id')::bigint, false, (x ->> 'person')::uuid));
end loop; end $$;
select tests.eq((select string_agg(i || ':' || (v ->> 'locked_for'), ' ') from w), '5:900', 'the fifth locks it');
select tests.throws($$select public.attendance_staff_login_begin('01700000002', 'ip56')$$, 'account_locked', 'locked');
reset role;

select tests.login('00000000-0000-0000-0000-000000000562', 'aal1');
select tests.eq((public.attendance_me() - 'name')::text, '{"web": null, "kind": "staff", "email": "01700000009", "must_change": true}', 'who it is');
select tests.throws($$select public.attendance_my_day()$$, 'password_change_required', 'their own password first');
select tests.logout();
select public.attendance_password_changed('00000000-0000-0000-0000-000000000562'), public.attendance_password_changed('00000000-0000-0000-0000-000000000563');

-- Their own, and nobody else's.
select tests.login('00000000-0000-0000-0000-000000000562', 'aal1');
select tests.eq(public.attendance_my_day() -> 'person' ->> 'name', 'S1', 'their own day');
select tests.eq(public.attendance_my_month(today) -> 'person' ->> 'name', 'S1', 'their own month') from n;
select tests.eq(public.attendance_my_leave(y) ->> 'open', 'true', 'their own leave') from n;
select tests.throws($$select public.attendance_day()$$, 'not_principal', 'not everyone''s');
select tests.throws(format('select public.attendance_person(%L, %L)', (select id from p where n = 'S2'), today), 'not_principal', 'not another''s') from n;
select tests.throws(format('select public.attendance_mark(%L, %L, %L, ''leave'', null, null, ''x'')', (select id from p where n = 'S1'), today, today), 'not_principal', 'no leave of one''s own giving') from n;
select tests.throws(format('select public._attendance_person_json(%L, %L)', (select id from p where n = 'S2'), today), 'permission denied%', 'the inside is closed') from n;
select tests.throws($$select * from public.attendance_leave_asks$$, 'permission denied%', 'the tables are closed');

-- Thursday to Saturday: the Friday is off.
select tests.eq(jsonb_array_length(public.attendance_my_count(thu, thu + 2, 'casual') -> 'days'), 2, 'counted first') from n;
select public.attendance_my_ask(thu, thu + 2, 'casual', 'Wedding') from n;
select tests.throws(format('select public.attendance_my_ask(%L, %L, ''casual'', ''Again'')', thu, thu), 'already_asked', 'once') from n;
select tests.throws(format('select public.attendance_my_ask(%L, %L, ''casual'', ''x'')', thu + 1, thu + 1), 'no_working_day', 'a holiday') from n;
select tests.throws(format('select public.attendance_my_ask(%L, null, ''casual'', '' '')', thu + 4), 'reason_needed', 'why') from n;
select tests.throws(format('select public.attendance_my_ask(%L, null, ''medical'', ''x'')', today - 35), 'invalid_day', 'not for long ago') from n;
select public.attendance_my_ask(thu + 4, null, 'medical', 'Doctor') from n;
select public.attendance_my_ask(thu + 5, null, 'casual', 'Changed my mind') from n;
select public.attendance_my_ask_back((public.attendance_my_leave(y) -> 'asks' -> 0 ->> 'id')::bigint) from n;
select tests.eq(jsonb_array_length(public.attendance_my_leave(y) -> 'asks'), 2, 'taken back') from n;
select public.attendance_my_phone(repeat('a', 30));
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000563', 'aal1');
select tests.throws((select format('select public.attendance_my_ask_back(%s)', max(id)) from (select 1 as id union select 2) x), 'already_answered', 'not another''s');
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000561', 'aal1');
create temp table a as select public.attendance_day() -> 'asks' as v;
select tests.eq(jsonb_array_length(v), 2, 'two to answer') from a;
select tests.eq((v -> 0 ->> 'name') || (v -> 0 ->> 'days'), 'S12', 'S1, two days') from a;
select tests.eq(public.attendance_answer_leave((v -> 0 ->> 'id')::bigint, true, null), array[(select id from p where n = 'S1')], 'allowed') from a;
select public.attendance_answer_leave((v -> 1 ->> 'id')::bigint, false, 'Exam day') from a;
select tests.throws(format('select public.attendance_answer_leave(%s, true, null)', v -> 0 ->> 'id'), 'already_answered', 'once') from a;
select tests.eq((select sum((public.attendance_leave_person((select id from p where n = 'S1'), g) -> 'casual' ->> 'taken')::int) from n, generate_series(y, y + 1) g), 2::bigint, 'it counts as leave');
select public.attendance_save_leave_ask(false);
select tests.logout();

select tests.login('00000000-0000-0000-0000-000000000562', 'aal1');
select tests.eq((select string_agg((x ->> 'answer') || ' ' || (x ->> 'answer_why'), ',') from jsonb_array_elements(public.attendance_my_day() -> 'answers') x), 'refused Exam day,allowed ', 'they hear of it');
select tests.throws(format('select public.attendance_my_ask(%L, null, ''casual'', ''x'')', thu + 6), 'asks_closed', 'asking is closed') from n;
select tests.logout();
select tests.eq(public.attendance_phones_of(array[(select id from p where n = 'S1')]), array[repeat('a', 30)], 'their phone');
select tests.eq(public.attendance_phones_of(null), '{}'::text[], 'not the principal''s');

-- Off the list, or the sign-in taken: nothing is left.
select tests.login('00000000-0000-0000-0000-000000000561', 'aal1');
select public.attendance_remove_person((select id from p where n = 'S1'));
select tests.eq(public.attendance_take_sign_in((select id from p where n = 'S2')), '00000000-0000-0000-0000-000000000563'::uuid, 'the account to delete');
select tests.logout();
select tests.eq((select count(*) from public.attendance_staff) + (select count(*) from public.attendance_staff_phones), 0::bigint, 'none left');
select tests.login('00000000-0000-0000-0000-000000000562', 'aal1');
select tests.throws($$select public.attendance_my_day()$$, 'not_principal', 'out');
select tests.logout();

delete from public.attendance_people;
delete from public.attendance_viewers;
delete from public.app_password_tries where ip_hash = 'ip56';
update public.attendance_device set staff_ask = true;

\echo '56_attendance_staff: ok'
