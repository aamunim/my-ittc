-- MY ITTC: different fee plans for students of the same course and batch.
--
--   * A student's own plan ("নিজস্ব প্ল্যান"): made from one of the course's plans with other
--     amounts or installments, for that one student only (fee_plans.student_id). It is not in
--     the plan lists, nobody else can be given it, and it cannot be edited later (a mistake is
--     fixed like any other charge). A reason is required. When it comes to less than the plan it
--     was made from and the difference is above the discount approval limit, a second person
--     approves it first (kind student_plan); until then it is switched off and given to nobody.
--   * Import: a row may name a plan (fee_plan_id, resolved by the panel from the plan's name);
--     the student gets it in the same all-or-nothing import.
--   * student_list: each student's plans, for the batch page, the "no plan" list and the
--     dashboard.

alter table public.fee_plans add column student_id uuid references public.students (id);
create index fee_plans_student_idx on public.fee_plans (student_id) where student_id is not null;

comment on column public.fee_plans.student_id is
  'Set for a student''s own plan: only that student can have it, and it is not listed with the course''s plans.';

-- Direct writes (switching a plan on or off, the fee set-up page) never reach a student's own
-- plan or its installments: only the functions below do, so an approval cannot be got round.
-- (Nobody can set student_id directly: it is not in the column grants.)
drop policy fee_plans_write on public.fee_plans;
create policy fee_plans_write on public.fee_plans for all to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')) and student_id is null)
  with check ((select public.has_staff_role('super_admin', 'accounts')) and student_id is null);

drop policy fee_plan_installments_write on public.fee_plan_installments;
create policy fee_plan_installments_write on public.fee_plan_installments for all to authenticated
  using (
    (select public.has_staff_role('super_admin', 'accounts'))
    and exists (select 1 from public.fee_plans p where p.id = fee_plan_id and p.student_id is null)
  )
  with check (
    (select public.has_staff_role('super_admin', 'accounts'))
    and exists (select 1 from public.fee_plans p where p.id = fee_plan_id and p.student_id is null)
  );

drop policy fee_plan_items_write on public.fee_plan_items;
create policy fee_plan_items_write on public.fee_plan_items for all to authenticated
  using (
    (select public.has_staff_role('super_admin', 'accounts'))
    and exists (
      select 1 from public.fee_plan_installments fi join public.fee_plans p on p.id = fi.fee_plan_id
      where fi.id = plan_installment_id and p.student_id is null
    )
  )
  with check (
    (select public.has_staff_role('super_admin', 'accounts'))
    and exists (
      select 1 from public.fee_plan_installments fi join public.fee_plans p on p.id = fi.fee_plan_id
      where fi.id = plan_installment_id and p.student_id is null
    )
  );

-- ---------------------------------------------------------------------------
-- save_fee_plan: a student's own plan is not edited from the fee set-up page.
-- ---------------------------------------------------------------------------
create or replace function public.save_fee_plan(
  p_course_id uuid,
  p_name text,
  p_installments jsonb,
  p_fee_plan_id uuid default null,
  p_draft boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan uuid;
  s record;
begin
  if p_fee_plan_id is not null
     and exists (select 1 from public.fee_plans where id = p_fee_plan_id and student_id is not null) then
    raise exception 'fee_plan_not_found' using errcode = 'P0002';
  end if;
  v_plan := public._save_fee_plan(p_course_id, p_name, p_installments, p_fee_plan_id);
  if p_fee_plan_id is null and coalesce(p_draft, false) then
    update public.fee_plans set active = false, activated_at = null where id = v_plan;
  end if;
  select * into s from public._fee_plan_snapshot(v_plan);
  insert into public.fee_plan_versions (fee_plan_id, version, name, course_id, installments, total)
  select v_plan, coalesce(max(v.version), 0) + 1, p.name, p.course_id, s.installments, s.total
  from public.fee_plans p
  left join public.fee_plan_versions v on v.fee_plan_id = p.id
  where p.id = v_plan
  group by p.id, p.name, p.course_id;
  return v_plan;
end
$$;

-- ---------------------------------------------------------------------------
-- assign_fee_plan: a student's own plan only to that student. Everything that gives plans
-- (one student, chosen students, a whole batch, the import) comes through here.
-- ---------------------------------------------------------------------------
alter function public.assign_fee_plan(uuid, uuid, date) rename to _assign_fee_plan;
revoke execute on function public._assign_fee_plan(uuid, uuid, date) from public, anon, authenticated;

create function public.assign_fee_plan(p_student_id uuid, p_fee_plan_id uuid, p_start_on date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if exists (
    select 1 from public.fee_plans
    where id = p_fee_plan_id and student_id is not null and student_id is distinct from p_student_id
  ) then
    raise exception 'fee_plan_not_found' using errcode = 'P0002';
  end if;
  return public._assign_fee_plan(p_student_id, p_fee_plan_id, p_start_on);
end
$$;

revoke execute on function public.assign_fee_plan(uuid, uuid, date) from public, anon;
grant execute on function public.assign_fee_plan(uuid, uuid, date) to authenticated;

-- ---------------------------------------------------------------------------
-- A student's own plan
-- ---------------------------------------------------------------------------

-- Gives the student their approved own plan: switches it on and assigns it. The plan must still
-- be what was asked for (its total), so nothing changed between asking and approving.
create function public._apply_student_plan(p_student_id uuid, p_payload jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  p public.fee_plans;
  v_total numeric;
begin
  select * into p from public.fee_plans where id = (p_payload ->> 'plan_id')::uuid for update;
  if not found or p.student_id is distinct from p_student_id then
    raise exception 'fee_plan_not_found' using errcode = 'P0002';
  end if;
  select s.total into v_total from public._fee_plan_snapshot(p.id) s;
  if v_total is distinct from (p_payload ->> 'total')::numeric then
    raise exception 'fee_plan_changed' using errcode = 'P0001';
  end if;
  update public.fee_plans set active = true where id = p.id;
  perform public.assign_fee_plan(p_student_id, p.id, nullif(p_payload ->> 'start_on', '')::date);
end
$$;

revoke execute on function public._apply_student_plan(uuid, jsonb) from public, anon, authenticated;

-- Makes a plan for one student from one of their course's plans (p_base_plan_id) with the
-- installments given (the same shape as save_fee_plan), and gives it to them; or, when it comes
-- to less than the base plan by more than the discount approval limit, asks for approval.
-- Returns {"status": "applied", "plan_id"} or {"status": "pending_approval", "plan_id",
-- "approval_id"}.
create function public.save_student_plan(
  p_student_id uuid,
  p_base_plan_id uuid,
  p_installments jsonb,
  p_reason text,
  p_start_on date default null,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.students;
  b public.fee_plans;
  v_reason text;
  v_replay jsonb;
  v_name text;
  v_n integer := 1;
  v_plan uuid;
  v_snap record;
  v_base numeric;
  v_less numeric;
  v_threshold numeric;
  v_approval uuid;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_replay := public._claim_request(p_client_request_id, 'save_student_plan');
  if v_replay is not null then
    return v_replay || '{"replayed": true}'::jsonb;
  end if;
  v_reason := public._require_text(p_reason, 'reason_required');
  s := public._lock_student(p_student_id);
  if s.course_id is null then
    raise exception 'student_course_required' using errcode = 'P0001';
  end if;
  select * into b from public.fee_plans where id = p_base_plan_id and student_id is null for share;
  if not found then
    raise exception 'fee_plan_not_found' using errcode = 'P0002';
  end if;
  if b.course_id <> s.course_id then
    raise exception 'fee_plan_course_mismatch' using errcode = 'P0001';
  end if;
  if not b.active then
    raise exception 'fee_plan_inactive' using errcode = 'P0001';
  end if;

  -- A name that is free in the course: "নিজস্ব · <ID>", then "(2)", "(3)"...
  v_name := 'নিজস্ব · ' || s.student_code;
  while exists (select 1 from public.fee_plans where course_id = s.course_id and name = v_name) loop
    v_n := v_n + 1;
    v_name := 'নিজস্ব · ' || s.student_code || ' (' || v_n || ')';
  end loop;

  -- The same checks as any plan.
  v_plan := public._save_fee_plan(s.course_id, v_name, p_installments, null);
  update public.fee_plans set student_id = s.id where id = v_plan;
  select * into v_snap from public._fee_plan_snapshot(v_plan);
  insert into public.fee_plan_versions (fee_plan_id, version, name, course_id, installments, total)
  values (v_plan, 1, v_name, s.course_id, v_snap.installments, v_snap.total);

  select x.total into v_base from public._fee_plan_snapshot(b.id) x;
  v_less := v_base - v_snap.total;
  select a.discount_approval_threshold into v_threshold from public.app_settings a;

  if v_less > 0 and v_less + public._direct_reductions_recent(s.id) > coalesce(v_threshold, 0) then
    update public.fee_plans set active = false, activated_at = null where id = v_plan;
    v_approval := public._new_approval('student_plan', s.id, v_less, v_reason, null, null,
      jsonb_build_object('plan_id', v_plan, 'base_plan_id', b.id, 'start_on', p_start_on,
        'total', v_snap.total, 'base_total', v_base));
    return public._finish_request(p_client_request_id,
      jsonb_build_object('status', 'pending_approval', 'plan_id', v_plan, 'approval_id', v_approval));
  end if;

  perform public.assign_fee_plan(s.id, v_plan, p_start_on);
  return public._finish_request(p_client_request_id, jsonb_build_object('status', 'applied', 'plan_id', v_plan));
end
$$;

revoke execute on function public.save_student_plan(uuid, uuid, jsonb, text, date, uuid) from public, anon;
grant execute on function public.save_student_plan(uuid, uuid, jsonb, text, date, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- decide_approval: approving a student's own plan gives it to them.
-- ---------------------------------------------------------------------------
create or replace function public.decide_approval(
  p_approval_id uuid,
  p_approve boolean,
  p_note text default null,
  p_amount numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  v_amount numeric;
  v_result jsonb := '{}'::jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if p_approve is null then
    raise exception 'decision_required' using errcode = '22023';
  end if;
  select * into a from public.approvals where id = p_approval_id for update;
  if not found then
    raise exception 'approval_not_found' using errcode = 'P0002';
  end if;
  if a.status <> 'pending' then
    raise exception 'approval_not_pending' using errcode = 'P0001';
  end if;
  if a.requested_by = auth.uid() then
    raise exception 'cannot_approve_own_request' using errcode = '42501';
  end if;
  if p_amount is not null then
    if not p_approve or a.kind not in ('discount', 'refund') then
      raise exception 'partial_not_allowed' using errcode = '22023';
    end if;
    if p_amount <= 0 or p_amount > a.amount or p_amount <> round(p_amount, 2) then
      raise exception 'invalid_amount' using errcode = '22023';
    end if;
  end if;
  v_amount := coalesce(p_amount, a.amount);

  if p_approve then
    perform public._lock_student(a.student_id);
    case a.kind
      when 'discount' then
        perform public._apply_discount(a.student_id, v_amount, a.reason,
          (a.payload ->> 'installment_id')::uuid, (a.payload ->> 'fee_head_id')::uuid, a.id);
      when 'refund' then
        v_result := jsonb_build_object('refund_receipt_id',
          public._refund(a.receipt_id, v_amount, (a.payload ->> 'method')::public.payment_method, a.reason, a.id));
      when 'cancel_receipt' then
        perform public._cancel_receipt(a.receipt_id, a.reason, a.id);
      when 'reverse_entry' then
        perform public._reverse_entry(a.entry_id, a.reason, a.id);
      when 'student_plan' then
        perform public._apply_student_plan(a.student_id, a.payload);
    end case;
  end if;

  update public.approvals
  set status = case when p_approve then 'approved' else 'rejected' end::public.approval_status,
      decided_by = auth.uid(),
      decided_at = now(),
      decision_note = nullif(btrim(p_note), ''),
      approved_amount = case when p_approve and p_amount is not null and p_amount < a.amount then p_amount end,
      question_open = false
  where id = a.id;

  return v_result || jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end);
end
$$;

-- ---------------------------------------------------------------------------
-- import_students: a row may also give a plan (fee_plan_id) to its student.
-- ---------------------------------------------------------------------------
alter function public.import_students(text, jsonb, jsonb, uuid) rename to _import_students;
revoke execute on function public._import_students(text, jsonb, jsonb, uuid) from public, anon, authenticated;

-- The rows go in as before; then each row's plan, unless the student already has it. One plan
-- that cannot be given stops the whole import, like any other bad row. A repeated request
-- answers as before and gives nothing again.
create function public.import_students(
  p_file_name text,
  p_rows jsonb,
  p_skipped jsonb default '[]'::jsonb,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  r jsonb;
  v_plan uuid;
  v_student uuid;
  v_given integer := 0;
begin
  v_result := public._import_students(p_file_name, p_rows, p_skipped, p_client_request_id);
  if coalesce((v_result ->> 'replayed')::boolean, false) then
    return v_result;
  end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    begin
      v_plan := nullif(r ->> 'fee_plan_id', '')::uuid;
      if v_plan is not null then
        select id into v_student from public.students where upper(student_code) = upper(btrim(r ->> 'student_code'));
        if exists (
          select 1 from public.fee_plans where id = v_plan and student_id is not null
        ) then
          raise exception 'fee_plan_not_found';
        end if;
        if not exists (select 1 from public.student_installments where student_id = v_student and fee_plan_id = v_plan) then
          perform public.assign_fee_plan(v_student, v_plan, null);
          v_given := v_given + 1;
        end if;
      end if;
    exception when others then
      raise exception 'import_row_invalid' using errcode = 'P0001',
        detail = format('row=%s plan: %s', r ->> 'row_no', sqlerrm);
    end;
  end loop;
  v_result := v_result || jsonb_build_object('plans_given', v_given);
  update public.import_batches set counts = v_result - 'batch_id' where id = (v_result ->> 'batch_id')::uuid;
  return v_result;
end
$$;

revoke execute on function public.import_students(text, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.import_students(text, jsonb, jsonb, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The student list gains each student's plans, for the batch page, the "no plan" list and the
-- dashboard: has_plan, and plans [{id, name, own}] in the order given ('[]': none).
-- ---------------------------------------------------------------------------
create or replace view public.student_list
with (security_invoker = true)
as
select
  s.id,
  s.student_code,
  s.full_name,
  s.phone,
  s.status,
  s.course_id,
  s.batch_id,
  s.photo_path,
  s.blood_group,
  s.admitted_on,
  coalesce(b.balance, 0)::numeric(12, 2) as balance,
  (coalesce(b.charged, 0) - coalesce(b.discounted, 0))::numeric(12, 2) as fee,
  (coalesce(b.paid, 0) - coalesce(b.refunded, 0))::numeric(12, 2) as paid,
  exists (
    select 1 from public.installment_balances i
    where i.student_id = s.id and i.status = 'overdue'
  ) as overdue,
  exists (select 1 from public.student_installments si where si.student_id = s.id and si.fee_plan_id is not null)
    as has_plan,
  coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'own', p.student_id is not null) order by x.first_at)
    from (
      select si.fee_plan_id, min(si.created_at) as first_at
      from public.student_installments si
      where si.student_id = s.id and si.fee_plan_id is not null
      group by si.fee_plan_id
    ) x
    join public.fee_plans p on p.id = x.fee_plan_id
  ), '[]'::jsonb) as plans
from public.students s
left join public.student_balances b on b.student_id = s.id;
