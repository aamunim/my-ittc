-- MY ITTC: foundation — types, helpers, campuses, settings, staff roles, audit log.
-- Every function sets search_path = '' and names objects with their schema.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.staff_role as enum ('super_admin', 'accounts', 'cashier', 'viewer');
create type public.student_status as enum ('active', 'completed', 'dropped', 'archived');
create type public.entry_kind as enum ('charge', 'discount', 'payment', 'refund');
create type public.payment_method as enum ('cash', 'bank', 'bkash', 'nagad', 'rocket', 'card', 'online', 'other');
create type public.receipt_kind as enum ('payment', 'refund');
create type public.approval_kind as enum ('discount', 'refund', 'cancel_receipt', 'reverse_entry');
create type public.approval_status as enum ('pending', 'approved', 'rejected', 'withdrawn');
create type public.gateway_charge_payer as enum ('institute', 'student');

-- ---------------------------------------------------------------------------
-- Small helpers
-- ---------------------------------------------------------------------------

-- Today's date in Bangladesh, whatever the server's time zone.
create function public.today_dhaka()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Dhaka')::date
$$;

-- '01712345678', '+8801712345678', '8801712345678', '017-1234 5678' -> '01712345678'.
-- Anything that is not a Bangladeshi mobile number -> null.
create function public.normalize_bd_phone(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when d ~ '^(88)?01[3-9][0-9]{8}$' then '0' || right(d, 10) end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) s
$$;

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- created_by always names whoever really created the row, whatever the client sends.
create function public.stamp_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
  else
    new.created_by := old.created_by;
  end if;
  return new;
end
$$;

-- Attached to tables whose rows must never change or disappear (ledger, audit log ...).
create function public.forbid_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% rows cannot be %d', tg_table_name, lower(tg_op)
    using errcode = 'P0001', hint = 'Post a reversing entry instead.';
end
$$;

-- ---------------------------------------------------------------------------
-- Campuses (one today; the column is everywhere so more can come later)
-- ---------------------------------------------------------------------------
create table public.campuses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9-]{1,16}$'),
  name text not null check (btrim(name) <> ''),
  created_at timestamptz not null default now()
);

insert into public.campuses (code, name) values ('MAIN', 'ITTC');

create function public.default_campus_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.campuses order by created_at, id limit 1
$$;

-- ---------------------------------------------------------------------------
-- Settings (exactly one row)
-- ---------------------------------------------------------------------------
create table public.app_settings (
  id boolean primary key default true check (id),
  -- Whether students may pay part of an installment online. Staff can always take part payments.
  partial_payment_enabled boolean not null default true,
  gateway_charge_payer public.gateway_charge_payer not null default 'institute',
  late_fee_enabled boolean not null default false,
  late_fee_amount numeric(12, 2) not null default 0 check (late_fee_amount >= 0),
  late_fee_grace_days integer not null default 0 check (late_fee_grace_days between 0 and 365),
  -- Discounts above this need a second person's approval (everyone, Super Admin included).
  discount_approval_threshold numeric(12, 2) not null default 2000 check (discount_approval_threshold >= 0),
  receipt_prefix text not null default 'ITTC' check (receipt_prefix ~ '^[A-Z0-9]{1,12}$'),
  -- Staff get their role only on a two-factor (aal2) session while this is on.
  require_staff_mfa boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

insert into public.app_settings default values;

create function public.app_settings_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end
$$;

create trigger app_settings_stamp
  before update on public.app_settings
  for each row execute function public.app_settings_stamp();

-- ---------------------------------------------------------------------------
-- Staff
-- ---------------------------------------------------------------------------
create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null check (btrim(full_name) <> ''),
  role public.staff_role not null,
  -- Not enforced yet: there is one campus. Enforce it before adding a second.
  campus_id uuid references public.campuses (id), -- null: every campus
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);

create trigger staff_created_by
  before insert or update on public.staff
  for each row execute function public.stamp_created_by();

-- The caller's staff role, or null (not staff, inactive, or not on a 2FA session when 2FA is required).
create function public.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select s.role
  from public.staff s
  where s.user_id = auth.uid()
    and s.active
    and (
      not (select a.require_staff_mfa from public.app_settings a)
      or coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    )
$$;

create function public.is_staff()
returns boolean
language sql
stable
set search_path = ''
as $$
  select public.current_staff_role() is not null
$$;

create function public.has_staff_role(variadic roles public.staff_role[])
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(public.current_staff_role() = any (roles), false)
$$;

-- Raise unless the caller has one of the roles. Used at the top of every RPC.
create function public.require_staff_role(variadic roles public.staff_role[])
returns public.staff_role
language plpgsql
stable
set search_path = ''
as $$
declare
  v_role public.staff_role := public.current_staff_role();
begin
  if v_role is null or not (v_role = any (roles)) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  return v_role;
end
$$;

-- ---------------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  action text not null,
  table_name text,
  row_id text,
  old_data jsonb,
  new_data jsonb
);

create index audit_log_row_idx on public.audit_log (table_name, row_id);
create index audit_log_at_idx on public.audit_log (at desc);

create trigger audit_log_no_update
  before update or delete on public.audit_log
  for each row execute function public.forbid_change();
create trigger audit_log_no_truncate
  before truncate on public.audit_log
  for each statement execute function public.forbid_change();

-- AFTER trigger. Optional argument: the key column (default 'id').
create function public.audit_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and v_old = v_new then
    return null;
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, old_data, new_data)
  values (
    auth.uid(),
    tg_op,
    tg_table_name,
    coalesce(v_new, v_old) ->> coalesce(tg_argv[0], 'id'),
    v_old,
    v_new
  );
  return null;
end
$$;

create trigger app_settings_audit
  after update on public.app_settings
  for each row execute function public.audit_trigger('id');
create trigger staff_audit
  after insert or update or delete on public.staff
  for each row execute function public.audit_trigger('user_id');
create trigger campuses_audit
  after insert or update or delete on public.campuses
  for each row execute function public.audit_trigger();
