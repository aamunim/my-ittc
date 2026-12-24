-- Online payments of another amount, asking the gateway again, and the panel's totals.

\set QUIET on
set client_min_messages = warning;
update public.staff set signed_out_at = null;

do $$
declare
  v_s uuid;
begin
  insert into public.students (student_code, full_name, phone) values ('OC-0001', 'Online Check Test', '01700000019') returning id into v_s;
  perform tests.keep('oc', v_s);
end $$;
create temp table t_oc as
  select public.online_payments_overview() as before from (select tests.login('00000000-0000-0000-0000-0000000000a4')) x;
select tests.logout();
grant select on t_oc to authenticated;
insert into public.online_payments (student_id, amount, gateway, tran_id, created_at) values
  (tests.id('oc'), 1000, 'sslcommerz', 'ITTC0000000000000000OC01', '2020-01-01 17:59+00'),
  (tests.id('oc'), 2000, 'sslcommerz', 'ITTC0000000000000000OC02', '2020-01-01 18:00+00'),
  (tests.id('oc'), 3000, 'moneybag', 'ITTC0000000000000000OC03', '2020-01-02 12:00+00');

-- Only the edge functions note a mismatch.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.online_payment_mismatch('ITTC0000000000000000OC01', 5, 'BDT', 'v')$$, 'permission denied%', 'staff cannot');
select tests.logout();

set role service_role;
select tests.throws($$select public.online_payment_mismatch('ITTCNOPE', 5, 'BDT', 'v')$$, 'payment_not_found', 'unknown');
do $$
declare
  v_tran text := 'ITTC0000000000000000OC01';
  o public.online_payments;
  v_first timestamptz;
begin
  perform public.online_payment_finish(v_tran, 'failed', p_note => 'x');
  perform tests.throws(format($q$select public.online_payment_finish(%L, 'paid', 900, 'BDT', 'val-a')$q$, v_tran), 'amount_mismatch', 'not paid');
  perform public.online_payment_mismatch(v_tran, 900, 'BDT', 'val-a', 'VISA', 'BANK-1');
  select * into o from public.online_payments where tran_id = v_tran;
  perform tests.eq(o.mismatch_amount, 900.00::numeric, 'what came in');
  perform tests.eq(o.status::text, 'started', 'no longer shown as failed');
  perform tests.eq(o.bank_tran_id, 'BANK-1', 'the bank''s ID for the office');
  perform tests.eq(o.receipt_id, null, 'no receipt');
  perform tests.keep('oc1', o.id);
end $$;
reset role;

-- Dealing with it: super admin and accounts, once, with a note.
select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws(format('select public.resolve_online_mismatch(%L, %L)', tests.id('oc1'), 'x'), 'permission denied%', 'cashier cannot');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.eq((public.online_payments_overview('2030-01-01', '2030-01-02') ->> 'mismatch')::int,
  (select (before ->> 'mismatch')::int + 1 from t_oc), 'counted whatever the days');
select tests.throws(format('select public.resolve_online_mismatch(%L, %L)', tests.id('oc1'), '  '), 'note_required', 'a note is needed');
select public.resolve_online_mismatch(tests.id('oc1'), ' Money returned ');
select tests.throws(format('select public.resolve_online_mismatch(%L, %L)', tests.id('oc1'), 'again'), 'nothing_to_resolve', 'once');
select tests.eq((select resolved_note from public.online_payments where id = tests.id('oc1')), 'Money returned', 'note kept');
select tests.eq((select resolved_by from public.online_payments where id = tests.id('oc1')), '00000000-0000-0000-0000-0000000000a2'::uuid, 'and who');
select tests.eq((public.online_payments_overview() ->> 'mismatch')::int, (select (before ->> 'mismatch')::int from t_oc), 'no longer waiting');
select tests.logout();

-- The same report again does not reopen it; another payment does.
set role service_role;
select public.online_payment_mismatch('ITTC0000000000000000OC01', 900, 'BDT', 'val-a');
select tests.ok((select resolved_at is not null from public.online_payments where id = tests.id('oc1')), 'still dealt with');
select public.online_payment_mismatch('ITTC0000000000000000OC01', 10, 'USD', 'val-b');
select tests.ok((select resolved_at is null and mismatch_currency = 'USD' and note like '%900.00 BDT (val-a)%'
                 from public.online_payments where id = tests.id('oc1')), 'another one is open, the first in the note');
reset role;

-- Asking again: which gateway, for whom.
select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.eq(public.online_payment_recheck_gateway('ITTC0000000000000000OC02'), 'sslcommerz', 'SSLCommerz');
select tests.eq(public.online_payment_recheck_gateway('ITTC0000000000000000OC03'), 'moneybag', 'Moneybag');
select tests.eq(public.online_payment_recheck_gateway('ITTCNOPE'), null, 'unknown');
select tests.eq(public.online_payment_recheck_allowed('ITTC0000000000000000OC02'), false, 'the Moneybag function only asks about its own');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a5'); -- viewer
select tests.throws($$select public.online_payment_recheck_gateway('ITTC0000000000000000OC02')$$, 'permission denied%', 'viewer cannot ask');
select tests.eq((public.online_payments_overview() ->> 'mismatch')::int, (select (before ->> 'mismatch')::int + 1 from t_oc), 'but sees the totals');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000b1'); -- a student
select tests.throws($$select public.online_payments_overview()$$, 'permission denied%', 'not a student');
select tests.logout();

-- Totals by Dhaka day; a paid one has nothing left to ask.
set role service_role;
select public.online_payment_finish('ITTC0000000000000000OC02', 'paid', 2000, 'BDT', 'val-c');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.eq(public.online_payment_recheck_gateway('ITTC0000000000000000OC02'), null, 'paid: nothing to ask');
do $$
declare
  v jsonb := public.online_payments_overview('2020-01-02', '2020-01-02');
begin
  perform tests.eq((v ->> 'paid')::int, 1, 'midnight in Dhaka starts the day');
  perform tests.eq((v ->> 'paid_amount')::numeric, 2000.00::numeric, 'paid');
  perform tests.eq((v ->> 'waiting_amount')::numeric, 3000.00::numeric, 'waiting');
  v := public.online_payments_overview('2020-01-01', '2020-01-01');
  perform tests.eq((v ->> 'waiting')::int, 0, 'a mismatch is not "waiting"');
end $$;
select tests.logout();

\echo '49_online_checks: ok'
