-- What the scanner reads: ID card tokens and the office copies of receipts.

\set QUIET on
set client_min_messages = warning;

do $$
declare v uuid;
begin
  for i in 1 .. 3 loop
    insert into public.students (student_code, full_name, course_id, admitted_on)
    values ('SC-' || i, 'Scan Student Khan ' || i, tests.id('course'), public.today_dhaka() - 5) returning id into v;
    perform tests.keep('sc_s' || i, v);
  end loop;
end $$;

-- Tokens seen along the way, readable after switching roles.
create temp table t_tok (name text primary key, token text not null);
grant all on t_tok to anon, authenticated;

-- ---------------------------------------------------------------------------
-- ID cards
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws(format($$select * from public.ensure_student_cards(array[%L]::uuid[])$$, tests.id('sc_s1')), 'permission denied', 'cashier cannot print cards');
select tests.throws(format($$select public.revoke_student_card(%L, 'lost')$$, tests.id('sc_s1')), 'permission denied', 'cashier cannot revoke');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
insert into t_tok select 'c' || right(s.student_code, 1), c.token
from public.ensure_student_cards(array[tests.id('sc_s1'), tests.id('sc_s2'), tests.id('sc_s1')]) c
join public.students s on s.id = c.student_id;
select tests.eq((select count(*) from t_tok), 2::bigint, 'one card each, asked twice');
select tests.eq((select array_agg(serial order by serial) from public.student_cards where student_id in (tests.id('sc_s1'), tests.id('sc_s2'))), array[1, 1], 'first serial');
select tests.ok((select bool_and(token ~ '^[0-9a-f]{24}$') from t_tok), 'random tokens');
-- Printing again reuses the live card.
select tests.eq((select token from public.ensure_student_cards(array[tests.id('sc_s1')])), (select token from t_tok where name = 'c1'), 'same card on reprint');
select tests.throws($$select * from public.ensure_student_cards('{}')$$, 'no_students', 'needs students');
select tests.throws($$insert into public.student_cards (student_id, serial) values (gen_random_uuid(), 1)$$, 'permission denied%', 'only through the functions');

-- Revoking: reasons checked; the old card stays, marked; the next print is serial 2.
select tests.throws(format($$select public.revoke_student_card(%L, 'stolen')$$, tests.id('sc_s1')), 'invalid_reason', 'reason checked');
select tests.throws(format($$select public.revoke_student_card(%L, 'other', '  ')$$, tests.id('sc_s1')), 'note_required', 'other needs a note');
select tests.throws($$select public.revoke_student_card(gen_random_uuid(), 'lost')$$, 'student_not_found', 'student checked');
select tests.eq(public.revoke_student_card(tests.id('sc_s1'), 'lost', ' left on the bus '), 1, 'revoked serial 1');
select tests.eq(public.revoke_student_card(tests.id('sc_s1'), 'lost'), null::integer, 'nothing left to revoke');
select tests.eq((select revoke_note from public.student_cards where student_id = tests.id('sc_s1') and serial = 1), 'left on the bus', 'note trimmed');
insert into t_tok select 'c1b', token from public.ensure_student_cards(array[tests.id('sc_s1')]);
select tests.eq((select serial from public.student_cards where token = (select token from t_tok where name = 'c1b')), 2, 'next card is serial 2');
select tests.ok((select token from t_tok where name = 'c1b') <> (select token from t_tok where name = 'c1'), 'new token');
select tests.eq((select count(*) from public.audit_log where table_name = 'student_cards' and row_id = (
  select id::text from public.student_cards where student_id = tests.id('sc_s1') and serial = 1)), 2::bigint, 'issue and revoke audited');
select tests.logout();

-- s2 leaves: the card is live but the student is not studying.
update public.students set status = 'dropped' where id = tests.id('sc_s2');

-- Anyone can check a card, and sees only a shortened name.
select tests.login_anon();
select tests.eq((select status || ':' || student_name || ':' || serial from public.verify_card((select token from t_tok where name = 'c1b'))),
  'valid:Scan S. K. 1.:2', 'live card');
select tests.eq((select status || ':' || (revoked_on is not null) from public.verify_card((select token from t_tok where name = 'c1'))), 'revoked:true', 'old card cancelled');
select tests.eq((select status from public.verify_card((select token from t_tok where name = 'c2'))), 'inactive', 'student not studying');
select tests.eq((select count(*) from public.verify_card(repeat('0', 24))), 0::bigint, 'unknown card');
select tests.eq((select count(*) from public.verify_card('nope')), 0::bigint, 'bad token');
select tests.throws($$select count(*) from public.student_cards$$, 'permission denied%', 'anon cannot list cards');
select tests.logout();

-- Staff (even a viewer-like cashier) can read cards for the scanner.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.eq((select count(*) from public.student_cards where student_id = tests.id('sc_s1')), 2::bigint, 'cashier reads cards');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000b9'); -- not staff
select tests.eq((select count(*) from public.student_cards), 0::bigint, 'non-staff see none');
select tests.logout();

-- ---------------------------------------------------------------------------
-- Office copies of receipts
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.add_charge(tests.id('sc_s3'), (select id from public.fee_heads where code = 'TUITION'), 3000, p_label => 'Scan', p_due_on => public.today_dhaka());
select tests.logout();

-- The cashier takes two payments; accounts takes one.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.keep('sc_r1', (public.record_payment(tests.id('sc_s3'), 500, 'cash') ->> 'receipt_id')::uuid);
select tests.keep('sc_r2', (public.record_payment(tests.id('sc_s3'), 700, 'bkash', 'TX-1') ->> 'receipt_id')::uuid);
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.keep('sc_r3', (public.record_payment(tests.id('sc_s3'), 100, 'cash') ->> 'receipt_id')::uuid);
select tests.logout();
insert into t_tok select 'r' || n, verify_token from public.receipts r, (values (1), (2), (3)) v(n) where r.id = tests.id('sc_r' || n);

select tests.login('00000000-0000-0000-0000-0000000000a4');
create temp table t_chk1 as select public.check_receipt_paper((select token from t_tok where name = 'r1')) as j;
select tests.eq((select (j ->> 'found')::boolean and not (j ->> 'already')::boolean from t_chk1), true, 'checked');
select tests.eq((select (j ->> 'receipt_id')::uuid from t_chk1), tests.id('sc_r1'), 'which receipt');
select tests.eq((select j ->> 'student_name' from t_chk1), 'Scan Student Khan 3', 'full name for staff');
select tests.eq((select how from public.receipt_paper_checks where receipt_id = tests.id('sc_r1')), 'scan', 'by scan');
select tests.eq((select (public.check_receipt_paper((select token from t_tok where name = 'r1')) ->> 'already')::boolean), true, 'second scan is already');
select tests.eq((select count(*) from public.receipt_paper_checks where receipt_id = tests.id('sc_r1')), 1::bigint, 'one check per receipt');
select tests.eq((select public.check_receipt_paper(repeat('0', 32)) ->> 'found'), 'false', 'unknown paper');
select tests.eq((select public.check_receipt_paper('not-a-token') ->> 'found'), 'false', 'garbage');
select tests.throws($$select public.check_receipt_paper()$$, 'token_or_id', 'needs one');
select tests.throws(format($$select public.check_receipt_paper(%L, %L)$$, repeat('0', 32), tests.id('sc_r1')), 'token_or_id', 'not both');
-- By hand, for a QR that will not read.
select tests.eq((select public.check_receipt_paper(p_receipt_id => tests.id('sc_r3')) ->> 'received_by'), '00000000-0000-0000-0000-0000000000a2', 'other person''s receipt');
select tests.eq((select how from public.receipt_paper_checks where receipt_id = tests.id('sc_r3')), 'manual', 'by hand');
select tests.throws($$insert into public.receipt_paper_checks (receipt_id, how) values (gen_random_uuid(), 'scan')$$, 'permission denied%', 'only through the function');

-- The closing keeps the paper count: two of the cashier's receipts, one checked.
select public.close_cash(0, '{}'::jsonb);
select tests.eq((select papers_checked || '/' || papers_total from public.cash_closings where staff_id = auth.uid() and day = public.today_dhaka()),
  '1/' || (select count(*) from public.receipts where received_by = auth.uid() and cancelled_at is null and import_batch_id is null
    and (received_at at time zone 'Asia/Dhaka')::date = public.today_dhaka()), 'papers on the closing');

-- Undo: one's own only (the cashier did not check r3? they did, by hand: so it is theirs).
select tests.ok(public.uncheck_receipt_paper(tests.id('sc_r1')), 'undo own');
select tests.ok(not exists (select 1 from public.receipt_paper_checks where receipt_id = tests.id('sc_r1')), 'gone');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a3'); -- another accounts
select public.check_receipt_paper((select token from t_tok where name = 'r2'));
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.ok(not public.uncheck_receipt_paper(tests.id('sc_r2')), 'cannot undo another''s');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.ok(public.uncheck_receipt_paper(tests.id('sc_r2')), 'accounts can undo anyone''s');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000b9');
select tests.throws(format($$select public.check_receipt_paper(%L)$$, (select token from t_tok where name = 'r1')), 'permission denied', 'non-staff cannot check');
select tests.eq((select count(*) from public.receipt_paper_checks), 0::bigint, 'non-staff see none');
select tests.logout();

\echo '28_scanner: ok'
