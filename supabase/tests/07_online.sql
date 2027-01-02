-- Online payments: pay links, starting an attempt, finishing it with a receipt.
-- The edge functions call online_payment_start/finish as the service role; tests do the same.

\set QUIET on
set client_min_messages = warning;

grant usage on schema tests to service_role;
grant execute on all functions in schema tests to service_role;
grant select, insert, update on tests.ids to service_role;

-- Switched on here; 08_gateway tests the switch itself.
update public.app_settings set online_payment_enabled = true;

-- A fresh student owing two installments: 3000 (due 10 days ago) and 2000 (due in 20 days).
do $$
declare
  v_s uuid;
begin
  insert into public.students (student_code, full_name, phone) values ('ONL-0001', 'Online Payer Test', '01700000001')
  returning id into v_s;
  perform tests.keep('onl', v_s);
end $$;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
do $$
declare
  v_tuition uuid := (select id from public.fee_heads where code = 'TUITION');
begin
  perform tests.keep('onl_i1', public.add_charge(tests.id('onl'), v_tuition, 3000, null, 'কিস্তি ১', public.today_dhaka() - 10));
  perform tests.keep('onl_i2', public.add_charge(tests.id('onl'), v_tuition, 2000, null, 'কিস্তি ২', public.today_dhaka() + 20));
end $$;
select tests.logout();

-- Links: cashiers and up make them; students and anon cannot.
select tests.login('00000000-0000-0000-0000-0000000000b1');
select tests.throws(format('select public.staff_pay_link(%L)', tests.id('onl')), 'permission denied%', 'a student makes no link');
select tests.logout();
select tests.login_anon();
select tests.throws(format('select public.staff_pay_link(%L)', tests.id('onl')), 'permission denied%', 'anon makes no link');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
create temp table t_link as select public.staff_pay_link(tests.id('onl')) as token;
select tests.eq(public.staff_pay_link(tests.id('onl')), (select token from t_link), 'the same link until renewed');
select tests.ok(public.staff_pay_link(tests.id('onl'), true) <> (select token from t_link), 'renewing makes a new link');
update t_link set token = public.staff_pay_link(tests.id('onl'));
select tests.logout();
grant select on t_link to anon, service_role;

-- The page: masked name, what is owed; the old link is dead.
select tests.login_anon();
do $$
declare
  v jsonb := public.pay_link_info((select token from t_link));
begin
  perform tests.eq(v ->> 'student_name', 'Online P. T.', 'name is masked');
  perform tests.eq((v ->> 'payable')::numeric, 5000.00, 'owes everything');
  perform tests.eq(jsonb_array_length(v -> 'installments'), 2, 'two installments due');
  perform tests.eq((v -> 'installments' -> 0 ->> 'due')::numeric, 3000.00, 'oldest first');
  perform tests.eq(v -> 'phone', null, 'no phone on the public page');
  perform tests.eq(public.pay_link_info(repeat('0', 32)), null, 'unknown link');
  perform tests.eq(public.pay_link_info('nope'), null, 'malformed link');
end $$;
select tests.throws($$select public.online_payment_start((select token from t_link), 100)$$, 'permission denied%',
  'anon cannot start a payment');
select tests.throws($$select public.online_payment_finish('x', 'paid')$$, 'permission denied%', 'anon cannot finish a payment');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.online_payment_finish('x', 'paid')$$, 'permission denied%', 'staff cannot finish a payment');
select tests.logout();

set role service_role;
-- Another amount is not allowed by itself: everything, or one whole installment.
select tests.eq((public.pay_link_info((select token from t_link)) ->> 'partial_allowed')::boolean, false, 'the page does not offer another amount');
select tests.throws($$select public.online_payment_start((select token from t_link), 1000)$$, 'partial_not_allowed',
  'no part payment unless allowed');
select tests.throws(format('select public.online_payment_start((select token from t_link), 1000, %L)', tests.id('onl_i1')),
  'partial_not_allowed', 'not part of an installment either');
select tests.throws($$select public.online_payment_start((select token from t_link), 6000)$$, 'amount_exceeds_due', 'not more than owed');
select tests.throws($$select public.online_payment_start(repeat('0', 32), 100)$$, 'link_not_found', 'unknown link');
do $$
declare
  a jsonb := public.online_payment_start((select token from t_link), 3000, tests.id('onl_i1'));
  b jsonb := public.online_payment_start((select token from t_link), 5000);
begin
  perform tests.eq(a ->> 'phone', '01700000001', 'the edge function gets the phone for SSLCommerz');
  perform tests.ok((a ->> 'tran_id') ~ '^ITTC[0-9A-F]{20}$', 'tran_id format');
  perform tests.keep('tran_a', (select id from public.online_payments where tran_id = a ->> 'tran_id'));
  perform tests.keep('tran_b', (select id from public.online_payments where tran_id = b ->> 'tran_id'));
end $$;
insert into public.other_amounts (student_id, once) values (tests.id('onl'), false);
select tests.eq((public.pay_link_info((select token from t_link)) ->> 'partial_allowed')::boolean, true, 'now it does');
select tests.eq((select status::text from public.online_payments where id = tests.id('tran_b')), 'started', 'attempt started');

-- Checks before a receipt.
select tests.throws(format($q$select public.online_payment_finish(%L, 'paid', 2999, 'BDT', 'v1')$q$,
  (select tran_id from public.online_payments where id = tests.id('tran_a'))), 'amount_mismatch', 'amount must match');
select tests.throws(format($q$select public.online_payment_finish(%L, 'paid', 3000, 'USD', 'v1')$q$,
  (select tran_id from public.online_payments where id = tests.id('tran_a'))), 'amount_mismatch', 'currency must be BDT');
select tests.throws($$select public.online_payment_finish('ITTCNOPE', 'paid', 1, 'BDT', 'v')$$, 'payment_not_found', 'unknown tran');

-- Paying installment 1 online: a receipt, method online, nobody received it.
do $$
declare
  v_tran text := (select tran_id from public.online_payments where id = tests.id('tran_a'));
  v jsonb := public.online_payment_finish(v_tran, 'paid', 3000, 'BDT', 'val-1', 'BKASH-BKash', 'BK1', 0::smallint);
  again jsonb := public.online_payment_finish(v_tran, 'paid', 3000, 'BDT', 'val-1', 'BKASH-BKash', 'BK1', 0::smallint);
  late jsonb := public.online_payment_finish(v_tran, 'failed', null, null, null, null, null, null, 'late');
  rc public.receipts;
begin
  select * into rc from public.receipts where id = (v ->> 'receipt_id')::uuid;
  perform tests.eq(rc.method::text, 'online', 'online receipt');
  perform tests.eq(rc.received_by, null, 'no staff member received it');
  perform tests.eq(rc.gateway_tran_id, v_tran, 'tran_id on the receipt');
  perform tests.eq(again ->> 'receipt_id', v ->> 'receipt_id', 'a repeated IPN gives the same receipt');
  perform tests.eq((again ->> 'replayed')::boolean, true, 'marked as replayed');
  perform tests.eq(late ->> 'status', 'paid', 'a paid attempt stays paid');
  perform tests.eq((select count(*) from public.receipts where gateway_tran_id = v_tran), 1::bigint, 'one receipt');
  perform tests.eq((select balance from public.student_balances where student_id = tests.id('onl')), 2000.00::numeric,
    'installment 1 paid');
  perform tests.eq((select sum(amount) from public.ledger_entries where receipt_id = rc.id and installment_id = tests.id('onl_i1')),
    3000.00::numeric, 'on installment 1');
  perform tests.keep('onl_rc', rc.id);
end $$;

-- The 5000 attempt finishes after the dues dropped to 2000: 3000 stays as an advance.
do $$
declare
  v_tran text := (select tran_id from public.online_payments where id = tests.id('tran_b'));
  v jsonb := public.online_payment_finish(v_tran, 'paid', 5000, 'BDT', 'val-2', 'VISA', 'BK2', 0::smallint);
begin
  perform tests.eq((select balance from public.student_balances where student_id = tests.id('onl')), -3000.00::numeric,
    'the rest is an advance');
  perform tests.eq((select sum(amount) from public.ledger_entries where receipt_id = (v ->> 'receipt_id')::uuid), 5000.00::numeric,
    'the whole amount is on the ledger');
  perform tests.eq(public._payable(tests.id('onl')), 0::numeric, 'nothing more to pay');
end $$;

-- Failed and cancelled attempts make no receipt; a late success still does.
select tests.throws($$select public.online_payment_finish('ITTCX', 'started')$$, 'payment_not_found', 'unknown');
do $$
declare
  v_tran text;
  v jsonb;
begin
  insert into public.online_payments (student_id, amount) values (tests.id('onl'), 100) returning tran_id into v_tran;
  v := public.online_payment_finish(v_tran, 'cancelled', null, null, null, null, null, null, 'user cancelled');
  perform tests.eq(v ->> 'status', 'cancelled', 'cancelled');
  perform tests.eq((select receipt_id from public.online_payments where tran_id = v_tran), null, 'no receipt');
  perform tests.throws(format($q$select public.online_payment_finish(%L, 'started')$q$, v_tran), 'invalid_status', 'started is not an end');
  v := public.online_payment_finish(v_tran, 'paid', 100, 'BDT', 'val-3');
  perform tests.eq((select status::text from public.online_payments where tran_id = v_tran), 'paid', 'late success counts');
  perform tests.ok((select note from public.online_payments where tran_id = v_tran) is not null, 'with a note for staff');
end $$;
reset role;

-- The result page sees only its own student's attempts.
create temp table t_res as
  select (select tran_id from public.online_payments where id = tests.id('tran_a')) as tran_id,
         (select receipt_no from public.receipts where id = tests.id('onl_rc')) as receipt_no;
grant select on t_res to anon;
select tests.login_anon();
select tests.eq(public.pay_link_result((select token from t_link), (select tran_id from t_res)) ->> 'receipt_no',
  (select receipt_no from t_res), 'result shows the receipt');
select tests.eq(public.pay_link_result(repeat('0', 32), (select tran_id from t_res)), null, 'not through another link');
select tests.logout();

-- Staff see the attempts; the student who paid sees none of another's.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.eq((select count(*) from public.online_payments where student_id = tests.id('onl')), 3::bigint, 'staff see attempts');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000b1');
select tests.eq((select count(*) from public.online_payments where student_id = tests.id('onl')), 0::bigint,
  'another student sees none');
select tests.logout();

\echo '07_online: ok'
