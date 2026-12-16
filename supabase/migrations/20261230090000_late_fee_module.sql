-- MY ITTC: late fees in the fee set-up module.
--
--   - An optional second step: a further late fee when an installment is still owing some
--     more days after its due date (app_settings.late_fee_tier2_amount, late_fee_tier2_days).
--     It is charged only on an installment whose first late fee stands (not waived).
--   - Who never gets a late fee (late_fee_exemptions): a student, everyone on a fee plan, a
--     course, or everyone who was given a discount under a rule.
--   - late_fee_preview(): what tonight's run will charge, and who it skips for an exemption,
--     worked out with the same rules as the run (_late_fee_candidates).
--   - late_fee_recent: charged and waived in the last 30 days.

-- ---------------------------------------------------------------------------
-- The second step
-- ---------------------------------------------------------------------------

alter table public.app_settings
  add column late_fee_tier2_amount numeric(12, 2),
  add column late_fee_tier2_days integer,
  add constraint app_settings_late_fee_tier2 check (
    (late_fee_tier2_amount is null and late_fee_tier2_days is null)
    or (late_fee_tier2_amount is not null and late_fee_tier2_days is not null and late_fee_tier2_amount > 0
        and late_fee_tier2_days between 1 and 365 and late_fee_tier2_days > late_fee_grace_days)
  );

grant update (late_fee_tier2_amount, late_fee_tier2_days) on public.app_settings to authenticated;

-- One row per installment and step.
alter table public.late_fee_charges
  add column tier smallint not null default 1 check (tier in (1, 2)),
  drop constraint late_fee_charges_pkey,
  add primary key (installment_id, tier);

-- ---------------------------------------------------------------------------
-- Exemptions
-- ---------------------------------------------------------------------------

create table public.late_fee_exemptions (
  id uuid primary key default gen_random_uuid(),
  student_id uuid unique references public.students (id) on delete cascade,
  fee_plan_id uuid unique references public.fee_plans (id) on delete cascade,
  course_id uuid unique references public.courses (id) on delete cascade,
  discount_rule_id uuid unique references public.discount_rules (id) on delete cascade,
  reason text check (reason is null or length(reason) <= 200),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (num_nonnulls(student_id, fee_plan_id, course_id, discount_rule_id) = 1)
);

create trigger late_fee_exemptions_audit
  after insert or update or delete on public.late_fee_exemptions
  for each row execute function public.audit_trigger();

alter table public.late_fee_exemptions enable row level security;
revoke all on public.late_fee_exemptions from anon, authenticated;
grant select, delete on public.late_fee_exemptions to authenticated;
grant insert (student_id, fee_plan_id, course_id, discount_rule_id, reason) on public.late_fee_exemptions to authenticated;
create policy late_fee_exemptions_read on public.late_fee_exemptions for select to authenticated
  using ((select public.is_staff()));
create policy late_fee_exemptions_insert on public.late_fee_exemptions for insert to authenticated
  with check ((select public.has_staff_role('super_admin', 'accounts')));
create policy late_fee_exemptions_delete on public.late_fee_exemptions for delete to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')));

-- ---------------------------------------------------------------------------
-- Who the run charges on a day, and who it skips for an exemption
-- ---------------------------------------------------------------------------

-- Every installment owing a late fee step on p_day, with the exemption that stops it (null:
-- it is charged). The run re-checks each under the student's lock before charging.
create function public._late_fee_candidates(p_day date)
returns table (installment_id uuid, student_id uuid, tier smallint, amount numeric, exempt text)
language sql
stable
set search_path = ''
as $$
  with a as (select * from public.app_settings limit 1),
  heads as (
    select (select id from public.fee_heads where code = 'LATE_FEE') as late,
           (select id from public.fee_heads where code = 'OPENING') as opening
  ),
  steps as (
    select 1::smallint as tier, a.late_fee_amount as amount, a.late_fee_grace_days as days from a
    where a.late_fee_enabled and a.late_fee_since is not null and a.late_fee_amount > 0
    union all
    select 2::smallint, a.late_fee_tier2_amount, a.late_fee_tier2_days from a
    where a.late_fee_enabled and a.late_fee_since is not null and a.late_fee_tier2_amount > 0
  ),
  owing as (
    select i.id, i.student_id, i.due_on, i.fee_plan_id, s.course_id
    from public.student_installments i
    join public.students s on s.id = i.student_id
    cross join a
    where s.status = 'active'
      and i.due_on >= a.late_fee_since
      and (select sum(e.signed_amount) from public.ledger_entries e where e.installment_id = i.id) > 0
      and (select sum(e.signed_amount) from public.ledger_entries e where e.student_id = i.student_id) > 0
      -- something other than an imported old balance was charged on it
      and exists (
        select 1 from public.ledger_entries e, heads
        where e.installment_id = i.id and e.kind = 'charge' and not e.is_reversal and e.fee_head_id <> heads.opening
      )
  )
  select o.id, o.student_id, st.tier, st.amount,
    case
      when exists (select 1 from public.late_fee_exemptions x where x.student_id = o.student_id) then 'student'
      when exists (select 1 from public.late_fee_exemptions x where x.fee_plan_id = o.fee_plan_id) then 'plan'
      when exists (select 1 from public.late_fee_exemptions x where x.course_id = o.course_id) then 'course'
      when exists (
        select 1 from public.late_fee_exemptions x
        join public.discount_rule_uses u on u.rule_id = x.discount_rule_id and u.student_id = o.student_id
        left join public.approvals ap on ap.id = u.approval_id
        where ap.id is null or ap.status in ('pending', 'approved')
      ) then 'rule'
    end
  from owing o
  cross join steps st
  cross join heads
  where heads.late is not null
    and o.due_on + st.days < p_day
    and not exists (select 1 from public.late_fee_charges c where c.installment_id = o.id and c.tier = st.tier)
    -- The second step only on top of a first that stands.
    and (st.tier = 1 or exists (
      select 1 from public.late_fee_charges c
      where c.installment_id = o.id and c.tier = 1
        and not exists (select 1 from public.ledger_entries r where r.reverses_id = c.entry_id)
    ))
$$;

revoke execute on function public._late_fee_candidates(date) from public, anon, authenticated;

-- The nightly run. Returns how many steps were charged and the total. Safe to run any number
-- of times: an installment gets each step at most once.
create or replace function public.apply_late_fees()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_head uuid := (select h.id from public.fee_heads h where h.code = 'LATE_FEE');
  v_today date := public.today_dhaka();
  v_count integer := 0;
  v_total numeric := 0;
  v_entry uuid;
  r record;
begin
  for r in
    select c.* from public._late_fee_candidates(v_today) c
    where c.exempt is null
    order by c.student_id, c.tier, c.installment_id
  loop
    -- The same lock as payments, so a payment at the counter and this never cross.
    perform 1 from public.students where id = r.student_id and status = 'active' for update;
    if not found then
      continue;
    end if;
    if exists (select 1 from public.late_fee_charges c where c.installment_id = r.installment_id and c.tier = r.tier) then
      continue;
    end if;
    -- Still owing on this installment (and overall: a credit elsewhere counts).
    if (select coalesce(sum(d.due), 0) from public._due_lines(r.student_id) d where d.installment_id = r.installment_id) <= 0
       or public._payable(r.student_id) <= 0 then
      continue;
    end if;
    v_entry := public._post(r.student_id, 'charge', r.amount, r.installment_id, v_head, null,
      case when r.tier = 1 then 'বিলম্ব ফি (নিজে থেকে)' else 'বিলম্ব ফি, দ্বিতীয় ধাপ (নিজে থেকে)' end, null);
    insert into public.late_fee_charges (installment_id, student_id, entry_id, amount, tier)
    values (r.installment_id, r.student_id, v_entry, r.amount, r.tier);
    v_count := v_count + 1;
    v_total := v_total + r.amount;
  end loop;

  return jsonb_build_object('count', v_count, 'amount', v_total);
end
$$;

-- What tonight's run (01:00 Dhaka, so tomorrow's date) will charge, and who it skips for an
-- exemption. For staff.
create function public.late_fee_preview()
returns table (
  installment_id uuid,
  student_id uuid,
  student_code text,
  full_name text,
  label text,
  due_on date,
  tier smallint,
  amount numeric,
  exempt text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'permission denied for late fee preview' using errcode = '42501';
  end if;
  return query
  select c.installment_id, c.student_id, s.student_code, s.full_name, i.label, i.due_on, c.tier, c.amount::numeric, c.exempt
  from public._late_fee_candidates(public.today_dhaka() + 1) c
  join public.students s on s.id = c.student_id
  join public.student_installments i on i.id = c.installment_id
  order by c.exempt nulls first, i.due_on, s.student_code, c.tier;
end
$$;

revoke execute on function public.late_fee_preview() from public, anon;
grant execute on function public.late_fee_preview() to authenticated;

-- Late fees of the last 30 days: charged, and how much of that was waived since.
create view public.late_fee_recent
with (security_invoker = true)
as
select
  count(*) as charged_count,
  coalesce(sum(c.amount), 0)::numeric(12, 2) as charged,
  coalesce(sum(c.amount) filter (where exists (select 1 from public.ledger_entries r where r.reverses_id = c.entry_id)), 0)::numeric(12, 2)
    as waived
from public.late_fee_charges c
where c.charged_on > public.today_dhaka() - 30;

revoke all on public.late_fee_recent from anon, authenticated;
grant select on public.late_fee_recent to authenticated;

-- ---------------------------------------------------------------------------
-- A discount rule for many students at once (the fee set-up's assign tab, right after giving
-- them a plan). Each gets the rule's amount on what they owe now: a percent rounded down to
-- a whole taka, or the fixed amount but no more than is due. Through give_rule_discount, so
-- the approval threshold and "always approve" apply to each. Returns
-- {"applied": n, "pending": n, "skipped": [{"student_id", "reason"}]}.
-- ---------------------------------------------------------------------------

create function public.bulk_give_rule_discount(
  p_ids uuid[],
  p_rule_id uuid,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.discount_rules;
  v_ids uuid[];
  s record;
  v_due numeric;
  v_amount numeric;
  v_one jsonb;
  v_applied integer := 0;
  v_pending integer := 0;
  v_skipped jsonb := '[]'::jsonb;
  v_result jsonb;
  v_replay jsonb;
  v_input jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_ids := public._bulk_ids(p_ids);
  v_input := jsonb_build_object('ids', v_ids, 'rule', p_rule_id);
  v_replay := public._claim_request(p_client_request_id, 'bulk_give_rule_discount');
  if v_replay is not null then
    if v_replay -> 'input' is distinct from v_input then
      raise exception 'request_id_reused' using errcode = 'P0001';
    end if;
    return v_replay - 'input';
  end if;

  select * into r from public.discount_rules where id = p_rule_id;
  if not found then
    raise exception 'discount_rule_not_found' using errcode = 'P0002';
  end if;
  if not r.active then
    raise exception 'discount_rule_inactive' using errcode = 'P0001';
  end if;

  for s in select id, status from public.students where id = any (v_ids) order by id loop
    if s.status = 'archived' then
      v_skipped := v_skipped || jsonb_build_object('student_id', s.id, 'reason', 'archived');
      continue;
    end if;
    perform public._lock_student(s.id);
    select least(coalesce(sum(d.due), 0), public._payable(s.id)) into v_due
    from public._due_lines(s.id) d
    where r.fee_head_id is null or d.fee_head_id = r.fee_head_id;
    v_amount := case when r.kind = 'percent' then floor(v_due * r.value / 100) else least(r.value, v_due) end;
    if v_amount <= 0 then
      v_skipped := v_skipped || jsonb_build_object('student_id', s.id, 'reason', 'nothing_due');
      continue;
    end if;
    v_one := public.give_rule_discount(s.id, r.id, v_amount, null, null);
    if v_one ->> 'status' = 'pending_approval' then
      v_pending := v_pending + 1;
    else
      v_applied := v_applied + 1;
    end if;
  end loop;

  v_result := jsonb_build_object('applied', v_applied, 'pending', v_pending, 'skipped', v_skipped);
  perform public._finish_request(p_client_request_id, v_result || jsonb_build_object('input', v_input));
  return v_result;
end
$$;

revoke execute on function public.bulk_give_rule_discount(uuid[], uuid, uuid) from public, anon;
grant execute on function public.bulk_give_rule_discount(uuid[], uuid, uuid) to authenticated;
