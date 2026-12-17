-- A super admin cancels a receipt at once. Runs after 01-35 and reuses their staff and students.

\set QUIET on
set client_min_messages = warning;

update public.staff set signed_out_at = null;
select tests.keep('sc_student', (select student_id from public.student_balances where balance >= 3000 order by balance desc offset 2 limit 1));

select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.keep('sc_p1', (public.record_payment(tests.id('sc_student'), 700, 'cash') ->> 'receipt_id')::uuid);
select tests.keep('sc_p2', (public.record_payment(tests.id('sc_student'), 300, 'cash') ->> 'receipt_id')::uuid);
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.keep('sc_own', (public.record_payment(tests.id('sc_student'), 200, 'cash') ->> 'receipt_id')::uuid);
select tests.logout();

create temp table sc_balance as select balance from public.student_balances where student_id = tests.id('sc_student');
grant select on sc_balance to authenticated;

-- A waiting request by accounts on the same receipt.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.keep('sc_req', public.request_receipt_cancel(tests.id('sc_p1'), 'typed twice'));
select tests.throws($$select public.cancel_receipt_now(tests.id('sc_p1'), 'wrong')$$, 'permission denied%', 'accounts cannot cancel at once');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.cancel_receipt_now(tests.id('sc_p1'), ' ')$$, 'reason_required', 'a reason is needed');
select tests.throws($$select public.cancel_receipt_now(tests.id('sc_own'), 'wrong')$$, 'cannot_approve_own_receipt', 'not one''s own receipt');
select tests.logout();

-- Without a fresh code (step-up), nothing happens.
select tests.login_as('00000000-0000-0000-0000-0000000000a1', '33333333-0000-0000-0000-000000000001', interval '1 hour', interval '10 minutes');
select tests.throws($$select public.cancel_receipt_now(tests.id('sc_p1'), 'wrong')$$, 'step_up_required', 'a fresh code is needed');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.eq((public.cancel_receipt_now(tests.id('sc_p1'), 'wrong student', '44444444-0000-0000-0000-000000000001') ->> 'cancelled')::boolean, true, 'the super admin cancels at once');
select tests.eq((public.cancel_receipt_now(tests.id('sc_p1'), 'wrong student', '44444444-0000-0000-0000-000000000001') ->> 'replayed')::boolean, true, 'a resent form is not cancelled twice');
select tests.throws($$select public.cancel_receipt_now(tests.id('sc_p1'), 'again')$$, 'receipt_already_cancelled', 'only once');
select tests.logout();

select tests.ok((select cancelled_at is not null and cancel_reason = 'wrong student' and cancelled_by = '00000000-0000-0000-0000-0000000000a1'
  from public.receipts where id = tests.id('sc_p1')), 'the receipt says cancelled, why and by whom');
select tests.eq((select balance from public.student_balances where student_id = tests.id('sc_student')),
  (select balance + 700 from sc_balance), 'its money is owed again');
select tests.eq((select status::text from public.approvals where id = tests.id('sc_req')), 'rejected', 'the waiting request is closed');
select public.run_integrity_check();
select tests.eq((select (counts ->> 'receipts')::int from public.integrity_checks order by id desc limit 1), 0, 'the books still add up');

\echo '36_super_admin_cancel: ok'
