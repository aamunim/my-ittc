-- Fee head order and default amounts; which plans each student has.

\set QUIET on
set client_min_messages = warning;

-- Order: as listed, the system head first, the rest after.
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select public.reorder_fee_heads(array[
  (select id from public.fee_heads where code = 'EXAM'),
  (select id from public.fee_heads where code = 'TUITION')]);
select tests.eq((select array_agg(code order by sort_order) from (select code, sort_order from public.fee_heads
  where code in ('OPENING', 'EXAM', 'TUITION', 'ADMISSION')) x), array['OPENING', 'EXAM', 'TUITION', 'ADMISSION'],
  'heads in the order given');
select tests.eq((select count(distinct sort_order) from public.fee_heads), (select count(*) from public.fee_heads), 'no two heads share a place');
select tests.throws($$select public.reorder_fee_heads(array[gen_random_uuid()])$$, 'fee_head_not_found', 'unknown head');
select tests.throws(format($$select public.reorder_fee_heads(array[%L::uuid, %L::uuid])$$,
  (select id from public.fee_heads where code = 'EXAM'), (select id from public.fee_heads where code = 'EXAM')),
  'invalid_order', 'a head twice');
select tests.throws($$select public.reorder_fee_heads('{}')$$, 'invalid_order', 'empty list');

-- Default amount.
update public.fee_heads set default_amount = 300 where code = 'ID_CARD';
select tests.eq((select default_amount from public.fee_heads where code = 'ID_CARD'), 300.00::numeric, 'default amount saved');
select tests.throws($$update public.fee_heads set default_amount = 0 where code = 'ID_CARD'$$, '%check%', 'no zero default');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws(format($$select public.reorder_fee_heads(array[%L::uuid])$$, (select id from public.fee_heads where code = 'EXAM')),
  'permission denied%', 'a cashier cannot reorder');
select tests.eq((select count(*) from public.student_fee_plans), (select count(distinct (student_id, fee_plan_id))
  from public.student_installments where fee_plan_id is not null), 'staff see every student plan');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000b9'); -- not staff
select tests.eq((select count(*) from public.student_fee_plans where student_id not in (select public.my_student_ids())), 0::bigint,
  'only own plans');
select tests.logout();
select tests.login_anon();
select tests.throws($$select 1 from public.student_fee_plans$$, 'permission denied%', 'not for anon');
select tests.logout();

\echo '24_fee_heads_assign: ok'
