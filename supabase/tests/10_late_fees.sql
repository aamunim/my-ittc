-- Late fees: once per installment, only when due after switching on, only active students.

\set QUIET on
set client_min_messages = warning;

-- Students (as the database owner): each with one installment, set up below.
do $$
declare
  v uuid;
begin
  insert into public.students (student_code, full_name) values ('LF-LATE', 'Late Payer') returning id into v;
  perform tests.keep('lf_late', v);
  insert into public.students (student_code, full_name) values ('LF-PAID', 'Paid Payer') returning id into v;
  perform tests.keep('lf_paid', v);
  insert into public.students (student_code, full_name) values ('LF-GRACE', 'Grace Payer') returning id into v;
  perform tests.keep('lf_grace', v);
  insert into public.students (student_code, full_name, status) values ('LF-DROP', 'Dropped Payer', 'dropped') returning id into v;
  perform tests.keep('lf_drop', v);
  insert into public.students (student_code, full_name) values ('LF-OLD', 'Old Debt') returning id into v;
  perform tests.keep('lf_old', v);
  insert into public.students (student_code, full_name) values ('LF-OPEN', 'Opening Only') returning id into v;
  perform tests.keep('lf_open', v);
end $$;

-- Settings: only a super admin; an amount is needed to switch on.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$update public.app_settings set late_fee_enabled = true, late_fee_amount = 0$$, '%check constraint%',
  'no late fee without an amount');
update public.app_settings set late_fee_enabled = true, late_fee_amount = 200, late_fee_grace_days = 7;
select tests.logout();
select tests.eq((select late_fee_since from public.app_settings), public.today_dhaka(), 'counted from the day it is switched on');
-- Pretend it was switched on 30 days ago, so there is something to charge.
alter table public.app_settings disable trigger app_settings_late_fee_since;
update public.app_settings set late_fee_since = public.today_dhaka() - 30;
alter table public.app_settings enable trigger app_settings_late_fee_since;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts adds the charges
do $$
declare
  t uuid := (select id from public.fee_heads where code = 'TUITION');
  o uuid := (select id from public.fee_heads where code = 'OPENING');
  d date := public.today_dhaka();
begin
  perform tests.keep('lf_late_i', public.add_charge(tests.id('lf_late'), t, 3000, null, 'কিস্তি ১', d - 10));
  perform tests.keep('lf_paid_i', public.add_charge(tests.id('lf_paid'), t, 3000, null, 'কিস্তি ১', d - 10));
  perform tests.keep('lf_grace_i', public.add_charge(tests.id('lf_grace'), t, 3000, null, 'কিস্তি ১', d - 5));
  perform tests.keep('lf_old_i', public.add_charge(tests.id('lf_old'), t, 3000, null, 'কিস্তি ১', d - 40));
  perform tests.keep('lf_open_i', public.add_charge(tests.id('lf_open'), o, 3000, null, 'পূর্বের হিসাব', d - 10));
  perform public.record_payment(tests.id('lf_paid'), 3000, 'cash');
end $$;
select tests.logout();
-- The dropped student owes too (added before dropping).
update public.students set status = 'active' where id = tests.id('lf_drop');
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.add_charge(tests.id('lf_drop'), (select id from public.fee_heads where code = 'TUITION'), 3000, null, 'কিস্তি ১',
  public.today_dhaka() - 10);
select tests.logout();
update public.students set status = 'dropped' where id = tests.id('lf_drop');

-- Only the edge of the database runs it.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.apply_late_fees()$$, 'permission denied%', 'staff cannot run it');
select tests.logout();

set role service_role;
do $$
declare
  v jsonb := public.apply_late_fees();
  again jsonb := public.apply_late_fees();
begin
  -- Earlier tests' students may qualify too; ours are checked one by one below.
  perform tests.ok((v ->> 'count')::int >= 1, 'something charged');
  perform tests.eq((v ->> 'amount')::numeric, (v ->> 'count')::int * 200::numeric, 'amount is count x fee');
  perform tests.eq(again ->> 'count', '0', 'never twice');
end $$;
reset role;

select tests.eq((select balance from public.student_balances where student_id = tests.id('lf_late')), 3200.00::numeric,
  'the late payer owes the fee');
select tests.eq((select count(*) from public.ledger_entries e join public.fee_heads h on h.id = e.fee_head_id
  where e.installment_id = tests.id('lf_late_i') and h.code = 'LATE_FEE'), 1::bigint, 'on that installment, as LATE_FEE');
select tests.eq((select count(*) from public.late_fee_charges where student_id in
  (tests.id('lf_paid'), tests.id('lf_grace'), tests.id('lf_drop'), tests.id('lf_old'), tests.id('lf_open'))), 0::bigint,
  'not on paid, in grace, dropped, due before switching on, or old balance only');

-- Waived (reversed): not charged again.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.reverse_entry((select entry_id from public.late_fee_charges where installment_id = tests.id('lf_late_i')), 'মাফ');
select tests.logout();
set role service_role;
select tests.eq(public.apply_late_fees() ->> 'count', '0', 'a waived fee is not charged again');
reset role;

-- Staff see the charges; switching off clears the start day and stops the run.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.ok((select count(*) from public.late_fee_charges where student_id = tests.id('lf_late')) = 1, 'staff see late fee charges');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
update public.app_settings set late_fee_enabled = false;
select tests.logout();
select tests.eq((select late_fee_since from public.app_settings), null::date, 'switching off clears the start day');
set role service_role;
select tests.eq(public.apply_late_fees() ->> 'count', '0', 'nothing while off');
reset role;

\echo '10_late_fees: ok'
