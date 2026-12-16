-- MY ITTC: more ways to answer a request on the approvals page.
--
-- * Approve less: a discount or a refund may be approved for a smaller amount than asked.
--   The request keeps what was asked (amount); approved_amount is what was given.
-- * Ask first: the decider sends the person who asked a question instead of rejecting. The
--   request stays pending with question_open set until they answer. Questions and answers are
--   kept in approval_messages, written only through ask_approval and answer_approval.
-- Deciding or withdrawing closes an open question. Approving several at once is the panel
-- calling decide_approval for each, so the rules here hold for every one.

alter table public.approvals
  add column approved_amount numeric(12, 2),
  add column question_open boolean not null default false;

alter table public.approvals
  add constraint approvals_approved_amount_check check (
    approved_amount is null
    or (status = 'approved' and kind in ('discount', 'refund') and approved_amount > 0 and approved_amount <= amount)
  ),
  add constraint approvals_question_pending_check check (not question_open or status = 'pending');

create table public.approval_messages (
  id uuid primary key default gen_random_uuid(),
  approval_id uuid not null references public.approvals (id),
  author uuid not null,
  kind text not null check (kind in ('question', 'answer')),
  body text not null check (btrim(body) <> '' and length(body) <= 500),
  created_at timestamptz not null default now()
);

create index approval_messages_approval_idx on public.approval_messages (approval_id, created_at);

create trigger approval_messages_no_change
  before update or delete on public.approval_messages
  for each row execute function public.forbid_change();
create trigger approval_messages_audit
  after insert on public.approval_messages
  for each row execute function public.audit_trigger();

alter table public.approval_messages enable row level security;
revoke all on public.approval_messages from anon, authenticated;
grant select on public.approval_messages to authenticated;
create policy approval_messages_read on public.approval_messages for select to authenticated
  using ((select public.is_staff()));

-- decide_approval gains p_amount: approve a discount or refund for less than asked.
drop function public.decide_approval(uuid, boolean, text);

create function public.decide_approval(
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

create or replace function public.withdraw_approval(p_approval_id uuid)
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
  set status = 'withdrawn', decided_by = auth.uid(), decided_at = now(), question_open = false
  where id = a.id;
end
$$;

-- A decider asks the person who asked. One open question at a time.
create function public.ask_approval(p_approval_id uuid, p_question text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  v_body text := btrim(coalesce(p_question, ''));
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if v_body = '' or length(v_body) > 500 then
    raise exception 'invalid_message' using errcode = '22023';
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
  if a.question_open then
    raise exception 'question_open' using errcode = 'P0001';
  end if;
  insert into public.approval_messages (approval_id, author, kind, body)
  values (a.id, auth.uid(), 'question', v_body);
  update public.approvals set question_open = true where id = a.id;
end
$$;

-- The person who asked answers the open question; the request goes back to the deciders.
create function public.answer_approval(p_approval_id uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  v_body text := btrim(coalesce(p_answer, ''));
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  if v_body = '' or length(v_body) > 500 then
    raise exception 'invalid_message' using errcode = '22023';
  end if;
  select * into a from public.approvals where id = p_approval_id for update;
  if not found or a.requested_by is distinct from auth.uid() then
    raise exception 'approval_not_found' using errcode = 'P0002';
  end if;
  if a.status <> 'pending' then
    raise exception 'approval_not_pending' using errcode = 'P0001';
  end if;
  if not a.question_open then
    raise exception 'no_open_question' using errcode = 'P0001';
  end if;
  insert into public.approval_messages (approval_id, author, kind, body)
  values (a.id, auth.uid(), 'answer', v_body);
  update public.approvals set question_open = false where id = a.id;
end
$$;

revoke execute on function public.decide_approval(uuid, boolean, text, numeric) from public, anon;
revoke execute on function public.ask_approval(uuid, text) from public, anon;
revoke execute on function public.answer_approval(uuid, text) from public, anon;
grant execute on function public.decide_approval(uuid, boolean, text, numeric) to authenticated;
grant execute on function public.ask_approval(uuid, text) to authenticated;
grant execute on function public.answer_approval(uuid, text) to authenticated;
