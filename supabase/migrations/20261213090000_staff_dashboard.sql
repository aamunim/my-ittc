-- MY ITTC: the numbers on the admin panel's dashboard, as two staff-only RPCs.
-- Like the money RPCs they run as the owner and first refuse anyone who is not staff on a 2FA
-- session; every staff role may read every student's balance anyway.

-- Money collected today and this month (Asia/Dhaka), what was paid back, what is owed, what is
-- overdue, and how many approvals wait. Counts receipts that are not cancelled and did not come
-- from an import (imported receipts are history, not collection). Collection is gross: refunds
-- paid out are reported beside it. Archived students are left out of what is owed, as in
-- staff_batch_dues, so the two add up.
create function public.staff_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.today_dhaka();
  v_day_start timestamptz := v_today::timestamp at time zone 'Asia/Dhaka';
  v_month_start timestamptz := date_trunc('month', v_today)::timestamp at time zone 'Asia/Dhaka';
  v_result jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');

  with collected as (
    select r.kind, r.amount, r.method, r.received_by, r.received_at
    from public.receipts r
    where r.kind in ('payment', 'refund')
      and r.cancelled_at is null
      and r.import_batch_id is null
      and r.received_at >= v_month_start
  )
  select jsonb_build_object(
    'today', v_today,
    'collected_today', (
      select jsonb_build_object(
        'amount', coalesce(sum(c.amount), 0),
        'count', count(*),
        'cash', coalesce(sum(c.amount) filter (where c.method = 'cash'), 0)
      )
      from collected c
      where c.kind = 'payment' and c.received_at >= v_day_start
    ),
    'collected_month', (
      select jsonb_build_object(
        'amount', coalesce(sum(c.amount), 0),
        'count', count(*),
        -- Online payments have no staff member who received them.
        'online', coalesce(sum(c.amount) filter (where c.received_by is null), 0)
      )
      from collected c
      where c.kind = 'payment'
    ),
    'refunded_today', (
      select jsonb_build_object(
        'amount', coalesce(sum(c.amount), 0),
        'cash', coalesce(sum(c.amount) filter (where c.method = 'cash'), 0)
      )
      from collected c
      where c.kind = 'refund' and c.received_at >= v_day_start
    ),
    'refunded_month', (
      select jsonb_build_object('amount', coalesce(sum(c.amount), 0))
      from collected c
      where c.kind = 'refund'
    ),
    'due', (
      select jsonb_build_object('amount', coalesce(sum(b.balance), 0), 'students', count(*))
      from public.student_balances b
      join public.students s on s.id = b.student_id
      where s.status <> 'archived' and b.balance > 0
    ),
    'overdue', (
      -- Per student, overdue never counts above what they owe in all, as in staff_batch_dues.
      select jsonb_build_object(
        'amount', coalesce(sum(least(l.amt, b.balance)), 0),
        'students', count(*)
      )
      from (
        select i.student_id, sum(i.balance) as amt
        from public.installment_balances i
        where i.status = 'overdue' and i.balance > 0
        group by i.student_id
      ) l
      join public.student_balances b on b.student_id = l.student_id
      join public.students s on s.id = l.student_id
      where s.status <> 'archived' and b.balance > 0
    ),
    'pending_approvals', (select count(*) from public.approvals a where a.status = 'pending')
  )
  into v_result;

  return v_result;
end
$$;

-- What each batch owes: students with something due, the total due and the part overdue.
-- Students without a course or batch are grouped under nulls. Archived students are left out.
-- A student's overdue part never counts above their total due.
create function public.staff_batch_dues()
returns table (
  course_id uuid,
  course_name text,
  batch_id uuid,
  batch_name text,
  students_due bigint,
  due_amount numeric,
  overdue_amount numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');

  return query
  with owing as (
    select s.id as sid, s.course_id as cid, s.batch_id as bid, b.balance as bal
    from public.students s
    join public.student_balances b on b.student_id = s.id
    where s.status <> 'archived' and b.balance > 0
  ),
  late as (
    select i.student_id as sid, sum(i.balance) as amt
    from public.installment_balances i
    where i.status = 'overdue' and i.balance > 0
    group by i.student_id
  )
  select
    c.id,
    c.name,
    bt.id,
    bt.name,
    count(*),
    sum(o.bal)::numeric,
    coalesce(sum(least(l.amt, o.bal)), 0)::numeric
  from owing o
  left join public.courses c on c.id = o.cid
  left join public.batches bt on bt.id = o.bid
  left join late l on l.sid = o.sid
  group by c.id, c.name, bt.id, bt.name
  order by c.name nulls last, bt.name nulls last;
end
$$;

grant execute on function public.staff_dashboard() to authenticated;
grant execute on function public.staff_batch_dues() to authenticated;
