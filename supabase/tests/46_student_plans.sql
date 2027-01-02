-- Different plans in one batch: a student's own plan (with approval when it is much less), the
-- import giving plans, and the plan list.

\set QUIET on
set client_min_messages = warning;
update public.staff set signed_out_at = null;
update public.app_settings set discount_approval_threshold = 2000;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
do $$
declare
  v_course uuid;
  v_other uuid;
  v_batch uuid;
  v_tuition uuid := (select id from public.fee_heads where code = 'TUITION');
  v_exam uuid := (select id from public.fee_heads where code = 'EXAM');
begin
  insert into public.courses (name, code) values ('Own Plan Course', 'OPC') returning id into v_course;
  insert into public.courses (name, code) values ('Own Plan Other Course', 'OPO') returning id into v_other;
  insert into public.batches (course_id, name) values (v_course, 'Plan Batch') returning id into v_batch;
  perform tests.keep('pc', v_course);
  perform tests.keep('pb', v_batch);
  perform tests.keep('full', public.save_fee_plan(v_course, 'Full course', jsonb_build_array(
    jsonb_build_object('label', 'Installment 1', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 15000))),
    jsonb_build_object('label', 'Installment 2', 'due_offset_days', 60, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 10000))))));
  perform tests.keep('exam', public.save_fee_plan(v_course, 'Exam only', jsonb_build_array(
    jsonb_build_object('label', 'Exam fee', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_exam, 'amount', 3000))))));
  perform tests.keep('otherplan', public.save_fee_plan(v_other, 'Other plan', jsonb_build_array(
    jsonb_build_object('label', 'One', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 1000))))));
  insert into public.students (student_code, full_name, course_id, batch_id, admitted_on)
  values ('PL-0001', 'Plan Student One', v_course, v_batch, public.today_dhaka()) returning id into v_batch;
  perform tests.keep('s1', v_batch);
  insert into public.students (student_code, full_name, course_id, batch_id, admitted_on)
  values ('PL-0002', 'Plan Student Two', v_course, tests.id('pb'), public.today_dhaka()) returning id into v_batch;
  perform tests.keep('s2', v_batch);
  insert into public.students (student_code, full_name, course_id, batch_id, admitted_on)
  values ('PL-0003', 'Plan Student Three', v_course, tests.id('pb'), public.today_dhaka()) returning id into v_batch;
  perform tests.keep('s3', v_batch);
end $$;

-- Two plans in one batch: one student 25,000, another 3,000.
select public.assign_fee_plan(tests.id('s1'), tests.id('full'));
select public.assign_fee_plan(tests.id('s2'), tests.id('exam'));
select tests.eq((select charged from public.student_balances where student_id = tests.id('s1')), 25000::numeric, 'full course');
select tests.eq((select charged from public.student_balances where student_id = tests.id('s2')), 3000::numeric, 'exam only');

-- An own plan a little less than the base (1,000 less, under the 2,000 limit): given at once.
do $$
declare
  v jsonb;
  v_tuition uuid := (select id from public.fee_heads where code = 'TUITION');
begin
  perform tests.throws(format($q$select public.save_student_plan(%L, %L, '[]', 'x')$q$, tests.id('s3'), tests.id('full')),
    'fee_plan_empty', 'an own plan needs installments');
  perform tests.throws(format($q$select public.save_student_plan(%L, %L, %L, ' ')$q$, tests.id('s3'), tests.id('full'),
    jsonb_build_array(jsonb_build_object('label', 'A', 'due_offset_days', 0, 'items',
      jsonb_build_array(jsonb_build_object('fee_head_id', v_tuition, 'amount', 1000))))),
    'reason_required', 'a reason is required');
  perform tests.throws(format($q$select public.save_student_plan(%L, %L, %L, 'x')$q$, tests.id('s3'), tests.id('otherplan'),
    jsonb_build_array(jsonb_build_object('label', 'A', 'due_offset_days', 0, 'items',
      jsonb_build_array(jsonb_build_object('fee_head_id', v_tuition, 'amount', 1000))))),
    'fee_plan_course_mismatch', 'only from a plan of the student''s course');

  v := public.save_student_plan(tests.id('s3'), tests.id('full'), jsonb_build_array(
    jsonb_build_object('label', 'Part 1', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 12000))),
    jsonb_build_object('label', 'Part 2', 'due_offset_days', 30, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 12000)))), 'Transfer agreement');
  perform tests.eq(v ->> 'status', 'applied', 'a small difference needs no approval');
  perform tests.keep('own3', (v ->> 'plan_id')::uuid);
  perform tests.eq((select charged from public.student_balances where student_id = tests.id('s3')), 24000::numeric, 'own plan charged');
  perform tests.eq((select name from public.fee_plans where id = tests.id('own3')), 'নিজস্ব · PL-0003', 'named after the student');
  perform tests.eq((select student_id from public.fee_plans where id = tests.id('own3')), tests.id('s3'), 'belongs to the student');
end $$;

-- Nobody else can have it, it cannot be edited or switched off directly.
select tests.throws(format('select public.assign_fee_plan(%L, %L)', tests.id('s1'), tests.id('own3')),
  'fee_plan_not_found', 'an own plan goes to its student only');
select tests.throws(format($q$select public.assign_fee_plan_batch(%L, %L)$q$, tests.id('pb'), tests.id('own3')),
  'fee_plan_not_found', 'nor to a batch');
select tests.throws(format($q$select public.save_fee_plan(%L, 'Hack', '[{"label":"x","due_offset_days":0,"items":[{"fee_head_id":"%s","amount":1}]}]', %L)$q$,
  tests.id('pc'), (select id from public.fee_heads where code = 'TUITION'), tests.id('own3')),
  'fee_plan_not_found', 'not edited from the fee set-up');
update public.fee_plans set active = false where id = tests.id('own3');
select tests.ok((select active from public.fee_plans where id = tests.id('own3')), 'not switched off directly');

-- Much less (22,000 less): waits for a second person, given to nobody meanwhile.
do $$
declare
  v jsonb;
begin
  v := public.save_student_plan(tests.id('s1'), tests.id('full'), jsonb_build_array(
    jsonb_build_object('label', 'Special', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 3000)))),
    'Hardship');
  perform tests.eq(v ->> 'status', 'pending_approval', 'a big difference waits');
  perform tests.keep('own1', (v ->> 'plan_id')::uuid);
  perform tests.keep('ap_own1', (v ->> 'approval_id')::uuid);
  perform tests.eq((select active from public.fee_plans where id = tests.id('own1')), false, 'switched off meanwhile');
  perform tests.eq((select amount from public.approvals where id = tests.id('ap_own1')), 22000::numeric, 'asks for the difference');
  perform tests.eq((select kind::text from public.approvals where id = tests.id('ap_own1')), 'student_plan', 'its own kind');
end $$;
select tests.throws(format('select public.assign_fee_plan(%L, %L)', tests.id('s1'), tests.id('own1')),
  'fee_plan_inactive', 'not given before approval');
update public.fee_plans set active = true where id = tests.id('own1');
select tests.eq((select active from public.fee_plans where id = tests.id('own1')), false, 'cannot be switched on directly');
select tests.throws(format('select public.decide_approval(%L, true)', tests.id('ap_own1')),
  'cannot_approve_own_request', 'not by the one who asked');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1'); -- super admin
select tests.eq(public.decide_approval(tests.id('ap_own1'), true, 'ok') ->> 'status', 'approved', 'approved');
select tests.eq((select active from public.fee_plans where id = tests.id('own1')), true, 'switched on');
select tests.eq((select charged from public.student_balances where student_id = tests.id('s1')), 28000::numeric,
  'given on approval (with the full course already there)');
select tests.throws(format('select public.decide_approval(%L, true, null, 1000)', tests.id('ap_own1')),
  'approval_not_pending', 'once only');
select tests.logout();

-- The list: each student's plans, own ones marked.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.eq((select jsonb_array_length(plans) from public.student_list where id = tests.id('s1')), 2, 'two plans');
select tests.eq((select plans -> 0 ->> 'name' from public.student_list where id = tests.id('s2')), 'Exam only', 'plan name');
select tests.eq((select (plans -> 0 ->> 'own')::boolean from public.student_list where id = tests.id('s3')), true, 'own plan marked');

-- Import with a plan column: new students get their plan, all or nothing.
do $$
declare
  v jsonb;
begin
  v := public.import_students('plans.xlsx', jsonb_build_array(
    jsonb_build_object('row_no', 1, 'student_code', 'PL-0101', 'full_name', 'Imported One', 'course_id', tests.id('pc'),
      'batch_id', tests.id('pb'), 'fee_plan_id', tests.id('exam')),
    jsonb_build_object('row_no', 2, 'student_code', 'PL-0102', 'full_name', 'Imported Two', 'course_id', tests.id('pc'),
      'batch_id', tests.id('pb'))));
  perform tests.eq((v ->> 'created')::int, 2, 'imported');
  perform tests.eq((v ->> 'plans_given')::int, 1, 'one plan given');
  perform tests.eq((select charged from public.student_balances b join public.students s on s.id = b.student_id
    where s.student_code = 'PL-0101'), 3000::numeric, 'the plan is charged');
  perform tests.eq((select plans from public.student_list s where s.student_code = 'PL-0102'), '[]'::jsonb, 'no plan: empty list');
  perform tests.eq((select has_plan from public.student_list s where s.student_code = 'PL-0102'), false, 'and has_plan false');

  -- Sending it again gives nothing twice.
  v := public.import_students('plans.xlsx', jsonb_build_array(
    jsonb_build_object('row_no', 1, 'student_code', 'PL-0101', 'fee_plan_id', tests.id('exam'))));
  perform tests.eq((v ->> 'plans_given')::int, 0, 'already has it');

  perform tests.throws(format($q$select public.import_students('bad.xlsx', %L)$q$, jsonb_build_array(
    jsonb_build_object('row_no', 1, 'student_code', 'PL-0103', 'full_name', 'Imported Three', 'course_id', tests.id('pc'),
      'fee_plan_id', tests.id('otherplan')))), 'import_row_invalid', 'a plan of another course stops the import');
  perform tests.eq((select count(*)::int from public.students where student_code = 'PL-0103'), 0, 'nothing imported');
  perform tests.throws(format($q$select public.import_students('bad.xlsx', %L)$q$, jsonb_build_array(
    jsonb_build_object('row_no', 1, 'student_code', 'PL-0001', 'fee_plan_id', tests.id('own3')))),
    'import_row_invalid', 'an own plan is not given by import');
end $$;
select tests.logout();

-- A batch that began before MY ITTC: the plan, with what was paid before taken off its first instalments.
select tests.login('00000000-0000-0000-0000-0000000000a2');
do $$
declare
  v jsonb;
  v_rows jsonb;
  v_id uuid;
  v_last text := (select max(receipt_no) from public.receipts where series_id is not null);
  v_cash jsonb := public.my_cash_today();
  v_day jsonb := public.report_collection(public.today_dhaka() - 100, public.today_dhaka()) -> 'totals';
  rc public.receipts;
begin
  v_rows := jsonb_build_array(
    jsonb_build_object('row_no', 1, 'student_code', 'PB-1', 'full_name', 'Paid Some', 'course_id', tests.id('pc'), 'batch_id', tests.id('pb'),
      'fee_plan_id', tests.id('exam'), 'paid_before', 1000, 'paid_on', public.today_dhaka() - 70, 'blood_group', 'B+'),
    jsonb_build_object('row_no', 2, 'student_code', 'PB-2', 'full_name', 'Paid All', 'course_id', tests.id('pc'), 'batch_id', tests.id('pb'),
      'fee_plan_id', tests.id('exam'), 'paid_before', 3000),
    jsonb_build_object('row_no', 3, 'student_code', 'PB-3', 'full_name', 'Paid None', 'course_id', tests.id('pc'), 'batch_id', tests.id('pb'),
      'fee_plan_id', tests.id('exam')));
  v := public.import_students('before.xlsx', v_rows);
  perform tests.eq((v ->> 'plans_given')::int, 3, 'three plans');
  perform tests.eq((v ->> 'paid_count')::int, 2, 'two had paid');
  perform tests.eq((v ->> 'paid_total')::numeric, 4000::numeric, 'in all');
  select id into v_id from public.students where student_code = 'PB-1';
  perform tests.eq((select blood_group from public.students where id = v_id), 'B+', 'with the blood group');
  perform tests.eq((select balance from public.student_balances where student_id = v_id), 2000::numeric, 'the rest is due');
  select * into rc from public.receipts where student_id = v_id;
  perform tests.eq(rc.receipt_no, 'PRE-PB-1', 'a receipt of its own kind');
  perform tests.ok(rc.series_id is null and rc.serial_no is null, 'outside the series');
  perform tests.eq((rc.received_at at time zone 'Asia/Dhaka')::date, public.today_dhaka() - 70, 'on its own day');
  perform tests.eq((select max(receipt_no) from public.receipts where series_id is not null), v_last, 'no number of a series is used');
  perform tests.eq(public.my_cash_today(), v_cash, 'not in the drawer');
  perform tests.eq(public.report_collection(public.today_dhaka() - 100, public.today_dhaka()) -> 'totals', v_day, 'nor in the collection');

  v := public.import_students('before.xlsx', v_rows);
  perform tests.eq((v ->> 'paid_count')::int, 0, 'the same file again pays nothing twice');
  perform tests.eq((v ->> 'unchanged')::int, 3, 'and changes nothing');
  perform tests.eq((select balance from public.student_balances where student_id = v_id), 2000::numeric, 'still the same due');

  perform tests.throws(format($q$select public.import_students('bad.xlsx', %L)$q$, jsonb_build_array(
    jsonb_build_object('row_no', 1, 'student_code', 'PB-4', 'full_name', 'Too Much', 'course_id', tests.id('pc'),
      'fee_plan_id', tests.id('exam'), 'paid_before', 3001))), 'import_row_invalid', 'not more than the fee');
  perform tests.throws(format($q$select public.import_students('bad.xlsx', %L)$q$, jsonb_build_array(
    jsonb_build_object('row_no', 1, 'student_code', 'PB-4', 'full_name', 'Later', 'course_id', tests.id('pc'),
      'fee_plan_id', tests.id('exam'), 'paid_before', 10, 'paid_on', public.today_dhaka() + 1))), 'import_row_invalid', 'nor paid tomorrow');
  perform tests.eq((select count(*)::int from public.students where student_code = 'PB-4'), 0, 'nothing imported');

  -- The counter goes on from there, with the next number of the series.
  perform tests.ok((public.record_payment(v_id, 500, 'cash') ->> 'receipt_no') not like 'PRE-%', 'a payment now has a usual number');
  perform tests.eq((select balance from public.student_balances where student_id = v_id), 1500::numeric, 'and lowers the rest');
end $$;
select tests.logout();
select tests.throws($$insert into public.receipts (receipt_no, kind, student_id, amount, method) select 'PRE-X', 'payment', id, 1, 'cash' from public.students limit 1$$,
  'receipt_no_not_issued', 'only an import does without a number');

-- A wrong one is cancelled like any other, and can be brought in again.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.cancel_receipt_now((select id from public.receipts where receipt_no = 'PRE-PB-2'), 'wrong amount');
do $$
declare
  v jsonb := public.import_students('again.xlsx', jsonb_build_array(jsonb_build_object('row_no', 1, 'student_code', 'PB-2', 'paid_before', 2500)));
begin
  perform tests.eq((v ->> 'paid_count')::int, 1, 'set again');
  perform tests.ok(exists (select 1 from public.receipts where receipt_no = 'PRE-PB-2-2' and amount = 2500), 'with a number of its own');
end $$;
select tests.logout();

-- Corrected by a super admin: the new receipt stays outside the day's cash as the first one was.
select tests.login('00000000-0000-0000-0000-0000000000a1');
do $$
declare
  rc public.receipts;
  n public.receipts;
  v jsonb;
begin
  select * into rc from public.receipts where receipt_no = 'PRE-PB-1';
  v := public.reissue_receipt(rc.id, 'wrong amount', rc.student_id, 900, 'cash');
  select * into n from public.receipts where id = (v ->> 'receipt_id')::uuid;
  perform tests.eq(n.import_batch_id, rc.import_batch_id, 'still paid before MY ITTC');
  perform tests.eq(n.received_at, rc.received_at, 'on the same day');
end $$;
select tests.logout();
