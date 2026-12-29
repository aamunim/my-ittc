-- Receipt series, the register's gap check, and correcting a wrong receipt.
-- Runs after 01-36 and reuses their staff and students.

\set QUIET on
set client_min_messages = warning;

update public.staff set signed_out_at = null;
select tests.keep('rs_a', (select student_id from public.student_balances where balance >= 5000 order by balance desc limit 1));
select tests.keep('rs_b', (select student_id from public.student_balances where balance >= 5000 and student_id <> tests.id('rs_a') order by balance desc limit 1));

-- Receipts issued so far all have their place in the open series.
select tests.eq((select count(*)::int from public.receipts where series_id is null), 0, 'every receipt has a series');
select tests.eq((select count(*)::int from public.receipt_series where closed_at is null), 1, 'one open series');

-- Only a super admin, with a fresh code and a reason, starts a series.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.start_receipt_series('', 50001, false, 'new book')$$, 'permission denied%', 'accounts cannot start a series');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.start_receipt_series('', 50001, false, ' ')$$, 'reason_required', 'a reason is needed');
select tests.throws($$select public.start_receipt_series('IT-1', 50001, false, 'x')$$, 'invalid_prefix', 'prefix: letters and digits');
select tests.throws($$select public.start_receipt_series('', 0, false, 'x')$$, 'invalid_start', 'start from 1 up');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000000a1', '55555555-0000-0000-0000-000000000001', interval '1 hour', interval '10 minutes');
select tests.throws($$select public.start_receipt_series('', 50001, false, 'new book')$$, 'step_up_required', 'a fresh code is needed');
select tests.logout();

-- The same shape again must start above every number already given.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.start_receipt_series('ITTC', 1, true, 'again')$$, 'series_start_too_low', 'numbers never go back');
select tests.eq((public.start_receipt_series(' ', 50001, false, 'new receipt book') ->> 'first_no'), '50001', 'a series from 50001');
select tests.logout();

select tests.eq((select count(*)::int from public.receipt_series where closed_at is null), 1, 'still one open series');
select tests.eq((select count(*)::int from public.receipt_series where closed_at is not null and closed_by = '00000000-0000-0000-0000-0000000000a1'), 1, 'the old one is closed, by whom');
select tests.ok(exists (select 1 from public.audit_log where table_name = 'receipt_series' and action = 'INSERT' and actor = '00000000-0000-0000-0000-0000000000a1'), 'the change is in the audit log');

select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.keep('rs_p1', (public.record_payment(tests.id('rs_a'), 500, 'cash') ->> 'receipt_id')::uuid);
select tests.keep('rs_p2', (public.record_payment(tests.id('rs_a'), 400, 'cash') ->> 'receipt_id')::uuid);
-- A failed payment gives its number back.
select tests.throws($$select public.record_payment(tests.id('rs_a'), 99999999, 'cash')$$, 'amount_exceeds_due', 'too much');
select tests.keep('rs_p3', (public.record_payment(tests.id('rs_b'), 300, 'cash') ->> 'receipt_id')::uuid);
select tests.logout();

select tests.eq((select array_agg(receipt_no order by serial_no) from public.receipts where id in (tests.id('rs_p1'), tests.id('rs_p2'), tests.id('rs_p3'))),
  array['50001', '50002', '50003'], 'numbers in order, none skipped');
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.start_receipt_series('', 50003, false, 'back')$$, 'series_start_too_low', 'a number already given is refused');
select tests.logout();

-- Nobody inserts a receipt with a number of their own.
select tests.throws($$insert into public.receipts (receipt_no, kind, student_id, amount, method) values ('50004', 'payment', tests.id('rs_a'), 1, 'cash')$$,
  'receipt_no_not_issued', 'numbers come only from the series');

-- The register: no gaps, counts and money per series.
select tests.login('00000000-0000-0000-0000-0000000000a5');
select tests.eq((select missing::int from public.receipt_series_overview() where prefix = '' and not yearly_reset), 0, 'no number missing');
select tests.eq((select issued::int from public.receipt_series_overview() where prefix = '' and not yearly_reset), 3, 'three given');
select tests.eq((select live_amount from public.receipt_series_overview() where prefix = '' and not yearly_reset), 1200.00, 'their total');
select tests.eq((select count(*)::int from public.receipt_gaps((select id from public.receipt_series where closed_at is null), 0)), 0, 'gap list is empty');
select tests.logout();

-- Correcting: a cashier cannot cancel; a super admin cancels and reissues in one step.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.throws($$select public.reissue_receipt(tests.id('rs_p1'), 'wrong student', tests.id('rs_b'), 500, 'cash')$$, 'cancel_first', 'cancel first, by approval');
select tests.logout();

create temp table rs_bal as select student_id, balance from public.student_balances where student_id in (tests.id('rs_a'), tests.id('rs_b'));
grant select on rs_bal to authenticated;

select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.reissue_receipt(tests.id('rs_p1'), '', tests.id('rs_b'), 500, 'cash')$$, 'reason_required', 'a reason is needed');
select tests.keep('rs_new', (public.reissue_receipt(tests.id('rs_p1'), 'wrong student', tests.id('rs_b'), 500, 'cash', null, null, '66666666-0000-0000-0000-000000000001') ->> 'receipt_id')::uuid);
select tests.eq((public.reissue_receipt(tests.id('rs_p1'), 'wrong student', tests.id('rs_b'), 500, 'cash', null, null, '66666666-0000-0000-0000-000000000001') ->> 'receipt_id')::uuid,
  tests.id('rs_new'), 'a resent form gives the same receipt');
select tests.throws($$select public.reissue_receipt(tests.id('rs_p1'), 'again', tests.id('rs_b'), 500, 'cash')$$, 'already_reissued', 'only one correction');
select tests.throws($$select public.reissue_receipt(tests.id('rs_new'), 'x', tests.id('rs_b'), 500, 'cash')$$, 'cannot_approve_own_receipt', 'not one''s own receipt');
select tests.throws($$select public.cancel_receipt_now(tests.id('rs_new'), 'x')$$, 'cannot_approve_own_receipt', 'nor cancel at once what one corrected oneself');
select tests.logout();

select tests.ok((select cancelled_at is not null and cancel_reason = 'wrong student' from public.receipts where id = tests.id('rs_p1')), 'the wrong receipt stays, cancelled');
select tests.eq((select receipt_no from public.receipts where id = tests.id('rs_new')), '50004', 'the right one takes the next number');
select tests.eq((select replaces_id from public.receipts where id = tests.id('rs_new')), tests.id('rs_p1'), 'linked to the one it replaces');
select tests.ok((select n.received_by = o.received_by and n.received_at = o.received_at and n.reissued_by = '00000000-0000-0000-0000-0000000000a1'
  from public.receipts n join public.receipts o on o.id = n.replaces_id where n.id = tests.id('rs_new')),
  'the cash stays with who took it, when; who corrected is kept');
select tests.eq((select balance from public.student_balances where student_id = tests.id('rs_a')), (select balance + 500 from rs_bal where student_id = tests.id('rs_a')), 'the wrong student owes it again');
select tests.eq((select balance from public.student_balances where student_id = tests.id('rs_b')), (select balance - 500 from rs_bal where student_id = tests.id('rs_b')), 'the right student is paid');

-- Already cancelled by approval: whoever takes payments issues the right one.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.keep('rs_req', public.request_receipt_cancel(tests.id('rs_p2'), 'amount typed wrong'));
select tests.keep('rs_req2', public.request_receipt_cancel(tests.id('rs_new'), 'not sure'));
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.decide_approval(tests.id('rs_req2'), true)$$, 'cannot_approve_own_receipt', 'nor approve cancelling what one corrected oneself');
select public.decide_approval(tests.id('rs_req2'), false, 'it is right');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a3');
select public.decide_approval(tests.id('rs_req'), true);
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.keep('rs_new2', (public.reissue_receipt(tests.id('rs_p2'), null, tests.id('rs_a'), 350, 'cash') ->> 'receipt_id')::uuid);
select tests.throws($$select public.reissue_receipt(tests.id('rs_p3'), 'x', tests.id('rs_b'), 300, 'online')$$, 'cancel_first', 'live receipt: cancel first');
select tests.logout();
select tests.eq((select replaces_id from public.receipts where id = tests.id('rs_new2')), tests.id('rs_p2'), 'second correction linked');

-- Cancelled numbers stay in the register; nothing is missing; the nightly check agrees.
select tests.login('00000000-0000-0000-0000-0000000000a5');
select tests.eq((select array[issued, cancelled, missing]::int[] from public.receipt_series_overview() where prefix = '' and not yearly_reset), array[5, 2, 0], 'five given, two cancelled, none missing');
select tests.logout();
select public.run_integrity_check();
select tests.eq((select (counts ->> 'gaps')::int from public.integrity_checks order by id desc limit 1), 0, 'no gaps');
select tests.eq((select (counts ->> 'guards')::int from public.integrity_checks order by id desc limit 1), 0, 'guards on');
select tests.eq((select (counts ->> 'receipts')::int from public.integrity_checks order by id desc limit 1), 0, 'the books still add up');

-- A number given with no receipt is found (simulated by moving the counter on).
update public.receipt_series_counters set last_no = last_no + 2 where series_id = (select id from public.receipt_series where closed_at is null);
select public.run_integrity_check();
select tests.eq((select (counts ->> 'gaps')::int from public.integrity_checks order by id desc limit 1), 1, 'a gap is reported');
select tests.login('00000000-0000-0000-0000-0000000000a5');
select tests.eq((select from_text || '..' || to_text from public.receipt_gaps((select id from public.receipt_series where closed_at is null), 0)), '50006..50007', 'which numbers');
select tests.logout();
update public.receipt_series_counters set last_no = last_no - 2 where series_id = (select id from public.receipt_series where closed_at is null);

-- A yearly series with a prefix.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.eq((public.start_receipt_series('mi', 1, true, 'yearly again') ->> 'first_no'), 'MI-' || extract(year from public.today_dhaka()) || '-000001', 'a yearly series with a prefix');
select tests.logout();

\echo '37_receipt_series: ok'
