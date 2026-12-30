-- Exams: who may sit, the fee, and when the admit card opens and shuts.

\set QUIET on
set client_min_messages = warning;

insert into public.courses (id, name) values ('00000000-0000-0000-0000-000000006300', 'Exam course');
insert into public.batches (id, course_id, name) values ('00000000-0000-0000-0000-000000006301', '00000000-0000-0000-0000-000000006300', 'E-1');
insert into public.students (id, student_code, full_name, course_id, batch_id, phone)
  select ('00000000-0000-0000-0000-00000000631' || i)::uuid, 'EX-' || i, 'Exam Student ' || i, '00000000-0000-0000-0000-000000006300', '00000000-0000-0000-0000-000000006301', '0171000063' || i
  from generate_series(1, 4) i;
create function pg_temp.st(i integer) returns uuid language sql as $$ select ('00000000-0000-0000-0000-00000000631' || i)::uuid $$;
create function pg_temp.exam(p_days integer, p jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', 'In-course 1', 'batch_id', '00000000-0000-0000-0000-000000006301', 'starts_on', public.today_dhaka() + p_days,
    'fee', 500, 'fee_due_on', public.today_dhaka() + 1, 'opens_before', 5, 'min_attendance', 75, 'subjects', '["Bangla", " ICT ", "Bangla", ""]'::jsonb) || p $$;
create function pg_temp.state(i integer) returns text language sql as $$
  select x ->> 'state' from jsonb_array_elements(public.exam_sheet(tests.id('exam')) -> 'students') x where x ->> 'id' = pg_temp.st(i)::text $$;
grant execute on all functions in schema pg_temp to public;

-- Only accounts and super admins write; everyone on the staff reads.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.throws($$select public.save_exam(null, pg_temp.exam(5))$$, 'permission denied', 'a cashier makes no exam');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.save_exam(null, pg_temp.exam(5, '{"subjects": []}'))$$, 'exam_subjects_required', 'subjects are needed');
select tests.throws($$select public.save_exam(null, pg_temp.exam(5, '{"fee_due_on": null}'))$$, 'due_date_required', 'a fee has a last day');
select tests.throws($$select public.save_exam(null, pg_temp.exam(0))$$, 'exam_fee_day_late', 'the fee is due before the exam');
select tests.keep('exam', public.save_exam(null, pg_temp.exam(5)));
select tests.eq((select subjects from public.exams where id = tests.id('exam')), array['Bangla', 'ICT'], 'subjects tidied, in order');
select tests.eq((select count(*) from public.exam_students where exam_id = tests.id('exam')), 4::bigint, 'the whole batch is on the list');
select tests.eq(public.refresh_exam_list(tests.id('exam'), jsonb_build_object(pg_temp.st(1), 90, pg_temp.st(2), 75, pg_temp.st(3), 60, gen_random_uuid(), 50, pg_temp.st(4), 'x')),
  '{"added": 0, "attendance": 3}', 'attendance kept for those on the list');
select tests.throws($$select public.open_exam(tests.id('exam'))$$, 'exam_nobody', 'nobody may sit yet');
select tests.eq(public.accept_exam_suggestions(tests.id('exam')), 2, 'yes to those with enough attendance');
select tests.throws($$select public.decide_exam_students(tests.id('exam'), array[pg_temp.st(3)], true)$$, 'exam_reason_required', 'below the line needs a reason');
select tests.eq(public.decide_exam_students(tests.id('exam'), array[pg_temp.st(3)], true, 'Was ill'), 1, 'with a reason');
select tests.eq((select count(*) from public.student_installments where student_id = pg_temp.st(1)), 0::bigint, 'nothing charged in a draft');

-- An older due, and a later one that does not count.
select public.add_charge(pg_temp.st(2), (select id from public.fee_heads where code = 'TUITION'), 3000, null, 'April', public.today_dhaka() - 10);
select public.add_charge(pg_temp.st(1), (select id from public.fee_heads where code = 'TUITION'), 3000, null, 'July', public.today_dhaka() + 40);
select tests.eq(public.open_exam(tests.id('exam')), '{"may_sit": 3, "charged": 3}', 'opened');
select tests.throws($$select public.open_exam(tests.id('exam'))$$, 'exam_already_open', 'only once');
select tests.throws($$select public.delete_exam(tests.id('exam'))$$, 'exam_already_open', 'an open exam stays');
select tests.throws($$select public.save_exam(tests.id('exam'), pg_temp.exam(5, '{"fee": 600}'))$$, 'exam_already_open', 'the fee stays');
select tests.eq(public.save_exam(tests.id('exam'), pg_temp.exam(6, '{"name": "In-course one"}')), tests.id('exam'), 'the day and the name may change');
select tests.eq((select array_agg(card_no order by student_id) from public.exam_students where exam_id = tests.id('exam')), array[1, 2, 3, null], 'numbers by student ID');
select tests.eq((select array_agg(balance) from public.installment_balances where student_id = pg_temp.st(4)), null, 'who was not said yes to is not charged');
select tests.eq(array[pg_temp.state(1), pg_temp.state(2), pg_temp.state(3), pg_temp.state(4)], array['fee', 'fee', 'fee', 'undecided'], 'all wait for the fee');

-- Paid: waits for the day, then opens; money taken back shuts it.
create temp table paid as select public.record_payment(pg_temp.st(1), 500, 'cash', null, null, (select installment_id from public.exam_students where student_id = pg_temp.st(1))) as r;
select public.record_payment(pg_temp.st(2), 500, 'cash', null, null, (select installment_id from public.exam_students where student_id = pg_temp.st(2)));
select tests.eq(array[pg_temp.state(1), pg_temp.state(2)], array['waiting', 'dues'], 'the day before the card, and an older due');
select public.save_exam(tests.id('exam'), pg_temp.exam(5));
select tests.eq(pg_temp.state(1), 'open', 'open five days before');
select public.save_exam(tests.id('exam'), pg_temp.exam(5, '{"need_photo": true}'));
select tests.eq(pg_temp.state(1), 'photo', 'a photo when asked for');
select public.save_exam(tests.id('exam'), pg_temp.exam(5));
select tests.eq((public.exam_sheet(tests.id('exam')) ->> 'fee_collected')::numeric, 1000.00, 'collected');
select tests.eq((select concat_ws(' ', x ->> 'may_sit', x ->> 'undecided', x ->> 'open') from jsonb_array_elements(public.exam_list()) x where x ->> 'id' = tests.id('exam')::text), '3 1 1', 'the list counts');

-- A no takes an unpaid fee back, a paid one stays with the office.
select tests.throws($$select public.decide_exam_students(tests.id('exam'), array[pg_temp.st(1)], false)$$, 'exam_fee_paid', 'paid already');
select public.decide_exam_students(tests.id('exam'), array[pg_temp.st(3)], false, 'Left');
select tests.eq((select balance from public.student_balances where student_id = pg_temp.st(3)), 0.00, 'the fee is gone');
select public.decide_exam_students(tests.id('exam'), array[pg_temp.st(3), pg_temp.st(4)], true, 'Back again');
select tests.eq((select array_agg(balance order by student_id) from public.student_balances where student_id in (pg_temp.st(3), pg_temp.st(4))), array[500.00, 500.00], 'charged at once, one time');
select tests.eq((select array_agg(card_no order by student_id) from public.exam_students where exam_id = tests.id('exam')), array[1, 2, 3, 4], 'the number is kept, a new one follows');
select tests.throws($$select public.allow_exam_card(tests.id('exam'), pg_temp.st(2), 'x')$$, 'permission denied', 'special permission is the super admin''s');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.allow_exam_card(tests.id('exam'), pg_temp.st(2), 'Will pay by the 20th');
select tests.eq(pg_temp.state(2), 'open', 'allowed though something is due');
select public.allow_exam_card(tests.id('exam'), pg_temp.st(2), null);
select tests.eq(pg_temp.state(2), 'dues', 'and taken back');
select tests.logout();

-- Anyone with the card's QR.
create temp table t as select token, student_id from public.exam_students where exam_id = tests.id('exam');
grant select on t to public;
select tests.login_anon();
select tests.eq((select concat_ws(' ', v ->> 'state', v ->> 'name', v ->> 'card_no') from t, public.verify_exam_card(t.token) v where student_id = pg_temp.st(1)), 'valid Exam Student 1 1', 'a good card');
select tests.eq((select v ->> 'state' from t, public.verify_exam_card(t.token) v where student_id = pg_temp.st(2)), 'not_open', 'a copy of one that shut');
select tests.eq(public.verify_exam_card(repeat('0', 24)), null, 'no such card');
select tests.throws($$select public.exam_sheet(tests.id('exam'))$$, 'permission denied%', 'the list is not public');
select tests.logout();

-- The student's app: their own only.
insert into auth.users (id, phone, phone_confirmed_at) values ('00000000-0000-0000-0000-000000006391', '8801710000631', now());
select tests.login('00000000-0000-0000-0000-000000006391', 'aal1');
select tests.eq((select array_agg(concat_ws(' ', x ->> 'name', x ->> 'state', x ->> 'fee_left')) from jsonb_array_elements(public.app_exams(pg_temp.st(1))) x), array['In-course 1 open 0.00'], 'their exam');
select tests.ok((select bool_and(x ? 'installment_id' and x ->> 'installment_id' is not null) from jsonb_array_elements(public.app_exams(pg_temp.st(1))) x), 'with the instalment the app pays');
select tests.eq((select concat_ws(' ', v ->> 'card_no', v ->> 'student_code', v ->> 'subjects') from public.app_exam_card(pg_temp.st(1), tests.id('exam')) v), '1 EX-1 ["Bangla", "ICT"]', 'their card');
select tests.throws($$select public.app_exams(pg_temp.st(2))$$, 'not_found', 'not another''s');
select tests.eq((select count(*) from public.exam_students), 0::bigint, 'and no rows of the tables');
select tests.logout();
select tests.ok((select card_seen_at is not null from public.exam_students where student_id = pg_temp.st(1) and exam_id = tests.id('exam')), 'the office sees it was taken');

-- The payment is cancelled: the card shuts by itself. Closed: over for all.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.cancel_receipt_now((select (r ->> 'receipt_id')::uuid from paid), 'Wrong student');
select tests.eq(pg_temp.state(1), 'fee', 'not paid any more');
select public.close_exam(tests.id('exam'));
select tests.eq(pg_temp.state(1), 'closed', 'over');
select tests.throws($$select public.decide_exam_students(tests.id('exam'), array[pg_temp.st(1)], true)$$, 'exam_closed', 'nothing changes after it');
select tests.keep('exam2', public.save_exam(null, pg_temp.exam(9, '{"fee": 0, "min_attendance": null}')));
select tests.eq(public.accept_exam_suggestions(tests.id('exam2')), 4, 'no attendance asked: all');
select public.open_exam(tests.id('exam2'));
select tests.eq((select array_agg(distinct x ->> 'state') from jsonb_array_elements(public.exam_sheet(tests.id('exam2')) -> 'students') x), array['dues'], 'a free exam still asks for older dues, the last exam''s fee too');
select tests.keep('exam3', public.save_exam(null, pg_temp.exam(9)));
select public.delete_exam(tests.id('exam3'));
select tests.eq((select count(*) from public.exam_students where exam_id = tests.id('exam3')), 0::bigint, 'a draft goes with its list');
select tests.logout();

-- Who left the batch before getting a card comes off the list, and is not charged.
select tests.login('00000000-0000-0000-0000-0000000000a1');
insert into public.batches (id, course_id, name) values ('00000000-0000-0000-0000-000000006302', '00000000-0000-0000-0000-000000006300', 'E-2');
select tests.keep('exam4', public.save_exam(null, pg_temp.exam(9, '{"min_attendance": null}')));
update public.students set batch_id = '00000000-0000-0000-0000-000000006302' where id = pg_temp.st(4);
select tests.eq(public.accept_exam_suggestions(tests.id('exam4')), 3, 'no yes to one who moved');
update public.students set batch_id = '00000000-0000-0000-0000-000000006302' where id = pg_temp.st(3);
select tests.eq(public.open_exam(tests.id('exam4')), '{"may_sit": 2, "charged": 2}', 'nor a fee for one who moved after the yes');
update public.students set batch_id = '00000000-0000-0000-0000-000000006302' where id = pg_temp.st(2);
select tests.eq((public.refresh_exam_list(tests.id('exam4')) ->> 'added')::integer, 0, 'the list again');
select tests.eq((select array_agg(student_id order by student_id) from public.exam_students where exam_id = tests.id('exam4')), array[pg_temp.st(1), pg_temp.st(2)], 'who has a card stays');
select tests.logout();

\echo '63_exams: ok'
