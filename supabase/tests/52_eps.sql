-- EPS: its settings, the attempt's number, asking again when the student is back, and confirming.

\set QUIET on
set client_min_messages = warning;
update public.staff set signed_out_at = null;

do $$
declare
  v_s uuid;
begin
  insert into public.students (student_code, full_name, phone) values ('EPS-0001', 'EPS Test', '01700000008') returning id into v_s;
  perform tests.keep('eps', v_s);
end $$;
insert into public.other_amounts (student_id, once) select tests.id('eps'), false;
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.add_charge(tests.id('eps'), (select id from public.fee_heads where code = 'TUITION'), 600000, null, 'কিস্তি ১', public.today_dhaka());
create temp table t_eps as select public.staff_pay_link(tests.id('eps')) as token;
select tests.throws($$select public.save_eps_settings(false, 'merchant-1')$$, 'permission denied%', 'accounts cannot save the settings');
select tests.throws($$select public.gateway_test_allowed()$$, 'permission denied%', 'nor test the connection');
select tests.logout();
grant select on t_eps to anon, service_role;

select tests.login('00000000-0000-0000-0000-0000000000a1'); -- super admin
update public.app_settings set gateway_charge_payer = 'institute', gateway_charge_percent = 0;
select tests.eq(public.gateway_test_allowed(), true, 'a super admin may test the connection');
select tests.throws($$select public.save_eps_settings(false, 'bad id')$$, 'invalid_eps_merchant_id', 'an ID has no spaces');
select tests.throws($$select public.save_eps_settings(false, null, null, null, null, 'bad key')$$, 'invalid_eps_hash_key', 'a key has no spaces');
select public.save_eps_settings(false, 'merchant-123', 'store-456', 'shop@example.com', 'testpass1');
select tests.throws($$select public.save_payment_gateway('eps', true, 'https://panel.example.com', false, false)$$,
  'gateway_not_set', 'EPS cannot be switched on without its hash key');
do $$
declare
  v jsonb;
begin
  perform public.save_eps_settings(false, null, '', null, null, 'testhash1');
  v := public.save_payment_gateway('eps', true, 'https://panel.example.com', false, false);
  perform tests.eq(v ->> 'gateway', 'eps', 'EPS chosen');
  perform tests.eq(v ->> 'eps_store_hint', '…456', 'only the last characters, and blank keeps what was saved');
  perform tests.eq((v ->> 'has_eps_hash_key')::boolean, true, 'hash key saved');
  perform tests.ok(v::text not like '%testpass1%' and v::text not like '%testhash1%' and v::text not like '%merchant-123%' and v::text not like '%shop@%', 'secrets never shown');
end $$;
select tests.logout();

set role service_role;
select tests.eq(public.gateway_config() ->> 'eps_hash_key', 'testhash1', 'service role gets the key');
select tests.eq((public.pay_link_info((select token from t_eps)) ->> 'test_mode')::boolean, true, 'the pay page knows it is a test');

do $$
declare
  a jsonb := public.online_payment_start((select token from t_eps), 2500);
  b jsonb := public.online_payment_start((select token from t_eps), 100);
  r jsonb;
  v_tran text := a ->> 'tran_id';
  v_token text := (select token from t_eps);
begin
  perform tests.eq(a ->> 'gateway', 'eps', 'the attempt remembers its gateway');
  perform tests.ok(a ->> 'gateway_ref' ~ '^20\d{18}$', 'a number of 20 digits');
  perform tests.ok(a ->> 'gateway_ref' <> b ->> 'gateway_ref', 'its own each time');
  perform tests.eq(public.online_payment_gateway_ids(v_tran) ->> 'session_id', a ->> 'gateway_ref', 'kept on the attempt');
  perform public.online_payment_seen(v_tran, 'EPS-TXN-1');
  perform public.online_payment_seen(b ->> 'tran_id', 'EPS-TXN-1');
  perform tests.eq(public.online_payment_gateway_ids(v_tran) ->> 'txn_id', 'EPS-TXN-1', 'EPS''s transaction kept');
  perform tests.ok(public.online_payment_gateway_ids(b ->> 'tran_id') ->> 'txn_id' is null, 'not given to a second attempt');

  -- Back on the pay page: both open attempts are asked about, once a minute.
  perform tests.eq((public.pay_link_info(v_token) ->> 'unconfirmed')::boolean, true, 'open attempts to ask about');
  perform tests.eq(cardinality(public.online_payment_checks_due(p_token => v_token)), 2, 'both, by the link');
  perform tests.eq(cardinality(public.online_payment_checks_due(p_token => v_token)), 0, 'not again at once');
  perform tests.eq((public.pay_link_info(v_token) ->> 'unconfirmed')::boolean, false, 'and the page does not wait again');
  perform tests.eq(cardinality(public.online_payment_checks_due(p_token => 'nothing')), 0, 'an unknown link has none');

  r := public.online_payment_finish(v_tran, 'paid', 2500, 'BDT', 'EPS-TXN-1', 'bKash');
  perform tests.eq((select note from public.receipts where id = (r ->> 'receipt_id')::uuid), 'অনলাইন (EPS)', 'the receipt names EPS');
  perform tests.eq((select gateway_txn_id from public.online_payments where tran_id = v_tran), 'EPS-TXN-1', 'EPS''s transaction stays');
  perform set_config('tests.eps_tran', v_tran, false);
  perform set_config('tests.eps_tran2', b ->> 'tran_id', false);
end $$;
reset role;

-- A minute later only the unpaid one is due; after three days, none.
update public.online_payments set checked_at = now() - interval '2 minutes' where gateway = 'eps';
set role service_role;
select tests.eq(public.online_payment_checks_due(tests.id('eps')), array[current_setting('tests.eps_tran2')], 'the open one, by student');
reset role;
update public.online_payments set checked_at = null, created_at = now() - interval '4 days' where gateway = 'eps';
set role service_role;
select tests.eq(cardinality(public.online_payment_checks_due(tests.id('eps'))), 0, 'too old');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.eq(public.online_payment_recheck_gateway(current_setting('tests.eps_tran2')), 'eps', 'cashier can ask EPS again');
select tests.throws($$select public.online_payment_checks_due(tests.id('eps'))$$, 'permission denied%', 'only the edge functions mark attempts');
select tests.logout();

-- Back to SSLCommerz for the other tests.
update public.app_settings set online_gateway = 'sslcommerz', eps_live = false;

\echo '52_eps: ok'
