-- The fee set-up overview views.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier: any staff may read them
select tests.eq((select count(*) from public.fee_plan_stats), (
  select count(distinct fee_plan_id) from public.student_installments where fee_plan_id is not null), 'a row per plan in use');
select tests.eq((select sum(students) from public.fee_plan_stats)::bigint, (
  select count(*) from (select distinct student_id, fee_plan_id from public.student_installments where fee_plan_id is not null) x),
  'students per plan');
select tests.eq((select sum(balance) from public.fee_plan_stats), (
  select sum(b.balance) from public.installment_balances b
  join public.student_installments si on si.id = b.installment_id where si.fee_plan_id is not null), 'balance adds up');
select tests.eq((select sum(billed - paid) from public.fee_plan_stats), (select sum(balance) from public.fee_plan_stats),
  'billed less paid is the balance');
select tests.eq((select count(*) from public.fee_plan_stats where overdue > balance or overdue < 0), 0::bigint, 'overdue within balance');

select tests.eq((select count(*) from public.fee_head_usage), (select count(*) from public.fee_heads), 'a row per head');
select tests.eq((select sum(charged) from public.fee_head_usage), (
  select coalesce(sum(signed_amount), 0) from public.ledger_entries where kind = 'charge'), 'charges add up');
select tests.eq((select plans from public.fee_head_usage u join public.fee_heads h on h.id = u.fee_head_id where h.code = 'OPENING'),
  0::bigint, 'no plan carries the old balance');

select tests.eq((select count(*) from public.fee_plan_gaps g join public.students s on s.id = g.student_id where s.status <> 'active'),
  0::bigint, 'only active students');
select tests.eq((select count(*) from public.fee_plan_gaps g where g.gap = 'no_plan' and exists (
  select 1 from public.student_installments si where si.student_id = g.student_id and si.fee_plan_id is not null)),
  0::bigint, 'no_plan has no plan');
select tests.logout();

-- A student with a plan of another course shows up; moving them back clears it.
select tests.login('00000000-0000-0000-0000-0000000000a1');
create temp table gap_case as
select si.student_id, s.course_id as was, s.batch_id as was_batch,
  (select c.id from public.courses c where c.id <> s.course_id limit 1) as other
from public.student_installments si join public.students s on s.id = si.student_id
where si.fee_plan_id is not null and s.status = 'active'
limit 1;
select tests.eq((select count(*) from gap_case)::bigint, 1::bigint, 'found a student with a plan');
update public.students s set course_id = g.other, batch_id = null from gap_case g where s.id = g.student_id;
select tests.eq((select gap from public.fee_plan_gaps where student_id = (select student_id from gap_case)), 'other_course',
  'plan of another course');
update public.students s set course_id = g.was, batch_id = g.was_batch from gap_case g where s.id = g.student_id;
select tests.eq((select count(*) from public.fee_plan_gaps where student_id = (select student_id from gap_case)), 0::bigint,
  'back in its course');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000b9'); -- not staff: other students' rows stay hidden
select tests.eq((select count(*) from public.fee_plan_gaps where student_id not in (select public.my_student_ids())), 0::bigint,
  'only own rows');
select tests.logout();

select tests.login_anon();
select tests.throws($$select 1 from public.fee_plan_stats$$, 'permission denied%', 'stats not for anon');
select tests.throws($$select 1 from public.fee_head_usage$$, 'permission denied%', 'usage not for anon');
select tests.throws($$select 1 from public.fee_plan_gaps$$, 'permission denied%', 'gaps not for anon');
select tests.logout();

\echo '22_fee_overview: ok'
