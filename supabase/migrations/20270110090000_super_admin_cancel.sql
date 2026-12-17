-- A super admin cancels a receipt at once, without a second person's approval: the reason is
-- kept on the receipt and in the audit log, and a fresh authenticator code is needed as for any
-- risky change. A receipt the super admin took themselves still goes through approval (nobody
-- cancels their own receipt alone). Requests still waiting on the receipt (cancel, refund) are
-- closed. Others (accounts) keep asking for approval as before.

create function public.cancel_receipt_now(p_receipt_id uuid, p_reason text, p_client_request_id uuid default null)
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
  if rc.received_by = auth.uid() then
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

revoke execute on function public.cancel_receipt_now(uuid, text, uuid) from public, anon;
grant execute on function public.cancel_receipt_now(uuid, text, uuid) to authenticated;
