-- Money safety. Runs after 01-34 and reuses their staff and students.
--   a1 super_admin, a2 and a3 accounts, a4 cashier.

\set QUIET on
set client_min_messages = warning;

-- 34 signed some of them out everywhere.
update public.staff set signed_out_at = null;
-- Earlier tests' approvals happened "yesterday", so today's limits start from nothing.
update public.approvals set requested_at = requested_at - interval '1 day', decided_at = decided_at - interval '1 day';

select tests.keep('ms_student', (select student_id from public.student_balances where balance >= 5000 order by balance desc limit 1));

-- Receipts: a2 takes one, the cashier takes the rest.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.keep('ms_p1', (public.record_payment(tests.id('ms_student'), 500, 'cash') ->> 'receipt_id')::uuid);
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.keep('ms_p' || g, (public.record_payment(tests.id('ms_student'), 500, 'cash') ->> 'receipt_id')::uuid)
from generate_series(2, 7) g;
select tests.logout();

-- ---------------------------------------------------------------------------
-- 31: nobody approves the cancel or refund of a receipt they took.
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a3');
select tests.keep('ms_c1', public.request_receipt_cancel(tests.id('ms_p1'), 'wrong student'));
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.decide_approval(tests.id('ms_c1'), true)$$, 'cannot_approve_own_receipt', 'one''s own receipt cannot be cancelled by oneself');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.decide_approval(tests.id('ms_c1'), true);
select tests.ok((select cancelled_at is not null from public.receipts where id = tests.id('ms_p1')), 'someone else can');
select tests.logout();

-- ---------------------------------------------------------------------------
-- 30: daily limits on approvals.
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.save_money_limits(300, 1, 100, '08:00', '18:00')$$, 'permission denied%', 'accounts cannot set the limits');
select tests.keep('ms_r2', public.request_refund(tests.id('ms_p2'), 200, 'cash', 'left the course'));
select tests.keep('ms_r3', public.request_refund(tests.id('ms_p3'), 200, 'cash', 'left the course'));
select tests.keep('ms_c' || g, public.request_receipt_cancel(tests.id('ms_p' || g), 'typed twice')) from generate_series(4, 7) g;
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.save_money_limits(0, 1, 100, '08:00', '18:00')$$, 'invalid_limit', 'a limit is more than nothing');
select tests.throws($$select public.save_money_limits(300, 0, 100, '08:00', '18:00')$$, 'invalid_limit', 'at least one cancel');
select tests.throws($$select public.save_money_limits(300.555, 1, 100, '08:00', '18:00')$$, 'invalid_limit', 'whole paisa');
select tests.throws($$select public.save_money_limits(300, 1, 100, '18:00', '08:00')$$, 'invalid_hours', 'the office opens before it closes');
select public.save_money_limits(300, 1, 100, '08:00', '18:00');
select tests.eq((select array[daily_refund_approve_limit, daily_cancel_approve_limit, large_discount_alert] from public.app_settings), array[300, 1, 100]::numeric[], 'limits saved');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a3');
select public.decide_approval(tests.id('ms_r2'), true);
select tests.throws($$select public.decide_approval(tests.id('ms_r3'), true)$$, 'daily_limit', 'refunds past the day''s limit are refused');
select public.decide_approval(tests.id('ms_r3'), true, null, 100);
select tests.eq((select status::text from public.approvals where id = tests.id('ms_r3')), 'approved', 'a part that fits under the limit is fine');
select public.decide_approval(tests.id('ms_c4'), true);
select tests.throws($$select public.decide_approval(tests.id('ms_c5'), true)$$, 'daily_limit', 'cancels past the day''s limit are refused');
select public.decide_approval(tests.id('ms_c6'), false, 'no');
select tests.eq((select status::text from public.approvals where id = tests.id('ms_c6')), 'rejected', 'rejecting is not limited');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.decide_approval(tests.id('ms_c5'), true);
select tests.eq((select status::text from public.approvals where id = tests.id('ms_c5')), 'approved', 'a super admin has no limit');
select public.save_money_limits(null, null, 100, '08:00', '18:00');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a3');
select public.decide_approval(tests.id('ms_c7'), true);
select tests.eq((select status::text from public.approvals where id = tests.id('ms_c7')), 'approved', 'empty means no limit');
select tests.logout();

-- ---------------------------------------------------------------------------
-- 33: red flags.
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a1');
-- Office hours that leave out the present moment.
select public.save_money_limits(null, null, 100,
  case when (now() at time zone 'Asia/Dhaka')::time < '12:00' then '13:00' else '01:00' end::time,
  case when (now() at time zone 'Asia/Dhaka')::time < '12:00' then '14:00' else '02:00' end::time);
select public.give_discount(tests.id('ms_student'), 150, 'hardship');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.throws($$select public.suspicious_activity()$$, 'permission denied%', 'the cashier does not see the red flags');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.ok((select count(*) from jsonb_array_elements(public.suspicious_activity() -> 'off_hours') x
  where (x ->> 'id')::uuid = tests.id('ms_p2')) = 1, 'a receipt outside office hours is flagged');
select tests.ok(not exists (select 1 from jsonb_array_elements(public.suspicious_activity() -> 'off_hours') x
  where (x ->> 'id')::uuid in (select id from public.receipts where kind = 'refund')), 'refunds are not');
select tests.ok(exists (select 1 from jsonb_array_elements(public.suspicious_activity() -> 'many_cancels') x
  where (x ->> 'requested_by')::uuid = '00000000-0000-0000-0000-0000000000a2' and (x ->> 'count')::int >= 4), 'four cancel requests in an hour are flagged');
select tests.ok(not exists (select 1 from jsonb_array_elements(public.suspicious_activity() -> 'many_cancels') x
  where (x ->> 'requested_by')::uuid = '00000000-0000-0000-0000-0000000000a3'), 'one is not');
select tests.ok(exists (select 1 from jsonb_array_elements(public.suspicious_activity() -> 'big_discounts') x
  where (x ->> 'student_id')::uuid = tests.id('ms_student') and (x ->> 'amount')::numeric = 150), 'a large discount is flagged');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.save_money_limits(null, null, 5000, '08:00', '18:00');
select tests.eq(jsonb_array_length(public.suspicious_activity() -> 'big_discounts'), 0, 'not above a higher alert amount');
select tests.logout();

-- ---------------------------------------------------------------------------
-- 32: the nightly check.
-- ---------------------------------------------------------------------------
select tests.ok(not has_function_privilege('authenticated', 'public.run_integrity_check(uuid)', 'execute'), 'only the nightly job runs the check itself');
select public.run_integrity_check();
select tests.eq((select array[(counts ->> 'receipts')::int, (counts ->> 'reversals')::int, (counts ->> 'guards')::int]
  from public.integrity_checks order by id desc limit 1), array[0, 0, 0], 'the books add up');

-- A receipt changed behind the database's back.
alter table public.receipts disable trigger receipts_guard;
update public.receipts set amount = amount + 1 where id = tests.id('ms_p2');
alter table public.receipts enable trigger receipts_guard;
select tests.eq((public.run_integrity_check() -> 'counts' ->> 'receipts')::int, 1, 'a receipt that does not match its ledger is found');
select tests.ok((select problems @> jsonb_build_array(jsonb_build_object('check', 'receipts', 'receipt_id', tests.id('ms_p2')))
  from public.integrity_checks order by id desc limit 1), 'and named');
alter table public.receipts disable trigger receipts_guard;
update public.receipts set amount = amount - 1 where id = tests.id('ms_p2');
alter table public.receipts enable trigger receipts_guard;

-- A guard switched off.
alter table public.ledger_entries disable trigger ledger_no_change;
select tests.eq((public.run_integrity_check() -> 'counts' ->> 'guards')::int, 1, 'a switched-off guard is found');
alter table public.ledger_entries enable trigger ledger_no_change;

-- A drawer that came up short.
select tests.ok((select (counts ->> 'cash')::int from public.integrity_checks order by id desc limit 1)
  = (select count(*) from public.cash_closings where day >= public.today_dhaka() - 7 and difference <> 0), 'short or over drawers are listed');

select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.check_integrity_now()$$, 'permission denied%', 'accounts cannot run it');
select tests.eq((select count(*)::int from public.integrity_checks), 0, 'nor read the results');
select tests.ok(public.suspicious_activity() -> 'integrity' is not null, 'a failed check is a red flag');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.check_integrity_now()$$, 'too_soon', 'not twice in a minute');
select tests.ok((select count(*) from public.integrity_checks) > 0, 'the super admin reads the results');
select tests.logout();
update public.integrity_checks set run_at = run_at - interval '2 minutes';
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.ok((public.check_integrity_now() ->> 'id') is not null, 'the super admin runs it');
select tests.eq((select run_by from public.integrity_checks order by id desc limit 1), '00000000-0000-0000-0000-0000000000a1'::uuid, 'and it says who');
select tests.logout();

-- ---------------------------------------------------------------------------
-- 17: with the IP list on, only sessions the panel approved get data.
-- ---------------------------------------------------------------------------
select tests.ok(not has_function_privilege('authenticated', 'public.approve_session(uuid, uuid, text, boolean)', 'execute'), 'only the panel''s server approves sessions');

select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.eq(public.staff_session_check('203.0.113.10', 'test') ->> 'ip_ok', 'true', 'with the list off every session is fine');
select public.set_ip_lock(true, '203.0.113.10');
select tests.eq(public.current_staff_role(), null::public.staff_role, 'switched on, an unapproved session has no role');
select tests.eq(public.staff_session_check('203.0.113.10', 'test') ->> 'ip_ok', 'false', 'the panel is told to approve it');
reset role;
select tests.ok(public.approve_session(md5('00000000-0000-0000-0000-0000000000a1' || 'session')::uuid, '00000000-0000-0000-0000-0000000000a1', '203.0.113.10'), 'the panel''s server approves it');
set role authenticated;
select tests.eq(public.current_staff_role()::text, 'super_admin', 'then it has its role');
select tests.eq(public.staff_session_check('203.0.113.10', 'test') ->> 'ip_ok', 'true', 'and the panel sees it approved');
select tests.logout();

-- A session that signed in straight against Supabase never gets data, even having asked.
select tests.login_as('00000000-0000-0000-0000-0000000000a2', '22222222-0000-0000-0000-000000000001', interval '1 hour');
select tests.eq(public.staff_session_check('192.0.2.200', 'curl') ->> 'state', 'ok', 'the session is known');
select tests.eq(public.current_staff_role(), null::public.staff_role, 'but has no role');
select tests.eq((select count(*)::int from public.receipts), 0, 'and reads nothing');
select tests.logout();
select tests.ok(not public.approve_session('22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', '192.0.2.200'), 'nor is it approved from an address not listed');
select tests.ok(not public.approve_session('22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', '203.0.113.10'), 'a session is approved only for its own user');

-- A locked session is not approved.
update public.staff_sessions set locked_at = now() where session_id = '22222222-0000-0000-0000-000000000001';
select tests.ok(not public.approve_session('22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', '192.0.2.200', true), 'nor while locked');
update public.staff_sessions set locked_at = null where session_id = '22222222-0000-0000-0000-000000000001';
select tests.ok(public.approve_session('22222222-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', '192.0.2.200', true), 'an emergency address of the server''s is approved');

select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.set_ip_lock(false, null);
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000000a3', '22222222-0000-0000-0000-000000000002', interval '1 hour');
select tests.eq(public.current_staff_role()::text, 'accounts', 'switched off, sessions work as before');
select tests.logout();

delete from public.staff_sessions;
\echo '35_money_safety: ok'
