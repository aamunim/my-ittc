-- Online payments the office has to look at, and one list of them all.
--
-- 1. A payment whose amount or currency is not the one asked for makes no receipt. Until now
--    only the function's log knew; now it is kept on the attempt until someone has dealt with it.
-- 2. Staff may ask SSLCommerz again about an unconfirmed payment, as they could Moneybag.
-- 3. The panel's page of all online payments: its totals.

alter table public.online_payments
  add column mismatch_amount numeric(12, 2),
  add column mismatch_currency text,
  add column mismatch_ref text, -- the gateway's own ID of the money that came in
  add column mismatch_at timestamptz,
  add column resolved_at timestamptz,
  add column resolved_by uuid references public.staff (user_id),
  add column resolved_note text,
  add constraint online_payments_resolved check ((resolved_at is null) = (resolved_note is null)),
  add constraint online_payments_resolved_mismatch check (resolved_at is null or mismatch_at is not null);

create index online_payments_created_idx on public.online_payments (created_at desc);
create index online_payments_mismatch_idx on public.online_payments (mismatch_at)
  where mismatch_at is not null and resolved_at is null;

-- The gateway confirmed a payment that online_payment_finish refused with amount_mismatch. The
-- same payment reported again changes nothing (nor reopens one already dealt with); another one
-- does. An attempt shown as failed goes back to "started": money did come in, so the student must
-- not read that none was taken.
create function public.online_payment_mismatch(
  p_tran_id text,
  p_amount numeric,
  p_currency text,
  p_ref text,
  p_card_type text default null,
  p_bank_tran_id text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.online_payments;
  v_ref text := coalesce(left(btrim(p_ref), 100), '');
begin
  select * into o from public.online_payments where tran_id = p_tran_id for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;
  if o.mismatch_at is not null and o.mismatch_ref = v_ref then
    return;
  end if;
  update public.online_payments
  set mismatch_amount = p_amount, mismatch_currency = left(btrim(p_currency), 10), mismatch_ref = v_ref,
      mismatch_at = now(), resolved_at = null, resolved_by = null, resolved_note = null,
      card_type = case when o.status = 'paid' then card_type else coalesce(left(p_card_type, 100), card_type) end,
      bank_tran_id = case when o.status = 'paid' then bank_tran_id else coalesce(left(p_bank_tran_id, 100), bank_tran_id) end,
      status = case when o.status = 'paid' then o.status else 'started' end,
      finished_at = case when o.status = 'paid' then finished_at end,
      note = case when o.mismatch_at is null then note
                  else left(concat_ws(' · ', note, format('mismatch: %s %s (%s)', o.mismatch_amount, o.mismatch_currency, o.mismatch_ref)), 300) end
  where id = o.id;
end
$$;

-- The office took a receipt by hand, or gave the money back: what was done, once.
create function public.resolve_online_mismatch(p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_note := left(public._require_text(p_note, 'note_required'), 300);
  update public.online_payments
  set resolved_at = now(), resolved_by = auth.uid(), resolved_note = v_note
  where id = p_id and mismatch_at is not null and resolved_at is null;
  if not found then
    raise exception 'nothing_to_resolve' using errcode = 'P0001';
  end if;
end
$$;

-- Which gateway to ask again about an unpaid attempt; null when there is nothing to ask. For
-- staff who take payments. sslcommerz-callback asks this with the staff member's own token
-- (moneybag-callback still asks online_payment_recheck_allowed, for its own attempts only).
create function public.online_payment_recheck_gateway(p_tran_id text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  return (select o.gateway from public.online_payments o where o.tran_id = p_tran_id and o.status <> 'paid');
end
$$;

-- The totals above the panel's list, for payments started on these days (Dhaka).
create function public.online_payments_overview(p_from date default null, p_to date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  return (
    select jsonb_build_object(
      'paid', count(*) filter (where o.status = 'paid'),
      'paid_amount', coalesce(sum(o.amount) filter (where o.status = 'paid'), 0),
      'paid_charge', coalesce(sum(o.charge) filter (where o.status = 'paid'), 0),
      'waiting', count(*) filter (where o.status = 'started' and o.mismatch_at is null),
      'waiting_amount', coalesce(sum(o.amount) filter (where o.status = 'started' and o.mismatch_at is null), 0),
      'failed', count(*) filter (where o.status in ('failed', 'cancelled') and o.mismatch_at is null),
      -- Whatever the days: nothing may be forgotten because it is old.
      'mismatch', (select count(*) from public.online_payments m where m.mismatch_at is not null and m.resolved_at is null)
    )
    from public.online_payments o
    where (p_from is null or o.created_at >= p_from::timestamp at time zone 'Asia/Dhaka')
      and (p_to is null or o.created_at < (p_to + 1)::timestamp at time zone 'Asia/Dhaka')
  );
end
$$;

revoke execute on function public.online_payment_mismatch(text, numeric, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.resolve_online_mismatch(uuid, text) from public, anon;
revoke execute on function public.online_payment_recheck_gateway(text) from public, anon;
revoke execute on function public.online_payments_overview(date, date) from public, anon;
grant execute on function public.online_payment_mismatch(text, numeric, text, text, text, text) to service_role;
grant execute on function public.resolve_online_mismatch(uuid, text) to authenticated;
grant execute on function public.online_payment_recheck_gateway(text) to authenticated;
grant execute on function public.online_payments_overview(date, date) to authenticated;
