-- Reports: report_collection and report_dues. Runs after 01-04 and reuses their data.
-- The main promise: the same numbers as the dashboard.

\set QUIET on
set client_min_messages = warning;

-- Who may: any staff member on a 2FA session; not students, not anon, not without 2FA.
select tests.login('00000000-0000-0000-0000-0000000000b1');
select tests.throws($$select public.report_collection(public.today_dhaka(), public.today_dhaka())$$, 'permission denied%',
  'a student gets no collection report');
select tests.throws($$select public.report_dues()$$, 'permission denied%', 'a student gets no dues report');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4', 'aal1');
select tests.throws($$select public.report_dues()$$, 'permission denied%', 'staff without 2FA get no report');
select tests.logout();
select tests.login_anon();
select tests.throws($$select public.report_dues()$$, 'permission denied%', 'anon gets no report');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws($$select public.report_collection(public.today_dhaka(), public.today_dhaka() - 1)$$, 'invalid_range',
  'a range must not end before it starts');
select tests.throws($$select public.report_collection(public.today_dhaka() - 500, public.today_dhaka())$$, 'range_too_long',
  'a range is at most about a year');

do $$
declare
  d jsonb := public.staff_dashboard();
  today date := public.today_dhaka();
  c jsonb;
  m jsonb;
  r jsonb;
  b jsonb;
begin
  -- Collection: today and this month agree with the dashboard.
  c := public.report_collection(today, today);
  perform tests.eq((c -> 'totals' ->> 'paid')::numeric, (d -> 'collected_today' ->> 'amount')::numeric, 'today: paid as dashboard');
  perform tests.eq((c -> 'totals' ->> 'paid_count')::int, (d -> 'collected_today' ->> 'count')::int, 'today: count as dashboard');
  perform tests.eq((c -> 'totals' ->> 'refunded')::numeric, (d -> 'refunded_today' ->> 'amount')::numeric, 'today: refunds as dashboard');
  perform tests.ok((c -> 'totals' ->> 'paid')::numeric > 0, 'there is collection today to check');
  m := public.report_collection(date_trunc('month', today)::date, today);
  perform tests.eq((m -> 'totals' ->> 'paid')::numeric, (d -> 'collected_month' ->> 'amount')::numeric, 'month: paid as dashboard');
  perform tests.eq((m -> 'totals' ->> 'refunded')::numeric, (d -> 'refunded_month' ->> 'amount')::numeric, 'month: refunds as dashboard');

  -- The parts add up to the totals.
  perform tests.eq((select sum((x ->> 'paid')::numeric) from jsonb_array_elements(c -> 'by_method') x),
    (c -> 'totals' ->> 'paid')::numeric, 'methods add up');
  perform tests.eq((select sum((x ->> 'paid')::numeric) from jsonb_array_elements(c -> 'by_staff') x),
    (c -> 'totals' ->> 'paid')::numeric, 'staff add up');
  perform tests.eq((select sum((x ->> 'paid')::numeric) from jsonb_array_elements(c -> 'by_day') x),
    (c -> 'totals' ->> 'paid')::numeric, 'days add up');
  perform tests.eq((select sum((x ->> 'cash')::numeric) from jsonb_array_elements(c -> 'by_staff') x),
    (select coalesce(sum((x ->> 'paid')::numeric - (x ->> 'refunded')::numeric), 0) from jsonb_array_elements(c -> 'by_method') x
      where x ->> 'method' = 'cash'), 'cash in hand is cash in minus cash out');
  perform tests.eq(jsonb_array_length(c -> 'receipts'), (c ->> 'receipt_total')::int, 'every receipt listed');
  perform tests.ok(not exists (select 1 from jsonb_array_elements(c -> 'receipts') x
    join public.receipts y on y.id = (x ->> 'id')::uuid where y.cancelled_at is not null), 'cancelled receipts not listed');
  perform tests.ok((c ->> 'cancelled_count')::int >= 1, 'cancelled receipts counted apart');

  -- A day with nothing.
  c := public.report_collection(today - 300, today - 300);
  perform tests.eq((c -> 'totals' ->> 'paid')::numeric, 0::numeric, 'empty day: nothing');
  perform tests.eq(jsonb_array_length(c -> 'receipts'), 0, 'empty day: no receipts');

  -- Dues: the same as the dashboard and the batch dues.
  r := public.report_dues();
  perform tests.eq((r -> 'totals' ->> 'due')::numeric, (d -> 'due' ->> 'amount')::numeric, 'dues as dashboard');
  perform tests.eq((r -> 'totals' ->> 'students')::int, (d -> 'due' ->> 'students')::int, 'students owing as dashboard');
  perform tests.eq((r -> 'totals' ->> 'overdue')::numeric, (d -> 'overdue' ->> 'amount')::numeric, 'overdue as dashboard');
  perform tests.eq((r -> 'totals' ->> 'overdue_students')::int, (d -> 'overdue' ->> 'students')::int, 'overdue students as dashboard');
  perform tests.eq(jsonb_array_length(r -> 'rows'), (r -> 'totals' ->> 'students')::int, 'one row per student owing');
  perform tests.ok(not exists (select 1 from jsonb_array_elements(r -> 'rows') x
    where (x ->> 'overdue')::numeric > (x ->> 'balance')::numeric), 'overdue never above the balance');

  b := public.report_dues(tests.id('course'), tests.id('batch'));
  perform tests.eq((b -> 'totals' ->> 'due')::numeric,
    (select due_amount from public.staff_batch_dues() where batch_id = tests.id('batch')), 'one batch as batch dues');
  perform tests.eq((b -> 'totals' ->> 'overdue')::numeric,
    (select overdue_amount from public.staff_batch_dues() where batch_id = tests.id('batch')), 'one batch overdue as batch dues');

  -- staff_batch_dues once counted a student with nothing overdue as wholly overdue.
  perform tests.eq((select sum(overdue_amount) from public.staff_batch_dues()), (d -> 'overdue' ->> 'amount')::numeric,
    'batch dues overdue adds up to the dashboard');

  b := public.report_dues(null, null, true);
  perform tests.ok(not exists (select 1 from jsonb_array_elements(b -> 'rows') x where (x ->> 'overdue')::numeric <= 0),
    'overdue only: everyone has something overdue');
  perform tests.eq((b -> 'totals' ->> 'overdue')::numeric, (r -> 'totals' ->> 'overdue')::numeric, 'overdue only keeps the overdue total');
end $$;
select tests.logout();

\echo '05_reports: ok'
