-- MY ITTC: read-only figures for the fee set-up overview. Nothing here writes or changes money;
-- the views read with the caller's rights (security_invoker), like the views they are built on.

-- Per plan: what its students were billed, what they paid, what is still owed and how much of
-- that is overdue. Every ledger row on an installment that came from the plan counts, late fees
-- included.
create view public.fee_plan_stats
with (security_invoker = true)
as
select
  si.fee_plan_id,
  count(distinct si.student_id) as students,
  coalesce(sum(b.charged - b.discounted), 0)::numeric(12, 2) as billed,
  coalesce(sum(b.paid - b.refunded), 0)::numeric(12, 2) as paid,
  coalesce(sum(b.balance), 0)::numeric(12, 2) as balance,
  coalesce(sum(b.balance) filter (where b.status = 'overdue'), 0)::numeric(12, 2) as overdue,
  count(distinct si.student_id) filter (where b.status = 'overdue') as overdue_students
from public.student_installments si
join public.installment_balances b on b.installment_id = si.id
where si.fee_plan_id is not null
group by si.fee_plan_id;

-- Per fee head: how many plans (switched on) use it and how much was charged on it in all.
create view public.fee_head_usage
with (security_invoker = true)
as
select
  h.id as fee_head_id,
  (
    select count(distinct fi.fee_plan_id)
    from public.fee_plan_items x
    join public.fee_plan_installments fi on fi.id = x.plan_installment_id
    join public.fee_plans p on p.id = fi.fee_plan_id
    where x.fee_head_id = h.id and p.active
  ) as plans,
  coalesce((
    select sum(e.signed_amount)
    from public.ledger_entries e
    where e.fee_head_id = h.id and e.kind = 'charge'
  ), 0)::numeric(12, 2) as charged
from public.fee_heads h;

-- Active students whose fees need a look:
--   no_plan:      in a course but no plan given (students brought in by import are left out:
--                 their old balance came without a plan)
--   other_course: has installments from a plan of another course (the course changed later)
create view public.fee_plan_gaps
with (security_invoker = true)
as
select s.id as student_id, s.student_code, s.full_name, s.course_id, s.batch_id, 'no_plan'::text as gap
from public.students s
where s.status = 'active'
  and s.course_id is not null
  and s.import_batch_id is null
  and not exists (
    select 1 from public.student_installments si where si.student_id = s.id and si.fee_plan_id is not null
  )
union all
select s.id, s.student_code, s.full_name, s.course_id, s.batch_id, 'other_course'
from public.students s
where s.status = 'active'
  and exists (
    select 1
    from public.student_installments si
    join public.fee_plans p on p.id = si.fee_plan_id
    where si.student_id = s.id and p.course_id is distinct from s.course_id
  );

revoke all on public.fee_plan_stats, public.fee_head_usage, public.fee_plan_gaps from anon, authenticated;
grant select on public.fee_plan_stats, public.fee_head_usage, public.fee_plan_gaps to authenticated;
