-- Moneybag, a second online payment gateway beside SSLCommerz.
--
-- A super admin picks which gateway takes new payments (only one at a time); the other's
-- settings stay saved and payments already started there are still confirmed. The Moneybag
-- merchant API key and webhook secret are kept in Supabase Vault like the SSLCommerz password:
-- written through save_payment_gateway(), never read back, and given only to the edge functions
-- through gateway_config().
--
-- A Moneybag payment counts only once Moneybag's verify API, asked by the edge function with
-- the API key, says SUCCESS for this very order (our tran_id) and the amount matches here.

alter table public.app_settings
  add column online_gateway text not null default 'sslcommerz' check (online_gateway in ('sslcommerz', 'moneybag')),
  add column moneybag_live boolean not null default false;

alter table public.online_payments
  add column gateway text not null default 'sslcommerz' check (gateway in ('sslcommerz', 'moneybag')),
  -- Moneybag: the checkout session it opened, and its transaction once known.
  add column gateway_session_id text check (length(gateway_session_id) <= 100),
  add column gateway_txn_id text check (length(gateway_txn_id) <= 100);
create unique index online_payments_gateway_txn on public.online_payments (gateway, gateway_txn_id)
  where gateway_txn_id is not null;

-- Whether the chosen gateway has what it needs.
create function public._gateway_ready(p_gateway text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_gateway
    when 'sslcommerz' then public._vault_get('sslcommerz_store_id') is not null
                           and public._vault_get('sslcommerz_store_password') is not null
    when 'moneybag' then public._vault_get('moneybag_api_key') is not null
    else false
  end
$$;
revoke execute on function public._gateway_ready(text) from public, anon, authenticated;

-- A secret as typed on the Settings page: blank keeps the saved one.
create function public._check_secret(p_value text, p_error text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(p_value), '');
begin
  if v is not null and (length(v) > 300 or v ~ '\s') then
    raise exception '%', p_error using errcode = '22023';
  end if;
  return v;
end
$$;
revoke execute on function public._check_secret(text, text) from public, anon, authenticated;

-- Super admin: the whole online payment setting in one save. Blank secrets keep the saved ones.
create function public.save_payment_gateway(
  p_gateway text,
  p_enabled boolean,
  p_site_url text,
  p_sslcommerz_live boolean,
  p_moneybag_live boolean,
  p_store_id text default null,
  p_store_password text default null,
  p_moneybag_api_key text default null,
  p_moneybag_webhook_secret text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := nullif(btrim(p_store_id), '');
  v_pass text;
  v_key text;
  v_hook text;
begin
  perform public.require_staff_role('super_admin');
  v_pass := public._check_secret(p_store_password, 'invalid_store_password');
  v_key := public._check_secret(p_moneybag_api_key, 'invalid_api_key');
  v_hook := public._check_secret(p_moneybag_webhook_secret, 'invalid_webhook_secret');
  if p_gateway is null or p_gateway not in ('sslcommerz', 'moneybag')
     or p_enabled is null or p_sslcommerz_live is null or p_moneybag_live is null then
    raise exception 'invalid_settings' using errcode = '22023';
  end if;
  if p_site_url is null or p_site_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?$' then
    raise exception 'invalid_site_url' using errcode = '22023';
  end if;
  if v_id is not null and v_id !~ '^[A-Za-z0-9_.-]{3,64}$' then
    raise exception 'invalid_store_id' using errcode = '22023';
  end if;

  if v_id is not null then perform public._vault_put('sslcommerz_store_id', v_id); end if;
  if v_pass is not null then perform public._vault_put('sslcommerz_store_password', v_pass); end if;
  if v_key is not null then perform public._vault_put('moneybag_api_key', v_key); end if;
  if v_hook is not null then perform public._vault_put('moneybag_webhook_secret', v_hook); end if;
  if p_enabled and not public._gateway_ready(p_gateway) then
    raise exception 'gateway_not_set' using errcode = 'P0001', detail = p_gateway;
  end if;

  update public.app_settings
  set online_gateway = p_gateway, online_payment_enabled = p_enabled, public_site_url = p_site_url,
      sslcommerz_live = p_sslcommerz_live, moneybag_live = p_moneybag_live,
      gateway_updated_at = now(), gateway_updated_by = auth.uid()
  where id;
  return public.gateway_settings_status();
end
$$;

-- The older save (SSLCommerz only) checks the gateway that is chosen, not always SSLCommerz.
create or replace function public.save_gateway_settings(
  p_enabled boolean,
  p_live boolean,
  p_site_url text,
  p_store_id text default null,
  p_store_password text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.app_settings;
begin
  select * into a from public.app_settings;
  return public.save_payment_gateway(
    a.online_gateway, p_enabled, p_site_url, p_live, a.moneybag_live, p_store_id, p_store_password, null, null);
end
$$;

-- What the Settings page shows. Never a password, key or secret; IDs and keys only by their last
-- characters.
create or replace function public.gateway_settings_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a public.app_settings;
  v_id text := public._vault_get('sslcommerz_store_id');
  v_key text := public._vault_get('moneybag_api_key');
begin
  perform public.require_staff_role('super_admin');
  select * into a from public.app_settings;
  return jsonb_build_object(
    'gateway', a.online_gateway,
    'enabled', a.online_payment_enabled,
    'live', a.sslcommerz_live,
    'site_url', a.public_site_url,
    'store_id_hint', case when v_id is null then null else '…' || right(v_id, 3) end,
    'has_password', public._vault_get('sslcommerz_store_password') is not null,
    'moneybag_live', a.moneybag_live,
    'moneybag_key_hint', case when v_key is null then null else '…' || right(v_key, 3) end,
    'has_webhook_secret', public._vault_get('moneybag_webhook_secret') is not null,
    'updated_at', a.gateway_updated_at,
    'updated_by', (select st.full_name from public.staff st where st.user_id = a.gateway_updated_by)
  );
end
$$;

-- Edge functions only: both gateways' settings (each function checks the part it needs), so a
-- payment started on one is still confirmed after switching to the other.
create or replace function public.gateway_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'gateway', a.online_gateway,
    'store_id', public._vault_get('sslcommerz_store_id'),
    'store_password', public._vault_get('sslcommerz_store_password'),
    'live', a.sslcommerz_live,
    'moneybag_api_key', public._vault_get('moneybag_api_key'),
    'moneybag_webhook_secret', public._vault_get('moneybag_webhook_secret'),
    'moneybag_live', a.moneybag_live,
    'site_url', a.public_site_url,
    'enabled', a.online_payment_enabled
  )
  from public.app_settings a
  where a.public_site_url is not null
$$;

-- The pay page says which gateway, and when it is only a test.
create or replace function public.pay_link_info(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'student_name', public._mask_name(s.full_name),
    'student_code', s.student_code,
    'payable', public._payable(s.id),
    'partial_allowed', a.partial_payment_enabled,
    'enabled', a.online_payment_enabled,
    'gateway', a.online_gateway,
    'test_mode', case a.online_gateway when 'moneybag' then not a.moneybag_live else not a.sslcommerz_live end,
    'charge_percent', case when a.gateway_charge_payer = 'student' then a.gateway_charge_percent else 0 end,
    'installments', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.installment_id, 'label', d.label, 'due_on', d.due_on, 'due', d.due)
                       order by d.due_on)
      from public._due_installments(s.id) d
    ), '[]'::jsonb)
  )
  from public.students s
  cross join public.app_settings a
  where s.id = public._pay_link_student(p_token)
$$;

-- As before, and the attempt remembers the gateway chosen now. Moneybag takes 10 to 5,00,000 taka
-- in one payment (the total, with any charge).
create or replace function public.online_payment_start(p_token text, p_amount numeric, p_installment_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.students;
  v_student uuid := public._pay_link_student(p_token);
  v_payable numeric;
  v_inst_due numeric;
  v_gateway text := (select a.online_gateway from public.app_settings a);
  v_charge numeric;
  o public.online_payments;
begin
  if v_student is null then
    raise exception 'link_not_found' using errcode = 'P0002';
  end if;
  perform public._check_amount(p_amount);
  s := public._lock_student(v_student);

  if (select count(*) from public.online_payments
      where student_id = s.id and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too_many_attempts' using errcode = 'P0001';
  end if;

  v_payable := public._payable(s.id);
  if p_amount > v_payable then
    raise exception 'amount_exceeds_due' using errcode = 'P0001', detail = format('due=%s', v_payable);
  end if;
  if p_installment_id is not null then
    select d.due into v_inst_due from public._due_installments(s.id) d where d.installment_id = p_installment_id;
    if v_inst_due is null then
      raise exception 'installment_not_due' using errcode = 'P0001';
    end if;
  end if;
  if not (select a.partial_payment_enabled from public.app_settings a)
     and p_amount <> v_payable and p_amount is distinct from v_inst_due then
    raise exception 'partial_not_allowed' using errcode = 'P0001';
  end if;

  v_charge := public._gateway_charge(p_amount);
  if v_gateway = 'moneybag' and p_amount + v_charge < 10 then
    raise exception 'amount_too_small' using errcode = 'P0001';
  end if;
  if v_gateway = 'moneybag' and p_amount + v_charge > 500000 then
    raise exception 'amount_too_large' using errcode = 'P0001';
  end if;

  insert into public.online_payments (student_id, amount, installment_id, charge, gateway)
  values (s.id, p_amount, p_installment_id, v_charge, v_gateway)
  returning * into o;

  return jsonb_build_object(
    'tran_id', o.tran_id,
    'gateway', o.gateway,
    'amount', o.amount,
    'charge', o.charge,
    'total', o.amount + o.charge,
    'student_code', s.student_code,
    'full_name', s.full_name,
    'phone', s.phone,
    -- Moneybag needs a phone for every payment: the office's when the student has none.
    'contact_phone', coalesce(s.phone, (select a.institution_phone from public.app_settings a))
  );
end
$$;

-- Edge functions only: the checkout session Moneybag opened for an attempt.
create function public.online_payment_opened(p_tran_id text, p_session_id text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.online_payments
  set gateway_session_id = left(nullif(btrim(p_session_id), ''), 100)
  where tran_id = p_tran_id and gateway = 'moneybag' and status = 'started'
$$;

-- Edge functions only: Moneybag's transaction for an attempt, as its verify API answered (so
-- staff can ask again later). A transaction belongs to one attempt only.
create function public.online_payment_seen(p_tran_id text, p_txn_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(btrim(p_txn_id), '') is null then
    return;
  end if;
  update public.online_payments
  set gateway_txn_id = left(btrim(p_txn_id), 100)
  where tran_id = p_tran_id and gateway = 'moneybag' and status <> 'paid'
    and gateway_txn_id is distinct from left(btrim(p_txn_id), 100)
    and not exists (select 1 from public.online_payments x
                    where x.gateway = 'moneybag' and x.gateway_txn_id = left(btrim(p_txn_id), 100));
end
$$;

-- Edge functions only: what to ask Moneybag about an attempt.
create function public.online_payment_gateway_ids(p_tran_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('gateway', o.gateway, 'status', o.status,
                            'session_id', o.gateway_session_id, 'txn_id', o.gateway_txn_id)
  from public.online_payments o
  where o.tran_id = p_tran_id
$$;

-- Staff who take payments may ask Moneybag again about a Moneybag attempt that is not paid (the
-- student closed the window before coming back, or the gateway did not answer in time). The edge
-- function asks this with the staff member's own token.
create function public.online_payment_recheck_allowed(p_tran_id text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  return exists (select 1 from public.online_payments o
                 where o.tran_id = p_tran_id and o.gateway = 'moneybag' and o.status <> 'paid');
end
$$;

-- As before; the receipt's note and the payment's record name the gateway it came through.
create or replace function public.online_payment_finish(
  p_tran_id text,
  p_status public.online_payment_status,
  p_amount numeric default null,
  p_currency text default null,
  p_val_id text default null,
  p_card_type text default null,
  p_bank_tran_id text default null,
  p_risk_level smallint default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  o public.online_payments;
  rc public.receipts;
  v_left numeric;
  v_take numeric;
  v_inst uuid;
  v_head uuid;
  v_name text;
  r record;
begin
  select * into o from public.online_payments where tran_id = p_tran_id for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;
  v_name := case o.gateway when 'moneybag' then 'Moneybag' else 'SSLCommerz' end;
  if o.status = 'paid' then
    select * into rc from public.receipts where id = o.receipt_id;
    return jsonb_build_object('status', 'paid', 'receipt_id', rc.id, 'receipt_no', rc.receipt_no, 'replayed', true);
  end if;

  if p_status is null or p_status = 'started' then
    raise exception 'invalid_status' using errcode = '22023';
  end if;

  if p_status <> 'paid' then
    if o.status = 'started' then
      update public.online_payments
      set status = p_status, finished_at = now(), note = nullif(btrim(left(p_note, 300)), '')
      where id = o.id;
    end if;
    return jsonb_build_object('status', coalesce(nullif(o.status, 'started'), p_status), 'replayed', o.status <> 'started');
  end if;

  if p_amount is distinct from o.amount + o.charge or p_currency is distinct from 'BDT' then
    raise exception 'amount_mismatch' using errcode = 'P0001',
      detail = format('expected=%s BDT got=%s %s', o.amount + o.charge, p_amount, p_currency);
  end if;
  if nullif(btrim(p_val_id), '') is null then
    raise exception 'val_id_required' using errcode = '22023';
  end if;

  -- The same lock as the counter's, so the two never share out the same due. Archived or not:
  -- the money is taken.
  perform 1 from public.students where id = o.student_id for update;

  insert into public.receipts
    (receipt_no, kind, student_id, amount, method, reference, note, received_by, gateway_tran_id)
  values
    (public.next_receipt_no(), 'payment', o.student_id, o.amount, 'online',
     nullif(btrim(left(p_bank_tran_id, 100)), ''),
     case when o.charge > 0 then format('অনলাইন (%s) · গেটওয়ে চার্জ ৳%s ছাত্র আলাদা দিয়েছে', v_name, o.charge)
          else format('অনলাইন (%s)', v_name) end,
     null, o.tran_id)
  returning * into rc;

  v_left := o.amount;
  for r in
    select d.* from public._due_lines(o.student_id) d
    order by (d.installment_id = o.installment_id) desc nulls last, d.due_on, d.inst_seq, d.head_sort, d.fee_head_id
  loop
    exit when v_left <= 0;
    v_take := least(v_left, r.due, greatest(public._payable(o.student_id), 0));
    exit when v_take <= 0;
    perform public._post(o.student_id, 'payment', v_take, r.installment_id, r.fee_head_id, rc.id, null, null);
    v_left := v_left - v_take;
  end loop;

  if v_left > 0 then
    -- An advance: on the latest installment, under its last-used head.
    select i.id into v_inst from public.student_installments i
    where i.student_id = o.student_id order by i.seq desc limit 1;
    if v_inst is null then
      insert into public.student_installments (student_id, seq, label, due_on)
      values (o.student_id, 1, 'অগ্রিম', public.today_dhaka())
      returning id into v_inst;
    end if;
    select coalesce(
      (select e.fee_head_id from public.ledger_entries e where e.installment_id = v_inst order by e.seq desc limit 1),
      (select h.id from public.fee_heads h where h.code = 'OPENING')
    ) into v_head;
    perform public._post(o.student_id, 'payment', v_left, v_inst, v_head, rc.id, 'অগ্রিম', null);
  end if;

  update public.online_payments
  set status = 'paid', finished_at = now(), receipt_id = rc.id,
      val_id = left(btrim(p_val_id), 100), card_type = left(p_card_type, 100),
      bank_tran_id = left(p_bank_tran_id, 100), risk_level = p_risk_level,
      gateway_txn_id = case when o.gateway = 'moneybag' then left(btrim(p_val_id), 100) else o.gateway_txn_id end,
      note = case when o.status <> 'started' then format('আগে ব্যর্থ দেখানো হয়েছিল, পরে %s জমা নিশ্চিত করেছে।', v_name)
                  else nullif(btrim(left(p_note, 300)), '') end
  where id = o.id;

  return jsonb_build_object('status', 'paid', 'receipt_id', rc.id, 'receipt_no', rc.receipt_no, 'replayed', false);
end
$$;

grant execute on function public.save_payment_gateway(text, boolean, text, boolean, boolean, text, text, text, text) to authenticated;
revoke execute on function public.save_payment_gateway(text, boolean, text, boolean, boolean, text, text, text, text) from public, anon;
grant execute on function public.online_payment_recheck_allowed(text) to authenticated;
revoke execute on function public.online_payment_recheck_allowed(text) from public, anon;
revoke execute on function public.online_payment_opened(text, text) from public, anon, authenticated;
revoke execute on function public.online_payment_seen(text, text) from public, anon, authenticated;
revoke execute on function public.online_payment_gateway_ids(text) from public, anon, authenticated;
grant execute on function public.online_payment_opened(text, text) to service_role;
grant execute on function public.online_payment_seen(text, text) to service_role;
grant execute on function public.online_payment_gateway_ids(text) to service_role;
