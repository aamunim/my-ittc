-- Clears the test data from the live project before real use starts.
--
-- Run it once, by hand, in the Supabase dashboard: SQL Editor -> paste the whole file -> Run.
-- It is not a migration and the Deploy database workflow never runs it.
--
-- It deletes EVERY student and everything about students: fees charged, payments, receipts,
-- approvals, online payments, exams, SMS, ID cards, imports, cash closings, bank deposits, the
-- audit log, and the app sign-ins of students. Receipt numbers start again from each series'
-- starting number.
--
-- It also deletes the set-up made for them: courses, batches, sessions, campuses, fee plans,
-- fee heads, discount rules and late-fee exemptions. Two things stay, as the panel does not work
-- without them: the first campus (rename it on the panel) and the eight built-in fee heads.
--
-- It keeps: institution settings, receipt series and designs, bank accounts, staff, the IP list
-- and the staff login history. Staff attendance is kept whole: the people, their scans, leave,
-- tasks and voice messages, and the sign-ins of the principal and the staff in the app.
--
-- Only for the test period: once a real student or a real payment is in, never run it.
-- Everything runs in one transaction; if any step fails, nothing is deleted.

begin;

-- The money tables refuse changes and deletes by design. Switch those guards off for this
-- transaction only; the "enable" lines at the end switch them back on before commit.
alter table public.audit_log disable trigger user;
alter table public.receipts disable trigger user;
alter table public.approvals disable trigger user;
alter table public.ledger_entries disable trigger user;
alter table public.bank_deposits disable trigger user;
alter table public.students disable trigger user;
alter table public.student_installments disable trigger user;
alter table public.student_plan_versions disable trigger user;
alter table public.approval_messages disable trigger user;
alter table public.discount_rule_uses disable trigger user;
alter table public.late_fee_charges disable trigger user;
alter table public.late_fee_exemptions disable trigger user;
alter table public.online_payments disable trigger user;
alter table public.pay_links disable trigger user;
alter table public.receipt_prints disable trigger user;
alter table public.receipt_paper_checks disable trigger user;
alter table public.receipt_series_counters disable trigger user;
alter table public.import_batches disable trigger user;
alter table public.import_rows disable trigger user;
alter table public.plan_updates disable trigger user;
alter table public.sms_messages disable trigger user;
alter table public.student_cards disable trigger user;
alter table public.former_students disable trigger user;
alter table public.receipt_items disable trigger user;
alter table public.other_amounts disable trigger user;
alter table public.cash_closings disable trigger user;
alter table public.app_student_logins disable trigger user;
alter table public.exam_students disable trigger user;
alter table public.exams disable trigger user;
alter table public.fee_plans disable trigger user;
alter table public.fee_plan_versions disable trigger user;
alter table public.fee_plan_installments disable trigger user;
alter table public.fee_plan_items disable trigger user;
alter table public.discount_rules disable trigger user;
alter table public.batches disable trigger user;
alter table public.courses disable trigger user;
alter table public.academic_sessions disable trigger user;
alter table public.campuses disable trigger user;
alter table public.fee_heads disable trigger user;
alter table public.receipt_templates disable trigger user;
alter table public.staff disable trigger user;

-- Students' sign-in accounts (phone or password logins). Those of the panel's staff, and of the
-- principal and the staff in the app's attendance part, are kept.
delete from auth.users u
where not exists (select 1 from public.staff s where s.user_id = u.id)
  and not exists (select 1 from public.attendance_viewers v where v.user_id = u.id)
  and not exists (select 1 from public.attendance_staff a where a.user_id = u.id);

-- approvals and ledger_entries point at each other; break that link first.
update public.approvals set entry_id = null where entry_id is not null;
update public.receipts set price_approval_id = null where price_approval_id is not null;  -- and these two

delete from public.exam_students;
delete from public.exams;
delete from public.approval_messages;
delete from public.discount_rule_uses;
delete from public.late_fee_charges;
delete from public.online_payments;
delete from public.pay_links;
delete from public.receipt_prints;
delete from public.receipt_paper_checks;
delete from public.import_rows;
delete from public.sms_messages;
delete from public.student_cards;
delete from public.app_student_logins;
delete from public.ledger_entries;
delete from public.approvals;
delete from public.receipt_items;
delete from public.receipts;
delete from public.plan_updates;
delete from public.student_plan_versions;
delete from public.student_installments;
delete from public.fee_plans where student_id is not null;  -- made for one student: before the students
delete from public.former_students;
delete from public.other_amounts;
delete from public.students;
delete from public.import_batches;

-- The set-up. Receipt designs stay: one made for a course or another campus is no longer tied to it.
delete from public.late_fee_exemptions;
delete from public.discount_rules;
delete from public.fee_plans;
delete from public.batches;
update public.receipt_templates set course_id = null, campus_id = null, is_default = false
where course_id is not null or campus_id is not null;
delete from public.courses;
delete from public.academic_sessions;
delete from public.fee_heads
where code is null
   or code not in ('OPENING', 'ADMISSION', 'REGISTRATION', 'TUITION', 'EXAM', 'CERTIFICATE', 'ID_CARD', 'LATE_FEE');
update public.staff set campus_id = public.default_campus_id() where campus_id <> public.default_campus_id();
delete from public.campuses where id <> public.default_campus_id();

delete from public.receipt_series_counters;  -- receipt numbers start again
delete from public.cash_closings;
delete from public.bank_deposits;
delete from public.integrity_checks;
delete from public.rpc_requests;
delete from public.app_otp_requests;
delete from public.app_password_tries;
delete from public.audit_log;

alter table public.audit_log enable trigger user;
alter table public.receipts enable trigger user;
alter table public.approvals enable trigger user;
alter table public.ledger_entries enable trigger user;
alter table public.bank_deposits enable trigger user;
alter table public.students enable trigger user;
alter table public.student_installments enable trigger user;
alter table public.student_plan_versions enable trigger user;
alter table public.approval_messages enable trigger user;
alter table public.discount_rule_uses enable trigger user;
alter table public.late_fee_charges enable trigger user;
alter table public.late_fee_exemptions enable trigger user;
alter table public.online_payments enable trigger user;
alter table public.pay_links enable trigger user;
alter table public.receipt_prints enable trigger user;
alter table public.receipt_paper_checks enable trigger user;
alter table public.receipt_series_counters enable trigger user;
alter table public.import_batches enable trigger user;
alter table public.import_rows enable trigger user;
alter table public.plan_updates enable trigger user;
alter table public.sms_messages enable trigger user;
alter table public.student_cards enable trigger user;
alter table public.former_students enable trigger user;
alter table public.receipt_items enable trigger user;
alter table public.other_amounts enable trigger user;
alter table public.cash_closings enable trigger user;
alter table public.app_student_logins enable trigger user;
alter table public.exam_students enable trigger user;
alter table public.exams enable trigger user;
alter table public.fee_plans enable trigger user;
alter table public.fee_plan_versions enable trigger user;
alter table public.fee_plan_installments enable trigger user;
alter table public.fee_plan_items enable trigger user;
alter table public.discount_rules enable trigger user;
alter table public.batches enable trigger user;
alter table public.courses enable trigger user;
alter table public.academic_sessions enable trigger user;
alter table public.campuses enable trigger user;
alter table public.fee_heads enable trigger user;
alter table public.receipt_templates enable trigger user;
alter table public.staff enable trigger user;

-- What is left: every number here should be 0, but campuses 1 and fee_heads 8.
select
  (select count(*) from public.students) as students,
  (select count(*) from public.receipts) as receipts,
  (select count(*) from public.ledger_entries) as ledger_entries,
  (select count(*) from public.online_payments) as online_payments,
  (select count(*) from public.approvals) as approvals,
  (select count(*) from public.exams) as exams,
  (select count(*) from public.courses) as courses,
  (select count(*) from public.batches) as batches,
  (select count(*) from public.academic_sessions) as academic_sessions,
  (select count(*) from public.fee_plans) as fee_plans,
  (select count(*) from public.discount_rules) as discount_rules,
  (select count(*) from public.campuses) as campuses,
  (select count(*) from public.fee_heads) as fee_heads,
  (select count(*) from public.audit_log) as audit_log;

commit;
