-- Late fees in the fee set-up: the second step, exemptions, the preview of tonight's run.

\set QUIET on
set client_min_messages = warning;

-- Students (as the database owner).
do $$
declare v uuid; c uuid;
begin
  insert into public.courses (name) values ('Late Fee Exempt Course') returning id into c;
  perform tests.keep('lm_course', c);
  insert into public.students (student_code, full_name) values ('LM-ONE', 'Late One') returning id into v;
  perform tests.keep('lm_one', v);
  insert into public.students (student_code, full_name) values ('LM-TWO', 'Late Two') returning id into v;
  perform tests.keep('lm_two', v);
  insert into public.students (student_code, full_name) values ('LM-FREE', 'Exempt Student') returning id into v;
  perform tests.keep('lm_free', v);
  insert into public.students (student_code, full_name, course_id) values ('LM-COURSE', 'Exempt Course', c) returning id into v;
  perform tests.keep('lm_course_s', v);
  insert into public.students (student_code, full_name) values ('LM-RULE', 'Exempt Rule') returning id into v;
  perform tests.keep('lm_rule_s', v);
  insert into public.students (student_code, full_name) values ('LM-WAIVE', 'Waived') returning id into v;
  perform tests.keep('lm_waive', v);
end $$;

-- Settings: the second step needs more days than the first, and both parts.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$update public.app_settings set late_fee_tier2_amount = 200$$, '%check constraint%', 'both parts of the step');
select tests.throws($$update public.app_settings set late_fee_enabled = true, late_fee_amount = 100, late_fee_grace_days = 3,
  late_fee_tier2_amount = 200, late_fee_tier2_days = 3$$, '%check constraint%', 'step two after step one');
update public.app_settings set late_fee_enabled = true, late_fee_amount = 100, late_fee_grace_days = 3,
  late_fee_tier2_amount = 200, late_fee_tier2_days = 20;
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2');
update public.app_settings set late_fee_tier2_days = 25;
select tests.logout();
select tests.eq((select late_fee_tier2_days from public.app_settings), 20, 'only a super admin changes the settings');
alter table public.app_settings disable trigger app_settings_late_fee_since;
update public.app_settings set late_fee_since = public.today_dhaka() - 90;
alter table public.app_settings enable trigger app_settings_late_fee_since;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
do $$
declare
  t uuid := (select id from public.fee_heads where code = 'TUITION');
  d date := public.today_dhaka();
  r uuid;
begin
  perform tests.keep('lm_one_i', public.add_charge(tests.id('lm_one'), t, 3000, null, 'কিস্তি ১', d - 10));
  perform tests.keep('lm_two_i', public.add_charge(tests.id('lm_two'), t, 3000, null, 'কিস্তি ১', d - 30));
  perform tests.keep('lm_free_i', public.add_charge(tests.id('lm_free'), t, 3000, null, 'কিস্তি ১', d - 10));
  perform tests.keep('lm_course_i', public.add_charge(tests.id('lm_course_s'), t, 3000, null, 'কিস্তি ১', d - 10));
  perform tests.keep('lm_rule_i', public.add_charge(tests.id('lm_rule_s'), t, 3000, null, 'কিস্তি ১', d - 10));
  perform tests.keep('lm_waive_i', public.add_charge(tests.id('lm_waive'), t, 3000, null, 'কিস্তি ১', d - 30));
  -- not late tonight: due tomorrow
  perform public.add_charge(tests.id('lm_one'), t, 3000, null, 'কিস্তি ২', d + 1);

  insert into public.discount_rules (name, kind, value) values ('Staff child', 'percent', 50) returning id into r;
  perform tests.keep('lm_rule', r);
  perform public.give_rule_discount(tests.id('lm_rule_s'), r, 1);

  insert into public.late_fee_exemptions (student_id, reason) values (tests.id('lm_free'), 'Hardship');
  insert into public.late_fee_exemptions (course_id) values (tests.id('lm_course'));
  insert into public.late_fee_exemptions (discount_rule_id) values (r);
end $$;
select tests.throws($$insert into public.late_fee_exemptions (reason) values ('x')$$, '%check%', 'one target');
select tests.throws(format($$insert into public.late_fee_exemptions (student_id) values (%L)$$, tests.id('lm_free')), '%unique%',
  'once per student');
select tests.logout();

-- The preview: who is charged tonight, who is skipped and why.
select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier may look
select tests.eq((select array_agg(p.student_code || ':' || p.tier || ':' || coalesce(p.exempt, '-') order by p.student_code, p.tier)
  from public.late_fee_preview() p where p.student_code like 'LM-%'),
  array['LM-COURSE:1:course', 'LM-FREE:1:student', 'LM-ONE:1:-', 'LM-RULE:1:rule', 'LM-TWO:1:-', 'LM-WAIVE:1:-'], 'preview');
select tests.throws($$insert into public.late_fee_exemptions (student_id) values (gen_random_uuid())$$, '%row-level security%',
  'a cashier cannot exempt');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000b9');
select tests.throws($$select * from public.late_fee_preview()$$, 'permission denied%', 'not staff: no preview');
select tests.eq((select count(*) from public.late_fee_exemptions), 0::bigint, 'not staff: no exemptions');
select tests.logout();

-- First run: step one where due; nobody exempt.
set role service_role;
select public.apply_late_fees();
reset role;
select tests.eq((select array_agg(s.student_code || ':' || c.tier || ':' || c.amount order by s.student_code, c.tier)
  from public.late_fee_charges c join public.students s on s.id = c.student_id where s.student_code like 'LM-%'),
  array['LM-ONE:1:100.00', 'LM-TWO:1:100.00', 'LM-WAIVE:1:100.00'], 'step one charged, exemptions skipped');

-- Waive one; then the second run gives step two only where step one stands and 20 days passed.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.reverse_entry((select entry_id from public.late_fee_charges where installment_id = tests.id('lm_waive_i')), 'মাফ');
select tests.logout();
set role service_role;
select public.apply_late_fees();
select tests.eq(public.apply_late_fees() ->> 'count', '0', 'never twice');
reset role;
select tests.eq((select count(*) from public.late_fee_charges where installment_id = tests.id('lm_two_i') and tier = 2), 1::bigint,
  'step two on the old one');
select tests.eq((select note from public.ledger_entries where id = (select entry_id from public.late_fee_charges
  where installment_id = tests.id('lm_two_i') and tier = 2)), 'বিলম্ব ফি, দ্বিতীয় ধাপ (নিজে থেকে)', 'step two named');
select tests.eq((select count(*) from public.late_fee_charges where installment_id in (tests.id('lm_one_i'), tests.id('lm_waive_i'))
  and tier = 2), 0::bigint, 'no step two before its day or after a waiver');

-- Removing an exemption: charged on the next run.
select tests.login('00000000-0000-0000-0000-0000000000a2');
delete from public.late_fee_exemptions where student_id = tests.id('lm_free');
select tests.logout();
set role service_role;
select public.apply_late_fees();
reset role;
select tests.eq((select count(*) from public.late_fee_charges where installment_id = tests.id('lm_free_i')), 1::bigint,
  'charged once the exemption is gone');

-- Last 30 days.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.ok((select waived from public.late_fee_recent) >= 100, 'waived counted');
select tests.ok((select charged from public.late_fee_recent) >= 500, 'charged counted');
select tests.logout();

-- A rule for many at once: each gets the rule on what they owe; nothing owed is skipped.
select tests.login('00000000-0000-0000-0000-0000000000a2');
do $$
declare
  t uuid := (select id from public.fee_heads where code = 'TUITION');
  a uuid; b uuid; r uuid; j jsonb; again jsonb; req uuid := gen_random_uuid();
begin
  insert into public.students (student_code, full_name) values ('BR-ONE', 'Bulk Rule One') returning id into a;
  insert into public.students (student_code, full_name) values ('BR-NONE', 'Bulk Rule Nothing') returning id into b;
  perform public.add_charge(a, t, 1000, null, 'Course fee', public.today_dhaka() + 30);
  insert into public.discount_rules (name, kind, value, fee_head_id) values ('Bulk ten', 'percent', 10, t) returning id into r;
  j := public.bulk_give_rule_discount(array[a, b], r, req);
  perform tests.eq((j ->> 'applied')::int + (j ->> 'pending')::int, 1, 'one given');
  perform tests.eq(j -> 'skipped' -> 0 ->> 'reason', 'nothing_due', 'nothing owed: skipped');
  perform tests.eq((select amount from public.discount_rule_uses where student_id = a), 100.00::numeric(12, 2), 'ten percent of 1000');
  again := public.bulk_give_rule_discount(array[a, b], r, req);
  perform tests.eq((select count(*) from public.discount_rule_uses where student_id = a), 1::bigint, 'a resend gives nothing more');
  perform tests.throws(format('select public.bulk_give_rule_discount(array[%L::uuid], %L, %L)', a, r, req), 'request_id_reused',
    'same request id, other students');
end $$;
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.throws(format('select public.bulk_give_rule_discount(array[gen_random_uuid()], %L)', tests.id('lm_rule')), 'permission denied%',
  'a cashier cannot');
select tests.logout();

-- Leave late fees off for the tests after this one.
update public.app_settings set late_fee_enabled = false, late_fee_tier2_amount = null, late_fee_tier2_days = null;

\echo '26_late_fee_module: ok'
