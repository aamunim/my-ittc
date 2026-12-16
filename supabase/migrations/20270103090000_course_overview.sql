-- MY ITTC: numbers for the courses and batches page, one row per batch (and one per course for
-- students without a batch), for any staff member. Archived students are left out, as on the
-- dashboard; a student's overdue part never counts above what they owe.
--   students: not archived; active: of them, status 'active'
--   fee: charged less discounts; paid: paid less refunds; due: what is owed (balance above 0)
--   overdue: overdue installments, capped at the balance
--   collected_month: receipts (not cancelled, not imported) this calendar month in Asia/Dhaka

create function public.course_overview()
returns table (
  course_id uuid,
  batch_id uuid,
  students bigint,
  active bigint,
  fee numeric,
  paid numeric,
  due numeric,
  overdue numeric,
  collected_month numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.today_dhaka();
  v_month timestamptz := date_trunc('month', v_today)::timestamp at time zone 'Asia/Dhaka';
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');

  return query
  with st as (
    select s.id, s.course_id as cid, s.batch_id as bid, s.status,
      coalesce(b.charged - b.discounted, 0) as fee,
      coalesce(b.paid - b.refunded, 0) as paid,
      greatest(coalesce(b.balance, 0), 0) as due,
      least(coalesce((
        select sum(i.balance) from public.installment_balances i
        where i.student_id = s.id and i.status = 'overdue' and i.balance > 0
      ), 0), greatest(coalesce(b.balance, 0), 0)) as overdue
    from public.students s
    left join public.student_balances b on b.student_id = s.id
    where s.status <> 'archived'
  ),
  month_in as (
    select x.student_id, sum(case when x.kind = 'payment' then x.amount else -x.amount end) as amt
    from public.receipts x
    where x.cancelled_at is null and x.import_batch_id is null and x.received_at >= v_month
    group by x.student_id
  )
  select st.cid, st.bid,
    count(*),
    count(*) filter (where st.status = 'active'),
    sum(st.fee)::numeric,
    sum(st.paid)::numeric,
    sum(st.due)::numeric,
    sum(st.overdue)::numeric,
    coalesce(sum(m.amt), 0)::numeric
  from st
  left join month_in m on m.student_id = st.id
  group by st.cid, st.bid;
end
$$;

revoke execute on function public.course_overview() from public, anon;
grant execute on function public.course_overview() to authenticated;
