-- Bank deposits and the office cash book. Runs after 01-30 and reuses their receipts.

\set QUIET on
set client_min_messages = warning;

-- Accounts keep the list of bank accounts; a cashier cannot add one.
select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws($$insert into public.bank_accounts (name) values ('X')$$, '%row-level security%', 'a cashier cannot add an account');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
insert into public.bank_accounts (id, name, account_hint) values
  ('00000000-0000-0000-0000-00000000b001', 'Test Bank, current', '…1234'),
  ('00000000-0000-0000-0000-00000000b002', 'Old Bank', null);
update public.bank_accounts set active = false where id = '00000000-0000-0000-0000-00000000b002';
select tests.throws($$delete from public.bank_accounts$$, 'permission denied%', 'accounts are never deleted');
select tests.logout();

-- The cash in hand before any deposit, from the receipts themselves.
select tests.login('00000000-0000-0000-0000-0000000000a4');
create temp table t_cash as select (
  select coalesce(sum(case when kind = 'payment' then amount else -amount end), 0) from public.receipts
  where method = 'cash' and cancelled_at is null and import_batch_id is null) as expected;
select tests.eq((public.cash_book(public.today_dhaka() - 7, public.today_dhaka()) ->> 'in_hand_now')::numeric,
  (select expected from t_cash), 'cash in hand is cash taken less cash refunded');

-- A cashier records a deposit; the same request twice records it once.
create temp table t_dep as select public.record_bank_deposit(
  '00000000-0000-0000-0000-00000000b001', public.today_dhaka(), 1500, ' SL-1 ', ' evening ',
  '00000000-0000-0000-0000-00000000c001') as j;
select tests.eq((select (j ->> 'replayed')::boolean from t_dep), false, 'recorded');
select tests.eq((public.record_bank_deposit('00000000-0000-0000-0000-00000000b001', public.today_dhaka(), 1500, null, null,
  '00000000-0000-0000-0000-00000000c001') ->> 'replayed')::boolean, true, 'a retry is replayed');
select tests.eq((select count(*) from public.bank_deposits), 1::bigint, 'one deposit');
select tests.eq((select slip_no || '|' || note from public.bank_deposits), 'SL-1|evening', 'slip and note trimmed');
select tests.eq((public.cash_book(public.today_dhaka() - 7, public.today_dhaka()) ->> 'in_hand_now')::numeric,
  (select expected from t_cash) - 1500, 'a deposit leaves less cash in hand');
select tests.eq((
  select (d ->> 'deposited')::numeric from jsonb_array_elements(public.cash_book(public.today_dhaka(), public.today_dhaka()) -> 'days') d
), 1500::numeric, 'today shows the deposit');
select tests.eq((
  select (d ->> 'in_hand')::numeric from jsonb_array_elements(public.cash_book(public.today_dhaka() - 3, public.today_dhaka()) -> 'days') d
  where (d ->> 'day')::date = public.today_dhaka()
), (select expected from t_cash) - 1500, 'the last day ends with the cash in hand now');

select tests.throws($$select public.record_bank_deposit('00000000-0000-0000-0000-00000000b001', public.today_dhaka(), 0)$$, 'invalid_amount', 'no zero deposit');
select tests.throws($$select public.record_bank_deposit('00000000-0000-0000-0000-00000000b001', public.today_dhaka(), 10.555)$$, 'invalid_amount', 'paisa only');
select tests.throws($$select public.record_bank_deposit('00000000-0000-0000-0000-00000000b001', public.today_dhaka() + 1, 10)$$, 'invalid_date', 'not ahead');
select tests.throws($$select public.record_bank_deposit('00000000-0000-0000-0000-00000000b001', public.today_dhaka() - 40, 10)$$, 'invalid_date', 'not long ago');
select tests.throws($$select public.record_bank_deposit('00000000-0000-0000-0000-00000000b002', public.today_dhaka(), 10)$$, 'unknown_account', 'not to a closed account');
select tests.throws($$insert into public.bank_deposits (account_id, deposit_date, amount, created_by) values ('00000000-0000-0000-0000-00000000b001', current_date, 1, auth.uid())$$, 'permission denied%', 'only through the RPC');
select tests.throws($$select public.cancel_bank_deposit((select id from public.bank_deposits limit 1), 'x')$$, 'permission denied%', 'a cashier cannot cancel');
select tests.throws($$select public.set_cash_book_start(public.today_dhaka(), 0)$$, 'permission denied%', 'a cashier cannot move the start');
select tests.logout();

-- A viewer sees no deposits and records none.
select tests.login('00000000-0000-0000-0000-0000000000a5');
select tests.eq((select count(*) from public.bank_deposits), 0::bigint, 'a viewer sees no deposits');
select tests.throws($$select public.record_bank_deposit('00000000-0000-0000-0000-00000000b001', public.today_dhaka(), 10)$$, 'permission denied%', 'a viewer cannot deposit');
select tests.throws($$select public.cash_book(public.today_dhaka(), public.today_dhaka())$$, 'permission denied%', 'a viewer gets no cash book');
select tests.logout();

-- Accounts cancel with a reason, but not their own deposit.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.record_bank_deposit('00000000-0000-0000-0000-00000000b001', public.today_dhaka() - 1, 200);
select tests.throws($$select public.cancel_bank_deposit((select id from public.bank_deposits where amount = 200), 'typo')$$, 'own_deposit', 'not one''s own');
select tests.throws($$select public.cancel_bank_deposit((select id from public.bank_deposits where amount = 1500), ' ')$$, 'reason_required', 'a reason');
select public.cancel_bank_deposit((select id from public.bank_deposits where amount = 1500), 'wrong slip');
select tests.throws($$select public.cancel_bank_deposit((select id from public.bank_deposits where amount = 1500), 'again')$$, 'already_cancelled', 'once');
select tests.eq((public.cash_book(public.today_dhaka() - 7, public.today_dhaka()) ->> 'in_hand_now')::numeric,
  (select expected from t_cash) - 200, 'a cancelled deposit no longer counts');
select tests.throws($$update public.bank_deposits set amount = 1 where amount = 200$$, 'permission denied%', 'no direct change');
select tests.logout();

-- The table itself refuses changes, even to its owner.
select tests.throws($$update public.bank_deposits set amount = 1 where amount = 200$$, 'bank deposits cannot be changed', 'never changed');
select tests.throws($$delete from public.bank_deposits$$, 'bank deposits cannot be deleted', 'never deleted');

-- Starting the cash book today with a counted float leaves only today's moves.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.set_cash_book_start(public.today_dhaka(), 5000);
select tests.eq((public.cash_book(public.today_dhaka() - 7, public.today_dhaka()) ->> 'in_hand_now')::numeric,
  5000 + (select coalesce(sum(case when kind = 'payment' then amount else -amount end), 0) from public.receipts
          where method = 'cash' and cancelled_at is null and import_batch_id is null
            and (received_at at time zone 'Asia/Dhaka')::date = public.today_dhaka()), 'counted from the start day');
select tests.eq(jsonb_array_length(public.cash_book(public.today_dhaka() - 7, public.today_dhaka()) -> 'days'), 1, 'days before the start are left out');
select tests.throws($$select public.set_cash_book_start(public.today_dhaka() + 1, 0)$$, 'invalid_date', 'not a future start');
select public.set_cash_book_start(null, 99);
select tests.eq((select cash_book_opening from public.app_settings), 0::numeric, 'no start, no opening');
select tests.logout();

select tests.ok((select count(*) from public.audit_log where table_name = 'bank_deposits') >= 3, 'audited');

\echo '31_bank_deposits: ok'
