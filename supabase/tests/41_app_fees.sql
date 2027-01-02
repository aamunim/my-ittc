-- The student app's API: fees, receipts and payments, seen by the student only.

\set QUIET on
set client_min_messages = warning;
update public.staff set signed_out_at = null;
update public.app_settings
set online_payment_enabled = true, public_site_url = 'https://pay.example.com',
    online_gateway = 'sslcommerz', gateway_charge_payer = 'institute';

-- A student owing 3000 (overdue) and 2000 (later); the student, their guardian and a stranger signed in by phone.
do $$
declare
  v_s uuid;
  v_o uuid;
begin
  insert into public.students (student_code, full_name, phone, guardian_phone)
  values ('FEE-0001', 'Fee App Student', '01712000001', '01812000009') returning id into v_s;
  insert into public.students (student_code, full_name, phone)
  values ('FEE-0002', 'Fee Other Student', '01712000002') returning id into v_o;
  perform tests.keep('fee1', v_s);
  perform tests.keep('fee2', v_o);
  insert into auth.users (id, phone, phone_confirmed_at) values
    ('00000000-0000-0000-0000-0000000000d1', '8801712000001', now()),
    ('00000000-0000-0000-0000-0000000000d2', '8801812000009', now()),
    ('00000000-0000-0000-0000-0000000000d3', '8801999000001', now());
end $$;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
do $$
declare
  v_tuition uuid := (select id from public.fee_heads where code = 'TUITION');
begin
  perform tests.keep('fee_i1', public.add_charge(tests.id('fee1'), v_tuition, 3000, null, 'কিস্তি ১', public.today_dhaka() - 10));
  perform tests.keep('fee_i2', public.add_charge(tests.id('fee1'), v_tuition, 2000, null, 'কিস্তি ২', public.today_dhaka() + 20));
end $$;
select tests.logout();

-- Not signed in: nothing.
select tests.login_anon();
select tests.throws(format('select public.app_fees(%L)', tests.id('fee1')), 'permission denied%', 'anon reads no fees');
select tests.throws(format('select public.app_pay_token(%L)', tests.id('fee1')), 'permission denied%', 'nor gets a pay token');
select tests.logout();

-- A stranger, and a student asking about someone else: not_found.
select tests.login('00000000-0000-0000-0000-0000000000d3', 'aal1');
select tests.throws(format('select public.app_fees(%L)', tests.id('fee1')), 'not_found', 'a stranger sees no fees');
select tests.throws(format('select public.app_receipts(%L)', tests.id('fee1')), 'not_found', 'nor receipts');
select tests.throws(format('select public.app_payments(%L)', tests.id('fee1')), 'not_found', 'nor payments');
select tests.throws(format('select public.app_pay_token(%L)', tests.id('fee1')), 'not_found', 'nor a pay token');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1'); -- the student
select tests.throws(format('select public.app_fees(%L)', tests.id('fee2')), 'not_found', 'another student''s fees are hidden');
select tests.throws(format('select public.app_fees(%L)', gen_random_uuid()), 'not_found', 'an unknown id looks the same');

-- Their own fees.
do $$
declare
  v jsonb := public.app_fees(tests.id('fee1'));
begin
  perform tests.eq(v -> 'student' ->> 'student_code', 'FEE-0001', 'their own student');
  perform tests.eq(v -> 'student' ->> 'full_name', 'Fee App Student', 'full name, not masked');
  perform tests.eq((v -> 'totals' ->> 'charged')::numeric, 5000.00, 'charged');
  perform tests.eq((v -> 'totals' ->> 'payable')::numeric, 5000.00, 'payable');
  perform tests.eq(jsonb_array_length(v -> 'installments'), 2, 'two installments');
  perform tests.eq(v -> 'installments' -> 0 ->> 'status', 'overdue', 'the first is overdue');
  perform tests.eq(v -> 'installments' -> 1 ->> 'status', 'due', 'the second is due later');
  perform tests.eq(jsonb_array_length(v -> 'due_now'), 2, 'both can be paid now');
  perform tests.eq((v -> 'online' ->> 'enabled')::boolean, true, 'online paying is on');
  perform tests.eq((v -> 'online' ->> 'charge_percent')::numeric, 0::numeric, 'the institute pays the charge');
  perform tests.eq(public.app_receipts(tests.id('fee1')), '[]'::jsonb, 'no receipts yet');
  perform tests.eq(public.app_payments(tests.id('fee1')), '[]'::jsonb, 'no payments yet');
end $$;

-- Pay token: made once, then the same.
create temp table t_app_token as select public.app_pay_token(tests.id('fee1')) as token;
select tests.ok((select token from t_app_token) ~ '^[0-9a-f]{32}$', 'a pay token');
select tests.eq(public.app_pay_token(tests.id('fee1')), (select token from t_app_token), 'the same token next time');
select tests.throws($$select public.online_payment_start((select token from t_app_token), 100)$$, 'permission denied%',
  'the student cannot open an attempt directly');
select tests.logout();
grant select on t_app_token to anon, service_role, authenticated;
select tests.eq((select created_by from public.pay_links where student_id = tests.id('fee1')), null, 'made by nobody on staff');

-- app-api opens the attempt as the service role, marked as from the app.
set role service_role;
select tests.throws($$select public.online_payment_start((select token from t_app_token), 100, null, 'web')$$, 'invalid_source',
  'only link or app');
create temp table t_app_pay as
  select public.online_payment_start((select token from t_app_token), 3000, tests.id('fee_i1'), 'app') ->> 'tran_id' as tran_id;
select tests.eq((select source from public.online_payments where tran_id = (select tran_id from t_app_pay)), 'app', 'marked as from the app');
select tests.throws($$select public.online_payment_start((select token from t_app_token), 500)$$, 'partial_not_allowed', 'another amount needs the office''s yes');
insert into public.other_amounts (student_id) values (tests.id('fee1'));
select tests.eq((public.online_payment_start((select token from t_app_token), 500) ->> 'amount')::numeric, 500.00,
  'the pay link still works without a source');
select public.online_payment_finish((select tran_id from t_app_pay), 'paid', 3000, 'BDT', 'VAL-APP-1', 'BKASH-BKash', 'BANK-1');
reset role;
grant select on t_app_pay to anon, authenticated;

-- The pay page knows it came from the app.
select tests.login_anon();
select tests.eq(public.pay_link_result((select token from t_app_token), (select tran_id from t_app_pay)) ->> 'source', 'app',
  'the pay page sees the app');
select tests.logout();

-- After paying: the payment, the receipt, the balance.
select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1'); -- the student
do $$
declare
  p jsonb := public.app_payment((select tran_id from t_app_pay));
  r jsonb := public.app_receipts(tests.id('fee1'));
  f jsonb := public.app_fees(tests.id('fee1'));
begin
  perform tests.eq(p ->> 'status', 'paid', 'the student sees the payment paid');
  perform tests.ok(p ->> 'receipt_no' is not null, 'with its receipt number');
  perform tests.eq(jsonb_array_length(public.app_payments(tests.id('fee1'))), 2, 'two attempts listed');
  perform tests.eq(jsonb_array_length(r), 1, 'one receipt');
  perform tests.eq((r -> 0 ->> 'amount')::numeric, 3000.00, 'for 3000');
  perform tests.eq(r -> 0 ->> 'method', 'online', 'paid online');
  perform tests.eq((r -> 0 ->> 'cancelled')::boolean, false, 'not cancelled');
  perform tests.ok(r -> 0 ->> 'verify_url' like 'https://pay.example.com/verify/%', 'with the check page');
  perform tests.eq(r -> 0 -> 'lines' -> 0 ->> 'label', 'কিস্তি ১', 'paid the oldest installment');
  perform tests.eq((r -> 0 -> 'lines' -> 0 ->> 'amount')::numeric, 3000.00, 'all of it');
  perform tests.eq((f -> 'totals' ->> 'paid')::numeric, 3000.00, 'paid so far');
  perform tests.eq((f -> 'totals' ->> 'payable')::numeric, 2000.00, 'still payable');
  perform tests.eq(f -> 'installments' -> 0 ->> 'status', 'paid', 'the first installment is paid');
  perform tests.eq(jsonb_array_length(f -> 'due_now'), 1, 'one left to pay');
end $$;
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000d3', 'aal1'); -- stranger
select tests.eq(public.app_payment((select tran_id from t_app_pay)), null, 'a stranger cannot see the payment');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000d2', 'aal1'); -- the guardian
select tests.eq(public.app_payment((select tran_id from t_app_pay)), null, 'nor can the guardian');
select tests.throws(format('select public.app_fees(%L)', tests.id('fee1')), 'not_found', 'the guardian sees no fees');
select tests.logout();

-- Online paying off, or an archived student.
update public.app_settings set online_payment_enabled = false;
select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1');
select tests.eq((public.app_fees(tests.id('fee1')) -> 'online' ->> 'enabled')::boolean, false, 'online paying off');
select tests.logout();
update public.app_settings set online_payment_enabled = true;
update public.students set status = 'archived' where id = tests.id('fee1');
select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1');
select tests.throws(format('select public.app_fees(%L)', tests.id('fee1')), 'not_found', 'an archived student is hidden');
select tests.logout();
update public.students set status = 'active' where id = tests.id('fee1');

\echo '41_app_fees: ok'
