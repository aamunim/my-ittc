-- MY ITTC: who may see and change what (row level security and grants).
--
--   Students (phone OTP)   their own rows, and their children's as guardian; read only
--   viewer                 read everything a cashier reads, change nothing
--   cashier                + take payments (record_payment)
--   accounts               + students, courses, fee plans, charges, discounts, refund and
--                            cancel requests, approving others' requests, audit log
--   super_admin            + staff, settings
--   anon                   verify_receipt() only
--
-- Money only moves through the RPCs in 20261212180300; nobody gets insert/update/delete
-- on ledger_entries, receipts or approvals.
--
-- Supabase grants every new table and function to anon and authenticated by default.
-- This migration takes that back and grants exactly what is listed here; later migrations
-- must grant their own objects.

alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated;
-- Postgres itself grants EXECUTE on every new function to PUBLIC; a per-schema default cannot
-- take that away, only this one can.
alter default privileges for role postgres revoke execute on functions from public;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Row level security on every table
-- ---------------------------------------------------------------------------
alter table public.campuses enable row level security;
alter table public.app_settings enable row level security;
alter table public.staff enable row level security;
alter table public.audit_log enable row level security;
alter table public.courses enable row level security;
alter table public.academic_sessions enable row level security;
alter table public.batches enable row level security;
alter table public.students enable row level security;
alter table public.fee_heads enable row level security;
alter table public.fee_plans enable row level security;
alter table public.fee_plan_installments enable row level security;
alter table public.fee_plan_items enable row level security;
alter table public.student_installments enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_counters enable row level security;
alter table public.approvals enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.receipt_templates enable row level security;
alter table public.receipt_template_versions enable row level security;
alter table public.import_batches enable row level security;
alter table public.import_rows enable row level security;

-- Helpers the policies call.
grant execute on function public.current_staff_role() to authenticated;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.has_staff_role(public.staff_role[]) to authenticated;
grant execute on function public.my_student_ids() to authenticated;
grant execute on function public.today_dhaka() to authenticated;
grant execute on function public.normalize_bd_phone(text) to authenticated;
grant execute on function public.default_campus_id() to authenticated;

-- ---------------------------------------------------------------------------
-- Reference data: staff, and students with a record here, read it (the app shows course and
-- fee names); accounts and super admins change it. Someone who merely signed up reads nothing.
-- ---------------------------------------------------------------------------
grant select on public.campuses, public.courses, public.academic_sessions, public.batches, public.fee_heads
  to authenticated;
grant insert, update, delete on public.courses, public.academic_sessions, public.batches, public.fee_heads
  to authenticated;
grant update (name) on public.campuses to authenticated;

create policy campuses_read on public.campuses for select to authenticated
  using ((select public.is_staff()) or exists (select public.my_student_ids()));
create policy campuses_update on public.campuses for update to authenticated
  using ((select public.has_staff_role('super_admin')))
  with check ((select public.has_staff_role('super_admin')));

create policy courses_read on public.courses for select to authenticated
  using ((select public.is_staff()) or exists (select public.my_student_ids()));
create policy courses_write on public.courses for all to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));

create policy academic_sessions_read on public.academic_sessions for select to authenticated
  using ((select public.is_staff()) or exists (select public.my_student_ids()));
create policy academic_sessions_write on public.academic_sessions for all to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));

create policy batches_read on public.batches for select to authenticated
  using ((select public.is_staff()) or exists (select public.my_student_ids()));
create policy batches_write on public.batches for all to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));

create policy fee_heads_read on public.fee_heads for select to authenticated
  using ((select public.is_staff()) or exists (select public.my_student_ids()));
create policy fee_heads_write on public.fee_heads for all to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));

-- ---------------------------------------------------------------------------
-- Settings: staff and students read (the app needs partial-payment etc.); super admin changes.
-- ---------------------------------------------------------------------------
grant select on public.app_settings to authenticated;
grant update (
  partial_payment_enabled, gateway_charge_payer, late_fee_enabled, late_fee_amount, late_fee_grace_days,
  discount_approval_threshold, receipt_prefix, require_staff_mfa
) on public.app_settings to authenticated;

create policy app_settings_read on public.app_settings for select to authenticated
  using ((select public.is_staff()) or exists (select public.my_student_ids()));
create policy app_settings_update on public.app_settings for update to authenticated
  using ((select public.has_staff_role('super_admin')))
  with check ((select public.has_staff_role('super_admin')));

-- ---------------------------------------------------------------------------
-- Staff: staff see the staff list; super admin manages it. Everyone sees their own row,
-- so the admin panel can tell "not staff" from "staff without 2FA".
-- ---------------------------------------------------------------------------
grant select, delete on public.staff to authenticated;
grant insert (user_id, full_name, role, campus_id, active) on public.staff to authenticated;
grant update (full_name, role, campus_id, active) on public.staff to authenticated;

create policy staff_read on public.staff for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));
create policy staff_insert on public.staff for insert to authenticated
  with check ((select public.has_staff_role('super_admin')));
-- A super admin cannot change or remove their own row (no locking themselves out by accident).
create policy staff_update on public.staff for update to authenticated
  using ((select public.has_staff_role('super_admin')) and user_id <> (select auth.uid()))
  with check ((select public.has_staff_role('super_admin')) and user_id <> (select auth.uid()));
create policy staff_delete on public.staff for delete to authenticated
  using ((select public.has_staff_role('super_admin')) and user_id <> (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Audit log: accounts and super admin read; written only by triggers.
-- ---------------------------------------------------------------------------
grant select on public.audit_log to authenticated;
create policy audit_log_read on public.audit_log for select to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')));

-- ---------------------------------------------------------------------------
-- Students
-- ---------------------------------------------------------------------------
grant select on public.students to authenticated;
grant insert (
  id, campus_id, student_code, full_name, phone, guardian_name, guardian_phone,
  course_id, batch_id, admitted_on, status, photo_path
) on public.students to authenticated;
grant update (
  student_code, full_name, phone, guardian_name, guardian_phone,
  course_id, batch_id, admitted_on, status, photo_path
) on public.students to authenticated;

create policy students_read on public.students for select to authenticated
  using ((select public.is_staff()) or id in (select public.my_student_ids()));
create policy students_insert on public.students for insert to authenticated
  with check ((select public.has_staff_role('super_admin', 'accounts')));
create policy students_update on public.students for update to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));

-- ---------------------------------------------------------------------------
-- Fee plans: staff read; accounts and super admin write.
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.fee_plan_installments, public.fee_plan_items to authenticated;
grant select, delete on public.fee_plans to authenticated;
grant insert (id, course_id, academic_session_id, name, active) on public.fee_plans to authenticated;
grant update (course_id, academic_session_id, name, active) on public.fee_plans to authenticated;

create policy fee_plans_read on public.fee_plans for select to authenticated
  using ((select public.is_staff()));
create policy fee_plans_write on public.fee_plans for all to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));
create policy fee_plan_installments_read on public.fee_plan_installments for select to authenticated
  using ((select public.is_staff()));
create policy fee_plan_installments_write on public.fee_plan_installments for all to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));
create policy fee_plan_items_read on public.fee_plan_items for select to authenticated
  using ((select public.is_staff()));
create policy fee_plan_items_write on public.fee_plan_items for all to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));

-- ---------------------------------------------------------------------------
-- A student's money: staff and the student (or guardian) read. Installments may be
-- renamed or moved to another date by accounts; everything else goes through the RPCs.
-- ---------------------------------------------------------------------------
grant select on public.student_installments, public.ledger_entries, public.receipts to authenticated;
grant update (label, due_on) on public.student_installments to authenticated;
grant select on public.student_balances, public.installment_balances to authenticated;

create policy student_installments_read on public.student_installments for select to authenticated
  using ((select public.is_staff()) or student_id in (select public.my_student_ids()));
create policy student_installments_update on public.student_installments for update to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));

create policy ledger_entries_read on public.ledger_entries for select to authenticated
  using ((select public.is_staff()) or student_id in (select public.my_student_ids()));

create policy receipts_read on public.receipts for select to authenticated
  using ((select public.is_staff()) or student_id in (select public.my_student_ids()));

-- Students never see approvals (a pending discount is not theirs until it is approved).
grant select on public.approvals to authenticated;
create policy approvals_read on public.approvals for select to authenticated
  using ((select public.is_staff()));

-- ---------------------------------------------------------------------------
-- Templates and imports
-- ---------------------------------------------------------------------------
grant select on public.receipt_templates to authenticated;
grant insert (id, name, campus_id, course_id, paper, is_default, active) on public.receipt_templates to authenticated;
grant update (name, campus_id, course_id, paper, is_default, active) on public.receipt_templates to authenticated;
grant select, insert on public.receipt_template_versions to authenticated;

create policy receipt_templates_read on public.receipt_templates for select to authenticated
  using ((select public.is_staff()));
create policy receipt_templates_insert on public.receipt_templates for insert to authenticated
  with check ((select public.has_staff_role('super_admin', 'accounts')));
create policy receipt_templates_update on public.receipt_templates for update to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));
create policy receipt_template_versions_read on public.receipt_template_versions for select to authenticated
  using ((select public.is_staff()));
create policy receipt_template_versions_insert on public.receipt_template_versions for insert to authenticated
  with check ((select public.has_staff_role('super_admin', 'accounts')));

grant select on public.import_batches, public.import_rows to authenticated;
create policy import_batches_read on public.import_batches for select to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')));
create policy import_rows_read on public.import_rows for select to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')));

-- receipt_counters and rpc_requests: no grants, no policies; only the RPCs touch them.

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
grant execute on function public.assign_fee_plan(uuid, uuid, date) to authenticated;
grant execute on function public.add_charge(uuid, uuid, numeric, uuid, text, date, text, uuid) to authenticated;
grant execute on function public.add_batch_charge(uuid, uuid, numeric, text, date, text, uuid) to authenticated;
grant execute on function public.record_payment(uuid, numeric, public.payment_method, text, text, uuid, uuid)
  to authenticated;
grant execute on function public.give_discount(uuid, numeric, text, uuid, uuid, uuid) to authenticated;
grant execute on function public.request_refund(uuid, numeric, public.payment_method, text, uuid) to authenticated;
grant execute on function public.request_receipt_cancel(uuid, text, uuid) to authenticated;
grant execute on function public.reverse_entry(uuid, text, uuid) to authenticated;
grant execute on function public.decide_approval(uuid, boolean, text) to authenticated;
grant execute on function public.withdraw_approval(uuid) to authenticated;
grant execute on function public.verify_receipt(text) to anon, authenticated;
