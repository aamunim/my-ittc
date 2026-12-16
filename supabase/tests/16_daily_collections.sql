-- Daily collections for the dashboard chart.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier: any staff may read it
select tests.eq((select count(*) from public.staff_daily_collections(14)), 14::bigint, 'one row a day');
select tests.eq((select max(day) from public.staff_daily_collections(14)), public.today_dhaka(), 'today last');
select tests.eq((select count(*) from public.staff_daily_collections(500)), 90::bigint, 'at most 90 days');
-- Today's total agrees with the dashboard's.
select tests.eq((select amount from public.staff_daily_collections(1)),
  (public.staff_dashboard() -> 'collected_today' ->> 'amount')::numeric, 'today matches the dashboard');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000b9');
select tests.throws($$select * from public.staff_daily_collections(7)$$, '%', 'not for non-staff');
select tests.logout();

\echo '16_daily_collections: ok'
