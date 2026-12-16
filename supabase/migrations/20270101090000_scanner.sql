-- MY ITTC: what the 2D barcode scanner reads.
--
-- 1. ID cards carry a QR with a random token (student_cards). Only the database knows which
--    student a token belongs to, so a card cannot be made up from a Student ID. A student has at
--    most one live card; printing again reuses it (a printer jam does not change the QR), and
--    revoking it (lost, damaged, details changed) makes every printed copy of it show as
--    cancelled when scanned. The next print then gets a new card with the next serial number.
--    verify_card() lets anyone check a card without signing in, like verify_receipt().
--
-- 2. The office copy of each receipt can be scanned at day end (receipt_paper_checks), so the
--    counter can see which receipts have no paper and which papers are not on its list.
--    close_cash() now keeps how many of the day's receipts had their paper checked.

create table public.student_cards (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students (id),
  serial integer not null check (serial >= 1),
  token text not null unique default encode(extensions.gen_random_bytes(12), 'hex') check (token ~ '^[0-9a-f]{24}$'),
  issued_at timestamptz not null default now(),
  issued_by uuid default auth.uid() references public.staff (user_id),
  revoked_at timestamptz,
  revoked_by uuid references public.staff (user_id),
  revoke_reason text check (revoke_reason in ('lost', 'damaged', 'changed', 'other')),
  revoke_note text check (revoke_note is null or length(revoke_note) <= 200),
  unique (student_id, serial),
  check ((revoked_at is null) = (revoke_reason is null))
);

-- One live card per student.
create unique index student_cards_live on public.student_cards (student_id) where revoked_at is null;

create trigger student_cards_audit
  after insert or update or delete on public.student_cards
  for each row execute function public.audit_trigger('id');

alter table public.student_cards enable row level security;
revoke all on public.student_cards from anon, authenticated;
grant select on public.student_cards to authenticated;
create policy student_cards_read on public.student_cards for select to authenticated
  using ((select public.is_staff()));

-- 'Abdur Rahman Khan' -> 'Abdur R. K.': enough to recognise, not enough to read out.
create function public._short_name(p_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select string_agg(case when w.n = 1 then w.word else left(w.word, 1) || '.' end, ' ' order by w.n)
  from unnest(regexp_split_to_array(btrim(p_name), '\s+')) with ordinality as w(word, n)
$$;

-- The live card of each student, made where there is none. Called when cards are printed.
create function public.ensure_student_cards(p_ids uuid[])
returns table (student_id uuid, serial integer, token text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_ids := public._bulk_ids(p_ids);
  -- Two prints at the same moment: the unique indexes keep one card, the other insert is skipped.
  insert into public.student_cards (student_id, serial)
  select s.id, coalesce((select max(c.serial) from public.student_cards c where c.student_id = s.id), 0) + 1
  from public.students s
  where s.id = any (v_ids)
    and not exists (select 1 from public.student_cards c where c.student_id = s.id and c.revoked_at is null)
  on conflict do nothing;
  return query
    select c.student_id, c.serial, c.token
    from public.student_cards c
    where c.student_id = any (v_ids) and c.revoked_at is null;
end
$$;

-- Revoke a student's live card. The next print makes a new one. Returns the revoked card's
-- serial, or null if the student had no live card.
create function public.revoke_student_card(p_student_id uuid, p_reason text, p_note text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_serial integer;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if p_reason is null or p_reason not in ('lost', 'damaged', 'changed', 'other') then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  if p_note is not null and length(btrim(p_note)) > 200 then
    raise exception 'note_too_long' using errcode = '22023';
  end if;
  if p_reason = 'other' and nullif(btrim(p_note), '') is null then
    raise exception 'note_required' using errcode = '22023';
  end if;
  perform 1 from public.students where id = p_student_id for update;
  if not found then
    raise exception 'student_not_found' using errcode = 'P0002';
  end if;
  update public.student_cards
  set revoked_at = now(), revoked_by = auth.uid(), revoke_reason = p_reason, revoke_note = nullif(btrim(p_note), '')
  where student_id = p_student_id and revoked_at is null
  returning serial into v_serial;
  return v_serial;
end
$$;

-- Public card check (the QR on an ID card opens /c/<token>). status: valid | revoked |
-- inactive (the card is live but the student is not studying now).
create function public.verify_card(p_token text)
returns table (
  status text,
  student_name text,
  course text,
  serial integer,
  issued_on date,
  revoked_on date
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case
      when c.revoked_at is not null then 'revoked'
      when s.status <> 'active' then 'inactive'
      else 'valid'
    end,
    public._short_name(s.full_name),
    co.name,
    c.serial,
    (c.issued_at at time zone 'Asia/Dhaka')::date,
    (c.revoked_at at time zone 'Asia/Dhaka')::date
  from public.student_cards c
  join public.students s on s.id = c.student_id
  left join public.courses co on co.id = s.course_id
  where p_token ~ '^[0-9a-f]{24}$'
    and c.token = p_token
$$;

-- ---------------------------------------------------------------------------
-- Office copies of receipts, checked at day end.
-- ---------------------------------------------------------------------------
create table public.receipt_paper_checks (
  receipt_id uuid primary key references public.receipts (id),
  checked_by uuid not null default auth.uid() references public.staff (user_id),
  checked_at timestamptz not null default now(),
  -- scan: the QR was read; manual: ticked by hand (the QR would not read).
  how text not null check (how in ('scan', 'manual'))
);

create index receipt_paper_checks_at on public.receipt_paper_checks (checked_at desc);

create trigger receipt_paper_checks_audit
  after insert or update or delete on public.receipt_paper_checks
  for each row execute function public.audit_trigger('receipt_id');

alter table public.receipt_paper_checks enable row level security;
revoke all on public.receipt_paper_checks from anon, authenticated;
grant select on public.receipt_paper_checks to authenticated;
create policy receipt_paper_checks_read on public.receipt_paper_checks for select to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts', 'cashier')));

-- Check a receipt's paper, by the token in its QR or (manual) by its id. Returns what the
-- receipt is, so the page can say whether it belongs on the list being checked; found=false if
-- no receipt has that token (the paper is not ours, or is fake).
create function public.check_receipt_paper(p_token text default null, p_receipt_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.receipts;
  v_check public.receipt_paper_checks;
  v_already boolean := false;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  if (p_token is null) = (p_receipt_id is null) then
    raise exception 'token_or_id' using errcode = '22023';
  end if;
  if p_token is not null then
    if p_token !~ '^[0-9a-f]{32}$' then
      return jsonb_build_object('found', false);
    end if;
    select * into r from public.receipts where verify_token = p_token;
  else
    select * into r from public.receipts where id = p_receipt_id;
  end if;
  if not found then
    return jsonb_build_object('found', false);
  end if;

  insert into public.receipt_paper_checks (receipt_id, how)
  values (r.id, case when p_token is null then 'manual' else 'scan' end)
  on conflict (receipt_id) do nothing
  returning * into v_check;
  if v_check.receipt_id is null then
    v_already := true;
    select * into v_check from public.receipt_paper_checks where receipt_id = r.id;
  end if;

  return jsonb_build_object(
    'found', true,
    'already', v_already,
    'receipt_id', r.id,
    'receipt_no', r.receipt_no,
    'kind', r.kind,
    'amount', r.amount,
    'method', r.method,
    'received_at', r.received_at,
    'received_by', r.received_by,
    'received_by_name', (select st.full_name from public.staff st where st.user_id = r.received_by),
    'cancelled', r.cancelled_at is not null,
    'imported', r.import_batch_id is not null,
    'student_id', r.student_id,
    'student_name', (select s.full_name from public.students s where s.id = r.student_id),
    'checked_at', v_check.checked_at,
    'checked_by_name', (select st.full_name from public.staff st where st.user_id = v_check.checked_by)
  );
end
$$;

-- Undo a check made by mistake: one's own, or anyone's for accounts and super admin.
create function public.uncheck_receipt_paper(p_receipt_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  delete from public.receipt_paper_checks
  where receipt_id = p_receipt_id
    and (checked_by = auth.uid() or public.has_staff_role('super_admin', 'accounts'));
  return found;
end
$$;

-- The day's closing keeps the paper count too: of the receipts this person wrote today (not
-- cancelled), how many had their office copy checked. Null on closings from before.
alter table public.cash_closings
  add column papers_total integer check (papers_total >= 0),
  add column papers_checked integer check (papers_checked >= 0 and papers_checked <= papers_total);

create or replace function public.close_cash(p_opening numeric, p_notes jsonb, p_note text default null)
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
  v_from timestamptz;
  v_total integer;
  v_checked integer;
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
  v_from := (v_today ->> 'day')::date::timestamp at time zone 'Asia/Dhaka';
  select count(*), count(pc.receipt_id)
    into v_total, v_checked
  from public.receipts r
  left join public.receipt_paper_checks pc on pc.receipt_id = r.id
  where r.received_by = auth.uid() and r.cancelled_at is null and r.import_batch_id is null
    and r.received_at >= v_from and r.received_at < v_from + interval '1 day';

  insert into public.cash_closings as c (staff_id, day, opening, cash_in, cash_out, expected, counted, notes, note, papers_total, papers_checked)
  values (
    auth.uid(), (v_today ->> 'day')::date, p_opening,
    (v_today ->> 'cash_in')::numeric, (v_today ->> 'cash_out')::numeric,
    p_opening + (v_today ->> 'cash_in')::numeric - (v_today ->> 'cash_out')::numeric,
    v_counted, p_notes, nullif(btrim(p_note), ''), v_total, v_checked
  )
  on conflict (staff_id, day) do update set
    opening = excluded.opening, cash_in = excluded.cash_in, cash_out = excluded.cash_out,
    expected = excluded.expected, counted = excluded.counted, notes = excluded.notes,
    note = excluded.note, papers_total = excluded.papers_total, papers_checked = excluded.papers_checked,
    closed_at = now()
  returning * into rc;
  return to_jsonb(rc);
end
$$;

revoke execute on function public._short_name(text) from public, anon, authenticated;
revoke execute on function public.ensure_student_cards(uuid[]) from public, anon;
revoke execute on function public.revoke_student_card(uuid, text, text) from public, anon;
revoke execute on function public.verify_card(text) from public;
revoke execute on function public.check_receipt_paper(text, uuid) from public, anon;
revoke execute on function public.uncheck_receipt_paper(uuid) from public, anon;
grant execute on function public.ensure_student_cards(uuid[]) to authenticated;
grant execute on function public.revoke_student_card(uuid, text, text) to authenticated;
grant execute on function public.verify_card(text) to anon, authenticated;
grant execute on function public.check_receipt_paper(text, uuid) to authenticated;
grant execute on function public.uncheck_receipt_paper(uuid) to authenticated;
