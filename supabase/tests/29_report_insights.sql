-- report_insights: the extra numbers of the reports page. Runs after 01-28 and reuses their data.
-- The main promise: its parts agree with report_collection, report_dues and staff_batch_dues.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000b9');
select tests.throws($$select public.report_insights(public.today_dhaka(), public.today_dhaka())$$, 'permission denied%',
  'a non-staff user gets no report');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4', 'aal1');
select tests.throws($$select public.report_insights(public.today_dhaka(), public.today_dhaka())$$, 'permission denied%',
  'staff without 2FA get no report');
select tests.logout();
select tests.login_anon();
select tests.throws($$select public.report_insights(public.today_dhaka(), public.today_dhaka())$$, 'permission denied%',
  'anon gets no report');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws($$select public.report_insights(public.today_dhaka(), public.today_dhaka() - 1)$$, 'invalid_range',
  'a range must not end before it starts');
select tests.throws($$select public.report_insights(public.today_dhaka() - 500, public.today_dhaka())$$, 'range_too_long',
  'a range is at most about a year');

do $$
declare
  today date := public.today_dhaka();
  i jsonb;
  c jsonb;
  p jsonb;
  r jsonb;
begin
  i := public.report_insights(today, today);
  c := public.report_collection(today, today);
  r := public.report_dues();

  -- The period before: the same length, ending the day before.
  perform tests.eq((i -> 'prev' ->> 'from')::date, today - 1, 'one day: the day before');
  perform tests.eq((i -> 'prev' ->> 'to')::date, today - 1, 'one day: ends the day before');
  p := public.report_collection(today - 1, today - 1);
  perform tests.eq((i -> 'prev' ->> 'paid')::numeric, (p -> 'totals' ->> 'paid')::numeric, 'before: paid as collection');
  perform tests.eq((i -> 'prev' ->> 'refunded')::numeric, (p -> 'totals' ->> 'refunded')::numeric, 'before: refunds as collection');
  i := public.report_insights(today - 9, today);
  perform tests.eq((i -> 'prev' ->> 'from')::date, today - 19, 'ten days: the ten before');
  p := public.report_collection(today - 19, today - 10);
  perform tests.eq((i -> 'prev' ->> 'paid')::numeric, (p -> 'totals' ->> 'paid')::numeric, 'ten days before: paid as collection');
  perform tests.eq((select coalesce(sum((x ->> 'paid')::numeric), 0) from jsonb_array_elements(i -> 'prev' -> 'by_day') x),
    (i -> 'prev' ->> 'paid')::numeric, 'before: days add up');

  -- Courses: what came in adds up to the net collection; what is owed adds up to the dues.
  c := public.report_collection(today - 9, today);
  perform tests.eq((select sum((x ->> 'collected')::numeric) from jsonb_array_elements(i -> 'by_course') x),
    (c -> 'totals' ->> 'paid')::numeric - (c -> 'totals' ->> 'refunded')::numeric, 'courses add up to the net collection');
  perform tests.eq((select sum((x ->> 'due')::numeric) from jsonb_array_elements(i -> 'by_course') x),
    (r -> 'totals' ->> 'due')::numeric, 'courses add up to the dues');
  perform tests.eq((select sum((x ->> 'overdue')::numeric) from jsonb_array_elements(i -> 'by_course') x),
    (r -> 'totals' ->> 'overdue')::numeric, 'course overdue adds up to the dues');
  perform tests.eq((select sum(overdue_amount) from public.staff_batch_dues()),
    (r -> 'totals' ->> 'overdue')::numeric, 'batch dues agree');

  -- Aging: three buckets, together the overdue money and students of the dues report.
  perform tests.eq(jsonb_array_length(i -> 'aging'), 3, 'three age buckets');
  perform tests.eq((select sum((x ->> 'amount')::numeric) from jsonb_array_elements(i -> 'aging') x),
    (r -> 'totals' ->> 'overdue')::numeric, 'buckets hold the overdue of the dues report');
  perform tests.eq((select sum((x ->> 'students')::int)::int from jsonb_array_elements(i -> 'aging') x),
    (r -> 'totals' ->> 'overdue_students')::int, 'each overdue student in one bucket');

  -- Discounts: what the ledger says for the range.
  perform tests.eq((i -> 'discounts' ->> 'given')::numeric,
    (select coalesce(sum(e.amount), 0) from public.ledger_entries e
      where e.kind = 'discount' and not e.is_reversal and e.import_batch_id is null
        and e.created_at >= (today - 9)::timestamp at time zone 'Asia/Dhaka'), 'discounts as the ledger');
  perform tests.ok((select coalesce(sum((x ->> 'amount')::numeric), 0) from jsonb_array_elements(i -> 'discounts' -> 'by_rule') x)
    <= (i -> 'discounts' ->> 'given')::numeric, 'rules are part of the discounts');

  -- Money back: refunds as the collection.
  perform tests.eq((i -> 'money_back' ->> 'refunded')::numeric, (c -> 'totals' ->> 'refunded')::numeric, 'refunds as collection');
  perform tests.ok((i -> 'money_back' ->> 'cancelled_count')::int >= 0, 'cancelled counted');

  -- Staff: their receipts add up to what staff took (online ones have no staff member).
  perform tests.eq((select coalesce(sum((x ->> 'paid')::numeric), 0) from jsonb_array_elements(i -> 'staff') x),
    (select coalesce(sum((x ->> 'paid')::numeric), 0) from jsonb_array_elements(c -> 'by_staff') x where x ->> 'user_id' is not null),
    'staff add up to collection by staff');
  perform tests.ok(not exists (select 1 from jsonb_array_elements(i -> 'staff') x
    where (x ->> 'papers_checked')::int > (x ->> 'papers_total')::int), 'checked papers never above the papers');
  perform tests.ok(not exists (select 1 from jsonb_array_elements(i -> 'staff') x
    where (x ->> 'unclosed_days')::int > (x ->> 'cash_days')::int), 'unclosed days are cash days');
  -- Cash taken today and not closed shows as one unclosed day.
  perform tests.eq((select (x ->> 'unclosed_days')::int from jsonb_array_elements(public.report_insights(today, today) -> 'staff') x
      where (x ->> 'user_id')::uuid = '00000000-0000-0000-0000-0000000000a4'),
    (select case when exists (select 1 from public.receipts y where y.received_by = '00000000-0000-0000-0000-0000000000a4'
        and y.method = 'cash' and y.cancelled_at is null and y.import_batch_id is null
        and (y.received_at at time zone 'Asia/Dhaka')::date = today)
      and not exists (select 1 from public.cash_closings c where c.staff_id = '00000000-0000-0000-0000-0000000000a4' and c.day = today)
      then 1 else 0 end), 'unclosed day of the cashier');
end
$$;

-- A day with nothing.
do $$
declare
  i jsonb := public.report_insights(public.today_dhaka() - 300, public.today_dhaka() - 300);
begin
  perform tests.eq((i -> 'prev' ->> 'paid')::numeric, 0::numeric, 'empty: nothing before');
  perform tests.eq((i -> 'discounts' ->> 'given')::numeric, 0::numeric, 'empty: no discounts');
  perform tests.eq((select coalesce(sum((x ->> 'collected')::numeric), 0) from jsonb_array_elements(i -> 'by_course') x), 0::numeric,
    'empty: nothing collected');
end
$$;
select tests.logout();

\echo '29_report_insights: ok'
