-- MY ITTC: the admin panel's reports, as two staff-only RPCs. They count money exactly as
-- staff_dashboard() does, so the numbers agree:
--   * collection: receipts that are not cancelled and did not come from an import, by the day
--     they were received in Asia/Dhaka. Gross collection, with refunds beside it.
--   * dues: archived students left out; a student's overdue part never counts above their
--     total due.
-- Also fixes staff_batch_dues(): least(null, balance) is the balance in Postgres, so a student
-- with nothing overdue counted their whole balance as overdue in the dashboard's batch table.

-- Money received between two days (both included): totals, by method, by staff member (with the
-- cash each should hold), by day, and every receipt.
create function public.report_collection(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_result jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid_range' using errcode = '22023';
  end if;
  if p_to - p_from > 400 then
    raise exception 'range_too_long' using errcode = '22023';
  end if;
  v_start := p_from::timestamp at time zone 'Asia/Dhaka';
  v_end := (p_to + 1)::timestamp at time zone 'Asia/Dhaka';

  with r as (
    select x.id, x.receipt_no, x.kind, x.amount, x.method, x.received_at, x.received_by, x.student_id,
      (x.received_at at time zone 'Asia/Dhaka')::date as day
    from public.receipts x
    where x.kind in ('payment', 'refund')
      and x.cancelled_at is null
      and x.import_batch_id is null
      and x.received_at >= v_start and x.received_at < v_end
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'totals', (
      select jsonb_build_object(
        'paid', coalesce(sum(r.amount) filter (where r.kind = 'payment'), 0),
        'paid_count', count(*) filter (where r.kind = 'payment'),
        'refunded', coalesce(sum(r.amount) filter (where r.kind = 'refund'), 0),
        'refunded_count', count(*) filter (where r.kind = 'refund')
      )
      from r
    ),
    'cancelled_count', (
      select count(*) from public.receipts x
      where x.import_batch_id is null and x.cancelled_at is not null
        and x.received_at >= v_start and x.received_at < v_end
    ),
    'by_method', coalesce((
      select jsonb_agg(m order by m.paid desc)
      from (
        select r.method,
          coalesce(sum(r.amount) filter (where r.kind = 'payment'), 0) as paid,
          coalesce(sum(r.amount) filter (where r.kind = 'refund'), 0) as refunded
        from r group by r.method
      ) m
    ), '[]'::jsonb),
    'by_staff', coalesce((
      select jsonb_agg(t order by t.paid desc)
      from (
        select r.received_by as user_id, st.full_name as name,
          coalesce(sum(r.amount) filter (where r.kind = 'payment'), 0) as paid,
          coalesce(sum(r.amount) filter (where r.kind = 'refund'), 0) as refunded,
          coalesce(sum(r.amount) filter (where r.kind = 'payment' and r.method = 'cash'), 0)
            - coalesce(sum(r.amount) filter (where r.kind = 'refund' and r.method = 'cash'), 0) as cash
        from r left join public.staff st on st.user_id = r.received_by
        group by r.received_by, st.full_name
      ) t
    ), '[]'::jsonb),
    'by_day', coalesce((
      select jsonb_agg(d order by d.day desc)
      from (
        select r.day,
          count(*) filter (where r.kind = 'payment') as count,
          coalesce(sum(r.amount) filter (where r.kind = 'payment'), 0) as paid,
          coalesce(sum(r.amount) filter (where r.kind = 'refund'), 0) as refunded
        from r group by r.day
      ) d
    ), '[]'::jsonb),
    'receipts', coalesce((
      select jsonb_agg(x order by x.received_at desc)
      from (
        select r.id, r.receipt_no, r.kind, r.amount, r.method, r.received_at,
          s.student_code, s.full_name as student_name, st.full_name as staff_name
        from r
        join public.students s on s.id = r.student_id
        left join public.staff st on st.user_id = r.received_by
        order by r.received_at desc
        limit 3000
      ) x
    ), '[]'::jsonb),
    'receipt_total', (select count(*) from r)
  )
  into v_result;
  return v_result;
end
$$;

-- Who owes, optionally of one course or batch and only those with something overdue, most
-- overdue first; plus totals for the same students.
create function public.report_dues(
  p_course_id uuid default null,
  p_batch_id uuid default null,
  p_overdue_only boolean default false
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.today_dhaka();
  v_result jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');

  with owing as (
    select s.id, s.student_code, s.full_name, s.phone, s.guardian_phone, s.course_id, s.batch_id, b.balance
    from public.students s
    join public.student_balances b on b.student_id = s.id
    where s.status <> 'archived' and b.balance > 0
      and (p_course_id is null or s.course_id = p_course_id)
      and (p_batch_id is null or s.batch_id = p_batch_id)
  ),
  inst as (
    select i.student_id,
      sum(i.balance) filter (where i.status = 'overdue') as late,
      sum(i.balance) filter (where i.status = 'overdue' and i.due_on < v_today - 30) as late30,
      sum(i.balance) filter (where i.status <> 'overdue' and i.due_on <= v_today + 7) as soon,
      min(i.due_on) filter (where i.status = 'overdue') as oldest
    from public.installment_balances i
    where i.balance > 0 and i.student_id in (select id from owing)
    group by i.student_id
  ),
  rows as (
    select o.*,
      least(coalesce(n.late, 0), o.balance) as overdue,
      least(coalesce(n.late30, 0), o.balance) as overdue30,
      least(coalesce(n.soon, 0), o.balance) as due_soon,
      n.oldest,
      (select max(x.received_at) from public.receipts x
        where x.student_id = o.id and x.kind = 'payment' and x.cancelled_at is null) as last_paid_at
    from owing o left join inst n on n.student_id = o.id
  ),
  picked as (
    select * from rows where not coalesce(p_overdue_only, false) or overdue > 0
  )
  select jsonb_build_object(
    'today', v_today,
    'totals', (
      select jsonb_build_object(
        'due', coalesce(sum(p.balance), 0), 'students', count(*),
        'overdue', coalesce(sum(p.overdue), 0), 'overdue_students', count(*) filter (where p.overdue > 0),
        'overdue30', coalesce(sum(p.overdue30), 0), 'overdue30_students', count(*) filter (where p.overdue30 > 0),
        'due_soon', coalesce(sum(p.due_soon), 0), 'due_soon_students', count(*) filter (where p.due_soon > 0)
      )
      from picked p
    ),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id, 'student_code', p.student_code, 'full_name', p.full_name,
          'phone', p.phone, 'guardian_phone', p.guardian_phone,
          'course', c.name, 'batch', bt.name,
          'balance', p.balance, 'overdue', p.overdue, 'oldest_due_on', p.oldest, 'last_paid_at', p.last_paid_at)
        order by p.oldest nulls last, p.overdue desc, p.balance desc, p.student_code)
      from picked p
      left join public.courses c on c.id = p.course_id
      left join public.batches bt on bt.id = p.batch_id
    ), '[]'::jsonb)
  )
  into v_result;
  return v_result;
end
$$;

-- ---------------------------------------------------------------------------
-- Fix: nothing overdue is zero overdue, not the whole balance.
-- ---------------------------------------------------------------------------
create or replace function public.staff_batch_dues()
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
    coalesce(sum(least(coalesce(l.amt, 0), o.bal)), 0)::numeric
  from owing o
  left join public.courses c on c.id = o.cid
  left join public.batches bt on bt.id = o.bid
  left join late l on l.sid = o.sid
  group by c.id, c.name, bt.id, bt.name
  order by c.name nulls last, bt.name nulls last;
end
$$;

grant execute on function public.report_collection(date, date) to authenticated;
grant execute on function public.report_dues(uuid, uuid, boolean) to authenticated;
