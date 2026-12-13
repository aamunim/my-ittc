-- Fee set-up: save_fee_plan, assign_fee_plan_batch, fixed fee head codes.
-- Runs after 01 and 02 and reuses their people, course, batch and students.

\set QUIET on
set client_min_messages = warning;

-- Who may: super admin and accounts only.
select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws(format($$select public.save_fee_plan(%L, 'X', '[]')$$, tests.id('course')),
  'permission denied%', 'a cashier cannot save a plan');
select tests.throws(format($$select public.assign_fee_plan_batch(%L, %L)$$, tests.id('batch'), tests.id('plan')),
  'permission denied%', 'a cashier cannot assign a plan to a batch');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
select tests.throws(format($$select public.save_fee_plan(%L, 'X', '[]')$$, tests.id('course')),
  'permission denied%', 'accounts without 2FA cannot save a plan');
select tests.logout();

-- A new plan, saved in one go; then edited.
do $$
declare
  v_admission uuid := (select id from public.fee_heads where code = 'ADMISSION');
  v_tuition uuid := (select id from public.fee_heads where code = 'TUITION');
  v_plan uuid;
begin
  perform tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
  v_plan := public.save_fee_plan(tests.id('course'), '  Two part  ', jsonb_build_array(
    jsonb_build_object('label', 'First', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_admission, 'amount', 1000),
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 2000))),
    jsonb_build_object('label', 'Second', 'due_offset_days', 30, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 2000)))
  ));
  perform tests.keep('plan2', v_plan);
  perform tests.eq((select name from public.fee_plans where id = v_plan), 'Two part', 'plan name trimmed');
  perform tests.eq((select array_agg(label order by seq) from public.fee_plan_installments where fee_plan_id = v_plan),
    array['First', 'Second'], 'installments in order');
  perform tests.eq((select sum(x.amount) from public.fee_plan_items x
    join public.fee_plan_installments i on i.id = x.plan_installment_id where i.fee_plan_id = v_plan),
    5000.00::numeric, 'amounts saved');

  -- Editing replaces the installments.
  perform public.save_fee_plan(tests.id('course'), 'Two part', jsonb_build_array(
    jsonb_build_object('label', 'Only', 'due_on', '2027-01-31', 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 4500)))
  ), v_plan);
  perform tests.eq((select count(*) from public.fee_plan_installments where fee_plan_id = v_plan), 1::bigint,
    'edit replaces the installments');
  perform tests.eq((select due_on from public.fee_plan_installments where fee_plan_id = v_plan), '2027-01-31'::date,
    'a fixed due date is kept');
  perform tests.logout();
end $$;

-- What a plan may not be. Nothing of a refused save stays.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws(format($$select public.save_fee_plan(%L, ' ', '[{"label":"A","due_offset_days":0,"items":[]}]')$$,
  tests.id('course')), 'name_required', 'a plan needs a name');
select tests.throws(format($$select public.save_fee_plan(%L, 'Empty', '[]')$$, tests.id('course')),
  'fee_plan_empty', 'a plan needs an installment');
select tests.throws(format($$select public.save_fee_plan(%L, 'NoItems', '[{"label":"A","due_offset_days":0,"items":[]}]')$$,
  tests.id('course')), 'fee_plan_installment_empty', 'an installment needs an amount');
select tests.throws(format($$select public.save_fee_plan(%L, 'TwoDates',
  '[{"label":"A","due_offset_days":0,"due_on":"2027-01-01","items":[{"fee_head_id":"%s","amount":1}]}]')$$,
  tests.id('course'), (select id from public.fee_heads where code = 'TUITION')),
  'due_date_required', 'one kind of due date, not both');
select tests.throws(format($$select public.save_fee_plan(%L, 'Twice',
  '[{"label":"A","due_offset_days":0,"items":[{"fee_head_id":"%s","amount":1},{"fee_head_id":"%s","amount":2}]}]')$$,
  tests.id('course'), (select id from public.fee_heads where code = 'TUITION'), (select id from public.fee_heads where code = 'TUITION')),
  'fee_head_repeated', 'a head once per installment');
select tests.throws(format($$select public.save_fee_plan(%L, 'Zero',
  '[{"label":"A","due_offset_days":0,"items":[{"fee_head_id":"%s","amount":0}]}]')$$,
  tests.id('course'), (select id from public.fee_heads where code = 'TUITION')),
  'invalid_amount', 'amounts are positive');
select tests.throws(format($$select public.save_fee_plan(%L, 'Late',
  '[{"label":"A","due_offset_days":5000,"items":[{"fee_head_id":"%s","amount":1}]}]')$$,
  tests.id('course'), (select id from public.fee_heads where code = 'TUITION')),
  'invalid_due_offset', 'due within ten years');
-- Malformed values get the stable codes too, not raw cast errors.
select tests.throws(format($$select public.save_fee_plan(%L, 'Bad',
  '[{"label":"A","due_offset_days":"abc","items":[{"fee_head_id":"%s","amount":1}]}]')$$,
  tests.id('course'), (select id from public.fee_heads where code = 'TUITION')),
  'invalid_due_offset', 'days must be a whole number');
select tests.throws(format($$select public.save_fee_plan(%L, 'Bad',
  '[{"label":"A","due_offset_days":1.5,"items":[{"fee_head_id":"%s","amount":1}]}]')$$,
  tests.id('course'), (select id from public.fee_heads where code = 'TUITION')),
  'invalid_due_offset', 'days are not fractional');
select tests.throws(format($$select public.save_fee_plan(%L, 'Bad',
  '[{"label":"A","due_on":"2027-02-30","items":[{"fee_head_id":"%s","amount":1}]}]')$$,
  tests.id('course'), (select id from public.fee_heads where code = 'TUITION')),
  'invalid_due_on', 'a due date must exist');
select tests.throws(format($$select public.save_fee_plan(%L, 'Bad',
  '[{"label":"A","due_on":"infinity","items":[{"fee_head_id":"%s","amount":1}]}]')$$,
  tests.id('course'), (select id from public.fee_heads where code = 'TUITION')),
  'invalid_due_on', 'a due date must be a real day');
select tests.throws(format($$select public.save_fee_plan(%L, 'Bad',
  '[{"label":"A","due_offset_days":0,"items":[{"fee_head_id":"nope","amount":1}]}]')$$, tests.id('course')),
  'fee_head_not_found', 'a fee head id must be an id');
select tests.throws(format($$select public.save_fee_plan(%L, 'Bad',
  '[{"label":"A","due_offset_days":0,"items":[{"fee_head_id":"%s","amount":"abc"}]}]')$$,
  tests.id('course'), (select id from public.fee_heads where code = 'TUITION')),
  'invalid_amount', 'an amount must be a number');
select tests.throws(format($$select public.save_fee_plan(%L, 'Two part',
  '[{"label":"A","due_offset_days":0,"items":[{"fee_head_id":"%s","amount":1}]}]')$$,
  tests.id('course'), (select id from public.fee_heads where code = 'TUITION')),
  'fee_plan_name_taken', 'plan names are unique within a course');
select tests.eq((select count(*) from public.fee_plans where name in ('Empty', 'NoItems', 'TwoDates', 'Twice', 'Zero', 'Late', 'Bad')),
  0::bigint, 'refused plans leave nothing behind');
select tests.logout();

-- A plan in use keeps its course; fee head codes are fixed.
do $$
declare
  v_other uuid;
begin
  insert into public.courses (name, code) values ('Other Course', 'OTH') returning id into v_other;
  perform tests.keep('other_course', v_other);
  perform tests.login('00000000-0000-0000-0000-0000000000a2');
  perform tests.throws(format($q$select public.save_fee_plan(%L, 'Standard',
    '[{"label":"A","due_offset_days":0,"items":[{"fee_head_id":"%s","amount":1}]}]', %L)$q$,
    v_other, (select id from public.fee_heads where code = 'TUITION'), tests.id('plan')),
    'fee_plan_in_use', 'a plan in use keeps its course');
  perform tests.throws($q$update public.fee_heads set code = 'TUITION2' where code = 'TUITION'$q$,
    'fee_head_code_fixed', 'a fee head code never changes');
  update public.fee_heads set name_bn = 'টিউশন ফি (মাসিক)' where code = 'TUITION';
  perform tests.eq((select name_bn from public.fee_heads where code = 'TUITION'), 'টিউশন ফি (মাসিক)',
    'a fee head name can change');
  update public.fee_heads set name_bn = 'টিউশন ফি' where code = 'TUITION';
  perform tests.logout();
end $$;

-- A whole batch at once.
do $$
declare
  v_active bigint;
  v_due_before numeric;
  v_result jsonb;
  v_again jsonb;
  v_req uuid := '33333333-3333-3333-3333-333333333333';
  v_other_plan uuid;
begin
  select count(*) into v_active from public.students where batch_id = tests.id('batch') and status = 'active';
  perform tests.ok(v_active >= 2, 'the batch has active students');
  select coalesce(sum(b.balance), 0) into v_due_before
    from public.student_balances b join public.students s on s.id = b.student_id
    where s.batch_id = tests.id('batch') and s.status = 'active';

  perform tests.login('00000000-0000-0000-0000-0000000000a2');
  v_result := public.assign_fee_plan_batch(tests.id('batch'), tests.id('plan2'), null, v_req);
  perform tests.eq((v_result ->> 'assigned')::bigint, v_active, 'every active student gets the plan');
  perform tests.eq(jsonb_array_length(v_result -> 'skipped'), 0, 'nobody skipped the first time');

  v_again := public.assign_fee_plan_batch(tests.id('batch'), tests.id('plan2'), null, v_req);
  perform tests.eq(v_again, v_result, 'the same request id returns the first result');

  v_again := public.assign_fee_plan_batch(tests.id('batch'), tests.id('plan2'));
  perform tests.eq((v_again ->> 'assigned')::integer, 0, 'nobody gets it twice');
  perform tests.eq(jsonb_array_length(v_again -> 'skipped')::bigint, v_active, 'all listed as skipped');
  perform tests.eq(v_again -> 'skipped' -> 0 ->> 'reason', 'already_assigned', 'skipped because they have it');
  perform tests.logout();

  perform tests.eq((select coalesce(sum(b.balance), 0)
    from public.student_balances b join public.students s on s.id = b.student_id
    where s.batch_id = tests.id('batch') and s.status = 'active'),
    v_due_before + 4500 * v_active, 'each student owes the plan once');

  perform tests.login('00000000-0000-0000-0000-0000000000a2');
  v_other_plan := public.save_fee_plan(tests.id('other_course'), 'Other', jsonb_build_array(
    jsonb_build_object('label', 'A', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 100)))));
  perform tests.throws(format('select public.assign_fee_plan_batch(%L, %L)', tests.id('batch'), v_other_plan),
    'fee_plan_course_mismatch', 'a plan of another course is refused');
  perform tests.throws(format('select public.assign_fee_plan_batch(%L, %L, null, %L)', tests.id('batch'), v_other_plan, v_req),
    'request_id_reused', 'the same request id with another plan is refused');

  -- The biggest amounts still add up in the summary.
  perform tests.keep('big_plan', public.save_fee_plan(tests.id('other_course'), 'Big', jsonb_build_array(
    jsonb_build_object('label', 'A', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 9999999999.99),
      jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'ADMISSION'), 'amount', 9999999999.99))))));
  perform tests.logout();
end $$;

-- The summary view: staff see it, students and others do not.
select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.eq((select total from public.fee_plan_summary where fee_plan_id = tests.id('plan2')), 4500.00::numeric,
  'summary total');
select tests.eq((select students from public.fee_plan_summary where fee_plan_id = tests.id('plan2')),
  (select count(*) from public.students where batch_id = tests.id('batch') and status = 'active'),
  'summary counts students who have the plan');
select tests.eq((select total from public.fee_plan_summary where fee_plan_id = tests.id('big_plan')),
  19999999999.98::numeric, 'big plans do not overflow the summary');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000b1'); -- a student
select tests.eq((select count(*) from public.fee_plan_summary), 0::bigint, 'students see no plans');
select tests.logout();

\echo '03_fee_setup: ok'
