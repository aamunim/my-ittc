-- Money for earlier dues given back, then the dues removed: cancelling that refund would leave the
-- payment standing for dues that are no longer there. Refused now, as when it was paid again.
CREATE OR REPLACE FUNCTION public._cancel_receipt(p_receipt_id uuid, p_reason text, p_approval_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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

  -- No dues noted any more: nothing the payment could go back to.
  if rc.purpose = 'old_due' and rc.kind = 'refund' and coalesce(public._former_due_left(rc.student_id), 0) < rc.amount then
    raise exception 'refund_already_repaid' using errcode = 'P0001';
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
$function$;
