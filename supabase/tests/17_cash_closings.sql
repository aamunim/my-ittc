-- Day-end cash count.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
create temp table t_today as select public.my_cash_today() as j;
select tests.eq((select (j ->> 'day')::date from t_today), public.today_dhaka(), 'today');
-- What the receipts say: this cashier's cash in and cash refunds today.
select tests.eq((select (j ->> 'cash_in')::numeric from t_today), (
  select coalesce(sum(amount), 0) from public.receipts
  where received_by = auth.uid() and method = 'cash' and kind = 'payment' and cancelled_at is null
    and import_batch_id is null and (received_at at time zone 'Asia/Dhaka')::date = public.today_dhaka()), 'cash in');

create temp table t_close as select public.close_cash(200, '{"1000": 2, "500": 1, "loose": 30.5}'::jsonb, ' ok ') as j;
select tests.eq((select (j ->> 'counted')::numeric from t_close), 2530.5, 'counted from the notes');
select tests.eq((select (j ->> 'expected')::numeric from t_close),
  200 + (select (j ->> 'cash_in')::numeric - (j ->> 'cash_out')::numeric from t_today), 'expected');
select tests.eq((select (j ->> 'difference')::numeric from t_close),
  (select (j ->> 'counted')::numeric - (j ->> 'expected')::numeric from t_close), 'difference');
select tests.eq((select j ->> 'note' from t_close), 'ok', 'note trimmed');

-- Closing again the same day replaces it.
select public.close_cash(0, '{"100": 3}'::jsonb);
select tests.eq((select count(*) from public.cash_closings where staff_id = auth.uid()), 1::bigint, 'one a day');
select tests.eq((select counted from public.cash_closings where staff_id = auth.uid()), 300.00, 'replaced');

select tests.throws($$select public.close_cash(0, '{"300": 1}'::jsonb)$$, 'invalid_notes', 'no 300 note');
select tests.throws($$select public.close_cash(0, '{"100": 1.5}'::jsonb)$$, 'invalid_notes', 'whole notes');
select tests.throws($$select public.close_cash(0, '{"100": "2"}'::jsonb)$$, 'invalid_notes', 'numbers only');
select tests.throws($$select public.close_cash(-1, '{}'::jsonb)$$, 'invalid_amount', 'no negative float');
select tests.throws($$insert into public.cash_closings (staff_id, day, cash_in, cash_out, expected, counted) values (auth.uid(), current_date - 1, 0, 0, 0, 0)$$, 'permission denied%', 'only through close_cash');
select tests.logout();

-- Accounts see everyone's; a viewer can neither close nor see others'.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.eq((select count(*) from public.cash_closings where staff_id = '00000000-0000-0000-0000-0000000000a4'), 1::bigint, 'accounts see it');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a5');
select tests.eq((select count(*) from public.cash_closings), 0::bigint, 'viewer sees none');
select tests.throws($$select public.close_cash(0, '{}'::jsonb)$$, '%', 'viewer cannot close');
select tests.logout();

-- The audit log keeps the replaced closing.
select tests.ok((select count(*) from public.audit_log where table_name = 'cash_closings') >= 2, 'audited');

\echo '17_cash_closings: ok'
