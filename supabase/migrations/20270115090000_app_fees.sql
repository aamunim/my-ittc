-- The student app's API, part two: fees and payments.
--
-- app-api asks these as the signed-in student (their own token). Each one first checks that the
-- student is one of theirs (my_student_ids: their own phone, or a guardian's); anyone else gets
-- not_found, as if the student did not exist.
--
-- Paying from the app goes the same way as the pay link: app-api gets the student's pay link
-- token (app_pay_token), then opens the attempt as the service role with online_payment_start,
-- now marked source 'app'. The gateway brings the student back to the pay page, which offers a
-- button back into the app.

-- not_found unless the signed-in person may see this student.
create function public._app_student(p_student_id uuid)
returns public.students
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.students;
begin
  select * into s from public.students
  where id = p_student_id and id in (select public.my_student_ids());
  if s.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return s;
end
$$;

revoke execute on function public._app_student(uuid) from public, anon, authenticated;

-- What a student owes and has paid, each installment, and whether they can pay online now.
create function public.app_fees(p_student_id uuid)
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
      'test_mode', case a.online_gateway when 'moneybag' then not a.moneybag_live else not a.sslcommerz_live end
    )
  );
end
$$;

-- A student's receipts, newest first, with what each paid for.
create function public.app_receipts(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.students := public._app_student(p_student_id);
  v_site text := (select a.public_site_url from public.app_settings a);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'receipt_no', r.receipt_no,
        'kind', r.kind,
        'amount', r.amount,
        'method', r.method,
        'received_at', r.received_at,
        'cancelled', r.cancelled_at is not null,
        -- The public check page the receipt's QR opens.
        'verify_url', case when v_site is not null then v_site || '/verify/' || r.verify_token end,
        'lines', coalesce((
          select jsonb_agg(jsonb_build_object('label', l.label, 'fee_head', l.fee_head, 'amount', l.amount)
                           order by l.due_on, l.fee_head)
          from (
            select i.label, i.due_on, h.name_bn as fee_head, sum(e.amount) as amount
            from public.ledger_entries e
            join public.student_installments i on i.id = e.installment_id
            join public.fee_heads h on h.id = e.fee_head_id
            where e.receipt_id = r.id and not e.is_reversal
            group by i.label, i.due_on, h.name_bn
          ) l
        ), '[]'::jsonb)
      ) order by r.received_at desc, r.receipt_no desc)
    from public.receipts r
    where r.student_id = s.id
  ), '[]'::jsonb);
end
$$;

-- A student's online payment attempts in the last 90 days, newest first (at most 50).
create function public.app_payments(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.students := public._app_student(p_student_id);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'tran_id', p.tran_id,
        'amount', p.amount,
        'charge', p.charge,
        'status', p.status,
        'source', p.source,
        'created_at', p.created_at,
        'finished_at', p.finished_at,
        'receipt_id', p.receipt_id,
        'receipt_no', r.receipt_no
      ) order by p.created_at desc)
    from (
      select * from public.online_payments o
      where o.student_id = s.id and o.created_at > now() - interval '90 days'
      order by o.created_at desc
      limit 50
    ) p
    left join public.receipts r on r.id = p.receipt_id
  ), '[]'::jsonb);
end
$$;

-- One payment, by its transaction id: what the app asks when the student comes back.
create function public.app_payment(p_tran_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'tran_id', p.tran_id,
    'student_id', p.student_id,
    'amount', p.amount,
    'charge', p.charge,
    'status', p.status,
    'created_at', p.created_at,
    'finished_at', p.finished_at,
    'receipt_id', p.receipt_id,
    'receipt_no', r.receipt_no
  )
  from public.online_payments p
  left join public.receipts r on r.id = p.receipt_id
  where p.tran_id = p_tran_id and p.student_id in (select public.my_student_ids())
$$;

-- The student's pay link token, made if they have none (an old one is kept). Only app-api uses
-- it, to open the attempt and to know where the gateway brings the student back.
create function public.app_pay_token(p_student_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.students := public._app_student(p_student_id);
  v_token text;
begin
  if s.status = 'archived' then
    raise exception 'student_archived' using errcode = 'P0001';
  end if;
  insert into public.pay_links (student_id, created_by) values (s.id, null)
  on conflict (student_id) do nothing;
  select l.token into v_token from public.pay_links l where l.student_id = s.id;
  return v_token;
end
$$;

-- online_payment_start now says where the attempt came from: the pay link, or the app.
drop function public.online_payment_start(text, numeric, uuid);

create function public.online_payment_start(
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

  insert into public.online_payments (student_id, amount, installment_id, charge, gateway, source)
  values (s.id, p_amount, p_installment_id, v_charge, v_gateway, p_source)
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

-- The pay page also learns whether the attempt came from the app, to offer the way back.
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
    'verify_token', r.verify_token,
    'source', o.source
  )
  from public.online_payments o
  left join public.receipts r on r.id = o.receipt_id
  where o.tran_id = p_tran_id
    and o.student_id = public._pay_link_student(p_token)
$$;

revoke execute on function public.online_payment_start(text, numeric, uuid, text) from public, anon, authenticated;
grant execute on function public.online_payment_start(text, numeric, uuid, text) to service_role;

revoke execute on function public.app_fees(uuid) from public, anon;
revoke execute on function public.app_receipts(uuid) from public, anon;
revoke execute on function public.app_payments(uuid) from public, anon;
revoke execute on function public.app_payment(text) from public, anon;
revoke execute on function public.app_pay_token(uuid) from public, anon;
grant execute on function public.app_fees(uuid) to authenticated;
grant execute on function public.app_receipts(uuid) to authenticated;
grant execute on function public.app_payments(uuid) to authenticated;
grant execute on function public.app_payment(text) to authenticated;
grant execute on function public.app_pay_token(uuid) to authenticated;
