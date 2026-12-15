-- MY ITTC: online payments through SSLCommerz.
--
-- A student pays from a link that staff send them (later the app uses the same functions):
--   1. pay_link_info(token)         anyone with the link: who, what is owed       (anon)
--   2. online_payment_start(...)    the pay-start edge function opens an attempt   (service_role)
--   3. SSLCommerz takes the money, the edge function checks it with SSLCommerz's
--      validation API, then online_payment_finish(...) issues the receipt          (service_role)
--   4. pay_link_result(token, tran) the page the student comes back to             (anon)
-- The store ID and password live only in the edge functions' secrets. Only the service role
-- (the edge functions) can start or finish a payment; the apps cannot.

-- ---------------------------------------------------------------------------
-- Pay links: one per student. A new link replaces the old one.
-- ---------------------------------------------------------------------------
create table public.pay_links (
  student_id uuid primary key references public.students (id),
  token text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

-- ---------------------------------------------------------------------------
-- Every attempt to pay online, paid or not.
-- ---------------------------------------------------------------------------
create type public.online_payment_status as enum ('started', 'paid', 'failed', 'cancelled');

create table public.online_payments (
  id uuid primary key default gen_random_uuid(),
  -- Sent to SSLCommerz as tran_id; also kept on the receipt (receipts.gateway_tran_id).
  tran_id text not null unique default 'ITTC' || upper(encode(extensions.gen_random_bytes(10), 'hex')),
  student_id uuid not null references public.students (id),
  amount numeric(12, 2) not null check (amount > 0),
  installment_id uuid, -- paid first, if the student chose one
  source text not null default 'link' check (source in ('link', 'app')),
  status public.online_payment_status not null default 'started',
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  receipt_id uuid,
  -- From SSLCommerz's validation answer.
  val_id text,
  card_type text, -- e.g. BKASH-BKash, VISA-Dutch Bangla
  bank_tran_id text,
  risk_level smallint,
  note text, -- why it failed, or anything staff should know
  foreign key (installment_id, student_id) references public.student_installments (id, student_id),
  foreign key (receipt_id, student_id) references public.receipts (id, student_id),
  check ((status = 'paid') = (receipt_id is not null)),
  check ((status = 'started') = (finished_at is null))
);

create index online_payments_student_idx on public.online_payments (student_id, created_at desc);

alter table public.pay_links enable row level security;
alter table public.online_payments enable row level security;

grant select on public.pay_links to authenticated;
create policy pay_links_read on public.pay_links for select to authenticated
  using ((select public.is_staff()));

grant select on public.online_payments to authenticated;
create policy online_payments_read on public.online_payments for select to authenticated
  using ((select public.is_staff()) or student_id in (select public.my_student_ids()));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- First word in full, the rest as initials: 'Abdur Rahman Khan' -> 'Abdur R. K.'
create function public._mask_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select string_agg(case when w.n = 1 then w.word else left(w.word, 1) || '.' end, ' ' order by w.n)
  from unnest(regexp_split_to_array(btrim(p_name), '\s+')) with ordinality as w(word, n)
$$;

create function public._pay_link_student(p_token text)
returns uuid
language sql
stable
set search_path = ''
as $$
  select l.student_id
  from public.pay_links l
  join public.students s on s.id = l.student_id
  where p_token ~ '^[0-9a-f]{32}$' and l.token = p_token and s.status <> 'archived'
$$;

-- What is owed on each installment that still has something due, oldest first.
create function public._due_installments(p_student_id uuid)
returns table (installment_id uuid, label text, due_on date, due numeric)
language sql
stable
set search_path = ''
as $$
  select d.installment_id, i.label, i.due_on, least(sum(d.due), public._payable(p_student_id))
  from public._due_lines(p_student_id) d
  join public.student_installments i on i.id = d.installment_id
  group by d.installment_id, i.label, i.due_on, i.seq
  order by i.due_on, i.seq
$$;

-- ---------------------------------------------------------------------------
-- Staff: the link to send a student
-- ---------------------------------------------------------------------------
create function public.staff_pay_link(p_student_id uuid, p_renew boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  if not exists (select 1 from public.students where id = p_student_id) then
    raise exception 'student_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.students where id = p_student_id and status = 'archived') then
    raise exception 'student_archived' using errcode = 'P0001';
  end if;
  insert into public.pay_links as l (student_id) values (p_student_id)
  on conflict (student_id) do update
    set token = case when p_renew then encode(extensions.gen_random_bytes(16), 'hex') else l.token end,
        created_at = case when p_renew then now() else l.created_at end,
        created_by = case when p_renew then auth.uid() else l.created_by end
  returning token into v_token;
  return v_token;
end
$$;

-- ---------------------------------------------------------------------------
-- Public: the pay page
-- ---------------------------------------------------------------------------

-- Null for an unknown or replaced link. Shows only a masked name.
create function public.pay_link_info(p_token text)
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
    'installments', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.installment_id, 'label', d.label, 'due_on', d.due_on, 'due', d.due)
                       order by d.due_on)
      from public._due_installments(s.id) d
    ), '[]'::jsonb)
  )
  from public.students s
  where s.id = public._pay_link_student(p_token)
$$;

-- How an attempt made from this link ended. Null if the attempt is not this link's student's.
create function public.pay_link_result(p_token text, p_tran_id text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'status', o.status,
    'amount', o.amount,
    'receipt_no', r.receipt_no,
    'verify_token', r.verify_token
  )
  from public.online_payments o
  left join public.receipts r on r.id = o.receipt_id
  where o.tran_id = p_tran_id
    and o.student_id = public._pay_link_student(p_token)
$$;

-- ---------------------------------------------------------------------------
-- Edge functions only (service role)
-- ---------------------------------------------------------------------------

-- Open an attempt. Returns the tran_id and amount to send to SSLCommerz and the student's
-- details SSLCommerz asks for. Without part payments, a student pays everything owed or one
-- whole installment.
create function public.online_payment_start(p_token text, p_amount numeric, p_installment_id uuid default null)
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

  insert into public.online_payments (student_id, amount, installment_id)
  values (s.id, p_amount, p_installment_id)
  returning * into o;

  return jsonb_build_object(
    'tran_id', o.tran_id,
    'amount', o.amount,
    'student_code', s.student_code,
    'full_name', s.full_name,
    'phone', s.phone
  );
end
$$;

-- Record how an attempt ended, after the edge function has checked it with SSLCommerz.
-- 'paid' issues the receipt (once: a second call returns the same receipt). The money is
-- already taken, so the receipt is issued even if the dues changed meanwhile: what is not owed
-- any more stays on the student's account as an advance (a credit on their latest installment).
-- A paid attempt is never turned back into a failed one.
create function public.online_payment_finish(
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

  if p_amount is distinct from o.amount or p_currency is distinct from 'BDT' then
    raise exception 'amount_mismatch' using errcode = 'P0001',
      detail = format('expected=%s BDT got=%s %s', o.amount, p_amount, p_currency);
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
     nullif(btrim(left(p_bank_tran_id, 100)), ''), 'অনলাইন (SSLCommerz)', null, o.tran_id)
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

grant execute on function public.staff_pay_link(uuid, boolean) to authenticated;
grant execute on function public.pay_link_info(text) to anon, authenticated;
grant execute on function public.pay_link_result(text, text) to anon, authenticated;
grant execute on function public.online_payment_start(text, numeric, uuid) to service_role;
grant execute on function public.online_payment_finish(text, public.online_payment_status, numeric, text, text, text, text, smallint, text)
  to service_role;
