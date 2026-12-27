-- EPS (Easy Payment System), a third online payment gateway beside SSLCommerz and Moneybag.
--
-- A super admin picks which gateway takes new payments, as before. EPS's merchant and store ID,
-- user name, password and hash key are kept in Supabase Vault: written through
-- save_eps_settings(), never read back, and given only to the edge functions through
-- gateway_config().
--
-- EPS knows a payment by a number of digits only, so each EPS attempt gets one (kept in
-- gateway_session_id). A payment counts only once EPS's status API, asked by the edge function,
-- says Success for that number and the amount matches here.
--
-- EPS tells us nothing by itself when the student closes the page after paying. So an attempt
-- that is still open is asked about again when the student next opens the pay link or the app
-- (online_payment_checks_due), and staff can ask as for the other gateways.

alter table public.app_settings
  drop constraint app_settings_online_gateway_check,
  add constraint app_settings_online_gateway_check check (online_gateway in ('sslcommerz', 'moneybag', 'eps')),
  add column eps_live boolean not null default false;

alter table public.online_payments
  drop constraint online_payments_gateway_check,
  add constraint online_payments_gateway_check check (gateway in ('sslcommerz', 'moneybag', 'eps')),
  -- When the gateway was last asked about it because the student came back.
  add column checked_at timestamptz;
create unique index online_payments_eps_ref on public.online_payments (gateway_session_id) where gateway = 'eps';

create or replace function public._gateway_ready(p_gateway text)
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
    when 'eps' then public._vault_get('eps_merchant_id') is not null
                and public._vault_get('eps_store_id') is not null
                and public._vault_get('eps_username') is not null
                and public._vault_get('eps_password') is not null
                and public._vault_get('eps_hash_key') is not null
    else false
  end
$$;

-- Super admin: EPS's own settings. Blank ones keep what is saved. Choosing EPS and switching
-- payments on is save_payment_gateway(), as for the others.
create function public.save_eps_settings(
  p_live boolean,
  p_merchant_id text default null,
  p_store_id text default null,
  p_username text default null,
  p_password text default null,
  p_hash_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_merchant text := nullif(btrim(p_merchant_id), '');
  v_store text := nullif(btrim(p_store_id), '');
  v_user text;
  v_pass text;
  v_hash text;
begin
  perform public.require_staff_role('super_admin');
  if p_live is null then
    raise exception 'invalid_settings' using errcode = '22023';
  end if;
  if v_merchant is not null and v_merchant !~ '^[A-Za-z0-9_.-]{3,64}$' then
    raise exception 'invalid_eps_merchant_id' using errcode = '22023';
  end if;
  if v_store is not null and v_store !~ '^[A-Za-z0-9_.-]{3,64}$' then
    raise exception 'invalid_eps_store_id' using errcode = '22023';
  end if;
  v_user := public._check_secret(p_username, 'invalid_eps_username');
  v_pass := public._check_secret(p_password, 'invalid_eps_password');
  v_hash := public._check_secret(p_hash_key, 'invalid_eps_hash_key');

  if v_merchant is not null then perform public._vault_put('eps_merchant_id', v_merchant); end if;
  if v_store is not null then perform public._vault_put('eps_store_id', v_store); end if;
  if v_user is not null then perform public._vault_put('eps_username', v_user); end if;
  if v_pass is not null then perform public._vault_put('eps_password', v_pass); end if;
  if v_hash is not null then perform public._vault_put('eps_hash_key', v_hash); end if;
  update public.app_settings
  set eps_live = p_live, gateway_updated_at = now(), gateway_updated_by = auth.uid()
  where id;
end
$$;

-- As before, and EPS can be chosen.
create or replace function public.save_payment_gateway(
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
  if p_gateway is null or p_gateway not in ('sslcommerz', 'moneybag', 'eps')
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

-- As before, with what is saved for EPS: IDs and the user name only by their last characters.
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
  v_merchant text := public._vault_get('eps_merchant_id');
  v_store text := public._vault_get('eps_store_id');
  v_user text := public._vault_get('eps_username');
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
    'eps_live', a.eps_live,
    'eps_merchant_hint', case when v_merchant is null then null else '…' || right(v_merchant, 3) end,
    'eps_store_hint', case when v_store is null then null else '…' || right(v_store, 3) end,
    'eps_username_hint', case when v_user is null then null else '…' || right(v_user, 3) end,
    'has_eps_password', public._vault_get('eps_password') is not null,
    'has_eps_hash_key', public._vault_get('eps_hash_key') is not null,
    'updated_at', a.gateway_updated_at,
    'updated_by', (select st.full_name from public.staff st where st.user_id = a.gateway_updated_by)
  );
end
$$;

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
    'eps_merchant_id', public._vault_get('eps_merchant_id'),
    'eps_store_id', public._vault_get('eps_store_id'),
    'eps_username', public._vault_get('eps_username'),
    'eps_password', public._vault_get('eps_password'),
    'eps_hash_key', public._vault_get('eps_hash_key'),
    'eps_live', a.eps_live,
    'site_url', a.public_site_url,
    'enabled', a.online_payment_enabled
  )
  from public.app_settings a
  where a.public_site_url is not null
$$;

-- The panel's "test the connection": the edge function asks this with the staff member's token.
create function public.gateway_test_allowed()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  return true;
end
$$;

-- An EPS attempt the student left open, which EPS may have been paid for: not older than three
-- days, and not asked about in the last minute.
create function public._eps_check_due(o public.online_payments)
returns boolean
language sql
stable
set search_path = ''
as $$
  select o.gateway = 'eps' and o.status = 'started' and o.mismatch_at is null
     and o.created_at > now() - interval '3 days'
     and (o.checked_at is null or o.checked_at < now() - interval '1 minute')
$$;
revoke execute on function public._eps_check_due(public.online_payments) from public, anon, authenticated;

-- Edge functions only: the attempts of a student (or a pay link) to ask EPS about now, at most
-- three. They are marked as asked, so opening the page again and again does not ask each time.
create function public.online_payment_checks_due(p_student_id uuid default null, p_token text default null)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_student uuid := coalesce(p_student_id, public._pay_link_student(p_token));
  v text[];
begin
  with due as (
    select o.id from public.online_payments o
    where o.student_id = v_student and public._eps_check_due(o)
    order by o.created_at desc
    limit 3
    for update skip locked
  ), marked as (
    update public.online_payments o set checked_at = now()
    from due where o.id = due.id
    returning o.tran_id
  )
  select array_agg(tran_id) into v from marked;
  return coalesce(v, '{}');
end
$$;

-- As before, for EPS too, and whether an open attempt should be asked about first.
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
    'test_mode', case a.online_gateway when 'moneybag' then not a.moneybag_live when 'eps' then not a.eps_live else not a.sslcommerz_live end,
    'charge_percent', case when a.gateway_charge_payer = 'student' then a.gateway_charge_percent else 0 end,
    'unconfirmed', exists (select 1 from public.online_payments o where o.student_id = s.id and public._eps_check_due(o)),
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

create or replace function public._app_fees_base(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.students := public._app_student(p_student_id);
  a public.app_settings := (select x from public.app_settings x);
begin
  return jsonb_build_object(
    'student', jsonb_build_object(
      'id', s.id,
      'student_code', s.student_code,
      'full_name', s.full_name,
      'course', (select c.name from public.courses c where c.id = s.course_id),
      'batch', (select b.name from public.batches b where b.id = s.batch_id),
      'status', s.status
    ),
    'totals', (
      select jsonb_build_object(
        'charged', b.charged,
        'discounted', b.discounted,
        'paid', b.paid - b.refunded,
        'balance', b.balance,
        'payable', public._payable(s.id)
      )
      from public.student_balances b where b.student_id = s.id
    ),
    -- Every installment but cancelled ones, in order.
    'installments', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', i.installment_id,
          'label', i.label,
          'due_on', i.due_on,
          'charged', i.charged,
          'discounted', i.discounted,
          'paid', i.paid - i.refunded,
          'balance', i.balance,
          'status', i.status
        ) order by i.due_on, i.seq)
      from public.installment_balances i
      where i.student_id = s.id and i.status <> 'cancelled'
    ), '[]'::jsonb),
    -- What can be paid now, per installment: the choices on the pay screen.
    'due_now', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.installment_id, 'label', d.label, 'due_on', d.due_on, 'due', d.due)
                       order by d.due_on)
      from public._due_installments(s.id) d
    ), '[]'::jsonb),
    'online', jsonb_build_object(
      'enabled', a.online_payment_enabled and a.public_site_url is not null and s.status <> 'archived',
      'partial_allowed', a.partial_payment_enabled,
      'charge_percent', case when a.gateway_charge_payer = 'student' then a.gateway_charge_percent else 0 end,
      'gateway', a.online_gateway,
      'test_mode', case a.online_gateway when 'moneybag' then not a.moneybag_live when 'eps' then not a.eps_live else not a.sslcommerz_live end
    )
  );
end
$$;

-- As before; an EPS attempt also gets its number: the Dhaka time and six random digits.
create or replace function public.online_payment_start(
  p_token text,
  p_amount numeric,
  p_installment_id uuid default null,
  p_source text default 'link'
)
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
  if p_source is null or p_source not in ('link', 'app') then
    raise exception 'invalid_source' using errcode = '22023';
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

  insert into public.online_payments (student_id, amount, installment_id, charge, gateway, source, gateway_session_id)
  values (s.id, p_amount, p_installment_id, v_charge, v_gateway, p_source,
          case when v_gateway = 'eps' then to_char(now() at time zone 'Asia/Dhaka', 'YYYYMMDDHH24MISS')
                                           || lpad(floor(random() * 1000000)::int::text, 6, '0') end)
  returning * into o;

  return jsonb_build_object(
    'tran_id', o.tran_id,
    'gateway', o.gateway,
    'gateway_ref', o.gateway_session_id,
    'amount', o.amount,
    'charge', o.charge,
    'total', o.amount + o.charge,
    'student_code', s.student_code,
    'full_name', s.full_name,
    'phone', s.phone,
    -- Moneybag and EPS need a phone for every payment: the office's when the student has none.
    'contact_phone', coalesce(s.phone, (select a.institution_phone from public.app_settings a))
  );
end
$$;

-- As before, for EPS's transactions too.
create or replace function public.online_payment_seen(p_tran_id text, p_txn_id text)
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
  where tran_id = p_tran_id and gateway in ('moneybag', 'eps') and status <> 'paid'
    and gateway_txn_id is distinct from left(btrim(p_txn_id), 100)
    and not exists (select 1 from public.online_payments x
                    where x.gateway = online_payments.gateway and x.gateway_txn_id = left(btrim(p_txn_id), 100));
end
$$;

-- As before; the receipt can name EPS.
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
  v_name := case o.gateway when 'moneybag' then 'Moneybag' when 'eps' then 'EPS' else 'SSLCommerz' end;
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

revoke execute on function public.save_eps_settings(boolean, text, text, text, text, text) from public, anon;
revoke execute on function public.gateway_test_allowed() from public, anon;
revoke execute on function public.online_payment_checks_due(uuid, text) from public, anon, authenticated;
grant execute on function public.save_eps_settings(boolean, text, text, text, text, text) to authenticated;
grant execute on function public.gateway_test_allowed() to authenticated;
grant execute on function public.online_payment_checks_due(uuid, text) to service_role;
