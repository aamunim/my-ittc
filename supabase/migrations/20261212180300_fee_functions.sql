-- MY ITTC: the only ways money moves. Apps call these RPCs; nobody writes the ledger directly.
--
-- Errors are raised with a stable snake_case code as the message (amount_exceeds_due,
-- student_archived ...) so the apps can show them in Bangla; details go in DETAIL.
-- Each function that changes a student's money locks that student's row first, so two
-- counters (or a counter and the gateway) can never allocate the same due twice.

-- ---------------------------------------------------------------------------
-- Internal helpers (not callable by apps)
-- ---------------------------------------------------------------------------

-- Lock the student for this transaction; refuse archived students.
create function public._lock_student(p_student_id uuid)
returns public.students
language plpgsql
set search_path = ''
as $$
declare
  s public.students;
begin
  select * into s from public.students where id = p_student_id for update;
  if not found then
    raise exception 'student_not_found' using errcode = 'P0002';
  end if;
  if s.status = 'archived' then
    raise exception 'student_archived' using errcode = 'P0001';
  end if;
  return s;
end
$$;

create function public._check_amount(p_amount numeric)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) or p_amount >= 10000000000 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
end
$$;

create function public._require_text(p_value text, p_code text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_value is null or btrim(p_value) = '' then
    raise exception '%', p_code using errcode = '22023';
  end if;
  return btrim(p_value);
end
$$;

-- What is still owed on each (installment, fee head) of a student.
create function public._due_lines(p_student_id uuid)
returns table (installment_id uuid, fee_head_id uuid, due_on date, inst_seq integer, head_sort integer, due numeric)
language sql
stable
set search_path = ''
as $$
  select e.installment_id, e.fee_head_id, i.due_on, i.seq, h.sort_order, sum(e.signed_amount)
  from public.ledger_entries e
  join public.student_installments i on i.id = e.installment_id
  join public.fee_heads h on h.id = e.fee_head_id
  where e.student_id = p_student_id
  group by e.installment_id, e.fee_head_id, i.due_on, i.seq, h.sort_order
  having sum(e.signed_amount) > 0
$$;

-- The most a student can pay or be let off right now: what is due on their lines, but never
-- more than their net balance (a credit on one line lowers it).
create function public._payable(p_student_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select greatest(0, least(
    (select coalesce(sum(d.due), 0) from public._due_lines(p_student_id) d),
    (select coalesce(sum(e.signed_amount), 0) from public.ledger_entries e where e.student_id = p_student_id)
  ))
$$;

create function public._post(
  p_student_id uuid,
  p_kind public.entry_kind,
  p_amount numeric,
  p_installment_id uuid,
  p_fee_head_id uuid,
  p_receipt_id uuid,
  p_note text,
  p_approval_id uuid
)
returns uuid
language sql
set search_path = ''
as $$
  insert into public.ledger_entries
    (student_id, kind, amount, installment_id, fee_head_id, receipt_id, note, approval_id)
  values
    (p_student_id, p_kind, p_amount, p_installment_id, p_fee_head_id, p_receipt_id, p_note, p_approval_id)
  returning id
$$;

-- Discount, spread from the latest installment backwards unless an installment or head is named.
create function public._apply_discount(
  p_student_id uuid,
  p_amount numeric,
  p_reason text,
  p_installment_id uuid,
  p_fee_head_id uuid,
  p_approval_id uuid
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_due numeric;
  v_left numeric := p_amount;
  v_take numeric;
  r record;
begin
  select least(coalesce(sum(d.due), 0), public._payable(p_student_id)) into v_due
  from public._due_lines(p_student_id) d
  where (p_installment_id is null or d.installment_id = p_installment_id)
    and (p_fee_head_id is null or d.fee_head_id = p_fee_head_id);
  if p_amount > v_due then
    raise exception 'amount_exceeds_due' using errcode = 'P0001', detail = format('due=%s', v_due);
  end if;

  for r in
    select d.* from public._due_lines(p_student_id) d
    where (p_installment_id is null or d.installment_id = p_installment_id)
      and (p_fee_head_id is null or d.fee_head_id = p_fee_head_id)
    order by d.due_on desc, d.inst_seq desc, d.head_sort desc, d.fee_head_id
  loop
    exit when v_left <= 0;
    v_take := least(v_left, r.due);
    perform public._post(p_student_id, 'discount', v_take, r.installment_id, r.fee_head_id, null, p_reason, p_approval_id);
    v_left := v_left - v_take;
  end loop;
end
$$;

-- Reverse every not-yet-reversed row of a receipt and mark it cancelled.
create function public._cancel_receipt(p_receipt_id uuid, p_reason text, p_approval_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  rc public.receipts;
  e public.ledger_entries;
begin
  select * into rc from public.receipts where id = p_receipt_id for update;
  if not found then
    raise exception 'receipt_not_found' using errcode = 'P0002';
  end if;
  if rc.cancelled_at is not null then
    raise exception 'receipt_already_cancelled' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.receipts r where r.refund_of = rc.id and r.cancelled_at is null) then
    raise exception 'receipt_has_refunds' using errcode = 'P0001';
  end if;

  for e in
    select * from public.ledger_entries x
    where x.receipt_id = rc.id and not x.is_reversal
      and not exists (select 1 from public.ledger_entries y where y.reverses_id = x.id)
    order by x.seq
  loop
    -- Undoing a refund lowers what is owed on its line again; refuse if the student has
    -- meanwhile paid that line (or it was discounted or its charge reversed), or they would be overpaid.
    if rc.kind = 'refund' and (
      select coalesce(sum(y.signed_amount), 0) from public.ledger_entries y
      where y.installment_id = e.installment_id and y.fee_head_id = e.fee_head_id
    ) < e.amount then
      raise exception 'refund_already_repaid' using errcode = 'P0001';
    end if;
    insert into public.ledger_entries
      (student_id, kind, amount, is_reversal, reverses_id, installment_id, fee_head_id, receipt_id, note, approval_id)
    values
      (e.student_id, e.kind, e.amount, true, e.id, e.installment_id, e.fee_head_id, e.receipt_id, p_reason, p_approval_id);
  end loop;

  update public.receipts
  set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = p_reason
  where id = rc.id;
end
$$;

-- What can still be given back on each line of a payment receipt: paid on it, minus what its
-- refunds already returned (cancelled ones and reversals net out by themselves).
create function public._refund_lines(p_receipt_id uuid)
returns table (installment_id uuid, fee_head_id uuid, due_on date, inst_seq integer, head_sort integer, refundable numeric)
language sql
stable
set search_path = ''
as $$
  select e.installment_id, e.fee_head_id, i.due_on, i.seq, h.sort_order, -sum(e.signed_amount)
  from public.ledger_entries e
  join public.student_installments i on i.id = e.installment_id
  join public.fee_heads h on h.id = e.fee_head_id
  where e.receipt_id = p_receipt_id
     or e.receipt_id in (select x.id from public.receipts x where x.refund_of = p_receipt_id)
  group by e.installment_id, e.fee_head_id, i.due_on, i.seq, h.sort_order
  having -sum(e.signed_amount) > 0
$$;

-- Give money back against a payment receipt: a refund receipt whose rows undo that
-- receipt's lines, latest installment first. The student owes those amounts again.
create function public._refund(
  p_receipt_id uuid,
  p_amount numeric,
  p_method public.payment_method,
  p_reason text,
  p_approval_id uuid
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  rc public.receipts;
  v_refundable numeric;
  v_left numeric := p_amount;
  v_take numeric;
  v_refund_id uuid;
  r record;
begin
  select * into rc from public.receipts where id = p_receipt_id;
  if not found then
    raise exception 'receipt_not_found' using errcode = 'P0002';
  end if;
  if rc.kind <> 'payment' or rc.cancelled_at is not null then
    raise exception 'receipt_not_refundable' using errcode = 'P0001';
  end if;

  select coalesce(sum(l.refundable), 0) into v_refundable from public._refund_lines(rc.id) l;
  if p_amount > v_refundable then
    raise exception 'amount_exceeds_refundable' using errcode = 'P0001', detail = format('refundable=%s', v_refundable);
  end if;

  insert into public.receipts (receipt_no, kind, student_id, amount, method, note, received_by, refund_of)
  values (public.next_receipt_no(), 'refund', rc.student_id, p_amount, p_method, p_reason, auth.uid(), rc.id)
  returning id into v_refund_id;

  for r in
    select l.* from public._refund_lines(rc.id) l order by l.due_on desc, l.inst_seq desc, l.head_sort desc, l.fee_head_id
  loop
    exit when v_left <= 0;
    v_take := least(v_left, r.refundable);
    perform public._post(rc.student_id, 'refund', v_take, r.installment_id, r.fee_head_id, v_refund_id, p_reason, p_approval_id);
    v_left := v_left - v_take;
  end loop;

  return v_refund_id;
end
$$;

-- Refuse unless the row is a charge or discount that can still be reversed.
create function public._assert_reversible(e public.ledger_entries)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_line_due numeric;
begin
  if e.is_reversal or e.kind not in ('charge', 'discount') then
    raise exception 'entry_not_reversible' using errcode = 'P0001',
      hint = 'Payments and refunds are undone by cancelling their receipt.';
  end if;
  if exists (select 1 from public.ledger_entries y where y.reverses_id = e.id) then
    raise exception 'entry_already_reversed' using errcode = 'P0001';
  end if;
  if e.kind = 'charge' then
    -- Taking a charge away must not leave that line paid beyond what it now asks.
    select coalesce(sum(x.signed_amount), 0) into v_line_due
    from public.ledger_entries x
    where x.installment_id = e.installment_id and x.fee_head_id = e.fee_head_id;
    if v_line_due < e.amount then
      raise exception 'charge_already_settled' using errcode = 'P0001', detail = format('due=%s', v_line_due);
    end if;
  end if;
end
$$;

-- Reverse one charge or discount row.
create function public._reverse_entry(p_entry_id uuid, p_reason text, p_approval_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  e public.ledger_entries;
begin
  select * into e from public.ledger_entries where id = p_entry_id;
  if not found then
    raise exception 'entry_not_found' using errcode = 'P0002';
  end if;
  perform public._assert_reversible(e);
  insert into public.ledger_entries
    (student_id, kind, amount, is_reversal, reverses_id, installment_id, fee_head_id, receipt_id, note, approval_id)
  values
    (e.student_id, e.kind, e.amount, true, e.id, e.installment_id, e.fee_head_id, e.receipt_id, p_reason, p_approval_id);
end
$$;

-- How much this student's dues were lowered in the last 30 days without a second person:
-- discounts and charge reversals that went through directly. Counted against the approval
-- threshold so a big discount cannot be split into small ones, today or over several days.
create function public._direct_reductions_recent(p_student_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(e.amount), 0)
  from public.ledger_entries e
  where e.student_id = p_student_id
    and e.entry_date > public.today_dhaka() - 30
    and e.approval_id is null
    and ((e.kind = 'discount' and not e.is_reversal) or (e.kind = 'charge' and e.is_reversal))
$$;

create function public._new_approval(
  p_kind public.approval_kind,
  p_student_id uuid,
  p_amount numeric,
  p_reason text,
  p_receipt_id uuid default null,
  p_entry_id uuid default null,
  p_payload jsonb default '{}'::jsonb
)
returns uuid
language sql
set search_path = ''
as $$
  insert into public.approvals (kind, student_id, amount, receipt_id, entry_id, payload, reason, requested_by)
  values (p_kind, p_student_id, p_amount, p_receipt_id, p_entry_id, p_payload, p_reason, auth.uid())
  returning id
$$;

-- Request ids: a client sends a fresh uuid with each action, and the same uuid again on a
-- retry or double click. The first call claims it; later ones get the first call's result back
-- instead of doing the action twice.
create table public.rpc_requests (
  request_id uuid primary key,
  rpc text not null,
  result jsonb,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.rpc_requests enable row level security;

-- Null: this is a new request, go ahead (it is now claimed). Otherwise the earlier result.
-- A concurrent first attempt makes this wait until it commits.
create function public._claim_request(p_request_id uuid, p_rpc text)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  q public.rpc_requests;
begin
  if p_request_id is null then
    return null;
  end if;
  insert into public.rpc_requests (request_id, rpc) values (p_request_id, p_rpc)
  on conflict (request_id) do nothing;
  if found then
    return null;
  end if;
  select * into q from public.rpc_requests where request_id = p_request_id;
  if q.rpc <> p_rpc or q.created_by is distinct from auth.uid() or q.result is null then
    raise exception 'request_id_reused' using errcode = 'P0001';
  end if;
  return q.result;
end
$$;

create function public._finish_request(p_request_id uuid, p_result jsonb)
returns jsonb
language sql
set search_path = ''
as $$
  update public.rpc_requests set result = p_result where request_id = p_request_id;
  select p_result
$$;

-- ---------------------------------------------------------------------------
-- Fees falling due
-- ---------------------------------------------------------------------------

-- Copy a fee plan onto a student: one installment per plan installment, one charge per item.
-- Due dates are counted from p_start_on, else the admission date, else today.
create function public.assign_fee_plan(p_student_id uuid, p_fee_plan_id uuid, p_start_on date default null)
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

  select * into p from public.fee_plans where id = p_fee_plan_id;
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

-- One extra charge (exam fee, ID card ...): onto an existing installment, or as a new one.
create function public.add_charge(
  p_student_id uuid,
  p_fee_head_id uuid,
  p_amount numeric,
  p_installment_id uuid default null,
  p_label text default null,
  p_due_on date default null,
  p_note text default null,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.students;
  v_inst uuid := p_installment_id;
  v_seq integer;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_replay := public._claim_request(p_client_request_id, 'add_charge');
  if v_replay is not null then
    return (v_replay ->> 'installment_id')::uuid;
  end if;
  perform public._check_amount(p_amount);
  s := public._lock_student(p_student_id);
  if not exists (select 1 from public.fee_heads where id = p_fee_head_id and active) then
    raise exception 'fee_head_not_found' using errcode = 'P0002';
  end if;

  if v_inst is null then
    if p_due_on is null then
      raise exception 'due_date_required' using errcode = '22023';
    end if;
    select coalesce(max(seq), 0) + 1 into v_seq from public.student_installments where student_id = s.id;
    insert into public.student_installments (student_id, seq, label, due_on)
    values (s.id, v_seq, public._require_text(p_label, 'label_required'), p_due_on)
    returning id into v_inst;
  elsif not exists (select 1 from public.student_installments where id = v_inst and student_id = s.id) then
    raise exception 'installment_not_found' using errcode = 'P0002';
  end if;

  perform public._post(s.id, 'charge', p_amount, v_inst, p_fee_head_id, null, nullif(btrim(p_note), ''), null);
  perform public._finish_request(p_client_request_id, jsonb_build_object('installment_id', v_inst));
  return v_inst;
end
$$;

-- The same charge for every active student of a batch (exam fee for the whole batch).
create function public.add_batch_charge(
  p_batch_id uuid,
  p_fee_head_id uuid,
  p_amount numeric,
  p_label text,
  p_due_on date,
  p_note text default null,
  p_client_request_id uuid default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_replay := public._claim_request(p_client_request_id, 'add_batch_charge');
  if v_replay is not null then
    return (v_replay ->> 'count')::integer;
  end if;
  perform public._check_amount(p_amount);
  perform public._require_text(p_label, 'label_required');
  if p_due_on is null then
    raise exception 'due_date_required' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fee_heads where id = p_fee_head_id and active) then
    raise exception 'fee_head_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.batches where id = p_batch_id) then
    raise exception 'batch_not_found' using errcode = 'P0002';
  end if;
  for v_id in
    select id from public.students where batch_id = p_batch_id and status = 'active' order by id
  loop
    perform public.add_charge(v_id, p_fee_head_id, p_amount, null, p_label, p_due_on, p_note);
    v_count := v_count + 1;
  end loop;
  perform public._finish_request(p_client_request_id, jsonb_build_object('count', v_count));
  return v_count;
end
$$;

-- ---------------------------------------------------------------------------
-- Payments at the office
-- ---------------------------------------------------------------------------

-- The receipt an earlier call with this request id produced, or null. The same id for another
-- student or amount is an error.
create function public._payment_replay(p_client_request_id uuid, p_student_id uuid, p_amount numeric)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  rc public.receipts;
begin
  select * into rc from public.receipts where client_request_id = p_client_request_id;
  if not found then
    return null;
  end if;
  if rc.student_id <> p_student_id or rc.amount <> p_amount or rc.kind <> 'payment' then
    raise exception 'request_id_reused' using errcode = 'P0001';
  end if;
  return jsonb_build_object('receipt_id', rc.id, 'receipt_no', rc.receipt_no, 'replayed', true,
    'cancelled', rc.cancelled_at is not null);
end
$$;

-- Take money at the counter. Paid oldest installment first (a named installment first of all),
-- one ledger row per (installment, head). The same p_client_request_id twice returns the
-- first receipt instead of taking the money again. Part payments are always allowed here;
-- app_settings.partial_payment_enabled governs what students may pay online.
create function public.record_payment(
  p_student_id uuid,
  p_amount numeric,
  p_method public.payment_method,
  p_reference text default null,
  p_note text default null,
  p_installment_id uuid default null,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.students;
  rc public.receipts;
  v_replay jsonb;
  v_constraint text;
  v_due numeric;
  v_left numeric := p_amount;
  v_take numeric;
  r record;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  perform public._check_amount(p_amount);
  if p_method is null or p_method = 'online' then
    raise exception 'invalid_method' using errcode = '22023';
  end if;

  -- A retry of a request that already went through returns its receipt, whatever happened since.
  if p_client_request_id is not null then
    v_replay := public._payment_replay(p_client_request_id, p_student_id, p_amount);
    if v_replay is not null then
      return v_replay;
    end if;
  end if;

  s := public._lock_student(p_student_id);

  if p_client_request_id is not null then
    -- Again under the lock: a concurrent first attempt may have just finished.
    v_replay := public._payment_replay(p_client_request_id, s.id, p_amount);
    if v_replay is not null then
      return v_replay;
    end if;
  end if;

  if p_installment_id is not null and not exists (
    select 1 from public._due_lines(s.id) d where d.installment_id = p_installment_id
  ) then
    raise exception 'installment_not_due' using errcode = 'P0001';
  end if;

  v_due := public._payable(s.id);
  if p_amount > v_due then
    raise exception 'amount_exceeds_due' using errcode = 'P0001', detail = format('due=%s', v_due);
  end if;

  begin
    insert into public.receipts
      (receipt_no, kind, student_id, amount, method, reference, note, received_by, client_request_id)
    values
      (public.next_receipt_no(), 'payment', s.id, p_amount, p_method,
       nullif(btrim(p_reference), ''), nullif(btrim(p_note), ''), auth.uid(), p_client_request_id)
    returning * into rc;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'receipts_client_request_id_key' then
      -- The same request id was used at the same moment for another student.
      raise exception 'request_id_reused' using errcode = 'P0001';
    end if;
    raise;
  end;

  for r in
    select d.* from public._due_lines(s.id) d
    order by (d.installment_id = p_installment_id) desc nulls last, d.due_on, d.inst_seq, d.head_sort, d.fee_head_id
  loop
    exit when v_left <= 0;
    v_take := least(v_left, r.due);
    perform public._post(s.id, 'payment', v_take, r.installment_id, r.fee_head_id, rc.id, null, null);
    v_left := v_left - v_take;
  end loop;

  return jsonb_build_object('receipt_id', rc.id, 'receipt_no', rc.receipt_no, 'replayed', false, 'cancelled', false);
end
$$;

-- ---------------------------------------------------------------------------
-- Discounts, refunds, cancellations, reversals (with maker-checker)
-- ---------------------------------------------------------------------------

-- Up to the threshold it applies at once; above it (counting what was already lowered for this
-- student in the last 30 days without approval), it waits for a second person.
create function public.give_discount(
  p_student_id uuid,
  p_amount numeric,
  p_reason text,
  p_installment_id uuid default null,
  p_fee_head_id uuid default null,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.students;
  v_reason text;
  v_threshold numeric;
  v_due numeric;
  v_id uuid;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_replay := public._claim_request(p_client_request_id, 'give_discount');
  if v_replay is not null then
    return v_replay || '{"replayed": true}'::jsonb;
  end if;
  v_reason := public._require_text(p_reason, 'reason_required');
  perform public._check_amount(p_amount);
  s := public._lock_student(p_student_id);
  if p_installment_id is not null
     and not exists (select 1 from public.student_installments where id = p_installment_id and student_id = s.id) then
    raise exception 'installment_not_found' using errcode = 'P0002';
  end if;
  if p_fee_head_id is not null and not exists (select 1 from public.fee_heads where id = p_fee_head_id) then
    raise exception 'fee_head_not_found' using errcode = 'P0002';
  end if;

  select a.discount_approval_threshold into v_threshold from public.app_settings a;
  if p_amount + public._direct_reductions_recent(s.id) > v_threshold then
    -- Check now too, so nobody is asked to approve something that cannot apply.
    select least(coalesce(sum(d.due), 0), public._payable(s.id)) into v_due
    from public._due_lines(s.id) d
    where (p_installment_id is null or d.installment_id = p_installment_id)
      and (p_fee_head_id is null or d.fee_head_id = p_fee_head_id);
    if p_amount > v_due then
      raise exception 'amount_exceeds_due' using errcode = 'P0001', detail = format('due=%s', v_due);
    end if;
    v_id := public._new_approval('discount', s.id, p_amount, v_reason, null, null,
      jsonb_build_object('installment_id', p_installment_id, 'fee_head_id', p_fee_head_id));
    return public._finish_request(p_client_request_id,
      jsonb_build_object('status', 'pending_approval', 'approval_id', v_id));
  end if;

  perform public._apply_discount(s.id, p_amount, v_reason, p_installment_id, p_fee_head_id, null);
  return public._finish_request(p_client_request_id, jsonb_build_object('status', 'applied'));
end
$$;

-- Refunds always wait for a second person.
create function public.request_refund(
  p_receipt_id uuid,
  p_amount numeric,
  p_method public.payment_method,
  p_reason text,
  p_client_request_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  rc public.receipts;
  v_reason text;
  v_refundable numeric;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_replay := public._claim_request(p_client_request_id, 'request_refund');
  if v_replay is not null then
    return (v_replay ->> 'approval_id')::uuid;
  end if;
  v_reason := public._require_text(p_reason, 'reason_required');
  perform public._check_amount(p_amount);
  if p_method is null or p_method = 'online' then
    raise exception 'invalid_method' using errcode = '22023';
  end if;
  select * into rc from public.receipts where id = p_receipt_id;
  if not found then
    raise exception 'receipt_not_found' using errcode = 'P0002';
  end if;
  if rc.kind <> 'payment' or rc.cancelled_at is not null then
    raise exception 'receipt_not_refundable' using errcode = 'P0001';
  end if;
  select coalesce(sum(l.refundable), 0) into v_refundable from public._refund_lines(rc.id) l;
  if p_amount > v_refundable then
    raise exception 'amount_exceeds_refundable' using errcode = 'P0001', detail = format('refundable=%s', v_refundable);
  end if;
  -- Lock the student so this check and the request cannot interleave with a cancellation.
  perform public._lock_student(rc.student_id);
  return (public._finish_request(p_client_request_id, jsonb_build_object('approval_id',
    public._new_approval('refund', rc.student_id, p_amount, v_reason, rc.id, null,
      jsonb_build_object('method', p_method)))) ->> 'approval_id')::uuid;
end
$$;

-- Cancelling a receipt always waits for a second person.
create function public.request_receipt_cancel(p_receipt_id uuid, p_reason text, p_client_request_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  rc public.receipts;
  v_reason text;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_replay := public._claim_request(p_client_request_id, 'request_receipt_cancel');
  if v_replay is not null then
    return (v_replay ->> 'approval_id')::uuid;
  end if;
  v_reason := public._require_text(p_reason, 'reason_required');
  select * into rc from public.receipts where id = p_receipt_id;
  if not found then
    raise exception 'receipt_not_found' using errcode = 'P0002';
  end if;
  if rc.cancelled_at is not null then
    raise exception 'receipt_already_cancelled' using errcode = 'P0001';
  end if;
  perform public._lock_student(rc.student_id);
  return (public._finish_request(p_client_request_id, jsonb_build_object('approval_id',
    public._new_approval('cancel_receipt', rc.student_id, rc.amount, v_reason, rc.id, null, '{}'::jsonb)))
    ->> 'approval_id')::uuid;
end
$$;

-- Undo a charge or a discount. Undoing a discount applies at once. Undoing a charge lowers what
-- is owed like a discount does, so it follows the same threshold and waits for approval above it.
create function public.reverse_entry(p_entry_id uuid, p_reason text, p_client_request_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.ledger_entries;
  v_reason text;
  v_threshold numeric;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_replay := public._claim_request(p_client_request_id, 'reverse_entry');
  if v_replay is not null then
    return v_replay || '{"replayed": true}'::jsonb;
  end if;
  v_reason := public._require_text(p_reason, 'reason_required');
  select * into e from public.ledger_entries where id = p_entry_id;
  if not found then
    raise exception 'entry_not_found' using errcode = 'P0002';
  end if;
  perform public._lock_student(e.student_id);
  select a.discount_approval_threshold into v_threshold from public.app_settings a;

  perform public._assert_reversible(e);

  if e.kind = 'charge' and e.amount + public._direct_reductions_recent(e.student_id) > v_threshold then
    return public._finish_request(p_client_request_id, jsonb_build_object('status', 'pending_approval', 'approval_id',
      public._new_approval('reverse_entry', e.student_id, e.amount, v_reason, null, e.id, '{}'::jsonb)));
  end if;

  perform public._reverse_entry(e.id, v_reason, null);
  return public._finish_request(p_client_request_id, jsonb_build_object('status', 'applied'));
end
$$;

-- Approve or reject. On approval the action runs now, checked again against today's ledger;
-- if it no longer fits (say the due was paid meanwhile) the call fails and the request stays pending.
create function public.decide_approval(p_approval_id uuid, p_approve boolean, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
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

  if p_approve then
    perform public._lock_student(a.student_id);
    case a.kind
      when 'discount' then
        perform public._apply_discount(a.student_id, a.amount, a.reason,
          (a.payload ->> 'installment_id')::uuid, (a.payload ->> 'fee_head_id')::uuid, a.id);
      when 'refund' then
        v_result := jsonb_build_object('refund_receipt_id',
          public._refund(a.receipt_id, a.amount, (a.payload ->> 'method')::public.payment_method, a.reason, a.id));
      when 'cancel_receipt' then
        perform public._cancel_receipt(a.receipt_id, a.reason, a.id);
      when 'reverse_entry' then
        perform public._reverse_entry(a.entry_id, a.reason, a.id);
    end case;
  end if;

  update public.approvals
  set status = case when p_approve then 'approved' else 'rejected' end::public.approval_status,
      decided_by = auth.uid(),
      decided_at = now(),
      decision_note = nullif(btrim(p_note), '')
  where id = a.id;

  return v_result || jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end);
end
$$;

-- The person who asked can take a pending request back.
create function public.withdraw_approval(p_approval_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  select * into a from public.approvals where id = p_approval_id for update;
  if not found or a.requested_by is distinct from auth.uid() then
    raise exception 'approval_not_found' using errcode = 'P0002';
  end if;
  if a.status <> 'pending' then
    raise exception 'approval_not_pending' using errcode = 'P0001';
  end if;
  update public.approvals
  set status = 'withdrawn', decided_by = auth.uid(), decided_at = now()
  where id = a.id;
end
$$;

-- ---------------------------------------------------------------------------
-- Public receipt check (the QR on every receipt). Works without signing in and
-- shows only enough to tell a real receipt from a fake one.
-- ---------------------------------------------------------------------------
create function public.verify_receipt(p_token text)
returns table (
  receipt_no text,
  kind public.receipt_kind,
  amount numeric,
  issued_on date,
  cancelled boolean,
  refunded_amount numeric,
  student_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.receipt_no,
    r.kind,
    r.amount,
    (r.received_at at time zone 'Asia/Dhaka')::date,
    r.cancelled_at is not null,
    coalesce((
      select sum(x.amount) from public.receipts x where x.refund_of = r.id and x.cancelled_at is null
    ), 0)::numeric,
    -- First word in full, the rest as initials: 'Abdur Rahman Khan' -> 'Abdur R. K.'
    (
      select string_agg(case when w.n = 1 then w.word else left(w.word, 1) || '.' end, ' ' order by w.n)
      from unnest(regexp_split_to_array(btrim(s.full_name), '\s+')) with ordinality as w(word, n)
    )
  from public.receipts r
  join public.students s on s.id = r.student_id
  where p_token ~ '^[0-9a-f]{32}$'
    and r.verify_token = p_token
$$;
