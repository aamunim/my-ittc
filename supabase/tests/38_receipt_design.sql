-- Two-column A4 receipts and the print log. Runs after 01-37 and reuses their staff and receipts.

\set QUIET on
set client_min_messages = warning;

update public.staff set signed_out_at = null;
select tests.keep('pr_r', (select id from public.receipts order by received_at desc limit 1));

-- A design on A4 landscape saves.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.ok((public.save_receipt_template(null, 'Two columns', null, false, '{"paper": "a4l"}'::jsonb) ->> 'version')::int = 1, 'an a4l design saves');
select tests.throws($$select public.save_receipt_template(null, 'Bad', null, false, '{"paper": "a3"}'::jsonb)$$, 'invalid_config', 'an unknown paper is refused');
select tests.logout();

-- Prints are counted; the same person within seconds counts once.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.eq(public.log_receipt_print(tests.id('pr_r')), 1, 'first print');
select tests.eq(public.log_receipt_print(tests.id('pr_r')), 1, 'a double note is one print');
select tests.throws($$select public.log_receipt_print('00000000-0000-0000-0000-00000000dead')$$, 'receipt_not_found', 'only real receipts');
select tests.throws($$update public.receipt_prints set printed_at = now()$$, 'permission denied%', 'the log cannot be edited');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a5');
select tests.eq(public.log_receipt_print(tests.id('pr_r')), 2, 'someone else''s print is the second');
select tests.eq((select count(*)::int from public.receipt_prints where receipt_id = tests.id('pr_r')), 2, 'staff read the log');
select tests.logout();

\echo '38_receipt_design: ok'
