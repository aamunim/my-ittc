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
