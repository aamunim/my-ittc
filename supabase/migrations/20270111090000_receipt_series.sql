-- Receipt numbers by series, the receipt register, and correcting a wrong receipt.
--
-- The accounting rules these follow:
--   * Every receipt number is given once, in order, and none is skipped. A number is taken
--     inside the same transaction as its receipt, so a payment that fails gives its number back.
--   * A super admin may start a new series (e.g. "from today, 50001"), with or without a
--     prefix, restarting every year or not. Numbers only move forward: a new series may never
--     give a number that was already given. The old series is closed, never deleted.
--   * A receipt is never changed or deleted. A wrong one is cancelled (it stays, with its
--     number, reason and reversing ledger rows) and a correct one is issued with the next
--     number, linked both ways ("instead of …" / "corrected by …").

-- ---------------------------------------------------------------------------
-- Series
-- ---------------------------------------------------------------------------
create table public.receipt_series (
  id uuid primary key default gen_random_uuid(),
  prefix text not null default '' check (prefix ~ '^[A-Z0-9]{0,12}$'),
  yearly_reset boolean not null,
  start_no integer not null check (start_no between 1 and 999999999),
  start_year integer not null,
  note text,
  started_at timestamptz not null default now(),
  started_by uuid,
  closed_at timestamptz,
  closed_by uuid,
  check (closed_at is not null or closed_by is null)
);

-- One series gives numbers at a time.
create unique index receipt_series_one_open on public.receipt_series ((true)) where closed_at is null;

create table public.receipt_series_counters (
  series_id uuid not null references public.receipt_series (id),
  year integer not null, -- 0 for a series that does not restart each year
  last_no integer not null,
  primary key (series_id, year)
);

create trigger receipt_series_audit
  after insert or update on public.receipt_series
  for each row execute function public.audit_trigger();
create trigger receipt_series_no_delete
  before delete on public.receipt_series
  for each row execute function public.forbid_change();
create trigger receipt_series_no_truncate
  before truncate on public.receipt_series
  for each statement execute function public.forbid_change();

alter table public.receipt_series enable row level security;
alter table public.receipt_series_counters enable row level security;
grant select on public.receipt_series to authenticated;
create policy receipt_series_read on public.receipt_series for select to authenticated
  using ((select public.is_staff()));
-- receipt_series_counters: no grants, no policies; only the functions below touch it.

-- How a number looks: PREFIX-YEAR-000123 for a yearly series, PREFIX-50001 otherwise
-- (without a prefix: 2026-000123 or 50001).
create function public._format_receipt_no(p_prefix text, p_yearly boolean, p_year integer, p_no integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_prefix <> '' then p_prefix || '-' else '' end
      || case when p_yearly then p_year::text || '-' || lpad(p_no::text, greatest(6, length(p_no::text)), '0')
              else p_no::text end
$$;

-- The first number a series gives in a year: its start number in the year it began, else 1.
create function public._series_first_no(s public.receipt_series, p_year integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when not s.yearly_reset or p_year = s.start_year then s.start_no else 1 end
$$;

-- ---------------------------------------------------------------------------
-- Receipts carry their place in the series, and the receipt they replace.
-- ---------------------------------------------------------------------------
alter table public.receipts
  add column series_id uuid references public.receipt_series (id),
  add column serial_year integer,
  add column serial_no integer,
  add column replaces_id uuid unique references public.receipts (id),
  add column reissued_by uuid, -- who issued a correcting receipt (received_by stays the original taker)
  add constraint receipts_serial_all check ((series_id is null) = (serial_no is null) and (series_id is null) = (serial_year is null)),
  add constraint receipts_serial_unique unique (series_id, serial_year, serial_no),
  add constraint receipts_replaces_not_self check (replaces_id <> id);

create index receipts_series_idx on public.receipts (series_id, serial_year, serial_no);

-- The series so far: one per prefix used until now (numbers restarting each year, from 1).
-- The prefix in Settings is the open one.
insert into public.receipt_series (prefix, yearly_reset, start_no, start_year, note, closed_at)
select p.prefix, true, 1,
       coalesce((select min(c.year) from public.receipt_counters c where c.prefix = p.prefix),
                extract(year from public.today_dhaka())::integer),
       'আগের নিয়মের নম্বর',
       case when p.prefix = (select a.receipt_prefix from public.app_settings a) then null else now() end
from (
  select c.prefix from public.receipt_counters c
  union
  select a.receipt_prefix from public.app_settings a
) p;

insert into public.receipt_series_counters (series_id, year, last_no)
select s.id, c.year, c.last_no
from public.receipt_counters c
join public.receipt_series s on s.prefix = c.prefix;

-- Place the receipts issued so far. Receipts are fixed once issued, so the guard (and the audit
-- of this one-time fill) is off only for this statement.
alter table public.receipts disable trigger receipts_guard;
alter table public.receipts disable trigger receipts_audit;
update public.receipts r
set series_id = s.id,
    serial_year = (regexp_match(r.receipt_no, '^[A-Z0-9]+-([0-9]{4})-([0-9]+)$'))[1]::integer,
    serial_no = (regexp_match(r.receipt_no, '^[A-Z0-9]+-([0-9]{4})-([0-9]+)$'))[2]::integer
from public.receipt_series s
where r.receipt_no ~ '^[A-Z0-9]+-[0-9]{4}-[0-9]+$'
  and s.prefix = (regexp_match(r.receipt_no, '^([A-Z0-9]+)-'))[1];
alter table public.receipts enable trigger receipts_guard;
alter table public.receipts enable trigger receipts_audit;

drop function public.next_receipt_no();
drop table public.receipt_counters;

-- The prefix now belongs to the series; the column stays for older readers but is not changed here.
revoke update (receipt_prefix) on public.app_settings from authenticated;

-- The next number of the open series. The number is noted for this transaction so the receipt
-- insert below can record its series and place.
create function public.next_receipt_no()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.receipt_series;
  v_year integer := extract(year from public.today_dhaka())::integer;
  v_key integer;
  v_no integer;
  v_text text;
begin
  -- A new series may be starting at this moment: once it commits, look again.
  for i in 1..3 loop
    select * into s from public.receipt_series where closed_at is null for share;
    exit when found;
  end loop;
  if s.id is null then
    raise exception 'no_open_receipt_series' using errcode = 'P0001';
  end if;
  v_key := case when s.yearly_reset then v_year else 0 end;
  insert into public.receipt_series_counters as c (series_id, year, last_no)
  values (s.id, v_key, public._series_first_no(s, v_year))
  on conflict (series_id, year) do update set last_no = c.last_no + 1
  returning c.last_no into v_no;
  v_text := public._format_receipt_no(s.prefix, s.yearly_reset, v_year, v_no);
  perform set_config('ittc.next_receipt', jsonb_build_object(
    'no', v_text, 'series_id', s.id, 'year', v_key, 'serial', v_no)::text, true);
  return v_text;
end
$$;

revoke execute on function public.next_receipt_no() from public, anon, authenticated;

-- Every receipt takes its number from next_receipt_no(), and its place in the series with it.
-- The receipt it replaces, if any, is set by reissue_receipt() for this one insert.
create function public.receipts_number()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v jsonb := nullif(current_setting('ittc.next_receipt', true), '')::jsonb;
  v_by uuid;
  v_at timestamptz;
begin
  if v is null or v ->> 'no' <> new.receipt_no then
    raise exception 'receipt_no_not_issued' using errcode = 'P0001';
  end if;
  new.series_id := (v ->> 'series_id')::uuid;
  new.serial_year := (v ->> 'year')::integer;
  new.serial_no := (v ->> 'serial')::integer;
  new.replaces_id := nullif(current_setting('ittc.replaces', true), '')::uuid;
  new.reissued_by := null;
  if new.replaces_id is not null then
    -- The money was taken when, and by whom, the wrong receipt says: the correcting receipt keeps
    -- that, so day-end cash counts do not move to whoever corrects it. Who corrected is kept apart.
    select r.received_by, r.received_at into v_by, v_at from public.receipts r where r.id = new.replaces_id;
    new.reissued_by := new.received_by;
    new.received_by := coalesce(v_by, new.received_by);
    new.received_at := v_at;
  end if;
  perform set_config('ittc.next_receipt', '', true);
  perform set_config('ittc.replaces', '', true);
  return new;
end
$$;

create trigger receipts_number
  before insert on public.receipts
  for each row execute function public.receipts_number();

-- ---------------------------------------------------------------------------
-- Start a new series (super admin, fresh authenticator code, a reason).
-- ---------------------------------------------------------------------------

-- The highest number of this shape already given, from receipts and from counters. A yearly
-- series only meets this year's numbers (next year it starts from 1, which no one has given).
create function public._series_highest(p_prefix text, p_yearly boolean, p_year integer)
returns integer
language sql
stable
set search_path = ''
as $$
  select greatest(
    (select max((regexp_match(r.receipt_no, x.re))[1]::bigint) from public.receipts r where r.receipt_no ~ x.re),
    (select max(c.last_no) from public.receipt_series s
       join public.receipt_series_counters c on c.series_id = s.id
       where s.prefix = p_prefix and s.yearly_reset = p_yearly
         and (not p_yearly or c.year = p_year))
  )::integer
  from (
    select '^' || case when p_prefix <> '' then p_prefix || '-' else '' end
        || case when p_yearly then p_year::text || '-' else '' end
        || '([0-9]+)$' as re
  ) x
$$;

create function public.start_receipt_series(
  p_prefix text,
  p_start integer,
  p_yearly boolean,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prefix text := upper(btrim(coalesce(p_prefix, '')));
  v_note text;
  v_year integer := extract(year from public.today_dhaka())::integer;
  v_high integer;
  v_old public.receipt_series;
  s public.receipt_series;
begin
  perform public.require_staff_role('super_admin');
  v_note := public._require_text(p_note, 'reason_required');
  if v_prefix !~ '^[A-Z0-9]{0,12}$' then
    raise exception 'invalid_prefix' using errcode = '22023';
  end if;
  if p_start is null or p_start < 1 or p_start > 999999999 or p_yearly is null then
    raise exception 'invalid_start' using errcode = '22023';
  end if;
  perform public._require_fresh_mfa();

  -- One change at a time, and no receipt takes a number from the old series meanwhile.
  perform pg_advisory_xact_lock(hashtextextended('receipt-series', 0));
  select * into v_old from public.receipt_series where closed_at is null for update;

  v_high := public._series_highest(v_prefix, p_yearly, v_year);
  if v_high is not null and p_start <= v_high then
    raise exception 'series_start_too_low' using errcode = 'P0001', detail = format('highest=%s', v_high);
  end if;

  if v_old.id is not null then
    update public.receipt_series set closed_at = now(), closed_by = auth.uid() where id = v_old.id;
  end if;
  insert into public.receipt_series (prefix, yearly_reset, start_no, start_year, note, started_by)
  values (v_prefix, p_yearly, p_start, v_year, v_note, auth.uid())
  returning * into s;

  return jsonb_build_object('series_id', s.id,
    'first_no', public._format_receipt_no(s.prefix, s.yearly_reset, v_year, s.start_no));
end
$$;

revoke execute on function public.start_receipt_series(text, integer, boolean, text) from public, anon;
grant execute on function public.start_receipt_series(text, integer, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- The register: per series and year, how many numbers were given, how many are missing.
-- ---------------------------------------------------------------------------
create function public.receipt_series_overview()
returns table (
  series_id uuid,
  prefix text,
  yearly_reset boolean,
  start_no integer,
  note text,
  started_at timestamptz,
  started_by uuid,
  closed_at timestamptz,
  year integer,
  first_no integer,
  last_no integer,
  first_text text,
  last_text text,
  issued bigint,
  cancelled bigint,
  live_amount numeric,
  cancelled_amount numeric,
  missing bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  return query
  select s.id, s.prefix, s.yearly_reset, s.start_no, s.note, s.started_at, s.started_by, s.closed_at,
         c.year, f.first_no, c.last_no,
         public._format_receipt_no(s.prefix, s.yearly_reset, c.year, f.first_no),
         public._format_receipt_no(s.prefix, s.yearly_reset, c.year, c.last_no),
         coalesce(r.issued, 0), coalesce(r.cancelled, 0),
         coalesce(r.live_amount, 0), coalesce(r.cancelled_amount, 0),
         greatest(0, (c.last_no - f.first_no + 1) - coalesce(r.issued, 0))
  from public.receipt_series s
  join public.receipt_series_counters c on c.series_id = s.id
  cross join lateral (select public._series_first_no(s, c.year) as first_no) f
  left join lateral (
    select count(*) as issued,
           count(*) filter (where x.cancelled_at is not null) as cancelled,
           sum(case when x.kind = 'refund' then -x.amount else x.amount end) filter (where x.cancelled_at is null) as live_amount,
           sum(x.amount) filter (where x.cancelled_at is not null) as cancelled_amount
    from public.receipts x
    where x.series_id = s.id and x.serial_year = c.year
  ) r on true
  order by s.started_at desc, c.year desc;
end
$$;

revoke execute on function public.receipt_series_overview() from public, anon;
grant execute on function public.receipt_series_overview() to authenticated;

-- Numbers given in a series and year that have no receipt, as ranges (at most 200).
create function public._receipt_gaps(p_series_id uuid, p_year integer)
returns table (from_no integer, to_no integer)
language sql
stable
set search_path = ''
as $$
  with b as (
    select public._series_first_no(s, p_year) as f, c.last_no as l
    from public.receipt_series s
    join public.receipt_series_counters c on c.series_id = s.id and c.year = p_year
    where s.id = p_series_id
  ),
  n as (
    select b.f - 1 as n from b
    union all
    select r.serial_no from public.receipts r, b
    where r.series_id = p_series_id and r.serial_year = p_year and r.serial_no between b.f and b.l
    union all
    select b.l + 1 from b
  ),
  w as (select n.n, lead(n.n) over (order by n.n) as nx from n)
  select (w.n + 1)::integer, (w.nx - 1)::integer from w where w.nx > w.n + 1 order by w.n limit 200
$$;

create function public.receipt_gaps(p_series_id uuid, p_year integer)
returns table (from_no integer, to_no integer, from_text text, to_text text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  return query
  select g.from_no, g.to_no,
         public._format_receipt_no(s.prefix, s.yearly_reset, p_year, g.from_no),
         public._format_receipt_no(s.prefix, s.yearly_reset, p_year, g.to_no)
  from public._receipt_gaps(p_series_id, p_year) g
  join public.receipt_series s on s.id = p_series_id;
end
$$;

revoke execute on function public._receipt_gaps(uuid, integer) from public, anon, authenticated;
revoke execute on function public.receipt_gaps(uuid, integer) from public, anon;
grant execute on function public.receipt_gaps(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- Correct a wrong receipt: cancel it (if not yet cancelled) and issue the right one, linked.
-- A receipt not yet cancelled: only a super admin, never their own receipt, with a fresh code
-- and a reason (as cancel_receipt_now). A receipt already cancelled (e.g. after an approval):
-- anyone who takes payments issues the right one.
-- ---------------------------------------------------------------------------
create function public.reissue_receipt(
  p_receipt_id uuid,
  p_reason text,
  p_student_id uuid,
  p_amount numeric,
  p_method public.payment_method,
  p_reference text default null,
  p_note text default null,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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

revoke execute on function public.reissue_receipt(uuid, text, uuid, numeric, public.payment_method, text, text, uuid) from public, anon;
grant execute on function public.reissue_receipt(uuid, text, uuid, numeric, public.payment_method, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- The nightly check also looks for missing receipt numbers.
-- ---------------------------------------------------------------------------
create or replace function public.run_integrity_check(p_by uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
    where coalesce(l.net, 0) <> case when r.cancelled_at is null then r.amount else 0 end
    order by r.received_at desc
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
    'receipt_series_no_delete'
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
