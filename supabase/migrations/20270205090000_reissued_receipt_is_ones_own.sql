-- Whoever corrected a receipt made the new one, though its cash stays with who took it. It is
-- their own too: they can neither cancel it alone nor approve its cancelling or refund.
-- (reissue_receipt keeps to this already.) Only the check of whose it is changes in both.

create or replace function public._approval_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.app_settings;
  v_done numeric;
begin
  if auth.uid() is null or new.status <> 'approved' or old.status = 'approved'
    or new.kind not in ('refund', 'cancel_receipt') then
    return new;
  end if;
  if exists (select 1 from public.receipts r where r.id = new.receipt_id and auth.uid() in (r.received_by, r.reissued_by)) then
    raise exception 'cannot_approve_own_receipt' using errcode = '42501';
  end if;
  if public.current_staff_role() = 'super_admin' then
    return new;
  end if;
  select * into a from public.app_settings;
  if (new.kind = 'refund' and a.daily_refund_approve_limit is null)
    or (new.kind = 'cancel_receipt' and a.daily_cancel_approve_limit is null) then
    return new;
  end if;
  -- One person's approvals one at a time, so two at once cannot both slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended('approve-limit:' || auth.uid()::text, 0));
  select case when new.kind = 'refund' then coalesce(sum(coalesce(p.approved_amount, p.amount)), 0) else count(*) end
    into v_done
  from public.approvals p
  where p.decided_by = auth.uid() and p.kind = new.kind and p.status = 'approved' and p.id <> new.id
    and (p.decided_at at time zone 'Asia/Dhaka')::date = public.today_dhaka();
  if (new.kind = 'refund' and v_done + coalesce(new.approved_amount, new.amount) > a.daily_refund_approve_limit)
    or (new.kind = 'cancel_receipt' and v_done + 1 > a.daily_cancel_approve_limit) then
    raise exception 'daily_limit' using errcode = '42501';
  end if;
  return new;
end
$$;

create or replace function public.cancel_receipt_now(p_receipt_id uuid, p_reason text, p_client_request_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  rc public.receipts;
  v_reason text;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin');
  v_replay := public._claim_request(p_client_request_id, 'cancel_receipt_now');
  if v_replay is not null then
    return v_replay || '{"replayed": true}'::jsonb;
  end if;
  v_reason := public._require_text(p_reason, 'reason_required');
  select * into rc from public.receipts where id = p_receipt_id;
  if not found then
    raise exception 'receipt_not_found' using errcode = 'P0002';
  end if;
  if rc.received_by = auth.uid() or rc.reissued_by = auth.uid() then
    raise exception 'cannot_approve_own_receipt' using errcode = '42501';
  end if;
  perform public._require_fresh_mfa();
  perform public._lock_student(rc.student_id);

  perform public._cancel_receipt(rc.id, v_reason, null);

  update public.approvals
  set status = case when requested_by = auth.uid() then 'withdrawn' else 'rejected' end::public.approval_status,
      decided_by = auth.uid(),
      decided_at = now(),
      decision_note = 'সুপার অ্যাডমিন রসিদটি সরাসরি বাতিল করেছেন।',
      question_open = false
  where receipt_id = rc.id and status = 'pending' and kind in ('cancel_receipt', 'refund');

  return public._finish_request(p_client_request_id, jsonb_build_object('receipt_id', rc.id, 'cancelled', true));
end
$$;
