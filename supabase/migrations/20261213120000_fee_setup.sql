-- MY ITTC: what the admin panel's fee set-up needs beyond plain table writes.
--   * A fee head's code never changes once given (imports and reports find heads by code).
--   * save_fee_plan(): a plan and all its installments and amounts, saved in one go, so a plan
--     is never left half-edited.
--   * assign_fee_plan_batch(): one plan for a whole batch at once, all or nothing.
--   * assign_fee_plan() now takes a share lock on the plan, so assigning waits for a plan
--     being edited and copies the plan as saved, never a half-replaced one.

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
    begin
      insert into public.fee_plans (course_id, name) values (p_course_id, v_name) returning id into v_plan;
    exception when unique_violation then
      raise exception 'fee_plan_name_taken' using errcode = '23505';
    end;
  else
    select * into p from public.fee_plans where id = v_plan for update;
    if not found then
      raise exception 'fee_plan_not_found' using errcode = 'P0002';
    end if;
    if p.course_id <> p_course_id
       and exists (select 1 from public.student_installments where fee_plan_id = v_plan) then
      raise exception 'fee_plan_in_use' using errcode = 'P0001';
    end if;
    begin
      update public.fee_plans set course_id = p_course_id, name = v_name where id = v_plan;
    exception when unique_violation then
      raise exception 'fee_plan_name_taken' using errcode = '23505';
    end;
    delete from public.fee_plan_installments where fee_plan_id = v_plan;
  end if;

  for inst in select value from jsonb_array_elements(p_installments) loop
    v_seq := v_seq + 1;
    v_label := public._require_text(inst ->> 'label', 'label_required');
    -- Malformed values get the same stable codes as out-of-range ones.
    begin
      v_offset := nullif(inst ->> 'due_offset_days', '')::integer;
    exception when others then
      raise exception 'invalid_due_offset' using errcode = '22023';
    end;
    begin
      v_due := nullif(inst ->> 'due_on', '')::date;
    exception when others then
      raise exception 'invalid_due_on' using errcode = '22023';
    end;
    if v_due is not null and (not isfinite(v_due) or v_due not between date '2000-01-01' and date '2100-12-31') then
      raise exception 'invalid_due_on' using errcode = '22023';
    end if;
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
      begin
        v_head := nullif(item ->> 'fee_head_id', '')::uuid;
      exception when others then
        raise exception 'fee_head_not_found' using errcode = 'P0002';
      end;
      begin
        v_amount := (item ->> 'amount')::numeric;
      exception when others then
        raise exception 'invalid_amount' using errcode = '22023';
      end;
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
-- those who already have it: they are listed, not changed. (A batch's students are all of its
-- course, and the plan must be too.) p_start_on null counts each student's dates from their own
-- admission date. All or nothing. The same request id with other input is refused.
-- Returns {"assigned": n, "skipped": [{"student_id": …, "reason": "already_assigned"}]}.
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
  v_input jsonb := jsonb_build_object('batch', p_batch_id, 'plan', p_fee_plan_id, 'start_on', p_start_on);
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_replay := public._claim_request(p_client_request_id, 'assign_fee_plan_batch');
  if v_replay is not null then
    if v_replay -> 'input' is distinct from v_input then
      raise exception 'request_id_reused' using errcode = 'P0001';
    end if;
    return v_replay - 'input';
  end if;

  select * into b from public.batches where id = p_batch_id;
  if not found then
    raise exception 'batch_not_found' using errcode = 'P0002';
  end if;
  -- Shared with other assignments, exclusive of save_fee_plan: the plan cannot change mid-batch.
  select * into p from public.fee_plans where id = p_fee_plan_id for share;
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
    select st.id from public.students st
    where st.batch_id = p_batch_id and st.status = 'active'
    order by st.id
  loop
    -- Lock first, so a batch run that overlaps another one skips the students it already did.
    perform public._lock_student(s.id);
    if exists (select 1 from public.student_installments where student_id = s.id and fee_plan_id = p.id) then
      v_skipped := v_skipped || jsonb_build_object('student_id', s.id, 'reason', 'already_assigned');
    else
      perform public.assign_fee_plan(s.id, p.id, p_start_on);
      v_assigned := v_assigned + 1;
    end if;
  end loop;

  v_result := jsonb_build_object('assigned', v_assigned, 'skipped', v_skipped);
  perform public._finish_request(p_client_request_id, v_result || jsonb_build_object('input', v_input));
  return v_result;
end
$$;

-- ---------------------------------------------------------------------------
-- assign_fee_plan, unchanged but for a share lock on the plan
-- ---------------------------------------------------------------------------
-- Without it, an assignment running while save_fee_plan replaces the plan's installments
-- could copy the old course check and none of the new amounts.
create or replace function public.assign_fee_plan(p_student_id uuid, p_fee_plan_id uuid, p_start_on date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.students;
  p public.fee_plans;
  v_start date;
  v_seq integer;
  v_count integer := 0;
  pi record;
  it record;
  v_inst uuid;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  s := public._lock_student(p_student_id);

  select * into p from public.fee_plans where id = p_fee_plan_id for share;
  if not found then
    raise exception 'fee_plan_not_found' using errcode = 'P0002';
  end if;
  if not p.active then
    raise exception 'fee_plan_inactive' using errcode = 'P0001';
  end if;
  if s.course_id is distinct from p.course_id then
    raise exception 'fee_plan_course_mismatch' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.student_installments where student_id = s.id and fee_plan_id = p.id) then
    raise exception 'fee_plan_already_assigned' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.fee_plan_installments fi
    join public.fee_plan_items x on x.plan_installment_id = fi.id
    where fi.fee_plan_id = p.id
  ) then
    raise exception 'fee_plan_empty' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.fee_plan_installments fi
    join public.fee_plan_items x on x.plan_installment_id = fi.id
    join public.fee_heads h on h.id = x.fee_head_id
    where fi.fee_plan_id = p.id and not h.active
  ) then
    raise exception 'fee_head_inactive' using errcode = 'P0001';
  end if;

  v_start := coalesce(p_start_on, s.admitted_on, public.today_dhaka());
  select coalesce(max(seq), 0) into v_seq from public.student_installments where student_id = s.id;

  for pi in
    select fi.* from public.fee_plan_installments fi
    where fi.fee_plan_id = p.id
      and exists (select 1 from public.fee_plan_items x where x.plan_installment_id = fi.id)
    order by fi.seq
  loop
    v_seq := v_seq + 1;
    insert into public.student_installments (student_id, seq, label, due_on, fee_plan_id)
    values (s.id, v_seq, pi.label, coalesce(pi.due_on, v_start + pi.due_offset_days), p.id)
    returning id into v_inst;
    for it in select x.* from public.fee_plan_items x where x.plan_installment_id = pi.id loop
      perform public._post(s.id, 'charge', it.amount, v_inst, it.fee_head_id, null, null, null);
    end loop;
    v_count := v_count + 1;
  end loop;

  return v_count;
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
  ), 0) as total,
  (select count(distinct si.student_id) from public.student_installments si where si.fee_plan_id = p.id) as students,
  exists (select 1 from public.fee_plan_installments fi where fi.fee_plan_id = p.id and fi.due_on is not null)
    as fixed_dates
from public.fee_plans p;

grant select on public.fee_plan_summary to authenticated;

-- ---------------------------------------------------------------------------
-- Plans change only through save_fee_plan now
-- ---------------------------------------------------------------------------
-- Writing installments, items, a plan's course or its name straight to the tables would skip
-- the plan lock and the in-use check. Staff may still switch a plan on or off, or delete one
-- that nobody has.
revoke insert, update, delete on public.fee_plan_installments, public.fee_plan_items from authenticated;
revoke insert on public.fee_plans from authenticated;
revoke update on public.fee_plans from authenticated;
grant update (active) on public.fee_plans to authenticated;
