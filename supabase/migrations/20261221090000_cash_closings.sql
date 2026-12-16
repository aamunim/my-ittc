-- Day-end cash count at the counter. A cashier counts the drawer and enters the notes; the
-- database works out what should be there (opening float + cash taken − cash refunded by that
-- person today) and keeps both, with the difference. One closing per person per Dhaka day;
-- closing again the same day (after more money came in) replaces it, and the audit log keeps
-- the earlier one. Rows are written only through close_cash; accounts and super admin see
-- everyone's, others only their own.

create table public.cash_closings (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff (user_id),
  day date not null,
  opening numeric(12, 2) not null default 0 check (opening >= 0),
  cash_in numeric(12, 2) not null check (cash_in >= 0),
  cash_out numeric(12, 2) not null check (cash_out >= 0),
  expected numeric(12, 2) not null,
  counted numeric(12, 2) not null check (counted >= 0),
  difference numeric(12, 2) generated always as (counted - expected) stored,
  -- {"1000": 15, "500": 14, ...}; the count of each note or coin, as typed.
  notes jsonb not null default '{}' check (jsonb_typeof(notes) = 'object' and pg_column_size(notes) <= 2000),
  note text check (note is null or length(note) <= 300),
  closed_at timestamptz not null default now(),
  unique (staff_id, day)
);

create index cash_closings_day on public.cash_closings (day desc);

create trigger cash_closings_audit
  after insert or update or delete on public.cash_closings
  for each row execute function public.audit_trigger('id');

alter table public.cash_closings enable row level security;
revoke all on public.cash_closings from anon, authenticated;
grant select on public.cash_closings to authenticated;
create policy cash_closings_read on public.cash_closings for select to authenticated
  using (staff_id = (select auth.uid()) or (select public.has_staff_role('super_admin', 'accounts')));

-- What the signed-in person's drawer should hold from today's work, before the opening float.
create function public.my_cash_today()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day date := public.today_dhaka();
  v_from timestamptz := v_day::timestamp at time zone 'Asia/Dhaka';
  v_in numeric;
  v_out numeric;
  v_count bigint;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  select coalesce(sum(amount) filter (where kind = 'payment'), 0),
         coalesce(sum(amount) filter (where kind = 'refund'), 0),
         count(*) filter (where kind = 'payment')
    into v_in, v_out, v_count
  from public.receipts
  where received_by = auth.uid() and method = 'cash' and cancelled_at is null
    and import_batch_id is null
    and received_at >= v_from and received_at < v_from + interval '1 day';
  return jsonb_build_object('day', v_day, 'cash_in', v_in, 'cash_out', v_out, 'receipts', v_count);
end
$$;

-- Close today's cash for the signed-in person. notes: count of each note, e.g. {"500": 4};
-- counted is worked out from them. Returns the saved closing.
create function public.close_cash(p_opening numeric, p_notes jsonb, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today jsonb;
  v_counted numeric := 0;
  v_key text;
  v_val jsonb;
  v_n numeric;
  rc public.cash_closings;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  if p_opening is null or p_opening < 0 or p_opening >= 10000000000 or p_opening <> round(p_opening, 2) then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if p_notes is null or jsonb_typeof(p_notes) <> 'object' then
    raise exception 'invalid_notes' using errcode = '22023';
  end if;
  -- Notes and coins of Bangladesh, plus "loose" for anything counted as a sum.
  for v_key, v_val in select * from jsonb_each(p_notes) loop
    if jsonb_typeof(v_val) <> 'number' then
      raise exception 'invalid_notes' using errcode = '22023';
    end if;
    v_n := v_val::text::numeric;
    if v_key = 'loose' then
      if v_n < 0 or v_n >= 10000000000 or v_n <> round(v_n, 2) then
        raise exception 'invalid_notes' using errcode = '22023';
      end if;
      v_counted := v_counted + v_n;
    elsif v_key in ('1000', '500', '200', '100', '50', '20', '10', '5', '2', '1') then
      if v_n < 0 or v_n > 100000 or v_n <> trunc(v_n) then
        raise exception 'invalid_notes' using errcode = '22023';
      end if;
      v_counted := v_counted + v_key::numeric * v_n;
    else
      raise exception 'invalid_notes' using errcode = '22023';
    end if;
  end loop;

  v_today := public.my_cash_today();
  insert into public.cash_closings as c (staff_id, day, opening, cash_in, cash_out, expected, counted, notes, note)
  values (
    auth.uid(), (v_today ->> 'day')::date, p_opening,
    (v_today ->> 'cash_in')::numeric, (v_today ->> 'cash_out')::numeric,
    p_opening + (v_today ->> 'cash_in')::numeric - (v_today ->> 'cash_out')::numeric,
    v_counted, p_notes, nullif(btrim(p_note), '')
  )
  on conflict (staff_id, day) do update set
    opening = excluded.opening, cash_in = excluded.cash_in, cash_out = excluded.cash_out,
    expected = excluded.expected, counted = excluded.counted, notes = excluded.notes,
    note = excluded.note, closed_at = now()
  returning * into rc;
  return to_jsonb(rc);
end
$$;

revoke execute on function public.my_cash_today() from public, anon;
revoke execute on function public.close_cash(numeric, jsonb, text) from public, anon;
grant execute on function public.my_cash_today() to authenticated;
grant execute on function public.close_cash(numeric, jsonb, text) to authenticated;
