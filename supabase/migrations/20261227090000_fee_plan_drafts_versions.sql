-- MY ITTC: fee plan drafts and versions.
--
-- Draft: a new plan can be saved switched off and never switched on yet (activated_at null).
-- Switched-off plans cannot be given to anyone (assign_fee_plan refuses them), so a draft is
-- safe to finish over several sittings. Switching it on stamps activated_at; from then on, off
-- means "switched off", not "draft".
--
-- Versions: every save keeps a copy of the plan as saved (name, course, installments with
-- their amounts), numbered from 1, with who saved it and when. Copies are never changed.

alter table public.fee_plans add column activated_at timestamptz;
-- Plans made before drafts existed were all in use from the start.
update public.fee_plans set activated_at = created_at;

create function public.fee_plans_activated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.active and new.activated_at is null then
    new.activated_at := now();
  end if;
  return new;
end
$$;

create trigger fee_plans_activated_at
  before insert or update of active on public.fee_plans
  for each row execute function public.fee_plans_activated_at();

create table public.fee_plan_versions (
  id uuid primary key default gen_random_uuid(),
  fee_plan_id uuid not null references public.fee_plans (id) on delete cascade,
  version integer not null check (version >= 1),
  name text not null,
  course_id uuid not null references public.courses (id),
  -- [{seq, label, due_offset_days, due_on, items: [{fee_head_id, amount}]}] in order
  installments jsonb not null check (jsonb_typeof(installments) = 'array'),
  total numeric not null, -- can pass numeric(12, 2): a plan adds many amounts
  saved_at timestamptz not null default now(),
  saved_by uuid default auth.uid(),
  unique (fee_plan_id, version)
);

create trigger fee_plan_versions_forbid_update
  before update on public.fee_plan_versions
  for each row execute function public.forbid_change();

alter table public.fee_plan_versions enable row level security;
revoke all on public.fee_plan_versions from anon, authenticated;
grant select on public.fee_plan_versions to authenticated;
create policy fee_plan_versions_read on public.fee_plan_versions for select to authenticated
  using ((select public.is_staff()));

-- The plan as it is now, as a version row's installments and total.
create function public._fee_plan_snapshot(p_fee_plan_id uuid, out installments jsonb, out total numeric)
language sql
stable
set search_path = ''
as $$
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'seq', fi.seq,
      'label', fi.label,
      'due_offset_days', fi.due_offset_days,
      'due_on', fi.due_on,
      'items', (
        select coalesce(jsonb_agg(jsonb_build_object('fee_head_id', x.fee_head_id, 'amount', x.amount) order by x.fee_head_id), '[]')
        from public.fee_plan_items x where x.plan_installment_id = fi.id
      )
    ) order by fi.seq), '[]'),
    coalesce((
      select sum(x.amount)
      from public.fee_plan_items x
      join public.fee_plan_installments i on i.id = x.plan_installment_id
      where i.fee_plan_id = p_fee_plan_id
    ), 0)
  from public.fee_plan_installments fi
  where fi.fee_plan_id = p_fee_plan_id
$$;

revoke execute on function public._fee_plan_snapshot(uuid) from public, anon, authenticated;

-- Every plan there is now is version 1.
insert into public.fee_plan_versions (fee_plan_id, version, name, course_id, installments, total, saved_at, saved_by)
select p.id, 1, p.name, p.course_id, s.installments, s.total, p.created_at, p.created_by
from public.fee_plans p
cross join lateral public._fee_plan_snapshot(p.id) s;

-- save_fee_plan keeps its checks and work; the new one around it adds drafts and versions.
alter function public.save_fee_plan(uuid, text, jsonb, uuid) rename to _save_fee_plan;
revoke execute on function public._save_fee_plan(uuid, text, jsonb, uuid) from public, anon, authenticated;

-- p_draft (new plans only): save it switched off, as a draft. An existing plan keeps its state.
create function public.save_fee_plan(
  p_course_id uuid,
  p_name text,
  p_installments jsonb,
  p_fee_plan_id uuid default null,
  p_draft boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan uuid;
  s record;
begin
  v_plan := public._save_fee_plan(p_course_id, p_name, p_installments, p_fee_plan_id);
  if p_fee_plan_id is null and coalesce(p_draft, false) then
    update public.fee_plans set active = false, activated_at = null where id = v_plan;
  end if;
  select * into s from public._fee_plan_snapshot(v_plan);
  insert into public.fee_plan_versions (fee_plan_id, version, name, course_id, installments, total)
  select v_plan, coalesce(max(v.version), 0) + 1, p.name, p.course_id, s.installments, s.total
  from public.fee_plans p
  left join public.fee_plan_versions v on v.fee_plan_id = p.id
  where p.id = v_plan
  group by p.id, p.name, p.course_id;
  return v_plan;
end
$$;

revoke execute on function public.save_fee_plan(uuid, text, jsonb, uuid, boolean) from public, anon;
grant execute on function public.save_fee_plan(uuid, text, jsonb, uuid, boolean) to authenticated;
