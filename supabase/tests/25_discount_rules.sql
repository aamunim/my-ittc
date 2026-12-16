-- Discount rules: who may keep them, using one, and the figures per rule.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
do $$
declare v uuid; r1 uuid; r2 uuid; r3 uuid; j jsonb; req uuid := gen_random_uuid();
begin
  insert into public.students (student_code, full_name) values ('DR-0001', 'Rule One') returning id into v;
  perform tests.keep('dr_student', v);
  perform public.add_charge(v, (select id from public.fee_heads where code = 'TUITION'), 10000, null, 'Course fee', public.today_dhaka() + 30);
  perform public.add_charge(v, (select id from public.fee_heads where code = 'EXAM'), 1000, null, 'Exam', public.today_dhaka() + 30);

  insert into public.discount_rules (name, kind, value, fee_head_id)
  values ('Sibling', 'percent', 10, (select id from public.fee_heads where code = 'TUITION')) returning id into r1;
  insert into public.discount_rules (name, kind, value) values ('Small', 'fixed', 1) returning id into r2;
  insert into public.discount_rules (name, kind, value, always_approve) values ('Merit', 'fixed', 2, true) returning id into r3;
  perform tests.keep('dr_sibling', r1);
  perform tests.keep('dr_small', r2);
  perform tests.keep('dr_merit', r3);

  -- Under the threshold: given at once, on the rule's head, the rule named in the reason.
  j := public.give_rule_discount(v, r2, 1, '  first  ', req);
  perform tests.eq(j ->> 'status', 'applied', 'small rule applied');
  perform tests.eq((select note from public.ledger_entries where student_id = v and kind = 'discount'), 'ছাড়ের নিয়ম: Small — first',
    'reason names the rule');
  -- A resend gives the first answer back and counts once.
  j := public.give_rule_discount(v, r2, 1, null, req);
  perform tests.ok((j ->> 'replayed')::boolean, 'resend replayed');
  perform tests.eq((select count(*) from public.discount_rule_uses where rule_id = r2), 1::bigint, 'one use noted');

  -- Always approve: waits, even for a small amount.
  j := public.give_rule_discount(v, r3, 2);
  perform tests.eq(j ->> 'status', 'pending_approval', 'merit waits');
  perform tests.eq((select payload ->> 'fee_head_id' from public.approvals where id = (j ->> 'approval_id')::uuid), null, 'all heads');
  perform tests.keep('dr_merit_approval', (j ->> 'approval_id')::uuid);

  -- Head rule: no more than is due on that head.
  j := public.give_rule_discount(v, r1, 500);
  perform tests.eq((select fee_head_id from public.ledger_entries where student_id = v and kind = 'discount' and amount = 500),
    (select id from public.fee_heads where code = 'TUITION'), 'on the rule head');
end $$;
select tests.throws(format($$select public.give_rule_discount(%L, %L, 20000)$$, tests.id('dr_student'), tests.id('dr_sibling')),
  'amount_exceeds_due', 'not more than due on the head');
select tests.throws(format($$select public.give_rule_discount(%L, %L, 20000)$$, tests.id('dr_student'), tests.id('dr_merit')),
  'amount_exceeds_due', 'an always-approve rule checks the due too');
select tests.throws(format($$select public.give_rule_discount(%L, %L, 1)$$, tests.id('dr_student'), gen_random_uuid()),
  'discount_rule_not_found', 'unknown rule');
update public.discount_rules set active = false where id = tests.id('dr_small');
select tests.throws(format($$select public.give_rule_discount(%L, %L, 1)$$, tests.id('dr_student'), tests.id('dr_small')),
  'discount_rule_inactive', 'an off rule cannot be used');

-- Checks on the rule itself.
select tests.throws($$insert into public.discount_rules (name, kind, value) values ('Too much', 'percent', 101)$$, '%check%', 'percent up to 100');
select tests.throws($$insert into public.discount_rules (name, kind, value) values ('Zero', 'fixed', 0)$$, '%check%', 'no zero');
select tests.throws($$insert into public.discount_rules (name, kind, value) values ('  ', 'fixed', 5)$$, '%check%', 'a name');
select tests.throws($$insert into public.discount_rules (name, kind, value) values ('Sibling', 'fixed', 5)$$, '%unique%', 'names differ');
select tests.throws($$update public.discount_rule_uses set amount = 9$$, 'permission denied%', 'uses cannot be changed');
select tests.logout();

-- Figures: approved for less counts what was given; refused counts nothing.
select tests.login('00000000-0000-0000-0000-0000000000a1'); -- super admin decides
select public.decide_approval(tests.id('dr_merit_approval'), true, 'ok', 1);
select tests.eq((select given from public.discount_rule_stats where rule_id = tests.id('dr_merit')), 1.00::numeric(12, 2), 'approved amount counted');
select tests.eq((select pending from public.discount_rule_stats where rule_id = tests.id('dr_merit')), 0::bigint, 'none waiting');
select tests.eq((select students from public.discount_rule_stats where rule_id = tests.id('dr_sibling')), 1::bigint, 'one student');
select tests.eq((select given from public.discount_rule_stats where rule_id = tests.id('dr_sibling')), 500.00::numeric(12, 2), 'sibling given');
select tests.logout();

-- A cashier sees rules but cannot keep or use them.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.ok((select count(*) from public.discount_rules) >= 3, 'cashier sees rules');
select tests.throws($$insert into public.discount_rules (name, kind, value) values ('Cash', 'fixed', 5)$$, '%row-level security%', 'cashier cannot add');
select tests.throws(format($$select public.give_rule_discount(%L, %L, 1)$$, tests.id('dr_student'), tests.id('dr_merit')),
  'permission denied%', 'cashier cannot use');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000b9'); -- not staff
select tests.eq((select count(*) from public.discount_rules), 0::bigint, 'not staff: no rules');
select tests.eq((select count(*) from public.discount_rule_stats), 0::bigint, 'not staff: no figures');
select tests.logout();
select tests.login_anon();
select tests.throws($$select 1 from public.discount_rules$$, 'permission denied%', 'not for anon');
select tests.logout();

\echo '25_discount_rules: ok'
