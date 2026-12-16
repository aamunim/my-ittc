-- Bulk edits from the students page: the same change for students picked by hand (up to 500).
-- Each runs as one transaction (all or nothing), takes a request id so a resend is not done
-- twice, and lists the students it left alone and why, instead of failing on them. Only
-- accounts and super admin. The audit log records every student changed, as for single edits.

create function public._bulk_ids(p_ids uuid[])
returns uuid[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v uuid[];
begin
  select coalesce(array_agg(distinct x order by x), '{}') into v from unnest(p_ids) x where x is not null;
  if cardinality(v) = 0 then
    raise exception 'no_students' using errcode = '22023';
  end if;
  if cardinality(v) > 500 then
    raise exception 'too_many_students' using errcode = '22023';
  end if;
  return v;
end
$$;

-- Move students to a batch. A student of another course is skipped (changing course would
-- leave their fees on the old course); one with no course yet takes the batch's. Fees and dues
-- do not change.
create function public.bulk_set_batch(p_ids uuid[], p_batch_id uuid, p_client_request_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.batches;
  v_ids uuid[];
  s public.students;
  v_changed integer := 0;
  v_skipped jsonb := '[]'::jsonb;
  v_result jsonb;
  v_replay jsonb;
  v_input jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_ids := public._bulk_ids(p_ids);
  v_input := jsonb_build_object('ids', v_ids, 'batch', p_batch_id);
  v_replay := public._claim_request(p_client_request_id, 'bulk_set_batch');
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

  for s in select * from public.students where id = any (v_ids) order by id for update loop
    if s.course_id is not null and s.course_id <> b.course_id then
      v_skipped := v_skipped || jsonb_build_object('student_id', s.id, 'reason', 'other_course');
    elsif s.batch_id is not distinct from b.id then
      v_skipped := v_skipped || jsonb_build_object('student_id', s.id, 'reason', 'already');
    else
      update public.students set batch_id = b.id, course_id = b.course_id where id = s.id;
      v_changed := v_changed + 1;
    end if;
  end loop;

  v_result := jsonb_build_object('changed', v_changed, 'skipped', v_skipped);
  perform public._finish_request(p_client_request_id, v_result || jsonb_build_object('input', v_input));
  return v_result;
end
$$;

-- Set the status (course over: completed; left: dropped; archived; or back to active).
create function public.bulk_set_status(p_ids uuid[], p_status public.student_status, p_client_request_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_changed integer;
  v_result jsonb;
  v_replay jsonb;
  v_input jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if p_status is null then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  v_ids := public._bulk_ids(p_ids);
  v_input := jsonb_build_object('ids', v_ids, 'status', p_status);
  v_replay := public._claim_request(p_client_request_id, 'bulk_set_status');
  if v_replay is not null then
    if v_replay -> 'input' is distinct from v_input then
      raise exception 'request_id_reused' using errcode = 'P0001';
    end if;
    return v_replay - 'input';
  end if;

  update public.students set status = p_status where id = any (v_ids) and status <> p_status;
  get diagnostics v_changed = row_count;

  v_result := jsonb_build_object('changed', v_changed, 'skipped', '[]'::jsonb);
  perform public._finish_request(p_client_request_id, v_result || jsonb_build_object('input', v_input));
  return v_result;
end
$$;

-- The same extra charge (exam fee, ID card ...) for each student, as a new installment, as
-- add_charge gives it. Archived students are skipped.
create function public.bulk_add_charge(
  p_ids uuid[],
  p_fee_head_id uuid,
  p_amount numeric,
  p_label text,
  p_due_on date,
  p_note text default null,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  s record;
  v_changed integer := 0;
  v_skipped jsonb := '[]'::jsonb;
  v_result jsonb;
  v_replay jsonb;
  v_input jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_ids := public._bulk_ids(p_ids);
  v_input := jsonb_build_object('ids', v_ids, 'head', p_fee_head_id, 'amount', p_amount, 'label', p_label,
    'due_on', p_due_on, 'note', p_note);
  v_replay := public._claim_request(p_client_request_id, 'bulk_add_charge');
  if v_replay is not null then
    if v_replay -> 'input' is distinct from v_input then
      raise exception 'request_id_reused' using errcode = 'P0001';
    end if;
    return v_replay - 'input';
  end if;
  perform public._check_amount(p_amount);
  perform public._require_text(p_label, 'label_required');
  if p_due_on is null then
    raise exception 'due_date_required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fee_heads where id = p_fee_head_id and active) then
    raise exception 'fee_head_not_found' using errcode = 'P0002';
  end if;

  for s in select id, status from public.students where id = any (v_ids) order by id loop
    if s.status = 'archived' then
      v_skipped := v_skipped || jsonb_build_object('student_id', s.id, 'reason', 'archived');
    else
      perform public.add_charge(s.id, p_fee_head_id, p_amount, null, p_label, p_due_on, p_note);
      v_changed := v_changed + 1;
    end if;
  end loop;

  v_result := jsonb_build_object('changed', v_changed, 'skipped', v_skipped);
  perform public._finish_request(p_client_request_id, v_result || jsonb_build_object('input', v_input));
  return v_result;
end
$$;

-- A fee plan for each student, as assign_fee_plan gives it. Skipped: those who already have
-- it, those of another course, archived ones.
create function public.bulk_assign_fee_plan(
  p_ids uuid[],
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
  p public.fee_plans;
  v_ids uuid[];
  s record;
  v_changed integer := 0;
  v_skipped jsonb := '[]'::jsonb;
  v_result jsonb;
  v_replay jsonb;
  v_input jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_ids := public._bulk_ids(p_ids);
  v_input := jsonb_build_object('ids', v_ids, 'plan', p_fee_plan_id, 'start_on', p_start_on);
  v_replay := public._claim_request(p_client_request_id, 'bulk_assign_fee_plan');
  if v_replay is not null then
    if v_replay -> 'input' is distinct from v_input then
      raise exception 'request_id_reused' using errcode = 'P0001';
    end if;
    return v_replay - 'input';
  end if;

  select * into p from public.fee_plans where id = p_fee_plan_id for share;
  if not found then
    raise exception 'fee_plan_not_found' using errcode = 'P0002';
  end if;
  if not p.active then
    raise exception 'fee_plan_inactive' using errcode = 'P0001';
  end if;

  for s in select id from public.students where id = any (v_ids) order by id loop
    perform public._lock_student(s.id);
    if exists (select 1 from public.students where id = s.id and status = 'archived') then
      v_skipped := v_skipped || jsonb_build_object('student_id', s.id, 'reason', 'archived');
    elsif exists (select 1 from public.students where id = s.id and course_id is distinct from p.course_id) then
      v_skipped := v_skipped || jsonb_build_object('student_id', s.id, 'reason', 'other_course');
    elsif exists (select 1 from public.student_installments where student_id = s.id and fee_plan_id = p.id) then
      v_skipped := v_skipped || jsonb_build_object('student_id', s.id, 'reason', 'already');
    else
      perform public.assign_fee_plan(s.id, p.id, p_start_on);
      v_changed := v_changed + 1;
    end if;
  end loop;

  v_result := jsonb_build_object('changed', v_changed, 'skipped', v_skipped);
  perform public._finish_request(p_client_request_id, v_result || jsonb_build_object('input', v_input));
  return v_result;
end
$$;

revoke execute on function public._bulk_ids(uuid[]) from public, anon, authenticated;
revoke execute on function public.bulk_set_batch(uuid[], uuid, uuid) from public, anon;
revoke execute on function public.bulk_set_status(uuid[], public.student_status, uuid) from public, anon;
revoke execute on function public.bulk_add_charge(uuid[], uuid, numeric, text, date, text, uuid) from public, anon;
revoke execute on function public.bulk_assign_fee_plan(uuid[], uuid, date, uuid) from public, anon;
grant execute on function public.bulk_set_batch(uuid[], uuid, uuid) to authenticated;
grant execute on function public.bulk_set_status(uuid[], public.student_status, uuid) to authenticated;
grant execute on function public.bulk_add_charge(uuid[], uuid, numeric, text, date, text, uuid) to authenticated;
grant execute on function public.bulk_assign_fee_plan(uuid[], uuid, date, uuid) to authenticated;
