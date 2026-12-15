-- Student import from Tracker: import_students.
-- Runs after 01-03 and reuses their people, course, batch and students.

\set QUIET on
set client_min_messages = warning;

-- Who may: super admin and accounts only, with 2FA.
select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws($$select public.import_students('t.xlsx', '[{"row_no":1,"student_code":"X-1","full_name":"X"}]')$$,
  'permission denied%', 'a cashier cannot import');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a5'); -- viewer
select tests.throws($$select public.import_students('t.xlsx', '[{"row_no":1,"student_code":"X-1","full_name":"X"}]')$$,
  'permission denied%', 'a viewer cannot import');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
select tests.throws($$select public.import_students('t.xlsx', '[{"row_no":1,"student_code":"X-1","full_name":"X"}]')$$,
  'permission denied%', 'accounts without 2FA cannot import');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.throws($$select public.import_students('t.xlsx', '[]')$$, 'import_empty', 'nothing to import');
select tests.throws($$select public.import_students(' ', '[{"row_no":1,"student_code":"X-1","full_name":"X"}]')$$,
  'file_name_required', 'a file name is needed');

-- A bad row stops the whole import, and says which row.
do $$
begin
  perform public.import_students('bad.xlsx', jsonb_build_array(
    jsonb_build_object('row_no', 2, 'student_code', 'IMP-0001', 'full_name', 'Good Row'),
    jsonb_build_object('row_no', 3, 'student_code', 'IMP-0002', 'full_name', 'Bad Phone', 'phone', '0171')));
  raise exception 'FAILED: a bad row should stop the import';
exception when others then
  perform tests.ok(sqlerrm = 'import_row_invalid', 'bad row error: ' || sqlerrm);
end $$;
select tests.eq((select count(*) from public.students where student_code like 'IMP-%'), 0::bigint,
  'nothing written when a row fails');
select tests.eq((select count(*) from public.import_batches), 0::bigint, 'no batch left behind');

-- A real import: two new students (one with an old balance), one known student updated
-- (ID in another case, only filled cells change), one row skipped by the panel.
do $$
declare
  v jsonb;
  v_batch uuid;
  v_rows jsonb;
begin
  v_rows := jsonb_build_array(
    jsonb_build_object('row_no', 2, 'student_code', 'IMP-0001', 'full_name', 'Import One', 'phone', '01811111111',
      'course_id', tests.id('course'), 'batch_id', tests.id('batch'), 'admitted_on', '2026-01-15', 'opening_due', 4500),
    jsonb_build_object('row_no', 3, 'student_code', 'IMP-0002', 'full_name', 'Import Two'),
    jsonb_build_object('row_no', 4, 'student_code', 'ittc-24-0002', 'full_name', '', 'guardian_name', 'New Guardian'));
  v := public.import_students('tracker.xlsx', v_rows,
    '[{"row_no": 5, "problem": "মোবাইল নম্বর ঠিক নেই"}]'::jsonb, '11111111-1111-4111-8111-000000000001');
  perform tests.eq((v ->> 'created')::int, 2, 'two created');
  perform tests.eq((v ->> 'updated')::int, 1, 'one updated');
  perform tests.eq((v ->> 'unchanged')::int, 0, 'none unchanged');
  perform tests.eq((v ->> 'skipped')::int, 1, 'one skipped');
  perform tests.eq((v ->> 'opening_count')::int, 1, 'one old balance');
  perform tests.eq((v ->> 'opening_total')::numeric, 4500::numeric, 'old balance total');
  v_batch := (v ->> 'batch_id')::uuid;
  perform tests.keep('import1', v_batch);
  perform tests.keep('imp1', (select id from public.students where student_code = 'IMP-0001'));

  perform tests.eq((select balance from public.student_balances where student_id = tests.id('imp1')), 4500.00::numeric,
    'old balance owed');
  perform tests.eq((select label from public.student_installments where student_id = tests.id('imp1')), 'পূর্বের হিসাব',
    'old balance installment');
  perform tests.eq((select due_on from public.student_installments where student_id = tests.id('imp1')), public.today_dhaka(),
    'old balance due today');
  perform tests.eq((select import_batch_id from public.ledger_entries where student_id = tests.id('imp1')), v_batch,
    'ledger row marked with the import');
  perform tests.eq((select import_batch_id from public.students where id = tests.id('imp1')), v_batch,
    'student marked with the import');
  perform tests.eq((select full_name from public.students where id = tests.id('b')), 'Student Beta', 'empty cell keeps the name');
  perform tests.eq((select guardian_name from public.students where id = tests.id('b')), 'New Guardian', 'filled cell updates');
  perform tests.eq((select count(*) from public.import_rows where batch_id = v_batch), 4::bigint, 'every row logged');
  perform tests.eq((select problem from public.import_rows where batch_id = v_batch and row_no = 5), 'মোবাইল নম্বর ঠিক নেই',
    'skipped row keeps its problem');
  perform tests.eq((select before_data ->> 'guardian_name' from public.import_rows where batch_id = v_batch and row_no = 4),
    null::text, 'before kept');
  perform tests.eq((select (counts ->> 'created')::int from public.import_batches where id = v_batch), 2, 'batch counts');

  -- The same request again is answered from the first time.
  v := public.import_students('tracker.xlsx', v_rows, '[]', '11111111-1111-4111-8111-000000000001');
  perform tests.eq((v ->> 'replayed')::boolean, true, 'same request replayed');
  perform tests.eq((select count(*) from public.import_batches), 1::bigint, 'replay makes no new batch');

  -- The same file as a new request adds no money and changes nothing.
  v := public.import_students('tracker.xlsx', v_rows, '[]');
  perform tests.eq((v ->> 'created')::int, 0, 'second import creates nobody');
  perform tests.eq((v ->> 'unchanged')::int, 3, 'second import: all unchanged');
  perform tests.eq((v ->> 'opening_count')::int, 0, 'second import adds no old balance');
  perform tests.eq((select balance from public.student_balances where student_id = tests.id('imp1')), 4500.00::numeric,
    'old balance not doubled');

  -- A new course takes the row's batch with it (none here), never keeping a batch of the old course.
  insert into public.courses (name, code) values ('Graphics', 'GFX');
  v := public.import_students('move.xlsx', jsonb_build_array(jsonb_build_object('row_no', 2, 'student_code', 'IMP-0001',
    'course_id', (select id from public.courses where code = 'GFX'))));
  perform tests.eq((v ->> 'updated')::int, 1, 'course change updates');
  perform tests.eq((select batch_id from public.students where id = tests.id('imp1')), null::uuid, 'old batch dropped');
end $$;
select tests.logout();

-- Reading imports: super admin and accounts, not cashiers.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.eq((select count(*) from public.import_batches), 0::bigint, 'cashier sees no imports');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.eq((select count(*) from public.import_batches), 3::bigint, 'super admin sees imports');
select tests.logout();

\echo '04_import: ok'
