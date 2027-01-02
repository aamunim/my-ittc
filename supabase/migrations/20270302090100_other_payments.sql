-- MY ITTC: money outside the fee plan, and "another amount" one student at a time.
--
-- 1. Other payments. A receipt now says what it is for (receipts.purpose):
--      fee      course fees, on the ledger as before
--      service  a certificate copy, a testimonial ...: lines in receipt_items
--      old_due  what a former student still owed from before MY ITTC: receipt_items too
--    All three take their number from the same series and count in the same day's cash, but the last
--    two never touch the ledger, so nobody's instalments, dues or paid total move.
-- 2. Former students. People who left before MY ITTC are rows in students too (a receipt needs one),
--    marked former and always archived, which keeps them out of every list, count, reminder and sign-in.
-- 3. Paying online, a student chooses an instalment or all dues. "Another amount" shows only to a
--    student the office has allowed it, for one payment or until it is turned off.
--    app_settings.partial_payment_enabled, which allowed it to everybody, is no longer read.

-- ---------------------------------------------------------------------------
-- Former students
-- ---------------------------------------------------------------------------
alter table public.students add column former boolean not null default false;
alter table public.students add constraint students_former_archived check (not former or status = 'archived');
create index students_former_idx on public.students (phone) where former;

create table public.former_students (
  student_id uuid primary key references public.students (id) on delete cascade,
  roll text check (char_length(roll) <= 40),
  course text check (char_length(course) <= 80),
  session text check (char_length(session) <= 40),
  -- What they still owed from before, and where that was read (a ledger page, an old receipt).
  due_total numeric(12, 2) check (due_total >= 0),
  due_source text check (char_length(due_source) <= 200),
  due_by uuid,
  due_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((due_total is null) = (due_source is null))
);
create sequence public.former_student_no;
revoke all on sequence public.former_student_no from public, anon, authenticated;

create function public.students_former_fixed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.former is distinct from old.former then
    raise exception 'former_fixed' using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger students_former_fixed
  before update of former on public.students
  for each row execute function public.students_former_fixed();

-- The ledger is for course fees: a former student never gets an instalment.
create function public.student_installments_not_former()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.students s where s.id = new.student_id and s.former) then
    raise exception 'former_student' using errcode = 'P0001';
  end if;
  return new;
end
$$;
create trigger student_installments_not_former
  before insert on public.student_installments
  for each row execute function public.student_installments_not_former();

-- ---------------------------------------------------------------------------
-- Services and their prices
-- ---------------------------------------------------------------------------
create table public.services (
  id uuid primary key default gen_random_uuid(),
  name_bn text not null check (btrim(name_bn) <> '' and char_length(name_bn) <= 80),
  name_en text not null check (btrim(name_en) <> '' and char_length(name_en) <= 80),
  price numeric(12, 2) not null check (price > 0),
  sort_order integer not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create unique index services_name_key on public.services (lower(btrim(name_bn)));

-- ---------------------------------------------------------------------------
-- What a receipt is for
-- ---------------------------------------------------------------------------
alter table public.receipts add column purpose text not null default 'fee'
  check (purpose in ('fee', 'service', 'old_due'));
-- The approval a lower price was taken on.
alter table public.receipts add column price_approval_id uuid references public.approvals (id);
create index receipts_price_approval_idx on public.receipts (price_approval_id) where price_approval_id is not null;
create index receipts_purpose_idx on public.receipts (purpose, received_at desc) where purpose <> 'fee';

create table public.receipt_items (
  receipt_id uuid not null references public.receipts (id),
  line integer not null check (line >= 1),
  service_id uuid references public.services (id),
  name_bn text not null,
  name_en text not null,
  amount numeric(12, 2) not null check (amount > 0),
  -- The service's set price at that time; none on an old due and on refunds.
  list_price numeric(12, 2),
  primary key (receipt_id, line)
);
create index receipt_items_service_idx on public.receipt_items (service_id);

create trigger receipt_items_no_change
  before update or delete on public.receipt_items
  for each row execute function public.forbid_change();
create trigger receipt_items_no_truncate
  before truncate on public.receipt_items
  for each statement execute function public.forbid_change();

-- ---------------------------------------------------------------------------
-- Who may pay another amount online
-- ---------------------------------------------------------------------------
create table public.other_amounts (
  student_id uuid primary key references public.students (id) on delete cascade,
  once boolean not null default true,
  note text check (char_length(note) <= 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
-- The payment was started with another amount: once it is paid, a one-time permission ends.
alter table public.online_payments add column other_amount boolean not null default false;

comment on column public.app_settings.partial_payment_enabled is
  'No longer read: another amount is allowed per student, in other_amounts.';

-- ---------------------------------------------------------------------------
-- Access: staff read; everything is written by the functions below. A student reads the lines of
-- their own receipts, as they read the receipts.
-- ---------------------------------------------------------------------------
alter table public.former_students enable row level security;
alter table public.services enable row level security;
alter table public.receipt_items enable row level security;
alter table public.other_amounts enable row level security;
revoke all on public.former_students, public.services, public.receipt_items, public.other_amounts from anon, authenticated;
grant select on public.former_students, public.services, public.receipt_items, public.other_amounts to authenticated;
create policy former_students_read on public.former_students for select to authenticated using ((select public.is_staff()));
create policy services_read on public.services for select to authenticated using ((select public.is_staff()));
create policy other_amounts_read on public.other_amounts for select to authenticated using ((select public.is_staff()));
create policy receipt_items_read on public.receipt_items for select to authenticated
  using ((select public.is_staff()) or receipt_id in (
    select r.id from public.receipts r where r.student_id in (select public.my_student_ids())));

create trigger former_students_audit
  after insert or update or delete on public.former_students
  for each row execute function public.audit_trigger('student_id');
create trigger services_audit
  after insert or update or delete on public.services
  for each row execute function public.audit_trigger();
create trigger other_amounts_audit
  after insert or update or delete on public.other_amounts
  for each row execute function public.audit_trigger('student_id');

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- What a former student still owes from before; null when nothing was noted.
create function public._former_due_left(p_student_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select f.due_total - coalesce((
    select sum(case when r.kind = 'payment' then r.amount else -r.amount end)
    from public.receipts r
    where r.student_id = f.student_id and r.purpose = 'old_due' and r.cancelled_at is null
  ), 0)
  from public.former_students f
  where f.student_id = p_student_id and f.due_total is not null
$$;

-- What can still be given back of a receipt outside the ledger, line by line.
create function public._refundable_items(p_receipt_id uuid)
returns table (line integer, service_id uuid, name_bn text, name_en text, refundable numeric)
language sql
stable
set search_path = ''
as $$
  select i.line, i.service_id, i.name_bn, i.name_en, i.amount - coalesce((
    select sum(x.amount)
    from public.receipts r
    join public.receipt_items x on x.receipt_id = r.id and x.line = i.line
    where r.refund_of = p_receipt_id and r.cancelled_at is null
  ), 0)
  from public.receipt_items i
  where i.receipt_id = p_receipt_id
$$;

create function public._refundable(p_receipt_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case when r.purpose = 'fee'
    then (select coalesce(sum(l.refundable), 0) from public._refund_lines(r.id) l)
    else (select coalesce(sum(l.refundable), 0) from public._refundable_items(r.id) l)
  end
  from public.receipts r where r.id = p_receipt_id
$$;

-- The services asked for, checked and priced: [{service_id, amount}] becomes the lines of a receipt.
create function public._service_lines(p_items jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  x jsonb;
  s public.services;
  v_amount numeric;
  v_seen uuid[] := '{}';
  v_lines jsonb := '[]';
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 20 then
    raise exception 'service_required' using errcode = '22023';
  end if;
  for x in select * from jsonb_array_elements(p_items) loop
    select * into s from public.services v where v.id = (x ->> 'service_id')::uuid and v.active;
    if not found or s.id = any (v_seen) then
      raise exception 'service_not_found' using errcode = 'P0002';
    end if;
    v_seen := v_seen || s.id;
    v_amount := (x ->> 'amount')::numeric;
    perform public._check_amount(v_amount);
    v_lines := v_lines || jsonb_build_object('service_id', s.id, 'name_bn', s.name_bn, 'name_en', s.name_en,
      'amount', v_amount, 'list_price', s.price);
  end loop;
  return v_lines;
end
$$;

-- A receipt outside the ledger and its lines.
create function public._item_receipt(
  p_student_id uuid, p_purpose text, p_lines jsonb, p_method public.payment_method, p_reference text,
  p_note text, p_approval_id uuid, p_client_request_id uuid
)
returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  rc public.receipts;
  v_constraint text;
begin
  begin
    insert into public.receipts
      (receipt_no, kind, purpose, student_id, amount, method, reference, note, received_by, price_approval_id, client_request_id)
    values
      (public.next_receipt_no(), 'payment', p_purpose, p_student_id,
       (select sum((l ->> 'amount')::numeric) from jsonb_array_elements(p_lines) l), p_method,
       nullif(btrim(p_reference), ''), nullif(btrim(p_note), ''), auth.uid(), p_approval_id, p_client_request_id)
    returning * into rc;
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    if v_constraint = 'receipts_client_request_id_key' then
      raise exception 'request_id_reused' using errcode = 'P0001';
    end if;
    raise;
  end;
  insert into public.receipt_items (receipt_id, line, service_id, name_bn, name_en, amount, list_price)
  select rc.id, l.n, (l.v ->> 'service_id')::uuid, l.v ->> 'name_bn', l.v ->> 'name_en',
         (l.v ->> 'amount')::numeric, (l.v ->> 'list_price')::numeric
  from jsonb_array_elements(p_lines) with ordinality as l(v, n);
  return jsonb_build_object('receipt_id', rc.id, 'receipt_no', rc.receipt_no, 'replayed', false, 'cancelled', false);
end
$$;

-- ---------------------------------------------------------------------------
-- What the panel calls
-- ---------------------------------------------------------------------------

-- Add a service (no id) or change one. Receipts already given keep the name and price they had.
create function public.save_service(
  p_id uuid, p_name_bn text, p_name_en text, p_price numeric, p_active boolean default true, p_sort_order integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_bn text := left(public._require_text(p_name_bn, 'name_required'), 80);
  v_en text := left(coalesce(nullif(btrim(p_name_en), ''), btrim(p_name_bn)), 80);
begin
  perform public.require_staff_role('super_admin', 'accounts');
  perform public._check_amount(p_price);
  if exists (select 1 from public.services s where lower(btrim(s.name_bn)) = lower(v_bn) and s.id is distinct from p_id) then
    raise exception 'service_name_used' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into public.services (name_bn, name_en, price, active, sort_order)
    values (v_bn, v_en, p_price, coalesce(p_active, true),
            coalesce(p_sort_order, (select coalesce(max(s.sort_order), 0) + 10 from public.services s)))
    returning id into v_id;
  else
    update public.services
    set name_bn = v_bn, name_en = v_en, price = p_price, active = coalesce(p_active, active),
        sort_order = coalesce(p_sort_order, sort_order)
    where id = p_id returning id into v_id;
    if v_id is null then
      raise exception 'service_not_found' using errcode = 'P0002';
    end if;
  end if;
  return v_id;
end
$$;

-- Add somebody who left before MY ITTC. The same phone number already known: refused with
-- phone_known, unless the cashier says it is another person (a brother or a sister).
create function public.save_former_student(
  p_name text, p_phone text, p_roll text default null, p_course text default null, p_session text default null,
  p_another boolean default false, p_client_request_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_name text;
  v_phone text := public.normalize_bd_phone(p_phone);
  v_code text;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  v_replay := public._claim_request(p_client_request_id, 'save_former_student');
  if v_replay is not null then
    return (v_replay ->> 'student_id')::uuid;
  end if;
  v_name := left(public._require_text(p_name, 'name_required'), 120);
  if v_phone is null then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  -- Two counters adding the same person at once: the second sees the first.
  perform pg_advisory_xact_lock(hashtextextended('former-student:' || v_phone, 0));
  if not coalesce(p_another, false)
     and exists (select 1 from public.students s where s.phone = v_phone and (s.former or s.status <> 'archived')) then
    raise exception 'phone_known' using errcode = 'P0001';
  end if;
  loop
    v_code := 'OLD-' || lpad(nextval('public.former_student_no')::text, 5, '0');
    exit when not exists (select 1 from public.students s where upper(s.student_code) = v_code);
  end loop;
  insert into public.students (student_code, full_name, phone, status, former)
  values (v_code, v_name, v_phone, 'archived', true)
  returning id into v_id;
  insert into public.former_students (student_id, roll, course, session)
  values (v_id, nullif(btrim(left(p_roll, 40)), ''), nullif(btrim(left(p_course, 80)), ''), nullif(btrim(left(p_session, 40)), ''));
  perform public._finish_request(p_client_request_id, jsonb_build_object('student_id', v_id));
  return v_id;
end
$$;

-- What a former student still owed from before. Whoever takes money may write it once; changing it
-- afterwards is for accounts, and never below what has been paid of it.
create function public.set_former_due(p_student_id uuid, p_total numeric, p_source text)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.former_students;
  v_source text;
  v_paid numeric;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  v_source := left(public._require_text(p_source, 'source_required'), 200);
  perform public._check_amount(p_total);
  perform 1 from public.students s where s.id = p_student_id and s.former for update;
  if not found then
    raise exception 'student_not_found' using errcode = 'P0002';
  end if;
  select * into f from public.former_students where student_id = p_student_id for update;
  if f.due_total is not null then
    if not public.has_staff_role('super_admin', 'accounts') then
      raise exception 'due_already_set' using errcode = '42501';
    end if;
    v_paid := f.due_total - public._former_due_left(p_student_id);
    if p_total < v_paid then
      raise exception 'below_paid' using errcode = 'P0001', detail = format('paid=%s', v_paid);
    end if;
  end if;
  update public.former_students
  set due_total = p_total, due_source = v_source, due_by = auth.uid(), due_at = now()
  where student_id = p_student_id;
  return public._former_due_left(p_student_id);
end
$$;

create function public.former_due_left(p_student_id uuid)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  return public._former_due_left(p_student_id);
end
$$;

-- Ask to take less than the set price. Once somebody else approves, the cashier takes exactly these
-- amounts with the approval (take_service_payment).
create function public.request_service_price(p_student_id uuid, p_items jsonb, p_reason text, p_client_request_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lines jsonb;
  v_reason text;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  v_replay := public._claim_request(p_client_request_id, 'request_service_price');
  if v_replay is not null then
    return (v_replay ->> 'approval_id')::uuid;
  end if;
  v_reason := left(public._require_text(p_reason, 'reason_required'), 300);
  perform public._lock_student(p_student_id);
  v_lines := public._service_lines(p_items);
  if not exists (select 1 from jsonb_array_elements(v_lines) l where (l ->> 'amount')::numeric < (l ->> 'list_price')::numeric) then
    raise exception 'price_not_lower' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.approvals a where a.student_id = p_student_id and a.kind = 'service_price' and a.status = 'pending') then
    raise exception 'price_request_waiting' using errcode = 'P0001';
  end if;
  return (public._finish_request(p_client_request_id, jsonb_build_object('approval_id',
    public._new_approval('service_price', p_student_id,
      (select sum((l ->> 'amount')::numeric) from jsonb_array_elements(v_lines) l), v_reason, null, null,
      jsonb_build_object('lines', v_lines)))) ->> 'approval_id')::uuid;
end
$$;

-- An approved lower price that has not been used yet. It can be used for a week; cancelling the
-- receipt taken on it makes it usable again.
create function public._price_approval_open(a public.approvals)
returns boolean
language sql
stable
set search_path = ''
as $$
  select a.kind = 'service_price' and a.status = 'approved' and a.decided_at > now() - interval '7 days'
    and not exists (select 1 from public.receipts r where r.price_approval_id = a.id and r.cancelled_at is null)
$$;

create function public.open_price_approvals(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'status', a.status, 'amount', a.amount, 'reason', a.reason,
                                        'lines', a.payload -> 'lines') order by a.requested_at)
    from public.approvals a
    where a.student_id = p_student_id and a.kind = 'service_price'
      and (a.status = 'pending' or public._price_approval_open(a))
  ), '[]'::jsonb);
end
$$;

-- Take money for services. With an approval its amounts are taken, whatever p_items says; without one
-- no service goes below its price, except by a super admin who notes why.
create function public.take_service_payment(
  p_student_id uuid, p_items jsonb, p_method public.payment_method, p_reference text default null,
  p_note text default null, p_approval_id uuid default null, p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.approvals;
  v_lines jsonb;
  v_total numeric;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  if p_method is null or p_method = 'online' then
    raise exception 'invalid_method' using errcode = '22023';
  end if;
  perform public._lock_student(p_student_id);
  if p_approval_id is not null then
    select * into a from public.approvals where id = p_approval_id and student_id = p_student_id;
    if not found or a.kind <> 'service_price' then
      raise exception 'approval_not_found' using errcode = 'P0002';
    end if;
    v_lines := a.payload -> 'lines';
  end if;

  -- A second press of the same button gives the receipt of the first, also after its approval is used.
  if p_client_request_id is not null then
    select sum((l ->> 'amount')::numeric) into v_total
    from jsonb_array_elements(coalesce(v_lines, case when jsonb_typeof(p_items) = 'array' then p_items end, '[]')) l;
    v_replay := public._payment_replay(p_client_request_id, p_student_id, v_total);
    if v_replay is not null then
      return v_replay;
    end if;
  end if;

  if p_approval_id is not null then
    if not public._price_approval_open(a) then
      raise exception 'price_approval_closed' using errcode = 'P0001';
    end if;
  else
    v_lines := public._service_lines(p_items);
    if exists (select 1 from jsonb_array_elements(v_lines) l where (l ->> 'amount')::numeric < (l ->> 'list_price')::numeric) then
      if not public.has_staff_role('super_admin') then
        raise exception 'price_approval_needed' using errcode = '42501';
      end if;
      perform public._require_text(p_note, 'reason_required');
    end if;
  end if;
  return public._item_receipt(p_student_id, 'service', v_lines, p_method, p_reference, p_note, p_approval_id, p_client_request_id);
end
$$;

-- Take money towards what a former student owed from before.
create function public.take_old_due(
  p_student_id uuid, p_amount numeric, p_method public.payment_method, p_reference text default null,
  p_note text default null, p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_left numeric;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  perform public._check_amount(p_amount);
  if p_method is null or p_method = 'online' then
    raise exception 'invalid_method' using errcode = '22023';
  end if;
  perform public._lock_student(p_student_id);
  if p_client_request_id is not null then
    v_replay := public._payment_replay(p_client_request_id, p_student_id, p_amount);
    if v_replay is not null then
      return v_replay;
    end if;
  end if;
  v_left := coalesce(public._former_due_left(p_student_id), 0);
  if p_amount > v_left then
    raise exception 'amount_exceeds_due' using errcode = 'P0001', detail = format('due=%s', v_left);
  end if;
  return public._item_receipt(p_student_id, 'old_due',
    jsonb_build_array(jsonb_build_object('name_bn', 'পূর্বের বকেয়া', 'name_en', 'Earlier dues', 'amount', p_amount)),
    p_method, p_reference, p_note, null, p_client_request_id);
end
$$;

-- Let one student pay another amount online, for one payment or until turned off; or stop it.
create function public.set_other_amount(p_student_id uuid, p_allow boolean, p_once boolean default true, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if not coalesce(p_allow, false) then
    delete from public.other_amounts where student_id = p_student_id;
    return;
  end if;
  if (public._lock_student(p_student_id)).former then
    raise exception 'former_student' using errcode = 'P0001';
  end if;
  insert into public.other_amounts as o (student_id, once, note, created_by)
  values (p_student_id, coalesce(p_once, true), nullif(btrim(left(p_note, 200)), ''), auth.uid())
  on conflict (student_id) do update
  set once = excluded.once, note = excluded.note, created_by = excluded.created_by, created_at = now();
end
$$;

do $$
declare
  f regprocedure;
begin
  foreach f in array array[
    'public._former_due_left(uuid)', 'public._refundable_items(uuid)', 'public._refundable(uuid)',
    'public._service_lines(jsonb)', 'public._price_approval_open(public.approvals)',
    'public._item_receipt(uuid, text, jsonb, public.payment_method, text, text, uuid, uuid)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.save_service(uuid, text, text, numeric, boolean, integer)',
    'public.save_former_student(text, text, text, text, text, boolean, uuid)',
    'public.set_former_due(uuid, numeric, text)', 'public.former_due_left(uuid)',
    'public.request_service_price(uuid, jsonb, text, uuid)', 'public.open_price_approvals(uuid)',
    'public.take_service_payment(uuid, jsonb, public.payment_method, text, text, uuid, uuid)',
    'public.take_old_due(uuid, numeric, public.payment_method, text, text, uuid)',
    'public.set_other_amount(uuid, boolean, boolean, text)'
  ]::regprocedure[] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
-- Functions that were there, now knowing the three purposes
-- ---------------------------------------------------------------------------

-- A former student is archived for every list, but money outside the ledger is taken from them.
create or replace function public._lock_student(p_student_id uuid)
 RETURNS students
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
declare
  s public.students;
begin
  select * into s from public.students where id = p_student_id for update;
  if not found then
    raise exception 'student_not_found' using errcode = 'P0002';
  end if;
  if s.status = 'archived' and not s.former then
    raise exception 'student_archived' using errcode = 'P0001';
  end if;
  return s;
end
$$;

-- Outside the ledger the refund has lines of its own, under the line numbers of what they give back.
create or replace function public._refund(p_receipt_id uuid, p_amount numeric, p_method payment_method, p_reason text, p_approval_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
declare
  rc public.receipts;
  v_refundable numeric;
  v_left numeric := p_amount;
  v_take numeric;
  v_refund_id uuid;
  r record;
begin
  select * into rc from public.receipts where id = p_receipt_id;
  if not found then
    raise exception 'receipt_not_found' using errcode = 'P0002';
  end if;
  if rc.kind <> 'payment' or rc.cancelled_at is not null then
    raise exception 'receipt_not_refundable' using errcode = 'P0001';
  end if;

  v_refundable := public._refundable(rc.id);
  if p_amount > v_refundable then
    raise exception 'amount_exceeds_refundable' using errcode = 'P0001', detail = format('refundable=%s', v_refundable);
  end if;

  insert into public.receipts (receipt_no, kind, purpose, student_id, amount, method, note, received_by, refund_of)
  values (public.next_receipt_no(), 'refund', rc.purpose, rc.student_id, p_amount, p_method, p_reason, auth.uid(), rc.id)
  returning id into v_refund_id;

  if rc.purpose <> 'fee' then
    for r in select l.* from public._refundable_items(rc.id) l where l.refundable > 0 order by l.line desc loop
      exit when v_left <= 0;
      v_take := least(v_left, r.refundable);
      insert into public.receipt_items (receipt_id, line, service_id, name_bn, name_en, amount)
      values (v_refund_id, r.line, r.service_id, r.name_bn, r.name_en, v_take);
      v_left := v_left - v_take;
    end loop;
    return v_refund_id;
  end if;

  for r in
    select l.* from public._refund_lines(rc.id) l order by l.due_on desc, l.inst_seq desc, l.head_sort desc, l.fee_head_id
  loop
    exit when v_left <= 0;
    v_take := least(v_left, r.refundable);
    perform public._post(rc.student_id, 'refund', v_take, r.installment_id, r.fee_head_id, v_refund_id, p_reason, p_approval_id);
    v_left := v_left - v_take;
  end loop;

  return v_refund_id;
end
$$;

-- What can be refunded, for every purpose.
create or replace function public.request_refund(p_receipt_id uuid, p_amount numeric, p_method payment_method, p_reason text, p_client_request_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  rc public.receipts;
  v_reason text;
  v_refundable numeric;
  v_replay jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_replay := public._claim_request(p_client_request_id, 'request_refund');
  if v_replay is not null then
    return (v_replay ->> 'approval_id')::uuid;
  end if;
  v_reason := public._require_text(p_reason, 'reason_required');
  perform public._check_amount(p_amount);
  if p_method is null or p_method = 'online' then
    raise exception 'invalid_method' using errcode = '22023';
  end if;
  select * into rc from public.receipts where id = p_receipt_id;
  if not found then
    raise exception 'receipt_not_found' using errcode = 'P0002';
  end if;
  if rc.kind <> 'payment' or rc.cancelled_at is not null then
    raise exception 'receipt_not_refundable' using errcode = 'P0001';
  end if;
  v_refundable := public._refundable(rc.id);
  if p_amount > v_refundable then
    raise exception 'amount_exceeds_refundable' using errcode = 'P0001', detail = format('refundable=%s', v_refundable);
  end if;
  -- Lock the student so this check and the request cannot interleave with a cancellation.
  perform public._lock_student(rc.student_id);
  return (public._finish_request(p_client_request_id, jsonb_build_object('approval_id',
    public._new_approval('refund', rc.student_id, p_amount, v_reason, rc.id, null,
      jsonb_build_object('method', p_method)))) ->> 'approval_id')::uuid;
end
$$;

-- Undoing the refund of an old due: refused if that money has been paid again since.
create or replace function public._cancel_receipt(p_receipt_id uuid, p_reason text, p_approval_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $$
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

  if rc.purpose = 'old_due' and rc.kind = 'refund' and public._former_due_left(rc.student_id) < rc.amount then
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
$$;

-- Correcting in one step is for course fees; another receipt is cancelled and taken again.
create or replace function public.reissue_receipt(p_receipt_id uuid, p_reason text, p_student_id uuid, p_amount numeric, p_method payment_method, p_reference text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_client_request_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  rc public.receipts;
  v_reason text;
  v_replay jsonb;
  v jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  v_replay := public._claim_request(p_client_request_id, 'reissue_receipt');
  if v_replay is not null then
    return v_replay || '{"replayed": true}'::jsonb;
  end if;

  select * into rc from public.receipts where id = p_receipt_id for update;
  if not found then
    raise exception 'receipt_not_found' using errcode = 'P0002';
  end if;
  if rc.kind <> 'payment' then
    raise exception 'not_a_payment' using errcode = 'P0001';
  end if;
  if rc.purpose <> 'fee' then
    raise exception 'reissue_fee_only' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.receipts r where r.replaces_id = rc.id) then
    raise exception 'already_reissued' using errcode = 'P0001';
  end if;

  if rc.cancelled_at is null then
    if not public.has_staff_role('super_admin') then
      raise exception 'cancel_first' using errcode = '42501';
    end if;
    v_reason := public._require_text(p_reason, 'reason_required');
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
        decision_note = 'সুপার অ্যাডমিন রসিদটি বাতিল করে নতুন রসিদ দিয়েছেন।',
        question_open = false
    where receipt_id = rc.id and status = 'pending' and kind in ('cancel_receipt', 'refund');
  end if;

  perform set_config('ittc.replaces', rc.id::text, true);
  v := public.record_payment(p_student_id, p_amount, p_method, p_reference, p_note, null, null);
  if not exists (select 1 from public.receipts r where r.id = (v ->> 'receipt_id')::uuid and r.replaces_id = rc.id) then
    raise exception 'reissue_failed' using errcode = 'P0001';
  end if;

  return public._finish_request(p_client_request_id,
    v || jsonb_build_object('replaces_id', rc.id, 'replaces_no', rc.receipt_no));
end
$$;

-- A lower price: nothing moves until the cashier takes the money.
create or replace function public.decide_approval(p_approval_id uuid, p_approve boolean, p_note text DEFAULT NULL::text, p_amount numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  a public.approvals;
  v_amount numeric;
  v_result jsonb := '{}'::jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if p_approve is null then
    raise exception 'decision_required' using errcode = '22023';
  end if;
  select * into a from public.approvals where id = p_approval_id for update;
  if not found then
    raise exception 'approval_not_found' using errcode = 'P0002';
  end if;
  if a.status <> 'pending' then
    raise exception 'approval_not_pending' using errcode = 'P0001';
  end if;
  if a.requested_by = auth.uid() then
    raise exception 'cannot_approve_own_request' using errcode = '42501';
  end if;
  if p_amount is not null then
    if not p_approve or a.kind not in ('discount', 'refund') then
      raise exception 'partial_not_allowed' using errcode = '22023';
    end if;
    if p_amount <= 0 or p_amount > a.amount or p_amount <> round(p_amount, 2) then
      raise exception 'invalid_amount' using errcode = '22023';
    end if;
  end if;
  v_amount := coalesce(p_amount, a.amount);

  if p_approve then
    perform public._lock_student(a.student_id);
    case a.kind
      when 'discount' then
        perform public._apply_discount(a.student_id, v_amount, a.reason,
          (a.payload ->> 'installment_id')::uuid, (a.payload ->> 'fee_head_id')::uuid, a.id);
      when 'refund' then
        v_result := jsonb_build_object('refund_receipt_id',
          public._refund(a.receipt_id, v_amount, (a.payload ->> 'method')::public.payment_method, a.reason, a.id));
      when 'cancel_receipt' then
        perform public._cancel_receipt(a.receipt_id, a.reason, a.id);
      when 'reverse_entry' then
        perform public._reverse_entry(a.entry_id, a.reason, a.id);
      when 'student_plan' then
        perform public._apply_student_plan(a.student_id, a.payload);
      when 'service_price' then
        null;
    end case;
  end if;

  update public.approvals
  set status = case when p_approve then 'approved' else 'rejected' end::public.approval_status,
      decided_by = auth.uid(),
      decided_at = now(),
      decision_note = nullif(btrim(p_note), ''),
      approved_amount = case when p_approve and p_amount is not null and p_amount < a.amount then p_amount end,
      question_open = false
  where id = a.id;

  return v_result || jsonb_build_object('status', case when p_approve then 'approved' else 'rejected' end);
end
$$;

-- A receipt outside the ledger must add up to its lines.
create or replace function public.run_integrity_check(p_by uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_receipts jsonb;
  v_reversals jsonb;
  v_cash jsonb;
  v_guards jsonb;
  v_gaps jsonb;
  v_counts jsonb;
  v_problems jsonb;
  v_ok boolean;
  v_id bigint;
begin
  -- Each receipt against its ledger rows: a live one adds up to its amount, a cancelled one to 0.
  select coalesce(jsonb_agg(x), '[]') into v_receipts from (
    select 'receipts' as "check", r.id as receipt_id, r.receipt_no, r.student_id,
           case when r.cancelled_at is null then r.amount else 0 end as expected,
           coalesce(l.net, 0) as found
    from public.receipts r
    left join (
      select e.receipt_id, sum(case when e.is_reversal then -e.amount else e.amount end) as net
      from public.ledger_entries e where e.receipt_id is not null group by e.receipt_id
    ) l on l.receipt_id = r.id
    where r.purpose = 'fee' and coalesce(l.net, 0) <> case when r.cancelled_at is null then r.amount else 0 end
    union all
    select 'receipts', r.id, r.receipt_no, r.student_id, r.amount, coalesce(l.net, 0)
    from public.receipts r
    left join (select i.receipt_id, sum(i.amount) as net from public.receipt_items i group by i.receipt_id) l on l.receipt_id = r.id
    where r.purpose <> 'fee' and coalesce(l.net, 0) <> r.amount
    order by 3 desc
    limit 50
  ) x;

  -- A reversal must undo exactly the row it names, and only a cancelled receipt's rows are all undone.
  select coalesce(jsonb_agg(x), '[]') into v_reversals from (
    select 'reversals' as "check", v.id as entry_id, v.student_id
    from public.ledger_entries v
    join public.ledger_entries o on o.id = v.reverses_id
    where v.is_reversal and (o.is_reversal or o.student_id <> v.student_id or o.kind <> v.kind or o.amount <> v.amount
      or o.installment_id <> v.installment_id or o.fee_head_id <> v.fee_head_id
      or o.receipt_id is distinct from v.receipt_id)
    order by v.seq desc
    limit 50
  ) x;

  -- Day-end counts of the last week: money short or over, or the cash taken has changed since.
  select coalesce(jsonb_agg(x), '[]') into v_cash from (
    select 'cash' as "check", c.id as closing_id, c.staff_id, c.day, c.difference,
           c.cash_in, c.cash_out, n.cash_in as cash_in_now, n.cash_out as cash_out_now
    from public.cash_closings c
    cross join lateral (
      select coalesce(sum(r.amount) filter (where r.kind = 'payment'), 0) as cash_in,
             coalesce(sum(r.amount) filter (where r.kind = 'refund'), 0) as cash_out
      from public.receipts r
      where r.received_by = c.staff_id and r.method = 'cash' and r.cancelled_at is null
        and r.import_batch_id is null
        and r.received_at >= c.day::timestamp at time zone 'Asia/Dhaka'
        and r.received_at < (c.day + 1)::timestamp at time zone 'Asia/Dhaka'
    ) n
    where c.day >= public.today_dhaka() - 7
      and (c.difference <> 0 or n.cash_in <> c.cash_in or n.cash_out <> c.cash_out)
    order by c.day desc
    limit 50
  ) x;

  -- The triggers that stop the books being changed must all be there and switched on.
  select coalesce(jsonb_agg(jsonb_build_object('check', 'guards', 'trigger', g.name)), '[]') into v_guards
  from unnest(array[
    'ledger_no_change', 'ledger_no_truncate', 'ledger_check_reversal',
    'receipts_guard', 'receipts_no_truncate', 'receipts_number', 'approvals_no_delete',
    'audit_log_no_update', 'audit_log_no_truncate', 'approvals_step_up', 'approvals_rules',
    'receipt_series_no_delete', 'receipt_items_no_change', 'receipt_items_no_truncate'
  ]) g(name)
  where not exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and t.tgname = g.name and t.tgenabled <> 'D'
  );

  -- Receipt numbers given without a receipt: none should ever be missing.
  select coalesce(jsonb_agg(x), '[]') into v_gaps from (
    select 'gaps' as "check", s.id as series_id, c.year,
           public._format_receipt_no(s.prefix, s.yearly_reset, c.year, g.from_no) as from_no,
           public._format_receipt_no(s.prefix, s.yearly_reset, c.year, g.to_no) as to_no
    from public.receipt_series s
    join public.receipt_series_counters c on c.series_id = s.id
    cross join lateral public._receipt_gaps(s.id, c.year) g
    limit 50
  ) x;

  v_counts := jsonb_build_object(
    'receipts', jsonb_array_length(v_receipts), 'reversals', jsonb_array_length(v_reversals),
    'cash', jsonb_array_length(v_cash), 'guards', jsonb_array_length(v_guards),
    'gaps', jsonb_array_length(v_gaps));
  v_problems := v_guards || v_gaps || v_receipts || v_reversals || v_cash;
  v_ok := jsonb_array_length(v_problems) = 0;

  insert into public.integrity_checks (run_by, ok, counts, problems)
  values (p_by, v_ok, v_counts, v_problems)
  returning id into v_id;
  delete from public.integrity_checks where run_at < now() - interval '180 days';

  return jsonb_build_object('id', v_id, 'ok', v_ok, 'counts', v_counts);
end
$$;

-- What the money was for, next to how it came.
create or replace function public.report_collection(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_result jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid_range' using errcode = '22023';
  end if;
  if p_to - p_from > 400 then
    raise exception 'range_too_long' using errcode = '22023';
  end if;
  v_start := p_from::timestamp at time zone 'Asia/Dhaka';
  v_end := (p_to + 1)::timestamp at time zone 'Asia/Dhaka';

  with r as (
    select x.id, x.receipt_no, x.kind, x.purpose, x.amount, x.method, x.received_at, x.received_by, x.student_id,
      (x.received_at at time zone 'Asia/Dhaka')::date as day
    from public.receipts x
    where x.kind in ('payment', 'refund')
      and x.cancelled_at is null
      and x.import_batch_id is null
      and x.received_at >= v_start and x.received_at < v_end
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'totals', (
      select jsonb_build_object(
        'paid', coalesce(sum(r.amount) filter (where r.kind = 'payment'), 0),
        'paid_count', count(*) filter (where r.kind = 'payment'),
        'refunded', coalesce(sum(r.amount) filter (where r.kind = 'refund'), 0),
        'refunded_count', count(*) filter (where r.kind = 'refund')
      )
      from r
    ),
    'cancelled_count', (
      select count(*) from public.receipts x
      where x.import_batch_id is null and x.cancelled_at is not null
        and x.received_at >= v_start and x.received_at < v_end
    ),
    'by_method', coalesce((
      select jsonb_agg(m order by m.paid desc)
      from (
        select r.method,
          coalesce(sum(r.amount) filter (where r.kind = 'payment'), 0) as paid,
          coalesce(sum(r.amount) filter (where r.kind = 'refund'), 0) as refunded
        from r group by r.method
      ) m
    ), '[]'::jsonb),
    'by_purpose', coalesce((
      select jsonb_agg(u order by u.paid desc)
      from (
        select r.purpose,
          count(*) filter (where r.kind = 'payment') as count,
          coalesce(sum(r.amount) filter (where r.kind = 'payment'), 0) as paid,
          coalesce(sum(r.amount) filter (where r.kind = 'refund'), 0) as refunded
        from r group by r.purpose
      ) u
    ), '[]'::jsonb),
    'by_staff', coalesce((
      select jsonb_agg(t order by t.paid desc)
      from (
        select r.received_by as user_id, st.full_name as name,
          coalesce(sum(r.amount) filter (where r.kind = 'payment'), 0) as paid,
          coalesce(sum(r.amount) filter (where r.kind = 'refund'), 0) as refunded,
          coalesce(sum(r.amount) filter (where r.kind = 'payment' and r.method = 'cash'), 0)
            - coalesce(sum(r.amount) filter (where r.kind = 'refund' and r.method = 'cash'), 0) as cash
        from r left join public.staff st on st.user_id = r.received_by
        group by r.received_by, st.full_name
      ) t
    ), '[]'::jsonb),
    'by_day', coalesce((
      select jsonb_agg(d order by d.day desc)
      from (
        select r.day,
          count(*) filter (where r.kind = 'payment') as count,
          coalesce(sum(r.amount) filter (where r.kind = 'payment'), 0) as paid,
          coalesce(sum(r.amount) filter (where r.kind = 'refund'), 0) as refunded
        from r group by r.day
      ) d
    ), '[]'::jsonb),
    'receipts', coalesce((
      select jsonb_agg(x order by x.received_at desc)
      from (
        select r.id, r.receipt_no, r.kind, r.purpose, r.amount, r.method, r.received_at,
          s.student_code, s.full_name as student_name, st.full_name as staff_name
        from r
        join public.students s on s.id = r.student_id
        left join public.staff st on st.user_id = r.received_by
        order by r.received_at desc
        limit 3000
      ) x
    ), '[]'::jsonb),
    'receipt_total', (select count(*) from r)
  )
  into v_result;
  return v_result;
end
$$;

-- A course's "collected" is its fees, as next to it stand its fees and dues.
create or replace function public.report_insights(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_today date := public.today_dhaka();
  v_len integer;
  v_prev_from date;
  v_prev_to date;
  v_start timestamptz;
  v_end timestamptz;
  v_result jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid_range' using errcode = '22023';
  end if;
  if p_to - p_from > 400 then
    raise exception 'range_too_long' using errcode = '22023';
  end if;
  v_len := p_to - p_from;
  v_prev_to := p_from - 1;
  v_prev_from := v_prev_to - v_len;
  v_start := p_from::timestamp at time zone 'Asia/Dhaka';
  v_end := (p_to + 1)::timestamp at time zone 'Asia/Dhaka';

  with r as (
    select x.id, x.kind, x.purpose, x.amount, x.method, x.received_by, x.student_id,
      (x.received_at at time zone 'Asia/Dhaka')::date as day
    from public.receipts x
    where x.kind in ('payment', 'refund')
      and x.cancelled_at is null
      and x.import_batch_id is null
      and x.received_at >= v_prev_from::timestamp at time zone 'Asia/Dhaka'
      and x.received_at < v_end
  ),
  cur as (select * from r where r.day >= p_from),
  prev as (select * from r where r.day <= v_prev_to),
  owing as (
    select s.id, s.course_id, b.balance
    from public.students s
    join public.student_balances b on b.student_id = s.id
    where s.status <> 'archived' and b.balance > 0
  ),
  late as (
    select i.student_id, i.balance, v_today - i.due_on as days
    from public.installment_balances i
    where i.status = 'overdue' and i.balance > 0 and i.student_id in (select id from owing)
  ),
  late_by_student as (
    select o.id, o.course_id, least(coalesce(sum(l.balance), 0), o.balance) as overdue, max(l.days) as days
    from owing o left join late l on l.student_id = o.id
    group by o.id, o.course_id, o.balance
  ),
  disc as (
    select e.amount, e.is_reversal
    from public.ledger_entries e
    where e.kind = 'discount' and e.import_batch_id is null
      and e.created_at >= v_start and e.created_at < v_end
  ),
  rule_use as (
    -- Dated like the ledger: given now, or when its approval was decided.
    select u.rule_id, coalesce(a.approved_amount, u.amount) as amount
    from public.discount_rule_uses u
    left join public.approvals a on a.id = u.approval_id
    where (u.approval_id is null or a.status = 'approved')
      and coalesce(a.decided_at, u.created_at) >= v_start and coalesce(a.decided_at, u.created_at) < v_end
  ),
  mine as (
    -- Receipts each staff member took in the range, cancelled ones too.
    select x.id, x.kind, x.amount, x.method, x.received_by, x.cancelled_at,
      (x.received_at at time zone 'Asia/Dhaka')::date as day
    from public.receipts x
    where x.received_by is not null and x.import_batch_id is null
      and x.received_at >= v_start and x.received_at < v_end
  ),
  per_staff as (
    select m.received_by as user_id,
      count(*) filter (where m.kind = 'payment' and m.cancelled_at is null) as receipts,
      coalesce(sum(m.amount) filter (where m.kind = 'payment' and m.cancelled_at is null), 0) as paid,
      coalesce(sum(m.amount) filter (where m.kind = 'refund' and m.cancelled_at is null), 0) as refunded,
      count(*) filter (where m.cancelled_at is not null) as cancelled_count,
      coalesce(sum(m.amount) filter (where m.cancelled_at is not null), 0) as cancelled_amount,
      count(*) filter (where m.kind = 'payment' and m.cancelled_at is null and m.method <> 'online') as papers_total,
      count(*) filter (where m.kind = 'payment' and m.cancelled_at is null and m.method <> 'online'
        and exists (select 1 from public.receipt_paper_checks p where p.receipt_id = m.id)) as papers_checked,
      count(distinct m.day) filter (where m.method = 'cash' and m.cancelled_at is null) as cash_days,
      count(distinct m.day) filter (where m.method = 'cash' and m.cancelled_at is null
        and not exists (select 1 from public.cash_closings c where c.staff_id = m.received_by and c.day = m.day)) as unclosed_days
    from mine m
    group by m.received_by
  ),
  closings as (
    select c.staff_id as user_id, count(*) as closed_days, coalesce(sum(c.difference), 0) as difference
    from public.cash_closings c
    where c.day between p_from and p_to
    group by c.staff_id
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'today', v_today,
    'prev', jsonb_build_object(
      'from', v_prev_from,
      'to', v_prev_to,
      'paid', (select coalesce(sum(prev.amount), 0) from prev where prev.kind = 'payment'),
      'paid_count', (select count(*) from prev where prev.kind = 'payment'),
      'refunded', (select coalesce(sum(prev.amount), 0) from prev where prev.kind = 'refund'),
      'by_day', coalesce((
        select jsonb_agg(d order by d.day)
        from (
          select prev.day,
            coalesce(sum(prev.amount) filter (where prev.kind = 'payment'), 0) as paid,
            coalesce(sum(prev.amount) filter (where prev.kind = 'refund'), 0) as refunded
          from prev group by prev.day
        ) d
      ), '[]'::jsonb)
    ),
    'by_course', coalesce((
      select jsonb_agg(c order by c.fee desc, c.name nulls last)
      from (
        select co.id as course_id, co.name,
          count(s.id) as students,
          coalesce(sum(b.charged - b.discounted), 0) as fee,
          coalesce(sum(b.paid - b.refunded), 0) as paid,
          coalesce(sum(greatest(b.balance, 0)), 0) as due,
          coalesce(sum(l.overdue), 0) as overdue,
          coalesce((
            select sum(case when cur.kind = 'payment' then cur.amount else -cur.amount end)
            from cur join public.students s2 on s2.id = cur.student_id
            where cur.purpose = 'fee' and s2.course_id is not distinct from co.id
          ), 0) as collected
        from (select id, name from public.courses union all select null::uuid, null::text) co
        left join public.students s on s.course_id is not distinct from co.id and s.status <> 'archived'
        left join public.student_balances b on b.student_id = s.id
        left join late_by_student l on l.id = s.id
        group by co.id, co.name
      ) c
      where c.students > 0 or c.collected <> 0
    ), '[]'::jsonb),
    'aging', jsonb_build_array(
      (select jsonb_build_object('bucket', 'd30', 'amount', coalesce(sum(l.overdue), 0), 'students', count(*))
        from late_by_student l where l.overdue > 0 and l.days <= 30),
      (select jsonb_build_object('bucket', 'd60', 'amount', coalesce(sum(l.overdue), 0), 'students', count(*))
        from late_by_student l where l.overdue > 0 and l.days between 31 and 60),
      (select jsonb_build_object('bucket', 'older', 'amount', coalesce(sum(l.overdue), 0), 'students', count(*))
        from late_by_student l where l.overdue > 0 and l.days > 60)
    ),
    'discounts', jsonb_build_object(
      'given', (select coalesce(sum(disc.amount), 0) from disc where not disc.is_reversal),
      'given_count', (select count(*) from disc where not disc.is_reversal),
      'reversed', (select coalesce(sum(disc.amount), 0) from disc where disc.is_reversal),
      'by_rule', coalesce((
        select jsonb_agg(x order by x.amount desc)
        from (
          select dr.id as rule_id, dr.name, count(*) as uses, sum(u.amount) as amount
          from rule_use u join public.discount_rules dr on dr.id = u.rule_id
          group by dr.id, dr.name
        ) x
      ), '[]'::jsonb)
    ),
    'money_back', jsonb_build_object(
      'refunded', (select coalesce(sum(cur.amount), 0) from cur where cur.kind = 'refund'),
      'refund_count', (select count(*) from cur where cur.kind = 'refund'),
      'cancelled', (select coalesce(sum(x.amount), 0) from public.receipts x
        where x.import_batch_id is null and x.cancelled_at >= v_start and x.cancelled_at < v_end),
      'cancelled_count', (select count(*) from public.receipts x
        where x.import_batch_id is null and x.cancelled_at >= v_start and x.cancelled_at < v_end)
    ),
    'staff', coalesce((
      select jsonb_agg(t order by t.paid desc, t.name nulls last)
      from (
        select ids.user_id, st.full_name as name, st.role,
          coalesce(p.receipts, 0) as receipts,
          coalesce(p.paid, 0) as paid,
          coalesce(p.refunded, 0) as refunded,
          coalesce(p.cancelled_count, 0) as cancelled_count,
          coalesce(p.cancelled_amount, 0) as cancelled_amount,
          coalesce(p.papers_total, 0) as papers_total,
          coalesce(p.papers_checked, 0) as papers_checked,
          coalesce(p.cash_days, 0) as cash_days,
          coalesce(p.unclosed_days, 0) as unclosed_days,
          coalesce(c.closed_days, 0) as closed_days,
          coalesce(c.difference, 0) as closing_difference
        from (select per_staff.user_id from per_staff union select closings.user_id from closings) ids
        left join public.staff st on st.user_id = ids.user_id
        left join per_staff p on p.user_id = ids.user_id
        left join closings c on c.user_id = ids.user_id
      ) t
    ), '[]'::jsonb)
  )
  into v_result;
  return v_result;
end
$$;

-- Fees only, as above.
create or replace function public.course_overview()
 RETURNS TABLE(course_id uuid, batch_id uuid, students bigint, active bigint, fee numeric, paid numeric, due numeric, overdue numeric, collected_month numeric)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_today date := public.today_dhaka();
  v_month timestamptz := date_trunc('month', v_today)::timestamp at time zone 'Asia/Dhaka';
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');

  return query
  with st as (
    select s.id, s.course_id as cid, s.batch_id as bid, s.status,
      coalesce(b.charged - b.discounted, 0) as fee,
      coalesce(b.paid - b.refunded, 0) as paid,
      greatest(coalesce(b.balance, 0), 0) as due,
      least(coalesce((
        select sum(i.balance) from public.installment_balances i
        where i.student_id = s.id and i.status = 'overdue' and i.balance > 0
      ), 0), greatest(coalesce(b.balance, 0), 0)) as overdue
    from public.students s
    left join public.student_balances b on b.student_id = s.id
    where s.status <> 'archived'
  ),
  month_in as (
    select x.student_id, sum(case when x.kind = 'payment' then x.amount else -x.amount end) as amt
    from public.receipts x
    where x.purpose = 'fee' and x.cancelled_at is null and x.import_batch_id is null and x.received_at >= v_month
    group by x.student_id
  )
  select st.cid, st.bid,
    count(*),
    count(*) filter (where st.status = 'active'),
    sum(st.fee)::numeric,
    sum(st.paid)::numeric,
    sum(st.due)::numeric,
    sum(st.overdue)::numeric,
    coalesce(sum(m.amt), 0)::numeric
  from st
  left join month_in m on m.student_id = st.id
  group by st.cid, st.bid;
end
$$;

-- The LMS does not hear of former students.
create or replace function public.lms_trainees()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  -- As current_staff_role(), but for the panel's approval of the session. Null: not for them.
  if not exists (
    select 1
    from public.staff s
    cross join public.app_settings a
    join public.staff_sessions ss on ss.session_id = public._jwt_session_id() and ss.user_id = s.user_id
    where s.user_id = auth.uid()
      and s.active
      and (not a.require_staff_mfa or coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
      and public._jwt_auth_time() > now() - make_interval(hours => a.max_session_hours)
      and (s.signed_out_at is null or public._jwt_auth_time() > s.signed_out_at)
      and ss.locked_at is null
      and ss.last_seen_at >= now() - make_interval(mins => public._idle_minutes(s.role))
      and (not a.ip_lock_enabled or not a.ip_lock_website or ss.ip_approved_at is not null
        or coalesce(public._ip_listed(public._ip_or_null(ss.ip)), false))
  ) then
    return null;
  end if;

  return jsonb_build_object(
    'students', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', st.id, 'student_code', st.student_code, 'full_name', st.full_name, 'status', st.status,
        'course', c.name, 'batch', b.name,
        'balance', coalesce(l.balance, 0), 'late', coalesce(l.late, '[]'::jsonb)) order by st.id), '[]'::jsonb)
      from public.students st
      left join public.courses c on c.id = st.course_id
      left join public.batches b on b.id = st.batch_id
      left join (
        select i.student_id, min(sb.balance) as balance,
          jsonb_agg(jsonb_build_object('due_on', i.due_on, 'balance', i.balance, 'status', i.status) order by i.due_on) as late
        from public.installment_balances i
        join public.student_balances sb on sb.student_id = i.student_id
        where i.status = 'overdue' and i.balance > 0
        group by i.student_id
      ) l on l.student_id = st.id
      where not st.former),
    'batches', (
      select coalesce(jsonb_agg(jsonb_build_object('course', c.name, 'name', b.name) order by b.id), '[]'::jsonb)
      from public.batches b
      left join public.courses c on c.id = b.course_id));
end
$$;

-- The app shows a receipt for services with its lines.
create or replace function public.app_receipts(p_student_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  s public.students := public._app_student(p_student_id);
  v_site text := (select a.public_site_url from public.app_settings a);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'receipt_no', r.receipt_no,
        'kind', r.kind,
        'purpose', r.purpose,
        'amount', r.amount,
        'method', r.method,
        'received_at', r.received_at,
        'cancelled', r.cancelled_at is not null,
        -- The public check page the receipt's QR opens.
        'verify_url', case when v_site is not null then v_site || '/verify/' || r.verify_token end,
        'lines', case when r.purpose <> 'fee' then coalesce((
          select jsonb_agg(jsonb_build_object('label', case r.purpose when 'old_due' then 'পূর্বের বকেয়া' else 'সেবা ও অন্যান্য' end,
                                              'fee_head', i.name_bn, 'amount', i.amount) order by i.line)
          from public.receipt_items i where i.receipt_id = r.id
        ), '[]'::jsonb) else coalesce((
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
        ), '[]'::jsonb) end
      ) order by r.received_at desc, r.receipt_no desc)
    from public.receipts r
    where r.student_id = s.id
  ), '[]'::jsonb);
end
$$;

-- Another amount only for a student who has been allowed it (this and the next three).
create or replace function public.pay_link_info(p_token text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select jsonb_build_object(
    'student_name', public._mask_name(s.full_name),
    'student_code', s.student_code,
    'payable', public._payable(s.id),
    'partial_allowed', exists (select 1 from public.other_amounts x where x.student_id = s.id),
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

-- The same for the app.
create or replace function public._app_fees_base(p_student_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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
      'partial_allowed', exists (select 1 from public.other_amounts x where x.student_id = s.id),
      'charge_percent', case when a.gateway_charge_payer = 'student' then a.gateway_charge_percent else 0 end,
      'gateway', a.online_gateway,
      'test_mode', case a.online_gateway when 'moneybag' then not a.moneybag_live when 'eps' then not a.eps_live else not a.sslcommerz_live end
    )
  );
end
$$;

-- The same where the payment starts, whatever the page showed.
create or replace function public.online_payment_start(p_token text, p_amount numeric, p_installment_id uuid DEFAULT NULL::uuid, p_source text DEFAULT 'link'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  s public.students;
  v_student uuid := public._pay_link_student(p_token);
  v_payable numeric;
  v_inst_due numeric;
  v_gateway text := (select a.online_gateway from public.app_settings a);
  v_charge numeric;
  v_other boolean;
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
  -- Without an installment named, the money goes to the oldest first: the sum of the first ones is as good
  -- as paying each of them (what is overdue, on the LMS).
  v_other := p_amount <> v_payable and p_amount is distinct from v_inst_due and (p_installment_id is not null or not exists (
    select 1
    from (select sum(sum(d.due)) over (order by d.due_on, d.inst_seq, d.installment_id) as upto
          from public._due_lines(s.id) d group by d.installment_id, d.due_on, d.inst_seq) w
    where w.upto = p_amount));
  if v_other and not exists (select 1 from public.other_amounts x where x.student_id = s.id) then
    raise exception 'partial_not_allowed' using errcode = 'P0001';
  end if;

  v_charge := public._gateway_charge(p_amount);
  if v_gateway = 'moneybag' and p_amount + v_charge < 10 then
    raise exception 'amount_too_small' using errcode = 'P0001';
  end if;
  if v_gateway = 'moneybag' and p_amount + v_charge > 500000 then
    raise exception 'amount_too_large' using errcode = 'P0001';
  end if;

  insert into public.online_payments (student_id, amount, installment_id, charge, gateway, source, other_amount, gateway_session_id)
  values (s.id, p_amount, p_installment_id, v_charge, v_gateway, p_source, v_other,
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

-- A one-time permission ends with the payment it was given for.
create or replace function public.online_payment_finish(p_tran_id text, p_status online_payment_status, p_amount numeric DEFAULT NULL::numeric, p_currency text DEFAULT NULL::text, p_val_id text DEFAULT NULL::text, p_card_type text DEFAULT NULL::text, p_bank_tran_id text DEFAULT NULL::text, p_risk_level smallint DEFAULT NULL::smallint, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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

  if o.other_amount then
    delete from public.other_amounts x where x.student_id = o.student_id and x.once;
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

-- The students' list is of the college's own records.
create or replace view public.student_list
with (security_invoker = true)
as
 SELECT s.id,
    s.student_code,
    s.full_name,
    s.phone,
    s.status,
    s.course_id,
    s.batch_id,
    s.photo_path,
    s.blood_group,
    s.admitted_on,
    (COALESCE(b.balance, (0)::numeric))::numeric(12,2) AS balance,
    ((COALESCE(b.charged, (0)::numeric) - COALESCE(b.discounted, (0)::numeric)))::numeric(12,2) AS fee,
    ((COALESCE(b.paid, (0)::numeric) - COALESCE(b.refunded, (0)::numeric)))::numeric(12,2) AS paid,
    (EXISTS ( SELECT 1
           FROM installment_balances i
          WHERE ((i.student_id = s.id) AND (i.status = 'overdue'::text)))) AS overdue,
    (EXISTS ( SELECT 1
           FROM student_installments si
          WHERE ((si.student_id = s.id) AND (si.fee_plan_id IS NOT NULL)))) AS has_plan,
    COALESCE(( SELECT jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'own', (p.student_id IS NOT NULL)) ORDER BY x.first_at) AS jsonb_agg
           FROM (( SELECT si.fee_plan_id,
                    min(si.created_at) AS first_at
                   FROM student_installments si
                  WHERE ((si.student_id = s.id) AND (si.fee_plan_id IS NOT NULL))
                  GROUP BY si.fee_plan_id) x
             JOIN fee_plans p ON ((p.id = x.fee_plan_id)))), '[]'::jsonb) AS plans
   FROM (students s
     LEFT JOIN student_balances b ON ((b.student_id = s.id)))
  WHERE NOT s.former;
