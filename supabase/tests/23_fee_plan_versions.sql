-- Fee plan drafts and versions.

\set QUIET on
set client_min_messages = warning;

select tests.eq((select count(*) from public.fee_plans where activated_at is null and active), 0::bigint, 'every active plan was activated');
select tests.eq((select count(*) from public.fee_plans p where not exists (
  select 1 from public.fee_plan_versions v where v.fee_plan_id = p.id)), 0::bigint, 'every plan has a version');

do $$
declare
  v_tuition uuid := (select id from public.fee_heads where code = 'TUITION');
  v_exam uuid := (select id from public.fee_heads where code = 'EXAM');
  v_plan uuid;
  v_live uuid;
begin
  perform tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
  -- A draft: saved switched off, never activated.
  v_plan := public.save_fee_plan(tests.id('course'), 'Draft plan', jsonb_build_array(
    jsonb_build_object('label', 'A', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 3000)))), null, true);
  perform tests.keep('draft_plan', v_plan);
  perform tests.eq((select active from public.fee_plans where id = v_plan), false, 'draft saved switched off');
  perform tests.eq((select activated_at is null from public.fee_plans where id = v_plan), true, 'draft never activated');
  perform tests.eq((select version || ':' || total from public.fee_plan_versions where fee_plan_id = v_plan), '1:3000.00', 'version 1');
  perform tests.eq((select saved_by from public.fee_plan_versions where fee_plan_id = v_plan),
    '00000000-0000-0000-0000-0000000000a2'::uuid, 'who saved it');

  -- Editing keeps it a draft (p_draft only counts for new plans) and adds version 2.
  perform public.save_fee_plan(tests.id('course'), 'Draft plan', jsonb_build_array(
    jsonb_build_object('label', 'A', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 3000),
      jsonb_build_object('fee_head_id', v_exam, 'amount', 500))),
    jsonb_build_object('label', 'B', 'due_offset_days', 30, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 1000)))), v_plan, false);
  perform tests.eq((select active from public.fee_plans where id = v_plan), false, 'still a draft after edit');
  perform tests.eq((select array_agg(version || ':' || total order by version) from public.fee_plan_versions where fee_plan_id = v_plan),
    array['1:3000.00', '2:4500.00'], 'version 2 with the new total');
  perform tests.eq((select jsonb_array_length(installments) from public.fee_plan_versions where fee_plan_id = v_plan and version = 2),
    2, 'version keeps the installments');
  perform tests.eq((select installments -> 0 -> 'items' from public.fee_plan_versions where fee_plan_id = v_plan and version = 1),
    jsonb_build_array(jsonb_build_object('fee_head_id', v_tuition, 'amount', 3000.00)), 'version 1 unchanged');

  -- A plan saved normally is switched on and activated.
  v_live := public.save_fee_plan(tests.id('course'), 'Live plan', jsonb_build_array(
    jsonb_build_object('label', 'A', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', v_tuition, 'amount', 100)))));
  perform tests.eq((select active and activated_at is not null from public.fee_plans where id = v_live), true, 'normal save is live');
  perform tests.logout();
end $$;

-- A draft cannot be given to anyone; switching it on activates it.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws(format('select public.assign_fee_plan(%L, %L)', tests.id('a'), tests.id('draft_plan')),
  'fee_plan_inactive', 'a draft cannot be assigned');
update public.fee_plans set active = true where id = tests.id('draft_plan');
select tests.eq((select activated_at is not null from public.fee_plans where id = tests.id('draft_plan')), true, 'switched on: activated');
update public.fee_plans set active = false where id = tests.id('draft_plan');
select tests.eq((select activated_at is not null from public.fee_plans where id = tests.id('draft_plan')), true,
  'switched off again: not a draft any more');
select tests.throws($$update public.fee_plans set activated_at = null$$, 'permission denied%', 'activated_at is not for staff to write');
select tests.throws(format($$select public._save_fee_plan(%L, 'X', '[]', null)$$, tests.id('course')), 'permission denied%',
  'the inner save is not callable');

-- Versions are kept as saved.
select tests.throws($$insert into public.fee_plan_versions (fee_plan_id, version, name, course_id, installments, total)
  select fee_plan_id, 99, name, course_id, installments, total from public.fee_plan_versions limit 1$$, 'permission denied%',
  'staff cannot add versions');
select tests.eq((select count(*) from public.fee_plan_versions where version = 99), 0::bigint, 'no version added');
select tests.logout();
set role postgres;
select tests.throws($$update public.fee_plan_versions set total = 0$$, '%', 'versions never change');
reset role;

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws(format($$select public.save_fee_plan(%L, 'X', '[]', null, true)$$, tests.id('course')),
  'permission denied%', 'a cashier cannot save a draft');
select tests.ok((select count(*) from public.fee_plan_versions) > 0, 'staff read versions');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000b9'); -- not staff
select tests.eq((select count(*) from public.fee_plan_versions), 0::bigint, 'students see no versions');
select tests.logout();

\echo '23_fee_plan_versions: ok'
