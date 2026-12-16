-- Gateway charge paid by the student.
--
-- SSLCommerz keeps a share of every online payment (its rate per the institute's contract).
-- By default the institute bears it. With gateway_charge_payer = 'student' the student pays a
-- little more, so that after SSLCommerz's share the institute still gets the whole amount:
-- charge = amount x p / (100 - p), rounded up to whole taka. The receipt and the ledger record
-- only the amount (that is what the institute receives); online_payments.charge keeps the extra
-- and the receipt's note mentions it.

alter table public.app_settings
  add column gateway_charge_percent numeric(4, 2) not null default 0
    check (gateway_charge_percent >= 0 and gateway_charge_percent <= 5);
alter table public.app_settings
  add constraint app_settings_gateway_charge check (gateway_charge_payer = 'institute' or gateway_charge_percent > 0);
grant update (gateway_charge_percent) on public.app_settings to authenticated;

alter table public.online_payments
  add column charge numeric(12, 2) not null default 0 check (charge >= 0);

-- The extra a student pays on top of p_amount (0 while the institute bears the charge).
create function public._gateway_charge(p_amount numeric)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case when a.gateway_charge_payer = 'student' and a.gateway_charge_percent > 0
              then ceil(p_amount * a.gateway_charge_percent / (100 - a.gateway_charge_percent))
              else 0 end
  from public.app_settings a
$$;
revoke execute on function public._gateway_charge(numeric) from public, anon, authenticated;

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
    'partial_allowed', (select a.partial_payment_enabled from public.app_settings a),
    'enabled', (select a.online_payment_enabled from public.app_settings a),
    'charge_percent', (select case when a.gateway_charge_payer = 'student' then a.gateway_charge_percent else 0 end
                       from public.app_settings a),
    'installments', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.installment_id, 'label', d.label, 'due_on', d.due_on, 'due', d.due)
                       order by d.due_on)
      from public._due_installments(s.id) d
    ), '[]'::jsonb)
  )
  from public.students s
  where s.id = public._pay_link_student(p_token)
$$;


create or replace function public.pay_link_result(p_token text, p_tran_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', o.status,
    'amount', o.amount,
    'charge', o.charge,
    'receipt_no', r.receipt_no,
    'verify_token', r.verify_token
  )
  from public.online_payments o
  left join public.receipts r on r.id = o.receipt_id
  where o.tran_id = p_tran_id
    and o.student_id = public._pay_link_student(p_token)
$$;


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

  insert into public.online_payments (student_id, amount, installment_id, charge)
  values (s.id, p_amount, p_installment_id, public._gateway_charge(p_amount))
  returning * into o;

  return jsonb_build_object(
    'tran_id', o.tran_id,
    'amount', o.amount,
    'charge', o.charge,
    'total', o.amount + o.charge,
    'student_code', s.student_code,
    'full_name', s.full_name,
    'phone', s.phone
  );
end
$$;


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
  r record;
begin
  select * into o from public.online_payments where tran_id = p_tran_id for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;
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
     case when o.charge > 0 then format('অনলাইন (SSLCommerz) · গেটওয়ে চার্জ ৳%s ছাত্র আলাদা দিয়েছে', o.charge)
          else 'অনলাইন (SSLCommerz)' end,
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
      note = case when o.status <> 'started' then 'আগে ব্যর্থ দেখানো হয়েছিল, পরে SSLCommerz জমা নিশ্চিত করেছে।'
                  else nullif(btrim(left(p_note, 300)), '') end
  where id = o.id;

  return jsonb_build_object('status', 'paid', 'receipt_id', rc.id, 'receipt_no', rc.receipt_no, 'replayed', false);
end
$$;
