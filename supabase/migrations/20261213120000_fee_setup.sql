-- MY ITTC: what the admin panel's fee set-up needs beyond plain table writes.
--   * A fee head's code never changes once given (imports and reports find heads by code).
--   * save_fee_plan(): a plan and all its installments and amounts, saved in one go, so a plan
--     is never left half-edited.
--   * assign_fee_plan_batch(): one plan for a whole batch at once, all or nothing.

-- ---------------------------------------------------------------------------
-- Fee head codes are fixed
-- ---------------------------------------------------------------------------
create function public._fee_head_code_fixed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.code is distinct from old.code then
    raise exception 'fee_head_code_fixed' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger fee_heads_code_fixed
  before update on public.fee_heads
  for each row execute function public._fee_head_code_fixed();

-- ---------------------------------------------------------------------------
-- Save a fee plan
-- ---------------------------------------------------------------------------
-- p_fee_plan_id null (left out) makes a new plan; otherwise that plan is updated. p_installments replaces
-- all of the plan's installments, in order:
--   [{"label": "ভর্তির সময়", "due_offset_days": 0, "due_on": null,
--     "items": [{"fee_head_id": "…", "amount": 5000}, …]}, …]
-- Each installment is due either some days after the start date or on a fixed date, and has at
-- least one amount. Students who already have the plan keep what they were given: assigning
-- copies a plan, so this never changes anyone's dues. A plan in use keeps its course.
create function public.save_fee_plan(
  p_course_id uuid,
  p_name text,
  p_installments jsonb,
  p_fee_plan_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.fee_plans;
  v_plan uuid := p_fee_plan_id;
  v_name text;
  v_seq integer := 0;
  v_inst uuid;
  v_label text;
  v_offset integer;
  v_due date;
  v_head uuid;
  v_amount numeric;
  inst jsonb;
  item jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_name := public._require_text(p_name, 'name_required');
  if not exists (select 1 from public.courses where id = p_course_id) then
    raise exception 'course_not_found' using errcode = 'P0002';
  end if;
  if p_installments is null or jsonb_typeof(p_installments) <> 'array'
     or jsonb_array_length(p_installments) = 0 then
    raise exception 'fee_plan_empty' using errcode = 'P0001';
  end if;
  if jsonb_array_length(p_installments) > 120 then
    raise exception 'too_many_installments' using errcode = 'P0001';
  end if;

  if v_plan is null then
    insert into public.fee_plans (course_id, name) values (p_course_id, v_name) returning id into v_plan;
  else
    select * into p from public.fee_plans where id = v_plan for update;
    if not found then
      raise exception 'fee_plan_not_found' using errcode = 'P0002';
    end if;
    if p.course_id <> p_course_id
       and exists (select 1 from public.student_installments where fee_plan_id = v_plan) then
      raise exception 'fee_plan_in_use' using errcode = 'P0001';
    end if;
    update public.fee_plans set course_id = p_course_id, name = v_name where id = v_plan;
    delete from public.fee_plan_installments where fee_plan_id = v_plan;
  end if;

  for inst in select value from jsonb_array_elements(p_installments) loop
    v_seq := v_seq + 1;
    v_label := public._require_text(inst ->> 'label', 'label_required');
    v_offset := nullif(inst ->> 'due_offset_days', '')::integer;
    v_due := nullif(inst ->> 'due_on', '')::date;
    if (v_offset is null) = (v_due is null) then
      raise exception 'due_date_required' using errcode = '22023';
    end if;
    if v_offset is not null and v_offset not between 0 and 3650 then
      raise exception 'invalid_due_offset' using errcode = '22023';
    end if;
    if jsonb_typeof(inst -> 'items') is distinct from 'array' or jsonb_array_length(inst -> 'items') = 0 then
      raise exception 'fee_plan_installment_empty' using errcode = 'P0001', detail = v_seq::text;
    end if;

    insert into public.fee_plan_installments (fee_plan_id, seq, label, due_offset_days, due_on)
    values (v_plan, v_seq, v_label, v_offset, v_due)
    returning id into v_inst;

    for item in select value from jsonb_array_elements(inst -> 'items') loop
      v_head := nullif(item ->> 'fee_head_id', '')::uuid;
      v_amount := (item ->> 'amount')::numeric;
      perform public._check_amount(v_amount);
      if not exists (select 1 from public.fee_heads where id = v_head) then
        raise exception 'fee_head_not_found' using errcode = 'P0002';
      end if;
      if not exists (select 1 from public.fee_heads where id = v_head and active) then
        raise exception 'fee_head_inactive' using errcode = 'P0001';
      end if;
      if exists (select 1 from public.fee_plan_items where plan_installment_id = v_inst and fee_head_id = v_head) then
        raise exception 'fee_head_repeated' using errcode = 'P0001', detail = v_seq::text;
      end if;
      insert into public.fee_plan_items (plan_installment_id, fee_head_id, amount)
      values (v_inst, v_head, v_amount);
    end loop;
  end loop;

  return v_plan;
end
$$;

-- ---------------------------------------------------------------------------
-- One plan for a whole batch
-- ---------------------------------------------------------------------------
-- Every active student of the batch gets the plan, as assign_fee_plan would give it, except
-- those who already have it or whose course is not the plan's: they are listed, not changed.
-- p_start_on null counts each student's dates from their own admission date. All or nothing.
-- Returns {"assigned": n, "skipped": [{"student_id": …, "reason": "already_assigned" | "course_mismatch"}]}.
create function public.assign_fee_plan_batch(
  p_batch_id uuid,
  p_fee_plan_id uuid,
  p_start_on date default null,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.batches;
  p public.fee_plans;
  s record;
  v_assigned integer := 0;
  v_skipped jsonb := '[]'::jsonb;
  v_result jsonb;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_replay := public._claim_request(p_client_request_id, 'assign_fee_plan_batch');
  if v_replay is not null then
    return v_replay;
  end if;

  select * into b from public.batches where id = p_batch_id;
  if not found then
    raise exception 'batch_not_found' using errcode = 'P0002';
  end if;
  select * into p from public.fee_plans where id = p_fee_plan_id;
  if not found then
    raise exception 'fee_plan_not_found' using errcode = 'P0002';
  end if;
  if not p.active then
    raise exception 'fee_plan_inactive' using errcode = 'P0001';
  end if;
  if p.course_id <> b.course_id then
    raise exception 'fee_plan_course_mismatch' using errcode = 'P0001';
  end if;

  for s in
    select st.id, st.course_id from public.students st
    where st.batch_id = p_batch_id and st.status = 'active'
    order by st.id
  loop
    if s.course_id is distinct from p.course_id then
      v_skipped := v_skipped || jsonb_build_object('student_id', s.id, 'reason', 'course_mismatch');
    elsif exists (select 1 from public.student_installments where student_id = s.id and fee_plan_id = p.id) then
      v_skipped := v_skipped || jsonb_build_object('student_id', s.id, 'reason', 'already_assigned');
    else
      perform public.assign_fee_plan(s.id, p.id, p_start_on);
      v_assigned := v_assigned + 1;
    end if;
  end loop;

  v_result := jsonb_build_object('assigned', v_assigned, 'skipped', v_skipped);
  return public._finish_request(p_client_request_id, v_result);
end
$$;

grant execute on function public.save_fee_plan(uuid, text, jsonb, uuid) to authenticated;
grant execute on function public.assign_fee_plan_batch(uuid, uuid, date, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Each plan in one line, for the fee set-up page: installments, total, students who have it.
-- Runs with the reader's rights, so only staff see it (as fee_plans).
-- ---------------------------------------------------------------------------
create view public.fee_plan_summary
with (security_invoker = true)
as
select
  p.id as fee_plan_id,
  (select count(*) from public.fee_plan_installments fi where fi.fee_plan_id = p.id) as installments,
  coalesce((
    select sum(x.amount)
    from public.fee_plan_installments fi
    join public.fee_plan_items x on x.plan_installment_id = fi.id
    where fi.fee_plan_id = p.id
  ), 0)::numeric(12, 2) as total,
  (select count(distinct si.student_id) from public.student_installments si where si.fee_plan_id = p.id) as students,
  exists (select 1 from public.fee_plan_installments fi where fi.fee_plan_id = p.id and fi.due_on is not null)
    as fixed_dates
from public.fee_plans p;

grant select on public.fee_plan_summary to authenticated;
