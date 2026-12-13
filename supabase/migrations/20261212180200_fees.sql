-- MY ITTC: fee heads, fee plans, student installments, receipts, the ledger, approvals.
--
-- Accounting rule: money is only ever recorded in ledger_entries, and ledger rows never change.
-- A mistake is undone by a reversing row (is_reversal, reverses_id). Balances are always sums.
-- Every row names an installment and a fee head, so receipts can be split by head.
--
--   kind      | effect on what the student owes
--   charge    | +amount   (a fee falls due)
--   discount  | -amount
--   payment   | -amount   (always on a receipt)
--   refund    | +amount   (money given back; always on a refund receipt)
--   reversal  | the opposite of the row it reverses

-- ---------------------------------------------------------------------------
-- Fee heads (admission, tuition, exam ...)
-- ---------------------------------------------------------------------------
create table public.fee_heads (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z][A-Z0-9_]{1,31}$'),
  name_bn text not null check (btrim(name_bn) <> ''),
  name_en text not null check (btrim(name_en) <> ''),
  sort_order integer not null default 100,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.fee_heads (code, name_bn, name_en, sort_order) values
  ('ADMISSION', 'ভর্তি ফি', 'Admission fee', 10),
  ('REGISTRATION', 'রেজিস্ট্রেশন ফি', 'Registration fee', 20),
  ('TUITION', 'টিউশন ফি', 'Tuition fee', 30),
  ('EXAM', 'পরীক্ষার ফি', 'Exam fee', 40),
  ('CERTIFICATE', 'সার্টিফিকেট ফি', 'Certificate fee', 50),
  ('ID_CARD', 'আইডি কার্ড ফি', 'ID card fee', 60),
  ('LATE_FEE', 'বিলম্ব ফি', 'Late fee', 70),
  ('OPENING', 'পূর্বের হিসাব', 'Opening balance', 5);

-- ---------------------------------------------------------------------------
-- Fee plans: a course's fee split into installments. Assigning a plan copies it
-- onto the student, so editing a plan later never changes anyone's dues.
-- ---------------------------------------------------------------------------
create table public.fee_plans (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id),
  academic_session_id uuid references public.academic_sessions (id),
  name text not null check (btrim(name) <> ''),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (course_id, name)
);

create trigger fee_plans_created_by
  before insert or update on public.fee_plans
  for each row execute function public.stamp_created_by();

create table public.fee_plan_installments (
  id uuid primary key default gen_random_uuid(),
  fee_plan_id uuid not null references public.fee_plans (id) on delete cascade,
  seq integer not null check (seq between 1 and 120),
  label text not null check (btrim(label) <> ''),
  -- Either days after the start date (admission) or a fixed date.
  due_offset_days integer check (due_offset_days between 0 and 3650),
  due_on date,
  unique (fee_plan_id, seq),
  check ((due_offset_days is null) <> (due_on is null))
);

create table public.fee_plan_items (
  id uuid primary key default gen_random_uuid(),
  plan_installment_id uuid not null references public.fee_plan_installments (id) on delete cascade,
  fee_head_id uuid not null references public.fee_heads (id),
  amount numeric(12, 2) not null check (amount > 0),
  unique (plan_installment_id, fee_head_id)
);

-- ---------------------------------------------------------------------------
-- A student's installments. What is owed on each comes from the ledger.
-- ---------------------------------------------------------------------------
create table public.student_installments (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id),
  seq integer not null check (seq >= 1),
  label text not null check (btrim(label) <> ''),
  due_on date not null,
  fee_plan_id uuid references public.fee_plans (id), -- a plan in use cannot be deleted
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (student_id, seq),
  unique (id, student_id)
);

create index student_installments_due_idx on public.student_installments (due_on);

-- ---------------------------------------------------------------------------
-- Receipts. One per payment or refund; its ledger rows carry the split by installment and head.
-- ---------------------------------------------------------------------------
create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique,
  kind public.receipt_kind not null,
  student_id uuid not null references public.students (id),
  amount numeric(12, 2) not null check (amount > 0),
  method public.payment_method not null,
  reference text, -- bank slip no., bKash TrxID ...
  note text,
  received_at timestamptz not null default now(),
  received_by uuid, -- staff user; null for online payments
  refund_of uuid references public.receipts (id),
  client_request_id uuid unique, -- stops a double click from paying twice
  gateway_tran_id text unique, -- SSLCommerz tran_id (online payments)
  external_receipt_no text, -- receipt number from before MY ITTC (import)
  import_batch_id uuid, -- foreign key added with the import tables
  -- Random, not guessable: printed in the receipt's QR for public verification.
  verify_token text not null unique default encode(extensions.gen_random_bytes(16), 'hex'),
  template_version_id uuid, -- foreign key added with the templates
  pdf_path text,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  unique (id, student_id),
  check ((kind = 'refund') = (refund_of is not null)),
  check ((cancelled_at is null) = (cancel_reason is null)),
  check (cancelled_at is not null or cancelled_by is null),
  check (cancel_reason is null or btrim(cancel_reason) <> '')
);

create index receipts_student_idx on public.receipts (student_id);
create index receipts_received_at_idx on public.receipts (received_at desc);
create index receipts_refund_of_idx on public.receipts (refund_of);

-- Receipts are fixed once issued. Only these may be filled in later, once each:
-- the PDF and the template version it was drawn with, and the cancellation.
create function public.receipts_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_later constant text[] := array['template_version_id', 'pdf_path', 'cancelled_at', 'cancelled_by', 'cancel_reason'];
begin
  if tg_op = 'DELETE' then
    raise exception 'receipts cannot be deleted' using errcode = 'P0001', hint = 'Cancel the receipt instead.';
  end if;
  if (to_jsonb(new) - v_later) is distinct from (to_jsonb(old) - v_later) then
    raise exception 'receipts cannot be changed after they are issued' using errcode = 'P0001';
  end if;
  if (old.template_version_id is not null and new.template_version_id is distinct from old.template_version_id)
     or (old.pdf_path is not null and new.pdf_path is distinct from old.pdf_path)
     or (old.cancelled_at is not null and (new.cancelled_at, new.cancelled_by, new.cancel_reason)
                                           is distinct from (old.cancelled_at, old.cancelled_by, old.cancel_reason)) then
    raise exception 'receipts cannot be changed after they are issued' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger receipts_guard
  before update or delete on public.receipts
  for each row execute function public.receipts_guard();
create trigger receipts_no_truncate
  before truncate on public.receipts
  for each statement execute function public.forbid_change();
create trigger receipts_audit
  after update on public.receipts
  for each row execute function public.audit_trigger();

-- Receipt numbers: PREFIX-YEAR-000001, a new series each (Dhaka) year.
create table public.receipt_counters (
  prefix text not null,
  year integer not null,
  last_no integer not null,
  primary key (prefix, year)
);

create function public.next_receipt_no()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix text;
  v_year integer := extract(year from public.today_dhaka())::integer;
  v_no integer;
begin
  select a.receipt_prefix into v_prefix from public.app_settings a;
  insert into public.receipt_counters as c (prefix, year, last_no)
  values (v_prefix, v_year, 1)
  on conflict (prefix, year) do update set last_no = c.last_no + 1
  returning c.last_no into v_no;
  return v_prefix || '-' || v_year || '-' || lpad(v_no::text, greatest(6, length(v_no::text)), '0');
end
$$;

-- ---------------------------------------------------------------------------
-- Approvals (maker-checker): large discounts, refunds, receipt cancellations,
-- large charge reversals. Whoever asks can never be the one who approves.
-- ---------------------------------------------------------------------------
create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  kind public.approval_kind not null,
  status public.approval_status not null default 'pending',
  student_id uuid not null references public.students (id),
  amount numeric(12, 2) check (amount > 0),
  receipt_id uuid references public.receipts (id),
  entry_id uuid, -- reverse_entry: the ledger row (foreign key below)
  payload jsonb not null default '{}'::jsonb,
  reason text not null check (btrim(reason) <> ''),
  requested_by uuid not null,
  requested_at timestamptz not null default now(),
  decided_by uuid,
  decided_at timestamptz,
  decision_note text,
  check ((status = 'pending') = (decided_at is null)),
  check ((decided_at is null) = (decided_by is null)),
  check (status in ('pending', 'withdrawn') or decided_by <> requested_by),
  check (status <> 'withdrawn' or decided_by = requested_by)
);

create index approvals_pending_idx on public.approvals (requested_at) where status = 'pending';
create index approvals_student_idx on public.approvals (student_id);

create trigger approvals_no_delete
  before delete on public.approvals
  for each row execute function public.forbid_change();
create trigger approvals_audit
  after insert or update on public.approvals
  for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------------
-- The ledger
-- ---------------------------------------------------------------------------
create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique, -- posting order
  student_id uuid not null references public.students (id),
  kind public.entry_kind not null,
  amount numeric(12, 2) not null check (amount > 0),
  is_reversal boolean not null default false,
  -- What this row adds to the student's balance (positive: owes more).
  signed_amount numeric(12, 2) generated always as (
    amount
    * (case when kind in ('charge', 'refund') then 1 else -1 end)
    * (case when is_reversal then -1 else 1 end)
  ) stored,
  -- Every row sits on one installment, so installment balances always add up to the student's.
  installment_id uuid not null,
  fee_head_id uuid not null references public.fee_heads (id),
  receipt_id uuid,
  reverses_id uuid unique references public.ledger_entries (id),
  approval_id uuid references public.approvals (id),
  import_batch_id uuid, -- foreign key added with the import tables
  entry_date date not null default public.today_dhaka(),
  note text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (installment_id, student_id) references public.student_installments (id, student_id),
  foreign key (receipt_id, student_id) references public.receipts (id, student_id),
  check (is_reversal = (reverses_id is not null)),
  check ((kind in ('payment', 'refund')) = (receipt_id is not null)),
  check (kind <> 'discount' or is_reversal or btrim(coalesce(note, '')) <> '')
);

create index ledger_student_idx on public.ledger_entries (student_id, seq);
create index ledger_installment_idx on public.ledger_entries (installment_id);
create index ledger_receipt_idx on public.ledger_entries (receipt_id);
create index ledger_entry_date_idx on public.ledger_entries (entry_date);

alter table public.approvals
  add constraint approvals_entry_id_fkey foreign key (entry_id) references public.ledger_entries (id);

-- A reversal must mirror the row it reverses exactly, and a reversal is never reversed.
create function public.ledger_check_reversal()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  o public.ledger_entries;
begin
  if new.reverses_id is null then
    return new;
  end if;
  select * into o from public.ledger_entries where id = new.reverses_id;
  if o.is_reversal then
    raise exception 'a reversal cannot itself be reversed' using errcode = 'P0001';
  end if;
  if (new.student_id, new.kind, new.amount, new.installment_id, new.fee_head_id, new.receipt_id)
     is distinct from (o.student_id, o.kind, o.amount, o.installment_id, o.fee_head_id, o.receipt_id) then
    raise exception 'a reversal must match the entry it reverses' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger ledger_check_reversal
  before insert on public.ledger_entries
  for each row execute function public.ledger_check_reversal();
create trigger ledger_no_change
  before update or delete on public.ledger_entries
  for each row execute function public.forbid_change();
create trigger ledger_no_truncate
  before truncate on public.ledger_entries
  for each statement execute function public.forbid_change();

create trigger fee_heads_audit
  after insert or update or delete on public.fee_heads
  for each row execute function public.audit_trigger();
create trigger fee_plans_audit
  after insert or update or delete on public.fee_plans
  for each row execute function public.audit_trigger();
create trigger fee_plan_installments_audit
  after insert or update or delete on public.fee_plan_installments
  for each row execute function public.audit_trigger();
create trigger fee_plan_items_audit
  after insert or update or delete on public.fee_plan_items
  for each row execute function public.audit_trigger();
create trigger student_installments_audit
  after update or delete on public.student_installments
  for each row execute function public.audit_trigger();

-- ---------------------------------------------------------------------------
-- Balances. security_invoker: callers only see the rows their policies allow.
-- ---------------------------------------------------------------------------
create view public.student_balances
with (security_invoker = true)
as
select
  s.id as student_id,
  coalesce(sum(e.signed_amount) filter (where e.kind = 'charge'), 0)::numeric(12, 2) as charged,
  coalesce(-sum(e.signed_amount) filter (where e.kind = 'discount'), 0)::numeric(12, 2) as discounted,
  coalesce(-sum(e.signed_amount) filter (where e.kind = 'payment'), 0)::numeric(12, 2) as paid,
  coalesce(sum(e.signed_amount) filter (where e.kind = 'refund'), 0)::numeric(12, 2) as refunded,
  coalesce(sum(e.signed_amount), 0)::numeric(12, 2) as balance
from public.students s
left join public.ledger_entries e on e.student_id = s.id
group by s.id;

-- status: paid | overdue | partly_paid | due | cancelled (every charge on it reversed)
create view public.installment_balances
with (security_invoker = true)
as
select
  i.id as installment_id,
  i.student_id,
  i.seq,
  i.label,
  i.due_on,
  t.charged,
  t.discounted,
  t.paid,
  t.refunded,
  t.balance,
  case
    when t.charged <= 0 then 'cancelled'
    when t.balance <= 0 then 'paid'
    when i.due_on < public.today_dhaka() then 'overdue'
    when t.paid - t.refunded > 0 then 'partly_paid'
    else 'due'
  end as status
from public.student_installments i
cross join lateral (
  select
    coalesce(sum(e.signed_amount) filter (where e.kind = 'charge'), 0)::numeric(12, 2) as charged,
    coalesce(-sum(e.signed_amount) filter (where e.kind = 'discount'), 0)::numeric(12, 2) as discounted,
    coalesce(-sum(e.signed_amount) filter (where e.kind = 'payment'), 0)::numeric(12, 2) as paid,
    coalesce(sum(e.signed_amount) filter (where e.kind = 'refund'), 0)::numeric(12, 2) as refunded,
    coalesce(sum(e.signed_amount), 0)::numeric(12, 2) as balance
  from public.ledger_entries e
  where e.installment_id = i.id
) t;
