-- MY ITTC: discount rules (sibling discount, merit scholarship, ...).
--
-- A rule is a named discount: a percent or a fixed amount, on one fee head or on all. The
-- discount form uses it to work out the amount (which staff may still change), and the
-- discount is given through give_rule_discount, which notes the rule's use. A rule marked
-- always_approve always waits for a second person, whatever the amount; otherwise the usual
-- approval threshold applies (give_discount does the work).

create table public.discount_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (btrim(name) <> '' and length(name) <= 60),
  note text check (note is null or length(note) <= 200),
  kind text not null check (kind in ('percent', 'fixed')),
  value numeric(12, 2) not null check (value > 0 and (kind <> 'percent' or value <= 100)),
  fee_head_id uuid references public.fee_heads (id), -- null: all heads
  always_approve boolean not null default false,
  active boolean not null default true,
  sort_order integer not null default 100,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create trigger discount_rules_audit
  after insert or update or delete on public.discount_rules
  for each row execute function public.audit_trigger();

alter table public.discount_rules enable row level security;
revoke all on public.discount_rules from anon, authenticated;
grant select on public.discount_rules to authenticated;
grant insert (name, note, kind, value, fee_head_id, always_approve, active, sort_order) on public.discount_rules to authenticated;
grant update (name, note, kind, value, fee_head_id, always_approve, active, sort_order) on public.discount_rules to authenticated;
create policy discount_rules_read on public.discount_rules for select to authenticated
  using ((select public.is_staff()));
create policy discount_rules_insert on public.discount_rules for insert to authenticated
  with check ((select public.has_staff_role('super_admin', 'accounts')));
create policy discount_rules_update on public.discount_rules for update to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));

-- Each discount given (or asked for) under a rule. Written only by give_rule_discount.
create table public.discount_rule_uses (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null references public.discount_rules (id),
  student_id uuid not null references public.students (id),
  amount numeric(12, 2) not null check (amount > 0),
  approval_id uuid references public.approvals (id), -- set when it waits for approval
  request_id uuid unique,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create index discount_rule_uses_rule_idx on public.discount_rule_uses (rule_id);
create index discount_rule_uses_student_idx on public.discount_rule_uses (student_id);

create trigger discount_rule_uses_forbid_update
  before update on public.discount_rule_uses
  for each row execute function public.forbid_change();

alter table public.discount_rule_uses enable row level security;
revoke all on public.discount_rule_uses from anon, authenticated;
grant select on public.discount_rule_uses to authenticated;
create policy discount_rule_uses_read on public.discount_rule_uses for select to authenticated
  using ((select public.is_staff()));

-- Per rule: how many students got it and how much, counting a use given straight away, or
-- approved (for the amount approved). Waiting ones are counted apart; refused or withdrawn
-- ones not at all.
create view public.discount_rule_stats
with (security_invoker = true)
as
select
  u.rule_id,
  count(distinct u.student_id) filter (where a.id is null or a.status = 'approved') as students,
  coalesce(sum(case when a.id is null then u.amount when a.status = 'approved' then coalesce(a.approved_amount, u.amount) end), 0)::numeric(12, 2)
    as given,
  count(*) filter (where a.status = 'pending') as pending
from public.discount_rule_uses u
left join public.approvals a on a.id = u.approval_id
group by u.rule_id;

revoke all on public.discount_rule_stats from anon, authenticated;
grant select on public.discount_rule_stats to authenticated;

-- A discount under a rule: the reason is the rule's name, the head the rule's head, and the
-- amount the one given (the form works it out from the rule; staff may change it).
-- Returns what give_discount returns: {"status": "applied"} or {"status": "pending_approval",
-- "approval_id": …}. A resend with the same request id gives the first answer back.
create function public.give_rule_discount(
  p_student_id uuid,
  p_rule_id uuid,
  p_amount numeric,
  p_note text default null,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.discount_rules;
  s public.students;
  v_reason text;
  v_due numeric;
  v_result jsonb;
  v_replay jsonb;
  v_id uuid;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  select * into r from public.discount_rules where id = p_rule_id;
  if not found then
    raise exception 'discount_rule_not_found' using errcode = 'P0002';
  end if;
  if not r.active then
    raise exception 'discount_rule_inactive' using errcode = 'P0001';
  end if;
  v_reason := 'ছাড়ের নিয়ম: ' || r.name || coalesce(' — ' || left(nullif(btrim(p_note), ''), 200), '');

  if not r.always_approve then
    v_result := public.give_discount(p_student_id, p_amount, v_reason, null, r.fee_head_id, p_client_request_id);
  else
    v_replay := public._claim_request(p_client_request_id, 'give_rule_discount');
    if v_replay is not null then
      return v_replay || '{"replayed": true}'::jsonb;
    end if;
    perform public._check_amount(p_amount);
    s := public._lock_student(p_student_id);
    select least(coalesce(sum(d.due), 0), public._payable(s.id)) into v_due
    from public._due_lines(s.id) d
    where r.fee_head_id is null or d.fee_head_id = r.fee_head_id;
    if p_amount > v_due then
      raise exception 'amount_exceeds_due' using errcode = 'P0001', detail = format('due=%s', v_due);
    end if;
    v_id := public._new_approval('discount', s.id, p_amount, v_reason, null, null,
      jsonb_build_object('installment_id', null, 'fee_head_id', r.fee_head_id));
    v_result := public._finish_request(p_client_request_id, jsonb_build_object('status', 'pending_approval', 'approval_id', v_id));
  end if;

  if not coalesce((v_result ->> 'replayed')::boolean, false) then
    insert into public.discount_rule_uses (rule_id, student_id, amount, approval_id, request_id)
    values (r.id, p_student_id, p_amount, (v_result ->> 'approval_id')::uuid, p_client_request_id)
    on conflict (request_id) do nothing;
  end if;
  return v_result;
end
$$;

revoke execute on function public.give_rule_discount(uuid, uuid, numeric, text, uuid) from public, anon;
grant execute on function public.give_rule_discount(uuid, uuid, numeric, text, uuid) to authenticated;
