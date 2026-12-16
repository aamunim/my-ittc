-- Bank deposits: where the counter's cash went. The office's cash book counts cash taken at the
-- counter (cash receipts, less cash refunds, cancelled ones and imported ones left out) and the
-- money taken to the bank, so the panel can say how much cash the office should be holding.
--
-- bank_accounts: the institute's accounts (super admin and accounts keep the list).
-- bank_deposits: one row per deposit slip, written only through record_bank_deposit. A deposit
-- is never changed or deleted; a mistake is cancelled with a reason (cancel_bank_deposit), by
-- someone other than whoever recorded it (a super admin may cancel their own).
-- app_settings.cash_book_from / cash_book_opening: the day the cash book starts and the cash
-- in hand that morning, so cash from before MY ITTC is not counted as still in the drawer.

create table public.bank_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> '' and length(name) <= 80),
  -- The last digits of the account number, enough to tell accounts apart.
  account_hint text check (account_hint is null or length(account_hint) <= 40),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create trigger bank_accounts_audit
  after insert or update or delete on public.bank_accounts
  for each row execute function public.audit_trigger('id');

alter table public.bank_accounts enable row level security;
revoke all on public.bank_accounts from anon, authenticated;
grant select, insert on public.bank_accounts to authenticated;
grant update (name, account_hint, active, sort_order) on public.bank_accounts to authenticated;
create policy bank_accounts_read on public.bank_accounts for select to authenticated
  using ((select public.is_staff()));
create policy bank_accounts_insert on public.bank_accounts for insert to authenticated
  with check ((select public.has_staff_role('super_admin', 'accounts')));
create policy bank_accounts_update on public.bank_accounts for update to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));

create table public.bank_deposits (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.bank_accounts (id),
  deposit_date date not null,
  amount numeric(12, 2) not null check (amount > 0),
  slip_no text check (slip_no is null or length(slip_no) <= 60),
  note text check (note is null or length(note) <= 300),
  created_by uuid not null references public.staff (user_id),
  created_at timestamptz not null default now(),
  client_request_id uuid unique,
  cancelled_at timestamptz,
  cancelled_by uuid references public.staff (user_id),
  cancel_reason text check (cancel_reason is null or (btrim(cancel_reason) <> '' and length(cancel_reason) <= 300)),
  check ((cancelled_at is null) = (cancel_reason is null) and (cancelled_at is null) = (cancelled_by is null))
);

create index bank_deposits_date on public.bank_deposits (deposit_date desc);

-- Like a receipt: never deleted, and only the cancellation can be filled in, once.
create function public.bank_deposits_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_later constant text[] := array['cancelled_at', 'cancelled_by', 'cancel_reason'];
begin
  if tg_op = 'DELETE' then
    raise exception 'bank deposits cannot be deleted' using errcode = 'P0001', hint = 'Cancel the deposit instead.';
  end if;
  if (to_jsonb(new) - v_later) is distinct from (to_jsonb(old) - v_later)
     or (old.cancelled_at is not null and (new.cancelled_at, new.cancelled_by, new.cancel_reason)
                                         is distinct from (old.cancelled_at, old.cancelled_by, old.cancel_reason)) then
    raise exception 'bank deposits cannot be changed' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger bank_deposits_guard
  before update or delete on public.bank_deposits
  for each row execute function public.bank_deposits_guard();
create trigger bank_deposits_no_truncate
  before truncate on public.bank_deposits
  for each statement execute function public.bank_deposits_guard();
create trigger bank_deposits_audit
  after insert or update or delete on public.bank_deposits
  for each row execute function public.audit_trigger('id');

alter table public.bank_deposits enable row level security;
revoke all on public.bank_deposits from anon, authenticated;
grant select on public.bank_deposits to authenticated;
create policy bank_deposits_read on public.bank_deposits for select to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts', 'cashier')));

alter table public.app_settings
  add column cash_book_from date,
  add column cash_book_opening numeric(12, 2) not null default 0 check (cash_book_opening >= 0);

-- Record a deposit slip. Cashier and up. The date may be up to 31 days back, never ahead.
create function public.record_bank_deposit(
  p_account_id uuid,
  p_deposit_date date,
  p_amount numeric,
  p_slip_no text default null,
  p_note text default null,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev jsonb;
  rd public.bank_deposits;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  v_prev := public._claim_request(p_client_request_id, 'record_bank_deposit');
  if v_prev is not null then
    return v_prev || jsonb_build_object('replayed', true);
  end if;
  if p_amount is null or p_amount <= 0 or p_amount >= 10000000000 or p_amount <> round(p_amount, 2) then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if p_deposit_date is null or p_deposit_date > public.today_dhaka() or p_deposit_date < public.today_dhaka() - 31 then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  if not exists (select 1 from public.bank_accounts a where a.id = p_account_id and a.active) then
    raise exception 'unknown_account' using errcode = 'P0002';
  end if;
  insert into public.bank_deposits (account_id, deposit_date, amount, slip_no, note, created_by, client_request_id)
  values (
    p_account_id, p_deposit_date, p_amount,
    nullif(btrim(left(p_slip_no, 60)), ''), nullif(btrim(left(p_note, 300)), ''),
    auth.uid(), p_client_request_id
  )
  returning * into rd;
  return public._finish_request(p_client_request_id, jsonb_build_object('id', rd.id, 'replayed', false));
end
$$;

-- Cancel a deposit recorded by mistake. Accounts and super admin; not one's own (a super admin
-- may). The reason is kept.
create function public.cancel_bank_deposit(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rd public.bank_deposits;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if p_reason is null or btrim(p_reason) = '' then
    raise exception 'reason_required' using errcode = '22023';
  end if;
  select * into rd from public.bank_deposits d where d.id = p_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if rd.cancelled_at is not null then
    raise exception 'already_cancelled' using errcode = 'P0001';
  end if;
  if rd.created_by = auth.uid() and not public.has_staff_role('super_admin') then
    raise exception 'own_deposit' using errcode = 'P0001';
  end if;
  update public.bank_deposits
  set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = btrim(left(p_reason, 300))
  where id = p_id;
end
$$;

-- Where the cash book starts, and the cash in hand that morning. Super admin.
create function public.set_cash_book_start(p_from date, p_opening numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  if p_from is not null and p_from > public.today_dhaka() then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  if p_opening is null or p_opening < 0 or p_opening >= 10000000000 or p_opening <> round(p_opening, 2) then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  update public.app_settings set cash_book_from = p_from, cash_book_opening = case when p_from is null then 0 else p_opening end;
end
$$;

-- Cash moves per Dhaka day from p_start: cash taken, cash refunded, cash taken to the bank.
create function public._cash_moves(p_start date)
returns table (day date, cash_in numeric, cash_out numeric, deposited numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select (r.received_at at time zone 'Asia/Dhaka')::date,
         case when r.kind = 'payment' then r.amount else 0 end,
         case when r.kind = 'refund' then r.amount else 0 end,
         0::numeric
  from public.receipts r
  where r.method = 'cash' and r.cancelled_at is null and r.import_batch_id is null
    and r.received_at >= (p_start::timestamp at time zone 'Asia/Dhaka')
  union all
  select d.deposit_date, 0, 0, d.amount
  from public.bank_deposits d
  where d.cancelled_at is null and d.deposit_date >= p_start
$$;

-- The cash book for p_from..p_to (Dhaka days): per day the cash taken, the cash refunded, what
-- went to the bank and the cash that should be in hand at the end of the day; and the cash that
-- should be in hand now. Nothing before the cash book's start (cash_book_from) counts; the cash
-- in hand that morning (cash_book_opening) does.
create function public.cash_book(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.app_settings;
  v_start date;
  v_from date;
  v_before numeric;
  v_now numeric;
  v_days jsonb;
  v_last jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 400 then
    raise exception 'invalid_range' using errcode = '22023';
  end if;
  select * into s from public.app_settings;
  v_start := coalesce(s.cash_book_from, '2000-01-01'::date);
  v_from := greatest(p_from, v_start);

  select s.cash_book_opening + coalesce(sum(m.cash_in - m.cash_out - m.deposited), 0) into v_before
  from public._cash_moves(v_start) m where m.day < v_from;
  select s.cash_book_opening + coalesce(sum(m.cash_in - m.cash_out - m.deposited), 0) into v_now
  from public._cash_moves(v_start) m;

  select coalesce(jsonb_agg(jsonb_build_object(
           'day', d.day, 'cash_in', d.cash_in, 'cash_out', d.cash_out, 'deposited', d.deposited,
           'in_hand', d.in_hand
         ) order by d.day), '[]'::jsonb)
  into v_days
  from (
    select x.*, v_before + sum(x.cash_in - x.cash_out - x.deposited) over (order by x.day) as in_hand
    from (
      select g.day::date as day,
             coalesce(sum(m.cash_in), 0) as cash_in,
             coalesce(sum(m.cash_out), 0) as cash_out,
             coalesce(sum(m.deposited), 0) as deposited
      from generate_series(v_from, p_to, interval '1 day') g (day)
      left join public._cash_moves(v_from) m on m.day = g.day::date
      group by g.day
    ) x
  ) d;

  select to_jsonb(x) into v_last from (
    select d.deposit_date, d.amount, a.name as account
    from public.bank_deposits d join public.bank_accounts a on a.id = d.account_id
    where d.cancelled_at is null
    order by d.deposit_date desc, d.created_at desc
    limit 1
  ) x;

  return jsonb_build_object(
    'from', v_from,
    'to', p_to,
    'book_from', s.cash_book_from,
    'opening', s.cash_book_opening,
    'in_hand_before', v_before,
    'in_hand_now', v_now,
    'days', v_days,
    'last_deposit', v_last
  );
end
$$;

revoke execute on function public.bank_deposits_guard() from public, anon, authenticated;
revoke execute on function public._cash_moves(date) from public, anon, authenticated;
revoke execute on function public.record_bank_deposit(uuid, date, numeric, text, text, uuid) from public, anon;
revoke execute on function public.cancel_bank_deposit(uuid, text) from public, anon;
revoke execute on function public.set_cash_book_start(date, numeric) from public, anon;
revoke execute on function public.cash_book(date, date) from public, anon;
grant execute on function public.record_bank_deposit(uuid, date, numeric, text, text, uuid) to authenticated;
grant execute on function public.cancel_bank_deposit(uuid, text) to authenticated;
grant execute on function public.set_cash_book_start(date, numeric) to authenticated;
grant execute on function public.cash_book(date, date) to authenticated;
