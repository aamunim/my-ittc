-- Bringing students already on a plan up to its latest version.

\set QUIET on
set client_min_messages = warning;

-- A plan of three installments, version 1 (each statement its own transaction, so versions and
-- installments get distinct times).
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.keep('pu_plan', public.save_fee_plan(tests.id('course'), 'Update plan', jsonb_build_array(
  jsonb_build_object('label', 'A', 'due_offset_days', 0, 'items', jsonb_build_array(
    jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 1000),
    jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'EXAM'), 'amount', 200))),
  jsonb_build_object('label', 'B', 'due_offset_days', 30, 'items', jsonb_build_array(
    jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 1000))),
  jsonb_build_object('label', 'C', 'due_offset_days', 60, 'items', jsonb_build_array(
    jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 1000))))));
select tests.logout();

do $$
declare v uuid;
begin
  for i in 1 .. 4 loop
    insert into public.students (student_code, full_name, course_id, admitted_on)
    values ('PU-' || i, 'Plan Update ' || i, tests.id('course'), public.today_dhaka() - 10) returning id into v;
    perform tests.keep('pu_s' || i, v);
  end loop;
end $$;

select tests.login('00000000-0000-0000-0000-0000000000a2');
do $$
begin
  for i in 1 .. 4 loop
    perform public.assign_fee_plan(tests.id('pu_s' || i), tests.id('pu_plan'));
  end loop;
  -- s2 pays A and 300 of B; s4 gets a charge added by hand on C.
  perform public.record_payment(tests.id('pu_s2'), 1500, 'cash');
  perform public.add_charge(tests.id('pu_s4'), (select id from public.fee_heads where code = 'ID_CARD'), 150,
    (select id from public.student_installments where student_id = tests.id('pu_s4') and label = 'C'));
end $$;
select tests.logout();
update public.students set status = 'dropped' where id = tests.id('pu_s3');

-- Version 2: B costs more and is due later, C less, and a new D.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.save_fee_plan(tests.id('course'), 'Update plan', jsonb_build_array(
  jsonb_build_object('label', 'A', 'due_offset_days', 0, 'items', jsonb_build_array(
    jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 1000),
    jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'EXAM'), 'amount', 200))),
  jsonb_build_object('label', 'B', 'due_offset_days', 45, 'items', jsonb_build_array(
    jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 1500))),
  jsonb_build_object('label', 'C', 'due_offset_days', 60, 'items', jsonb_build_array(
    jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 800))),
  jsonb_build_object('label', 'D', 'due_offset_days', 90, 'items', jsonb_build_array(
    jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 500)))),
  tests.id('pu_plan'));

-- The preview.
select tests.eq((select array_agg(p.student_code || ':' || p.changes || ':' || p.amount_change || ':' || p.skipped || ':' ||
  coalesce(p.reason, '-') order by p.student_code) from public.plan_update_preview(tests.id('pu_plan')) p),
  array['PU-1:3:800.00:0:-', 'PU-2:2:300.00:1:paid', 'PU-3:0:0:1:inactive', 'PU-4:3:800.00:0:-'], 'preview');
select tests.eq((select changes || ':' || amount_change from public.plan_update_preview(tests.id('pu_plan'), 'partial')
  where student_code = 'PU-2'), '3:800.00', 'partly paid ones too, in partial mode');
select tests.throws(format($$select * from public.plan_update_preview(%L, 'x')$$, tests.id('pu_plan')), 'invalid_mode', 'mode checked');

-- Apply for all four.
do $$
declare j jsonb; req uuid := gen_random_uuid();
begin
  j := public.apply_plan_update(tests.id('pu_plan'),
    array[tests.id('pu_s1'), tests.id('pu_s2'), tests.id('pu_s3'), tests.id('pu_s4')], 'untouched', true, req);
  perform tests.eq(j ->> 'students', '3', 'three students changed');
  perform tests.eq(j ->> 'installments', '8', 'eight installments');
  perform tests.eq((j ->> 'amount_change')::numeric, 1900::numeric, 'owed in all: +800 +300 +800');
  perform tests.keep('pu_update', (j ->> 'update_id')::uuid);
  perform tests.eq(public.apply_plan_update(tests.id('pu_plan'),
    array[tests.id('pu_s1'), tests.id('pu_s2'), tests.id('pu_s3'), tests.id('pu_s4')], 'untouched', true, req) ->> 'students', '3',
    'a resend gives the same answer');
  perform tests.throws(format('select public.apply_plan_update(%L, array[%L::uuid], ''untouched'', true, %L)',
    tests.id('pu_plan'), tests.id('pu_s1'), req), 'request_id_reused', 'request id reused for other students');
end $$;
select tests.logout();

select tests.eq((select balance from public.student_balances where student_id = tests.id('pu_s1')), 4000.00::numeric, 's1 owes 4000');
select tests.eq((select array_agg(label || ':' || (due_on - public.today_dhaka() + 10) order by seq) from public.student_installments
  where student_id = tests.id('pu_s1')), array['A:0', 'B:45', 'C:60', 'D:90'], 's1: B moved, D added');
select tests.eq((select array_agg(i.label || ':' || b.balance order by i.seq) from public.installment_balances b
  join public.student_installments i on i.id = b.installment_id where b.student_id = tests.id('pu_s1')),
  array['A:1200.00', 'B:1500.00', 'C:800.00', 'D:500.00'], 's1: new amounts');
select tests.eq((select count(*) from public.ledger_entries where student_id = tests.id('pu_s1') and plan_update_id = tests.id('pu_update')
  and is_reversal), 1::bigint, 'C lowered by charging anew and reversing the old');
select tests.eq(public._direct_reductions_recent(tests.id('pu_s1')), 0::numeric, 'not counted as a discount');
select tests.eq((select array_agg(i.label || ':' || b.balance order by i.seq) from public.installment_balances b
  join public.student_installments i on i.id = b.installment_id where b.student_id = tests.id('pu_s2')),
  array['A:0.00', 'B:700.00', 'C:800.00', 'D:500.00'], 's2: B paid in part, left alone');
select tests.eq((select due_on - public.today_dhaka() + 10 from public.student_installments where student_id = tests.id('pu_s2') and label = 'B'),
  30, 's2: B date left alone too');
select tests.eq((select sum(e.signed_amount) from public.ledger_entries e join public.fee_heads h on h.id = e.fee_head_id
  where e.student_id = tests.id('pu_s4') and h.code = 'ID_CARD'), 150.00::numeric, 's4: the charge added by hand stays');
select tests.eq((select count(*) from public.ledger_entries where student_id = tests.id('pu_s3') and plan_update_id is not null), 0::bigint,
  'dropped student untouched');
select tests.eq((select version from public.student_plan_versions where student_id = tests.id('pu_s1') and fee_plan_id = tests.id('pu_plan')),
  2, 's1 now on version 2');

-- Nothing left to do for s1 and s4; s2's B in partial mode only.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.eq((select array_agg(p.student_code || ':' || p.changes order by p.student_code) from public.plan_update_preview(tests.id('pu_plan')) p),
  array['PU-2:0', 'PU-3:0'], 'only those left alone remain');
select tests.eq(public.apply_plan_update(tests.id('pu_plan'), array[tests.id('pu_s1')]) ->> 'students', '0', 'running again changes nothing');
-- Partial: B up to 1500 with 300 paid is fine; below what was paid is not.
select tests.eq((select changes from public.plan_update_preview(tests.id('pu_plan'), 'partial') where student_code = 'PU-2'), 1, 'partial: B');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws(format('select * from public.plan_update_preview(%L)', tests.id('pu_plan')), 'permission denied%', 'cashier: no preview');
select tests.throws(format('select public.apply_plan_update(%L, array[%L::uuid])', tests.id('pu_plan'), tests.id('pu_s2')),
  'permission denied%', 'cashier: no update');
select tests.eq((select count(*) from public.plan_updates where id = tests.id('pu_update')), 1::bigint, 'staff see updates');
select tests.logout();

\echo '27_plan_update: ok'
