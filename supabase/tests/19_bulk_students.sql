-- Bulk edits from the students page.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
do $$
declare v uuid;
begin
  insert into public.batches (course_id, name) values (tests.id('course'), 'Bulk Batch') returning id into v;
  perform tests.keep('bulk_batch', v);
  insert into public.students (student_code, full_name, course_id) values ('BLK-0001', 'Bulk One', tests.id('course')) returning id into v;
  perform tests.keep('bk1', v);
  insert into public.students (student_code, full_name) values ('BLK-0002', 'Bulk Two') returning id into v;
  perform tests.keep('bk2', v);
  insert into public.students (student_code, full_name, course_id) values ('BLK-0003', 'Bulk Three', tests.id('other_course')) returning id into v;
  perform tests.keep('bk3', v);
end $$;

-- Batch: same course moves, no course takes the batch's, another course is skipped.
create temp table t_b as select public.bulk_set_batch(array[tests.id('bk1'), tests.id('bk2'), tests.id('bk3'), tests.id('bk1')], tests.id('bulk_batch'),
  '00000000-0000-4000-8000-00000000b001') as j;
select tests.eq((select (j ->> 'changed')::int from t_b), 2, 'two moved');
select tests.eq((select j -> 'skipped' -> 0 ->> 'reason' from t_b), 'other_course', 'other course skipped');
select tests.eq((select course_id from public.students where id = tests.id('bk2')), tests.id('course'), 'took the course');
-- The same request again returns the first answer; with other input it is refused.
select tests.eq(public.bulk_set_batch(array[tests.id('bk1'), tests.id('bk2'), tests.id('bk3')], tests.id('bulk_batch'), '00000000-0000-4000-8000-00000000b001'),
  (select j from t_b), 'replayed');
select tests.throws($$select public.bulk_set_batch(array[tests.id('bk1')], tests.id('bulk_batch'), '00000000-0000-4000-8000-00000000b001')$$, 'request_id_reused', 'other input refused');

-- Charge: one new installment each.
create temp table t_c as select public.bulk_add_charge(array[tests.id('bk1'), tests.id('bk2')], (select id from public.fee_heads where code = 'TUITION'),
  500, 'Exam fee', public.today_dhaka() + 7) as j;
select tests.eq((select (j ->> 'changed')::int from t_c), 2, 'two charged');
select tests.eq((select balance from public.student_balances where student_id = tests.id('bk2')), 500.00, 'charge on the balance');

-- Fee plan: one of the course gets it, the other course is skipped, a second run skips as already.
create temp table t_p as select public.bulk_assign_fee_plan(array[tests.id('bk1'), tests.id('bk3')], tests.id('plan')) as j;
select tests.eq((select (j ->> 'changed')::int from t_p), 1, 'one plan');
select tests.eq((select j -> 'skipped' -> 0 ->> 'reason' from t_p), 'other_course', 'plan course mismatch skipped');
select tests.eq((select public.bulk_assign_fee_plan(array[tests.id('bk1')], tests.id('plan')) -> 'skipped' -> 0 ->> 'reason'), 'already', 'already has it');

-- Status; archived are skipped for charges.
select tests.eq((select (public.bulk_set_status(array[tests.id('bk1'), tests.id('bk2')], 'archived') ->> 'changed')::int), 2, 'archived');
select tests.eq((select public.bulk_add_charge(array[tests.id('bk1')], (select id from public.fee_heads where code = 'TUITION'), 100, 'X', public.today_dhaka()) -> 'skipped' -> 0 ->> 'reason'), 'archived', 'no charge on archived');
select tests.eq((select (public.bulk_set_status(array[tests.id('bk1'), tests.id('bk2')], 'active') ->> 'changed')::int), 2, 'back to active');

select tests.throws($$select public.bulk_set_status('{}'::uuid[], 'active')$$, 'no_students', 'empty refused');
select tests.throws($$select public.bulk_set_status(array(select gen_random_uuid() from generate_series(1, 501)), 'active')$$, 'too_many_students', 'at most 500');
select tests.logout();

-- Audited per student.
select tests.ok((select count(*) from public.audit_log where table_name = 'students' and row_id = tests.id('bk1')::text and action = 'UPDATE') >= 3, 'audited');

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier: not allowed
select tests.throws($$select public.bulk_set_status(array[tests.id('bk1')], 'dropped')$$, '%', 'cashier refused');
select tests.logout();

\echo '19_bulk_students: ok'
