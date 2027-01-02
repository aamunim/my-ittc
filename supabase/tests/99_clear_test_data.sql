-- scripts/clear-test-data.sql, on everything the tests before this one left. Always the last test.
\set QUIET on
set client_min_messages = warning;
select set_config('request.jwt.claims', '', false);
reset role;
insert into public.campuses (code, name) values ('CLEAR', 'Second campus');
update public.staff set campus_id = (select id from public.campuses where code = 'CLEAR') where user_id = '00000000-0000-0000-0000-0000000000a4';
insert into public.fee_heads (code, name_bn, name_en) values ('CLEARME', 'অন্য', 'Other');

-- One of each sign-in that must stay, and a plan and an exam of a student.
insert into auth.users (id, phone) values
  ('00000000-0000-0000-0000-00000000c991', '8801900000991'),
  ('00000000-0000-0000-0000-00000000c992', '8801900000992'),
  ('00000000-0000-0000-0000-00000000c993', '8801900000993');
insert into public.attendance_viewers (user_id, full_name, email) values ('00000000-0000-0000-0000-00000000c991', 'Principal', 'clear-test@example.com');
insert into public.attendance_people (id, full_name, from_day) values ('00000000-0000-0000-0000-00000000c999', 'Office Staff', public.today_dhaka());
insert into public.attendance_staff (person_id, user_id, login) values ('00000000-0000-0000-0000-00000000c999', '00000000-0000-0000-0000-00000000c992', '01900000992');

select tests.ok((select count(*) from public.students) > 0 and (select count(*) from public.ledger_entries) > 0
  and (select count(*) from public.exam_students) > 0 and (select count(*) from public.fee_plans where student_id is not null) > 0,
  'clear: there is something of each to delete');

-- How many rows each table has, before.
create table tests.before as
select t.tablename::text as name, (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I', t.tablename), false, true, '')))[1]::text::bigint as n
from pg_tables t where t.schemaname = 'public';

\ir ../scripts/clear-test-data.sql

do $$
declare
  r record;
  v_now bigint;
  v_gone text[] := '{academic_sessions,batches,courses,discount_rules,fee_plan_installments,fee_plan_items,fee_plan_versions,fee_plans,former_students,other_amounts,receipt_items,late_fee_exemptions,app_otp_requests,app_password_tries,app_student_logins,approval_messages,approvals,audit_log,bank_deposits,cash_closings,discount_rule_uses,exam_students,exams,import_batches,import_rows,integrity_checks,late_fee_charges,ledger_entries,online_payments,pay_links,plan_updates,receipt_paper_checks,receipt_prints,receipt_series_counters,receipts,rpc_requests,sms_messages,student_cards,student_installments,student_plan_versions,students}';
  -- Lose only some rows: voice_use those of sign-ins that are gone.
  v_partly text[] := '{attendance_voice_use,campuses,fee_heads}';
begin
  for r in select b.name, b.n from tests.before b join pg_tables t on t.schemaname = 'public' and t.tablename = b.name loop
    execute format('select count(*) from public.%I', r.name) into v_now;
    if r.name = any (v_gone) then
      perform tests.eq(v_now, 0::bigint, 'clear: empty: ' || r.name);
    elsif not r.name = any (v_partly) then
      perform tests.eq(v_now, r.n, 'clear: kept, or a new table to add to the script: ' || r.name);
    end if;
  end loop;
end $$;
select tests.eq((select array_agg(code order by code) from public.fee_heads), '{ADMISSION,CERTIFICATE,EXAM,ID_CARD,LATE_FEE,OPENING,REGISTRATION,TUITION}'::text[], 'clear: the built-in fee heads stay');
select tests.eq((select count(*) from public.campuses), 1::bigint, 'clear: the first campus stays');
select tests.eq((select array_agg(right(id::text, 3) order by id) from auth.users where id::text like '%c99_'), array['991', '992'], 'clear: the principal and staff keep their sign-in');
select tests.ok(not exists (select 1 from public.staff s where not exists (select 1 from auth.users u where u.id = s.user_id)), 'clear: panel staff keep theirs');
select tests.eq((select count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid where c.relnamespace = 'public'::regnamespace and not t.tgisinternal and t.tgenabled = 'D'), 0::bigint,
  'clear: every guard is on again');

-- The panel can start again from here.
do $$
declare
  v_course uuid;
begin
  insert into public.courses (name, code) values ('First real course', 'REAL1') returning id into v_course;
  insert into public.batches (course_id, name) values (v_course, 'Batch 1');
  insert into public.students (student_code, full_name, course_id, batch_id) select 'REAL-1', 'First Student', v_course, b.id from public.batches b;
end $$;
select tests.eq((select count(*) from public.students), 1::bigint, 'clear: a first student can be added after it');
