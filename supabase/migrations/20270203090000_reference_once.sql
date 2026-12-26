-- One transaction number (TrxID, slip or cheque number), one receipt: a second payment by the same
-- method with the same number is refused, and the error names the receipt that has it. Receipts
-- already taken stay as they are. A cancelled receipt frees its number, so it can be issued again.

-- Capitals, spaces and dashes make no difference.
create function public._reference_key(p_reference text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(upper(regexp_replace(p_reference, '[\s-]', '', 'g')), '')
$$;
revoke execute on function public._reference_key(text) from public, anon, authenticated;

create index receipts_reference_key_idx on public.receipts (method, public._reference_key(reference))
  where kind = 'payment' and reference is not null and cancelled_at is null;

create function public.receipts_reference_once()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := public._reference_key(new.reference);
  v_no text;
begin
  if v_key is null then
    return new;
  end if;
  -- Two counters entering the same number at the same moment: the second waits and then sees it.
  perform pg_advisory_xact_lock(hashtextextended('receipt-reference:' || new.method::text || ':' || v_key, 0));
  select r.receipt_no into v_no
  from public.receipts r
  where r.method = new.method and public._reference_key(r.reference) = v_key
    and r.kind = 'payment' and r.reference is not null and r.cancelled_at is null
  order by r.received_at
  limit 1;
  if v_no is not null then
    raise exception 'reference_used' using errcode = 'P0001', detail = format('receipt=%s', v_no);
  end if;
  return new;
end
$$;
revoke execute on function public.receipts_reference_once() from public, anon, authenticated;

-- Cash and "other" need no number; online payments have their own (gateway_tran_id); old
-- accounts are brought in as they were.
create trigger receipts_reference_once
  before insert on public.receipts
  for each row
  when (new.kind = 'payment' and new.import_batch_id is null and new.method in ('bank', 'bkash', 'nagad', 'rocket', 'card'))
  execute function public.receipts_reference_once();
