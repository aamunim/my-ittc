-- Gateway charge paid by the student: the extra on top, the amount check, the receipt.

\set QUIET on
set client_min_messages = warning;

update public.app_settings set online_payment_enabled = true;
select tests.throws($$update public.app_settings set gateway_charge_payer = 'student', gateway_charge_percent = 0$$,
  '%app_settings_gateway_charge%', 'the student pays only with a rate set');
select tests.throws($$update public.app_settings set gateway_charge_percent = 6$$, '%check%', 'at most 5%');

do $$
declare
  v_s uuid;
begin
  insert into public.students (student_code, full_name) values ('GWC-0001', 'Gateway Charge Test') returning id into v_s;
  perform tests.keep('gwc', v_s);
end $$;
insert into public.other_amounts (student_id, once) select tests.id('gwc'), false;
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.add_charge(tests.id('gwc'), (select id from public.fee_heads where code = 'TUITION'), 3000, null, 'কিস্তি ১', public.today_dhaka());
create temp table t_gwc as select public.staff_pay_link(tests.id('gwc')) as token;
select tests.logout();
grant select on t_gwc to anon, service_role;

set role service_role;
-- Institute pays: no extra.
do $$
declare
  a jsonb := public.online_payment_start((select token from t_gwc), 1000);
begin
  perform tests.eq((a ->> 'charge')::numeric, 0::numeric, 'no charge while the institute pays');
  perform tests.eq((a ->> 'total')::numeric, 1000::numeric, 'total is the amount');
end $$;

-- Student pays 2%: 1000 x 2 / 98 = 20.41, rounded up to 21.
update public.app_settings set gateway_charge_payer = 'student', gateway_charge_percent = 2;
do $$
declare
  a jsonb := public.online_payment_start((select token from t_gwc), 1000);
  r jsonb;
begin
  perform tests.eq((a ->> 'charge')::numeric, 21::numeric, 'charge so the institute still gets the amount');
  perform tests.eq((a ->> 'total')::numeric, 1021::numeric, 'SSLCommerz is asked for the total');
  perform tests.throws(format($q$select public.online_payment_finish(%L, 'paid', 1000, 'BDT', 'v1')$q$, a ->> 'tran_id'),
    'amount_mismatch', 'the gateway must have taken the total');
  r := public.online_payment_finish(a ->> 'tran_id', 'paid', 1021, 'BDT', 'v1');
  perform tests.eq((select amount from public.receipts where id = (r ->> 'receipt_id')::uuid), 1000::numeric(12, 2),
    'the receipt is for the amount only');
  perform tests.ok((select note from public.receipts where id = (r ->> 'receipt_id')::uuid) like '%গেটওয়ে চার্জ ৳21%',
    'the note mentions the charge');
  perform tests.eq(public._payable(tests.id('gwc')), 2000::numeric, 'only the amount comes off the dues');
end $$;
reset role;

select tests.login_anon();
select tests.eq((public.pay_link_info((select token from t_gwc)) ->> 'charge_percent')::numeric, 2::numeric, 'the pay page shows the rate');
select tests.logout();

update public.app_settings set gateway_charge_payer = 'institute', gateway_charge_percent = 0;

\echo '14_gateway_charge: ok'
