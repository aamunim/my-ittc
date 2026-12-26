-- One transaction number, one receipt. Runs after 01-50 and reuses their staff and students.

\set QUIET on
set client_min_messages = warning;

select tests.keep('ro_a', (select b.student_id from public.student_balances b join public.students s on s.id = b.student_id
  where b.balance >= 1000 and s.status <> 'archived' order by b.balance desc, b.student_id limit 1));
select tests.keep('ro_b', (select b.student_id from public.student_balances b join public.students s on s.id = b.student_id
  where b.balance >= 1000 and s.status <> 'archived' and s.id <> tests.id('ro_a') order by b.balance desc, b.student_id limit 1));

select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.keep('ro_r1', (public.record_payment(tests.id('ro_a'), 100, 'bkash', 'Ro51 Abc-9', null, null, '51510000-0000-4000-8000-000000000001') ->> 'receipt_id')::uuid);
select tests.throws($$select public.record_payment(tests.id('ro_b'), 100, 'bkash', 'RO51ABC9')$$, 'reference_used', 'another student');
select tests.throws($$select public.record_payment(tests.id('ro_a'), 100, 'bkash', ' ro51abc9 ')$$, 'reference_used', 'the same student');
select tests.eq((public.record_payment(tests.id('ro_a'), 100, 'bkash', 'Ro51 Abc-9', null, null, '51510000-0000-4000-8000-000000000001') ->> 'replayed')::boolean, true, 'a retry still answers');
select public.record_payment(tests.id('ro_b'), 100, 'bank', 'RO51ABC9');
select public.record_payment(tests.id('ro_b'), 100, 'cash', 'RO51ABC9');
select public.record_payment(tests.id('ro_b'), 100, 'cash', 'RO51ABC9');
select tests.logout();

-- A cancelled receipt frees its number.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.cancel_receipt_now(tests.id('ro_r1'), 'wrong student');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4');
select public.reissue_receipt(tests.id('ro_r1'), null, tests.id('ro_b'), 100, 'bkash', 'RO51ABC9');
select tests.throws($$select public.record_payment(tests.id('ro_a'), 100, 'bkash', 'RO51ABC9')$$, 'reference_used', 'the new receipt has it');
select tests.logout();

\echo '51_reference_once: ok'
