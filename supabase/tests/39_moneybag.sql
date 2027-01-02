-- Moneybag: choosing the gateway, its secrets, the attempt's gateway and limits, and confirming.

\set QUIET on
set client_min_messages = warning;
update public.staff set signed_out_at = null;

do $$
declare
  v_s uuid;
begin
  insert into public.students (student_code, full_name, phone) values ('MB-0001', 'Moneybag Test', '01700000009') returning id into v_s;
  perform tests.keep('mb', v_s);
end $$;
insert into public.other_amounts (student_id, once) select tests.id('mb'), false;
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.add_charge(tests.id('mb'), (select id from public.fee_heads where code = 'TUITION'), 600000, null, 'কিস্তি ১', public.today_dhaka());
create temp table t_mb as select public.staff_pay_link(tests.id('mb')) as token;
select tests.logout();
grant select on t_mb to anon, service_role;

-- Settings: super admin only; secrets never come back.
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.throws($$select public.save_payment_gateway('moneybag', false, 'https://panel.example.com', false, false)$$,
  'permission denied%', 'accounts cannot choose the gateway');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1'); -- super admin
update public.app_settings set gateway_charge_payer = 'institute', gateway_charge_percent = 0;
select tests.throws($$select public.save_payment_gateway('moneybag', true, 'https://panel.example.com', false, false)$$,
  'gateway_not_set', 'Moneybag cannot be switched on without its key');
select tests.throws($$select public.save_payment_gateway('paypal', false, 'https://panel.example.com', false, false)$$,
  'invalid_settings', 'only the two gateways');
select tests.throws($$select public.save_payment_gateway('moneybag', false, 'https://panel.example.com', false, false, null, null, 'bad key')$$,
  'invalid_api_key', 'a key has no spaces');
do $$
declare
  v jsonb := public.save_payment_gateway('moneybag', true, 'https://panel.example.com', false, false,
                                         null, null, 'testkey123', 'testhook');
begin
  perform tests.eq(v ->> 'gateway', 'moneybag', 'Moneybag chosen');
  perform tests.eq(v ->> 'moneybag_key_hint', '…123', 'only the last characters of the key');
  perform tests.eq((v ->> 'has_webhook_secret')::boolean, true, 'webhook secret saved');
  perform tests.ok(v::text not like '%testkey123%' and v::text not like '%testhook%', 'secrets never shown');
  -- Blank keeps them; the older SSLCommerz save keeps the chosen gateway.
  v := public.save_payment_gateway('moneybag', true, 'https://panel.example.com', false, true, '', '', '', '');
  perform tests.eq(v ->> 'moneybag_key_hint', '…123', 'key kept');
  perform tests.eq((v ->> 'moneybag_live')::boolean, true, 'mode changed');
  v := public.save_payment_gateway('moneybag', true, 'https://panel.example.com', false, false);
  v := public.save_gateway_settings(true, false, 'https://panel.example.com');
  perform tests.eq(v ->> 'gateway', 'moneybag', 'the older save does not switch the gateway back');
end $$;
select tests.logout();

-- The edge functions get both gateways' settings.
set role service_role;
select tests.eq(public.gateway_config() ->> 'moneybag_api_key', 'testkey123', 'service role gets the key');
select tests.eq(public.gateway_config() ->> 'gateway', 'moneybag', 'and which gateway is chosen');
select tests.eq((public.pay_link_info((select token from t_mb)) ->> 'test_mode')::boolean, true, 'the pay page knows it is a test');
select tests.eq(public.pay_link_info((select token from t_mb)) ->> 'gateway', 'moneybag', 'and which gateway');

-- Moneybag's limits.
select tests.throws($$select public.online_payment_start((select token from t_mb), 5)$$, 'amount_too_small', 'at least 10 taka');
select tests.throws($$select public.online_payment_start((select token from t_mb), 500001)$$, 'amount_too_large', 'at most 5,00,000');

do $$
declare
  a jsonb := public.online_payment_start((select token from t_mb), 2500);
  b jsonb;
  r jsonb;
  v_tran text := a ->> 'tran_id';
begin
  perform tests.eq(a ->> 'gateway', 'moneybag', 'the attempt remembers its gateway');
  perform tests.eq(a ->> 'contact_phone', '01700000009', 'the student''s phone for Moneybag');
  perform public.online_payment_opened(v_tran, 'sess-1');
  perform public.online_payment_seen(v_tran, 'MBTXN-1');
  perform tests.eq(public.online_payment_gateway_ids(v_tran) ->> 'session_id', 'sess-1', 'session kept');
  perform tests.eq(public.online_payment_gateway_ids(v_tran) ->> 'txn_id', 'MBTXN-1', 'transaction kept');

  -- A transaction belongs to one attempt only.
  b := public.online_payment_start((select token from t_mb), 100);
  perform public.online_payment_seen(b ->> 'tran_id', 'MBTXN-1');
  perform tests.ok(public.online_payment_gateway_ids(b ->> 'tran_id') ->> 'txn_id' is null, 'not given to a second attempt');

  r := public.online_payment_finish(v_tran, 'paid', 2500, 'BDT', 'MBTXN-1', 'bkash', 'REF-1');
  perform tests.eq(r ->> 'status', 'paid', 'paid');
  perform tests.eq((select note from public.receipts where id = (r ->> 'receipt_id')::uuid), 'অনলাইন (Moneybag)', 'the receipt names Moneybag');
  perform tests.eq((select gateway_txn_id from public.online_payments where tran_id = v_tran), 'MBTXN-1', 'transaction on the payment');
  perform set_config('tests.mb_tran', v_tran, false);
  perform set_config('tests.mb_tran2', b ->> 'tran_id', false);
end $$;
reset role;

-- Staff may ask again about an unpaid Moneybag attempt; not a viewer, not a paid one.
select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.eq(public.online_payment_recheck_allowed(current_setting('tests.mb_tran2')), true, 'cashier can ask again');
select tests.eq(public.online_payment_recheck_allowed(current_setting('tests.mb_tran')), false, 'not about a paid one');
select tests.throws($$select public.online_payment_gateway_ids('x')$$, 'permission denied%', 'staff never see the ids directly');
select tests.throws($$select public.online_payment_seen('x', 'y')$$, 'permission denied%', 'nor note a transaction');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a5'); -- viewer
select tests.throws(format('select public.online_payment_recheck_allowed(%L)', current_setting('tests.mb_tran2')), 'permission denied%', 'viewer cannot');
select tests.logout();

-- Back to SSLCommerz for the other tests.
update public.app_settings set online_gateway = 'sslcommerz', moneybag_live = false;

\echo '39_moneybag: ok'
