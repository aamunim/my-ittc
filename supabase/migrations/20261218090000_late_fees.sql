-- MY ITTC: late fees. Once a night, an installment still owing money some days after its due
-- date gets a late fee (fee head LATE_FEE) on that installment, once. Settings (super admin):
-- app_settings.late_fee_enabled, late_fee_amount, late_fee_grace_days.
--
-- Never charged:
--   - on installments due before the day late fees were switched on (late_fee_since)
--   - to students who are not active (archived, dropped, completed)
--   - on an installment that only carries an imported old balance (fee head OPENING)
--   - twice on one installment, even if the first was waived (reversed)

alter table public.app_settings
  add column late_fee_since date,
  add constraint app_settings_late_fee_amount check (not late_fee_enabled or late_fee_amount > 0);

-- Switching late fees on starts the count that day; nothing already overdue is charged.
create function public.app_settings_late_fee_since()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.late_fee_enabled and not old.late_fee_enabled then
    new.late_fee_since := public.today_dhaka();
  elsif not new.late_fee_enabled then
    new.late_fee_since := null;
  end if;
  return new;
end
$$;

create trigger app_settings_late_fee_since
  before update of late_fee_enabled on public.app_settings
  for each row execute function public.app_settings_late_fee_since();

-- One row per installment that was given a late fee.
create table public.late_fee_charges (
  installment_id uuid primary key,
  student_id uuid not null references public.students (id),
  entry_id uuid not null unique references public.ledger_entries (id),
  amount numeric(12, 2) not null check (amount > 0),
  charged_on date not null default public.today_dhaka(),
  created_at timestamptz not null default now(),
  foreign key (installment_id, student_id) references public.student_installments (id, student_id)
);

create index late_fee_charges_day_idx on public.late_fee_charges (charged_on desc);
create index late_fee_charges_student_idx on public.late_fee_charges (student_id);

alter table public.late_fee_charges enable row level security;
grant select on public.late_fee_charges to authenticated;
create policy late_fee_charges_read on public.late_fee_charges for select to authenticated
  using ((select public.is_staff()) or student_id in (select public.my_student_ids()));

-- The nightly run. Returns how many installments were charged and the total. Safe to run any
-- number of times: an installment is charged at most once.
create function public.apply_late_fees()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.app_settings;
  v_head uuid := (select h.id from public.fee_heads h where h.code = 'LATE_FEE');
  v_opening uuid := (select h.id from public.fee_heads h where h.code = 'OPENING');
  v_today date := public.today_dhaka();
  v_count integer := 0;
  v_entry uuid;
  r record;
begin
  select * into a from public.app_settings;
  if not a.late_fee_enabled or a.late_fee_since is null or a.late_fee_amount <= 0 or v_head is null then
    return jsonb_build_object('count', 0, 'amount', 0);
  end if;

  for r in
    select i.id as installment_id, i.student_id
    from public.student_installments i
    join public.students s on s.id = i.student_id
    where s.status = 'active'
      and i.due_on >= a.late_fee_since
      and i.due_on + a.late_fee_grace_days < v_today
      and not exists (select 1 from public.late_fee_charges c where c.installment_id = i.id)
      -- something other than an imported old balance was charged on it
      and exists (
        select 1 from public.ledger_entries e
        where e.installment_id = i.id and e.kind = 'charge' and not e.is_reversal and e.fee_head_id <> v_opening
      )
    order by i.student_id, i.due_on, i.seq
  loop
    -- The same lock as payments, so a payment at the counter and this never cross.
    perform 1 from public.students where id = r.student_id and status = 'active' for update;
    if not found then
      continue;
    end if;
    if exists (select 1 from public.late_fee_charges c where c.installment_id = r.installment_id) then
      continue;
    end if;
    -- Still owing on this installment (and overall: a credit elsewhere counts).
    if (select coalesce(sum(d.due), 0) from public._due_lines(r.student_id) d where d.installment_id = r.installment_id) <= 0
       or public._payable(r.student_id) <= 0 then
      continue;
    end if;
    v_entry := public._post(r.student_id, 'charge', a.late_fee_amount, r.installment_id, v_head, null,
      'বিলম্ব ফি (নিজে থেকে)', null);
    insert into public.late_fee_charges (installment_id, student_id, entry_id, amount)
    values (r.installment_id, r.student_id, v_entry, a.late_fee_amount);
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('count', v_count, 'amount', v_count * a.late_fee_amount);
end
$$;

revoke execute on function public.apply_late_fees() from public, anon, authenticated;
grant execute on function public.apply_late_fees() to service_role;

-- Every night at 01:00 Dhaka (19:00 UTC). pg_cron is available on every Supabase project; a
-- plain Postgres without it (the local tests) just skips the schedule.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('late-fees', '0 19 * * *', 'select public.apply_late_fees()');
  else
    raise notice 'pg_cron not available: late fees are not scheduled';
  end if;
end
$$;
