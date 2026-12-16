-- MY ITTC: the extra numbers behind the redesigned reports page, in one staff-only RPC.
-- Money is counted as in report_collection(): receipts that are not cancelled and not imported,
-- by their day in Asia/Dhaka. Dues leave out archived students, as report_dues() does.
--   * prev: the same length of time just before, for the comparison and the dashed line.
--   * by_course: per course, its students' fee, what is paid, what is owed and overdue, and
--     what came in during the range.
--   * aging: each student's overdue money (never above what they owe, as in report_dues), by how
--     long their oldest overdue installment has been overdue.
--   * discounts: discounts written during the range, and how much of it came from each rule.
--   * money_back: refunds paid and receipts cancelled during the range.
--   * staff: per staff member, receipts taken, cancelled, paper copies matched, and the days
--     they took cash, of which how many have no cash closing. Receipts of a staff member whose
--     account is gone still count, without a name.

create function public.report_insights(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.today_dhaka();
  v_len integer;
  v_prev_from date;
  v_prev_to date;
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
  v_len := p_to - p_from;
  v_prev_to := p_from - 1;
  v_prev_from := v_prev_to - v_len;
  v_start := p_from::timestamp at time zone 'Asia/Dhaka';
  v_end := (p_to + 1)::timestamp at time zone 'Asia/Dhaka';

  with r as (
    select x.id, x.kind, x.amount, x.method, x.received_by, x.student_id,
      (x.received_at at time zone 'Asia/Dhaka')::date as day
    from public.receipts x
    where x.kind in ('payment', 'refund')
      and x.cancelled_at is null
      and x.import_batch_id is null
      and x.received_at >= v_prev_from::timestamp at time zone 'Asia/Dhaka'
      and x.received_at < v_end
  ),
  cur as (select * from r where r.day >= p_from),
  prev as (select * from r where r.day <= v_prev_to),
  owing as (
    select s.id, s.course_id, b.balance
    from public.students s
    join public.student_balances b on b.student_id = s.id
    where s.status <> 'archived' and b.balance > 0
  ),
  late as (
    select i.student_id, i.balance, v_today - i.due_on as days
    from public.installment_balances i
    where i.status = 'overdue' and i.balance > 0 and i.student_id in (select id from owing)
  ),
  late_by_student as (
    select o.id, o.course_id, least(coalesce(sum(l.balance), 0), o.balance) as overdue, max(l.days) as days
    from owing o left join late l on l.student_id = o.id
    group by o.id, o.course_id, o.balance
  ),
  disc as (
    select e.amount, e.is_reversal
    from public.ledger_entries e
    where e.kind = 'discount' and e.import_batch_id is null
      and e.created_at >= v_start and e.created_at < v_end
  ),
  rule_use as (
    -- Dated like the ledger: given now, or when its approval was decided.
    select u.rule_id, coalesce(a.approved_amount, u.amount) as amount
    from public.discount_rule_uses u
    left join public.approvals a on a.id = u.approval_id
    where (u.approval_id is null or a.status = 'approved')
      and coalesce(a.decided_at, u.created_at) >= v_start and coalesce(a.decided_at, u.created_at) < v_end
  ),
  mine as (
    -- Receipts each staff member took in the range, cancelled ones too.
    select x.id, x.kind, x.amount, x.method, x.received_by, x.cancelled_at,
      (x.received_at at time zone 'Asia/Dhaka')::date as day
    from public.receipts x
    where x.received_by is not null and x.import_batch_id is null
      and x.received_at >= v_start and x.received_at < v_end
  ),
  per_staff as (
    select m.received_by as user_id,
      count(*) filter (where m.kind = 'payment' and m.cancelled_at is null) as receipts,
      coalesce(sum(m.amount) filter (where m.kind = 'payment' and m.cancelled_at is null), 0) as paid,
      coalesce(sum(m.amount) filter (where m.kind = 'refund' and m.cancelled_at is null), 0) as refunded,
      count(*) filter (where m.cancelled_at is not null) as cancelled_count,
      coalesce(sum(m.amount) filter (where m.cancelled_at is not null), 0) as cancelled_amount,
      count(*) filter (where m.kind = 'payment' and m.cancelled_at is null and m.method <> 'online') as papers_total,
      count(*) filter (where m.kind = 'payment' and m.cancelled_at is null and m.method <> 'online'
        and exists (select 1 from public.receipt_paper_checks p where p.receipt_id = m.id)) as papers_checked,
      count(distinct m.day) filter (where m.method = 'cash' and m.cancelled_at is null) as cash_days,
      count(distinct m.day) filter (where m.method = 'cash' and m.cancelled_at is null
        and not exists (select 1 from public.cash_closings c where c.staff_id = m.received_by and c.day = m.day)) as unclosed_days
    from mine m
    group by m.received_by
  ),
  closings as (
    select c.staff_id as user_id, count(*) as closed_days, coalesce(sum(c.difference), 0) as difference
    from public.cash_closings c
    where c.day between p_from and p_to
    group by c.staff_id
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'today', v_today,
    'prev', jsonb_build_object(
      'from', v_prev_from,
      'to', v_prev_to,
      'paid', (select coalesce(sum(prev.amount), 0) from prev where prev.kind = 'payment'),
      'paid_count', (select count(*) from prev where prev.kind = 'payment'),
      'refunded', (select coalesce(sum(prev.amount), 0) from prev where prev.kind = 'refund'),
      'by_day', coalesce((
        select jsonb_agg(d order by d.day)
        from (
          select prev.day,
            coalesce(sum(prev.amount) filter (where prev.kind = 'payment'), 0) as paid,
            coalesce(sum(prev.amount) filter (where prev.kind = 'refund'), 0) as refunded
          from prev group by prev.day
        ) d
      ), '[]'::jsonb)
    ),
    'by_course', coalesce((
      select jsonb_agg(c order by c.fee desc, c.name nulls last)
      from (
        select co.id as course_id, co.name,
          count(s.id) as students,
          coalesce(sum(b.charged - b.discounted), 0) as fee,
          coalesce(sum(b.paid - b.refunded), 0) as paid,
          coalesce(sum(greatest(b.balance, 0)), 0) as due,
          coalesce(sum(l.overdue), 0) as overdue,
          coalesce((
            select sum(case when cur.kind = 'payment' then cur.amount else -cur.amount end)
            from cur join public.students s2 on s2.id = cur.student_id
            where s2.course_id is not distinct from co.id
          ), 0) as collected
        from (select id, name from public.courses union all select null::uuid, null::text) co
        left join public.students s on s.course_id is not distinct from co.id and s.status <> 'archived'
        left join public.student_balances b on b.student_id = s.id
        left join late_by_student l on l.id = s.id
        group by co.id, co.name
      ) c
      where c.students > 0 or c.collected <> 0
    ), '[]'::jsonb),
    'aging', jsonb_build_array(
      (select jsonb_build_object('bucket', 'd30', 'amount', coalesce(sum(l.overdue), 0), 'students', count(*))
        from late_by_student l where l.overdue > 0 and l.days <= 30),
      (select jsonb_build_object('bucket', 'd60', 'amount', coalesce(sum(l.overdue), 0), 'students', count(*))
        from late_by_student l where l.overdue > 0 and l.days between 31 and 60),
      (select jsonb_build_object('bucket', 'older', 'amount', coalesce(sum(l.overdue), 0), 'students', count(*))
        from late_by_student l where l.overdue > 0 and l.days > 60)
    ),
    'discounts', jsonb_build_object(
      'given', (select coalesce(sum(disc.amount), 0) from disc where not disc.is_reversal),
      'given_count', (select count(*) from disc where not disc.is_reversal),
      'reversed', (select coalesce(sum(disc.amount), 0) from disc where disc.is_reversal),
      'by_rule', coalesce((
        select jsonb_agg(x order by x.amount desc)
        from (
          select dr.id as rule_id, dr.name, count(*) as uses, sum(u.amount) as amount
          from rule_use u join public.discount_rules dr on dr.id = u.rule_id
          group by dr.id, dr.name
        ) x
      ), '[]'::jsonb)
    ),
    'money_back', jsonb_build_object(
      'refunded', (select coalesce(sum(cur.amount), 0) from cur where cur.kind = 'refund'),
      'refund_count', (select count(*) from cur where cur.kind = 'refund'),
      'cancelled', (select coalesce(sum(x.amount), 0) from public.receipts x
        where x.import_batch_id is null and x.cancelled_at >= v_start and x.cancelled_at < v_end),
      'cancelled_count', (select count(*) from public.receipts x
        where x.import_batch_id is null and x.cancelled_at >= v_start and x.cancelled_at < v_end)
    ),
    'staff', coalesce((
      select jsonb_agg(t order by t.paid desc, t.name nulls last)
      from (
        select ids.user_id, st.full_name as name, st.role,
          coalesce(p.receipts, 0) as receipts,
          coalesce(p.paid, 0) as paid,
          coalesce(p.refunded, 0) as refunded,
          coalesce(p.cancelled_count, 0) as cancelled_count,
          coalesce(p.cancelled_amount, 0) as cancelled_amount,
          coalesce(p.papers_total, 0) as papers_total,
          coalesce(p.papers_checked, 0) as papers_checked,
          coalesce(p.cash_days, 0) as cash_days,
          coalesce(p.unclosed_days, 0) as unclosed_days,
          coalesce(c.closed_days, 0) as closed_days,
          coalesce(c.difference, 0) as closing_difference
        from (select per_staff.user_id from per_staff union select closings.user_id from closings) ids
        left join public.staff st on st.user_id = ids.user_id
        left join per_staff p on p.user_id = ids.user_id
        left join closings c on c.user_id = ids.user_id
      ) t
    ), '[]'::jsonb)
  )
  into v_result;
  return v_result;
end
$$;

revoke execute on function public.report_insights(date, date) from public, anon;
grant execute on function public.report_insights(date, date) to authenticated;
