-- End-to-end checks of the fee ledger, approvals and access rules.
-- Runs as the postgres superuser; tests.login() switches to the "authenticated" role with
-- the given user's JWT claims, the way PostgREST does.

\set QUIET on
set client_min_messages = warning;

create schema tests;
grant usage on schema tests to anon, authenticated;

create function tests.ok(p_cond boolean, p_what text) returns void
language plpgsql as $$
begin
  if p_cond is distinct from true then
    raise exception 'FAILED: %', p_what;
  end if;
end $$;

create function tests.eq(p_got anyelement, p_want anyelement, p_what text) returns void
language plpgsql as $$
begin
  if p_got is distinct from p_want then
    raise exception 'FAILED: % (got %, want %)', p_what, p_got, p_want;
  end if;
end $$;

-- Run p_sql and expect an error whose message matches p_pattern (a LIKE pattern).
create function tests.throws(p_sql text, p_pattern text, p_what text) returns void
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm not like p_pattern then
      raise exception 'FAILED: % (error "%", want "%")', p_what, sqlerrm, p_pattern;
    end if;
    return;
  end;
  raise exception 'FAILED: % (no error, want "%")', p_what, p_pattern;
end $$;

create function tests.login(p_user uuid, p_aal text default 'aal2') returns void
language plpgsql as $$
declare
  v_phone text;
begin
  select phone into v_phone from auth.users where id = p_user;
  -- As Supabase signs it: the session, and when it signed in (and gave a code, on aal2).
  perform set_config('request.jwt.claims', json_build_object(
    'sub', p_user, 'role', 'authenticated', 'aal', p_aal, 'phone', coalesce(v_phone, ''),
    'session_id', md5(p_user::text || 'session')::uuid,
    'amr', case when p_aal = 'aal2'
      then json_build_array(json_build_object('method', 'password', 'timestamp', floor(extract(epoch from now())) - 60),
                            json_build_object('method', 'totp', 'timestamp', floor(extract(epoch from now())) - 60))
      else json_build_array(json_build_object('method', 'password', 'timestamp', floor(extract(epoch from now())) - 60)) end
  )::text, false);
  execute 'set role authenticated';
end $$;

create function tests.login_anon() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"anon"}', false);
  execute 'set role anon';
end $$;

create function tests.logout() returns void
language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', false);
end $$;

grant execute on all functions in schema tests to anon, authenticated;

-- A shared place for ids found along the way.
create table tests.ids (name text primary key, id uuid);
grant select, insert, update on tests.ids to anon, authenticated;
create function tests.id(p_name text) returns uuid language sql stable as $$
  select id from tests.ids where name = p_name
$$;
create function tests.keep(p_name text, p_id uuid) returns void language sql as $$
  insert into tests.ids values (p_name, p_id) on conflict (name) do update set id = excluded.id
$$;
grant execute on all functions in schema tests to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
select tests.eq(public.normalize_bd_phone('01712345678'), '01712345678', 'phone: local');
select tests.eq(public.normalize_bd_phone('+880 1712-345678'), '01712345678', 'phone: +880 with spaces');
select tests.eq(public.normalize_bd_phone('8801712345678'), '01712345678', 'phone: 880 prefix');
select tests.eq(public.normalize_bd_phone('01212345678'), null::text, 'phone: bad operator digit');
select tests.eq(public.normalize_bd_phone('1712345678'), null::text, 'phone: missing 0');
select tests.eq(public.normalize_bd_phone(null), null::text, 'phone: null');

-- ---------------------------------------------------------------------------
-- People. Staff phones are not student phones.
-- ---------------------------------------------------------------------------
insert into auth.users (id, phone, phone_confirmed_at)
select id::uuid, phone, now() from (values
  ('00000000-0000-0000-0000-0000000000a1', '8801900000001'), -- super admin
  ('00000000-0000-0000-0000-0000000000a2', '8801900000002'), -- accounts
  ('00000000-0000-0000-0000-0000000000a3', '8801900000003'), -- accounts (second person)
  ('00000000-0000-0000-0000-0000000000a4', '8801900000004'), -- cashier
  ('00000000-0000-0000-0000-0000000000a5', '8801900000005'), -- viewer
  ('00000000-0000-0000-0000-0000000000b1', '8801711111111'), -- student A
  ('00000000-0000-0000-0000-0000000000b2', '8801722222222'), -- student A's guardian
  ('00000000-0000-0000-0000-0000000000b3', '8801799999999') -- nobody
) as v (id, phone);
-- Signed up with student A's number but never confirmed it by OTP.
insert into auth.users (id, phone) values ('00000000-0000-0000-0000-0000000000b4', '8801711111111');

insert into public.staff (user_id, full_name, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'Super Admin', 'super_admin'),
  ('00000000-0000-0000-0000-0000000000a2', 'Accounts One', 'accounts'),
  ('00000000-0000-0000-0000-0000000000a3', 'Accounts Two', 'accounts'),
  ('00000000-0000-0000-0000-0000000000a4', 'Cashier', 'cashier'),
  ('00000000-0000-0000-0000-0000000000a5', 'Viewer', 'viewer');

-- ---------------------------------------------------------------------------
-- Courses, a plan and two students, set up through the API as accounts.
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a2');

do $$
declare
  v_course uuid;
  v_batch uuid;
  v_plan uuid;
begin
  insert into public.courses (name, code) values ('Diploma in Computer', 'DCS') returning id into v_course;
  insert into public.batches (course_id, name) values (v_course, 'Batch 1') returning id into v_batch;
  -- Plans are written through save_fee_plan only (20261213120000_fee_setup).
  v_plan := public.save_fee_plan(v_course, 'Standard', jsonb_build_array(
    jsonb_build_object('label', 'Installment 1', 'due_offset_days', 0, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'ADMISSION'), 'amount', 5000),
      jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 3000))),
    jsonb_build_object('label', 'Installment 2', 'due_offset_days', 30, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 4000))),
    jsonb_build_object('label', 'Installment 3', 'due_offset_days', 60, 'items', jsonb_build_array(
      jsonb_build_object('fee_head_id', (select id from public.fee_heads where code = 'TUITION'), 'amount', 4000)))));
  perform tests.throws(format($q$insert into public.fee_plan_items (plan_installment_id, fee_head_id, amount)
    select i.id, h.id, 1 from public.fee_plan_installments i, public.fee_heads h
    where i.fee_plan_id = %L and h.code = 'EXAM' limit 1$q$, v_plan),
    'permission denied%', 'plan amounts change only through save_fee_plan');
  perform tests.throws(format($q$update public.fee_plans set name = 'Renamed' where id = %L$q$, v_plan),
    'permission denied%', 'plan names change only through save_fee_plan');

  insert into public.students (student_code, full_name, phone, guardian_phone, course_id, batch_id, admitted_on)
  values ('ITTC-24-0001', 'Student Alpha Test', '01711111111', '01722222222', v_course, v_batch,
          public.today_dhaka() - 60);
  insert into public.students (student_code, full_name, phone, course_id, batch_id, admitted_on)
  values ('ITTC-24-0002', 'Student Beta', '01733333333', v_course, v_batch, public.today_dhaka());

  perform tests.keep('course', v_course);
  perform tests.keep('batch', v_batch);
  perform tests.keep('plan', v_plan);
  perform tests.keep('a', (select id from public.students where student_code = 'ITTC-24-0001'));
  perform tests.keep('b', (select id from public.students where student_code = 'ITTC-24-0002'));
end $$;

select tests.throws($$insert into public.students (student_code, full_name) values ('itTc-24-0001', 'Dup')$$,
  '%students_code_key%', 'student codes are unique whatever the case');
select tests.throws($$insert into public.students (student_code, full_name, phone) values ('X1', 'Bad', '1234')$$,
  '%students_phone_check%', 'student phone must be 01XXXXXXXXX');

-- Assign the plan.
select tests.eq(public.assign_fee_plan(tests.id('a'), tests.id('plan')), 3, 'plan makes 3 installments');
select tests.throws(format('select public.assign_fee_plan(%L, %L)', tests.id('a'), tests.id('plan')),
  'fee_plan_already_assigned', 'a plan is assigned once');
select tests.eq((select balance from public.student_balances where student_id = tests.id('a')), 16000.00::numeric,
  'balance after plan');
select tests.eq((select due_on from public.student_installments where student_id = tests.id('a') and seq = 2),
  public.today_dhaka() - 30, 'due date counts from admission');
select tests.logout();

-- ---------------------------------------------------------------------------
-- Counter payments (cashier)
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a4');

do $$
declare
  v jsonb;
  v2 jsonb;
begin
  v := public.record_payment(tests.id('a'), 6000, 'cash', null, null, null, '11111111-1111-1111-1111-111111111111');
  perform tests.ok((v ->> 'receipt_no') ~ '^ITTC-[0-9]{4}-000001$', 'first receipt number: ' || (v ->> 'receipt_no'));
  perform tests.keep('r1', (v ->> 'receipt_id')::uuid);

  -- The same request again (double click, retry) gives the same receipt.
  v2 := public.record_payment(tests.id('a'), 6000, 'cash', null, null, null, '11111111-1111-1111-1111-111111111111');
  perform tests.eq(v2 ->> 'receipt_id', v ->> 'receipt_id', 'replayed request returns the first receipt');
  perform tests.eq((v2 ->> 'replayed')::boolean, true, 'replay is flagged');
end $$;

select tests.eq((select count(*) from public.receipts), 1::bigint, 'replay took no money');
select tests.throws($$select public.record_payment(tests.id('a'), 5000, 'cash', null, null, null,
  '11111111-1111-1111-1111-111111111111')$$, 'request_id_reused', 'request id cannot be reused for another amount');

-- Oldest first, and inside an installment by fee head order: admission 5000, then tuition 1000.
select tests.eq((select array_agg(h.code || ':' || e.amount order by e.seq)
                 from public.ledger_entries e join public.fee_heads h on h.id = e.fee_head_id
                 where e.receipt_id = tests.id('r1')),
  array['ADMISSION:5000.00', 'TUITION:1000.00'], 'payment split by installment and head');

select tests.eq((select array_agg(status order by seq) from public.installment_balances where student_id = tests.id('a')),
  array['overdue', 'overdue', 'due'], 'installment status after first payment');

select tests.throws($$select public.record_payment(tests.id('a'), 99999, 'cash')$$, 'amount_exceeds_due',
  'cannot pay more than is due');
select tests.throws($$select public.record_payment(tests.id('a'), 10.005, 'cash')$$, 'invalid_amount',
  'amounts have at most 2 decimals');
select tests.throws($$select public.record_payment(tests.id('a'), 0, 'cash')$$, 'invalid_amount', 'zero amount');
select tests.throws($$select public.record_payment(tests.id('a'), 100, 'online')$$, 'invalid_method',
  'online payments only come from the gateway');

-- A named installment is paid first.
do $$
declare
  v jsonb;
begin
  v := public.record_payment(tests.id('a'), 4000, 'bkash', 'TRX123', null,
    (select id from public.student_installments where student_id = tests.id('a') and seq = 3));
  perform tests.ok((v ->> 'receipt_no') like '%-000002', 'second receipt number');
  perform tests.keep('r2', (v ->> 'receipt_id')::uuid);
end $$;
select tests.eq((select status from public.installment_balances where student_id = tests.id('a') and seq = 3),
  'paid', 'named installment paid first');
select tests.eq((select balance from public.student_balances where student_id = tests.id('a')), 6000.00::numeric,
  'balance after two payments');

-- Cashiers do not give discounts or touch requests.
select tests.throws($$select public.give_discount(tests.id('a'), 100, 'x')$$, 'permission denied',
  'cashier cannot discount');
select tests.throws($$select public.assign_fee_plan(tests.id('b'), tests.id('plan'))$$, 'permission denied',
  'cashier cannot assign plans');
select tests.logout();

-- Viewer and a staff member without 2FA cannot take money.
select tests.login('00000000-0000-0000-0000-0000000000a5');
select tests.throws($$select public.record_payment(tests.id('a'), 100, 'cash')$$, 'permission denied',
  'viewer cannot take payments');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4', 'aal1');
select tests.throws($$select public.record_payment(tests.id('a'), 100, 'cash')$$, 'permission denied',
  'no staff role without 2FA');
select tests.logout();

-- ---------------------------------------------------------------------------
-- Discounts and approvals
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a2');

select tests.eq(public.give_discount(tests.id('a'), 500, 'Merit scholarship') ->> 'status', 'applied',
  'small discount applies at once');
-- Latest unpaid installment first: installment 3 is paid, so installment 2.
select tests.eq((select discounted from public.installment_balances where student_id = tests.id('a') and seq = 2),
  500.00::numeric, 'discount lands on the latest unpaid installment');
select tests.throws($$select public.give_discount(tests.id('a'), 100, '  ')$$, 'reason_required',
  'a discount needs a reason');
select tests.throws($$select public.give_discount(tests.id('a'), 1000, 'x',
  (select id from public.student_installments where student_id = tests.id('a') and seq = 3))$$,
  'amount_exceeds_due', 'cannot discount a paid installment');

do $$
declare
  v jsonb;
begin
  v := public.give_discount(tests.id('a'), 3000, 'Hardship');
  perform tests.eq(v ->> 'status', 'pending_approval', 'big discount waits');
  perform tests.keep('ap1', (v ->> 'approval_id')::uuid);
end $$;
select tests.eq((select balance from public.student_balances where student_id = tests.id('a')), 5500.00::numeric,
  'pending discount changes nothing');
select tests.throws($$select public.decide_approval(tests.id('ap1'), true)$$, 'cannot_approve_own_request',
  'nobody approves their own request');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.throws($$select public.decide_approval(tests.id('ap1'), true)$$, 'permission denied',
  'cashier cannot approve');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a3');
select tests.eq(public.decide_approval(tests.id('ap1'), true, 'ok') ->> 'status', 'approved', 'second person approves');
select tests.eq((select balance from public.student_balances where student_id = tests.id('a')), 2500.00::numeric,
  'approved discount applied');
select tests.eq((select array_agg(i.seq || ':' || e.amount) from public.ledger_entries e
                 join public.student_installments i on i.id = e.installment_id where e.approval_id = tests.id('ap1')),
  array['2:3000.00'], 'approved discount on the latest unpaid installment, linked to the approval');
select tests.throws($$select public.decide_approval(tests.id('ap1'), false)$$, 'approval_not_pending',
  'decided requests stay decided');
select tests.logout();

-- ---------------------------------------------------------------------------
-- Refunds
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.keep('ap2', public.request_refund(tests.id('r1'), 1000, 'cash', 'Charged twice'));
select tests.keep('ap3', public.request_refund(tests.id('r1'), 5500, 'cash', 'Leaving'));
select tests.throws($$select public.request_refund(tests.id('r1'), 7000, 'cash', 'x')$$, 'amount_exceeds_refundable',
  'refund above the receipt');
select tests.keep('ap4', public.request_receipt_cancel(tests.id('r1'), 'Wrong student'));
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a3');
do $$
declare
  v jsonb;
begin
  v := public.decide_approval(tests.id('ap2'), true);
  perform tests.keep('rf1', (v ->> 'refund_receipt_id')::uuid);
end $$;
select tests.eq((select kind::text || ' ' || amount || ' ' || (refund_of = tests.id('r1'))
                 from public.receipts where id = tests.id('rf1')),
  'refund 1000.00 true', 'refund receipt');
select tests.ok((select receipt_no like '%-000003' from public.receipts where id = tests.id('rf1')),
  'refunds take the next receipt number');
-- Latest line of the receipt first: its tuition part.
select tests.eq((select h.code from public.ledger_entries e join public.fee_heads h on h.id = e.fee_head_id
                 where e.receipt_id = tests.id('rf1')), 'TUITION', 'refund undoes the latest line');
select tests.eq((select balance from public.student_balances where student_id = tests.id('a')), 3500.00::numeric,
  'a refund means the student owes it again');
-- Only 5000 is left to refund on r1, so this approval cannot go through ...
select tests.throws($$select public.decide_approval(tests.id('ap3'), true)$$, 'amount_exceeds_refundable',
  'approval re-checks the refund');
select tests.eq((select status::text from public.approvals where id = tests.id('ap3')), 'pending',
  'failed approval stays pending');
select tests.eq(public.decide_approval(tests.id('ap3'), false, 'too much') ->> 'status', 'rejected', 'reject');
-- ... and a receipt with a refund cannot be cancelled.
select tests.throws($$select public.decide_approval(tests.id('ap4'), true)$$, 'receipt_has_refunds',
  'cancel a receipt with refunds');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.withdraw_approval(tests.id('ap4'));
select tests.eq((select status::text from public.approvals where id = tests.id('ap4')), 'withdrawn', 'withdrawn');
select tests.logout();

-- ---------------------------------------------------------------------------
-- Cancelling a receipt
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.keep('ap5', public.request_receipt_cancel(tests.id('r2'), 'Entered by mistake'));
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.decide_approval(tests.id('ap5'), true);
select tests.ok((select cancelled_at is not null and cancel_reason = 'Entered by mistake'
                 from public.receipts where id = tests.id('r2')), 'receipt marked cancelled');
select tests.eq((select sum(signed_amount) from public.ledger_entries where receipt_id = tests.id('r2')), 0.00::numeric,
  'cancelled receipt nets to zero');
select tests.eq((select balance from public.student_balances where student_id = tests.id('a')), 7500.00::numeric,
  'balance after cancel');
select tests.throws($$select public.request_receipt_cancel(tests.id('r2'), 'again')$$, 'receipt_already_cancelled',
  'cancel twice');
select tests.throws($$select public.request_refund(tests.id('r2'), 10, 'cash', 'x')$$, 'receipt_not_refundable',
  'refund a cancelled receipt');
select tests.logout();

-- ---------------------------------------------------------------------------
-- Reversals and extra charges
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a2');
do $$
declare
  v_discount uuid;
  v_payment uuid;
begin
  select id into v_discount from public.ledger_entries
  where student_id = tests.id('a') and kind = 'discount' and amount = 500 and approval_id is null;
  perform tests.eq(public.reverse_entry(v_discount, 'Given by mistake') ->> 'status', 'applied', 'reverse a discount');
  perform tests.throws(format('select public.reverse_entry(%L, %L)', v_discount, 'again'), 'entry_already_reversed',
    'reverse twice');
  select id into v_payment from public.ledger_entries where receipt_id = tests.id('r1') limit 1;
  perform tests.throws(format('select public.reverse_entry(%L, %L)', v_payment, 'x'), 'entry_not_reversible',
    'payments are undone by cancelling the receipt');
end $$;
select tests.eq((select balance from public.student_balances where student_id = tests.id('a')), 8000.00::numeric,
  'balance after reversing the discount');

do $$
declare
  v_inst uuid;
  v_charge uuid;
begin
  v_inst := public.add_charge(tests.id('a'), (select id from public.fee_heads where code = 'EXAM'), 1500, null,
    'Final exam', public.today_dhaka() + 10);
  perform tests.eq((select seq from public.student_installments where id = v_inst), 4, 'extra charge is installment 4');
  select id into v_charge from public.ledger_entries where installment_id = v_inst;
  perform tests.eq(public.reverse_entry(v_charge, 'Exam postponed') ->> 'status', 'applied', 'small charge reversal');
  perform tests.eq((select status from public.installment_balances where installment_id = v_inst), 'cancelled',
    'installment with every charge reversed is cancelled');

  v_inst := public.add_charge(tests.id('a'), (select id from public.fee_heads where code = 'EXAM'), 2500, null,
    'Board exam', public.today_dhaka() + 20);
  select id into v_charge from public.ledger_entries where installment_id = v_inst;
  perform tests.eq(public.reverse_entry(v_charge, 'x') ->> 'status', 'pending_approval',
    'big charge reversal waits like a discount');
end $$;
select tests.throws($$select public.add_charge(tests.id('a'), (select id from public.fee_heads where code = 'EXAM'),
  100)$$, 'due_date_required', 'a new installment needs a date');

-- A big discount cannot be split into small ones on the same day.
select tests.eq(public.give_discount(tests.id('a'), 1, 'one more') ->> 'status', 'pending_approval',
  'today''s direct reductions already reach the threshold');

-- created_by cannot be rewritten later.
select tests.throws($$update public.fee_plans set created_by = '00000000-0000-0000-0000-0000000000a3'$$,
  'permission denied%', 'apps cannot write created_by');
select tests.logout();
update public.fee_plans set created_by = '00000000-0000-0000-0000-0000000000a3' where id = tests.id('plan');
select tests.ok((select created_by = '00000000-0000-0000-0000-0000000000a2' from public.fee_plans
                 where id = tests.id('plan')), 'created_by stays even for the owner');
select tests.login('00000000-0000-0000-0000-0000000000a2');

-- A plan in use cannot be deleted (that would let it be assigned twice).
select tests.throws(format('delete from public.fee_plans where id = %L', tests.id('plan')),
  '%violates foreign key constraint%', 'plan in use cannot be deleted');

-- A whole batch at once.
select tests.eq(public.add_batch_charge(tests.id('batch'), (select id from public.fee_heads where code = 'ID_CARD'),
  200, 'ID card', public.today_dhaka() + 5), 2, 'batch charge reaches both students');
select tests.eq((select balance from public.student_balances where student_id = tests.id('b')), 200.00::numeric,
  'student B owes the ID card');

-- A double click sends the same request id twice: the discount is given once.
do $$
declare
  v1 jsonb;
  v2 jsonb;
  v_before numeric;
begin
  select balance into v_before from public.student_balances where student_id = tests.id('b');
  v1 := public.give_discount(tests.id('b'), 50, 'Sibling', null, null, '22222222-2222-2222-2222-222222222222');
  v2 := public.give_discount(tests.id('b'), 50, 'Sibling', null, null, '22222222-2222-2222-2222-222222222222');
  perform tests.eq(v1 ->> 'status', 'applied', 'first discount call applies');
  perform tests.eq((v2 ->> 'replayed')::boolean, true, 'second call is a replay');
  perform tests.eq((select balance from public.student_balances where student_id = tests.id('b')), v_before - 50,
    'discount given once');
  perform tests.throws($q$select public.add_charge(tests.id('b'), (select id from public.fee_heads where code = 'EXAM'),
    10, null, 'x', public.today_dhaka(), null, '22222222-2222-2222-2222-222222222222')$q$, 'request_id_reused',
    'a request id belongs to one action');
end $$;


-- A charge that is already paid cannot be taken away.
do $$
declare
  v_admission uuid;
begin
  select e.id into v_admission from public.ledger_entries e join public.fee_heads h on h.id = e.fee_head_id
  where e.student_id = tests.id('a') and e.kind = 'charge' and h.code = 'ADMISSION';
  perform tests.throws(format('select public.reverse_entry(%L, %L)', v_admission, 'x'), 'charge_already_settled',
    'reverse a paid charge');
end $$;
select tests.logout();

-- Undoing a refund after the student paid that money again would overpay them.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.keep('rb1', (public.record_payment(tests.id('b'), 150, 'cash') ->> 'receipt_id')::uuid);
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.keep('ap6', public.request_refund(tests.id('rb1'), 150, 'cash', 'Paid by mistake'));
select tests.throws($$select public.give_discount(tests.id('b'), 1, 'x', null,
  '00000000-0000-0000-0000-000000000000')$$, 'fee_head_not_found', 'unknown fee head');
select tests.throws($$select public.add_batch_charge('00000000-0000-0000-0000-000000000000',
  (select id from public.fee_heads where code = 'EXAM'), 10, 'x', public.today_dhaka())$$, 'batch_not_found',
  'unknown batch');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a3');
select tests.keep('rfb', (public.decide_approval(tests.id('ap6'), true) ->> 'refund_receipt_id')::uuid);
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.request_refund(tests.id('rb1'), 1, 'cash', 'x')$$, 'amount_exceeds_refundable',
  'nothing left to refund is checked when asking');
select tests.keep('ap7', public.request_receipt_cancel(tests.id('rfb'), 'Refund was a mistake'));
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4');
select public.record_payment(tests.id('b'), 150, 'cash');
select tests.throws($$select public.record_payment(tests.id('b'), 1, 'cash')$$, 'amount_exceeds_due', 'B paid up');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a3');
select tests.throws($$select public.decide_approval(tests.id('ap7'), true)$$, 'refund_already_repaid',
  'cannot undo a refund the student has paid back');
select public.decide_approval(tests.id('ap7'), false);
select tests.logout();
select tests.eq((select balance from public.student_balances where student_id = tests.id('b')), 0.00::numeric,
  'B owes nothing and is not overpaid');

-- A retry reports whether that receipt has been cancelled since.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.eq((public.record_payment(tests.id('a'), 6000, 'cash', null, null, null,
  '11111111-1111-1111-1111-111111111111') ->> 'cancelled')::boolean, false, 'replay of a live receipt');
select tests.logout();

-- Archived students are frozen.
update public.students set status = 'archived' where id = tests.id('b');
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.throws($$select public.record_payment(tests.id('b'), 100, 'cash')$$, 'student_archived',
  'no payments for archived students');
select tests.logout();
update public.students set status = 'active' where id = tests.id('b');

-- ---------------------------------------------------------------------------
-- The ledger, receipts and audit log cannot be rewritten (not even by the database owner).
-- ---------------------------------------------------------------------------
select tests.throws($$update public.ledger_entries set amount = 1$$, 'ledger_entries rows cannot be updated',
  'ledger update');
select tests.throws($$delete from public.ledger_entries$$, 'ledger_entries rows cannot be deleted', 'ledger delete');
select tests.throws($$truncate public.ledger_entries cascade$$, '%cannot be truncated', 'ledger truncate');
select tests.throws(format('update public.receipts set amount = 1 where id = %L', tests.id('r1')),
  'receipts cannot be changed after they are issued', 'receipt amount');
select tests.throws(format('delete from public.receipts where id = %L', tests.id('r1')),
  'receipts cannot be deleted', 'receipt delete');
update public.receipts set pdf_path = 'receipts/r1.pdf' where id = tests.id('r1');
select tests.throws(format('update public.receipts set pdf_path = %L where id = %L', 'other.pdf', tests.id('r1')),
  'receipts cannot be changed after they are issued', 'pdf path is set once');
select tests.throws($$delete from public.audit_log$$, 'audit_log rows cannot be deleted', 'audit delete');
select tests.throws($$insert into public.ledger_entries (student_id, kind, amount, is_reversal, reverses_id,
  installment_id, fee_head_id)
  select student_id, kind, amount + 1, true, id, installment_id, fee_head_id from public.ledger_entries
  where kind = 'charge' limit 1$$, 'a reversal must match the entry it reverses', 'reversal must mirror');

-- ---------------------------------------------------------------------------
-- Who sees what
-- ---------------------------------------------------------------------------

-- The student sees only their own money, never approvals or fee plans.
select tests.login('00000000-0000-0000-0000-0000000000b1');
select tests.eq((select array_agg(student_code) from public.students), array['ITTC-24-0001'], 'student sees self');
select tests.eq((select count(*) from public.ledger_entries where student_id <> tests.id('a')), 0::bigint,
  'student sees only own ledger');
select tests.ok((select count(*) from public.ledger_entries) > 0, 'student sees own ledger');
select tests.eq((select count(*) from public.approvals), 0::bigint, 'student sees no approvals');
select tests.eq((select count(*) from public.fee_plans), 0::bigint, 'student sees no fee plans');
select tests.eq((select count(*) from public.staff), 0::bigint, 'student sees no staff');
select tests.eq((select balance from public.student_balances), 10700.00::numeric, 'student sees own balance');
select tests.ok((select count(*) from public.courses) = 1, 'student reads course names');
select tests.throws($$insert into public.students (student_code, full_name) values ('S9', 'x')$$,
  'new row violates row-level security policy%', 'student cannot add students');
select tests.throws($$update public.ledger_entries set note = 'x'$$, 'permission denied%', 'student cannot edit ledger');
select tests.throws($$select public.record_payment(tests.id('a'), 100, 'cash')$$, 'permission denied',
  'student cannot record payments');
select tests.throws($$select * from public.receipt_series_counters$$, 'permission denied%', 'counters are private');
select tests.eq((select count(*) from public.audit_log), 0::bigint, 'audit log is not for students');
select tests.logout();

-- The app is for students only: the guardian's phone sees no student.
select tests.login('00000000-0000-0000-0000-0000000000b2');
select tests.eq((select count(*) from public.students), 0::bigint, 'guardian sees no student');
select tests.logout();

-- Someone else sees nothing, not even course names or settings.
select tests.login('00000000-0000-0000-0000-0000000000b3');
select tests.eq((select count(*) from public.students), 0::bigint, 'stranger sees no students');
select tests.eq((select count(*) from public.receipts), 0::bigint, 'stranger sees no receipts');
select tests.eq((select count(*) from public.courses), 0::bigint, 'stranger sees no courses');
select tests.eq((select count(*) from public.app_settings), 0::bigint, 'stranger sees no settings');
-- A token that claims student A's phone is not enough: the phone is read from the auth user.
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000b3',
  'role', 'authenticated', 'aal', 'aal2', 'phone', '8801711111111')::text, false);
select tests.eq((select count(*) from public.students), 0::bigint, 'phone claim in the token is not trusted');
select tests.logout();

-- An unconfirmed phone sees nothing; once confirmed, it does; banned again, nothing.
select tests.login('00000000-0000-0000-0000-0000000000b4');
select tests.eq((select count(*) from public.students), 0::bigint, 'unconfirmed phone sees nothing');
select tests.logout();
update auth.users set phone_confirmed_at = now() where id = '00000000-0000-0000-0000-0000000000b4';
select tests.login('00000000-0000-0000-0000-0000000000b4');
select tests.eq((select count(*) from public.students), 1::bigint, 'confirmed phone sees the student');
select tests.logout();
update auth.users set banned_until = now() + interval '1 day' where id = '00000000-0000-0000-0000-0000000000b4';
select tests.login('00000000-0000-0000-0000-0000000000b4');
select tests.eq((select count(*) from public.students), 0::bigint, 'banned user sees nothing');
select tests.logout();

-- Staff without 2FA see nothing either, until 2FA is switched off.
select tests.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
select tests.eq((select count(*) from public.students), 0::bigint, 'staff without 2FA see no students');
select tests.eq((select count(*) from public.staff), 1::bigint, 'staff without 2FA still see their own staff row');
select tests.logout();
update public.app_settings set require_staff_mfa = false;
select tests.login('00000000-0000-0000-0000-0000000000a2', 'aal1');
select tests.eq((select count(*) from public.students), 2::bigint, 'with 2FA off, staff see students');
select tests.logout();
update public.app_settings set require_staff_mfa = true;

-- Viewer reads but cannot change students; cashier cannot add them; accounts can.
select tests.login('00000000-0000-0000-0000-0000000000a5');
select tests.eq((select count(*) from public.students), 2::bigint, 'viewer sees students');
do $$
declare
  n integer;
begin
  update public.students set full_name = 'Changed' where id = tests.id('a');
  get diagnostics n = row_count;
  perform tests.eq(n, 0, 'viewer update changes no rows');
end $$;
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.throws($$insert into public.students (student_code, full_name) values ('S9', 'x')$$,
  'new row violates row-level security policy%', 'cashier cannot add students');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2');
update public.students set guardian_name = 'Guardian Name' where id = tests.id('a');
do $$
declare
  n integer;
begin
  update public.app_settings set discount_approval_threshold = 1;
  get diagnostics n = row_count;
  perform tests.eq(n, 0, 'accounts cannot change settings');
end $$;
select tests.logout();

select tests.ok((select count(*) from public.audit_log where table_name = 'students' and action = 'UPDATE'
                 and row_id = tests.id('a')::text and actor = '00000000-0000-0000-0000-0000000000a2') = 1,
  'student edit is in the audit log with who did it');

-- Only a super admin changes settings and staff, and never their own staff row.
select tests.login('00000000-0000-0000-0000-0000000000a1');
update public.app_settings set discount_approval_threshold = 2500;
select tests.ok((select updated_by = '00000000-0000-0000-0000-0000000000a1' from public.app_settings),
  'settings remember who changed them');
do $$
declare
  n integer;
begin
  update public.staff set role = 'viewer' where user_id = '00000000-0000-0000-0000-0000000000a1';
  get diagnostics n = row_count;
  perform tests.eq(n, 0, 'super admin cannot change their own role');
  update public.staff set active = false where user_id = '00000000-0000-0000-0000-0000000000a5';
  get diagnostics n = row_count;
  perform tests.eq(n, 1, 'super admin can switch off another staff member');
end $$;
select tests.logout();

-- The public receipt check: no sign-in, masked name, cancelled shown.
select tests.login_anon();
select tests.throws($$select * from public.students$$, 'permission denied%', 'anon reads no tables');
select tests.throws($$select public.record_payment(tests.id('a'), 1, 'cash')$$, 'permission denied%',
  'anon calls no money RPCs');
select tests.eq((select count(*) from public.verify_receipt('nope')), 0::bigint, 'bad token');
select tests.eq((select count(*) from public.verify_receipt(repeat('0', 32))), 0::bigint, 'unknown token');
select tests.logout();
do $$
declare
  v_token text;
  v record;
begin
  select verify_token into v_token from public.receipts where id = tests.id('r2');
  perform tests.login_anon();
  select * into v from public.verify_receipt(v_token);
  perform tests.logout();
  perform tests.eq(v.student_name, 'Student A. T.', 'name is masked');
  perform tests.eq(v.cancelled, true, 'cancelled receipt shows as cancelled');
end $$;

-- Functions added by later migrations are not callable until granted.
create function public.zz_later_function() returns integer language sql security definer as $$ select 1 $$;
select tests.ok(not has_function_privilege('anon', 'public.zz_later_function()', 'execute'),
  'anon cannot call a new function');
select tests.ok(not has_function_privilege('authenticated', 'public.zz_later_function()', 'execute'),
  'authenticated cannot call a new function');
drop function public.zz_later_function();

-- Nothing but the listed RPCs and policy helpers is callable from the apps.
select tests.eq((
  select array_agg(p.proname::text order by p.proname)
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and has_function_privilege('authenticated', p.oid, 'execute')
), array[
  'accept_exam_suggestions', 'add_allowed_ip', 'add_batch_charge', 'add_charge', 'allow_exam_card', 'answer_approval', 'app_exam_card', 'app_exams', 'app_fees', 'app_helplines', 'app_id_card', 'app_login_overview', 'app_login_state', 'app_me', 'app_pay_token', 'app_payment', 'app_payments', 'app_photo_path', 'app_profile', 'app_receipts', 'app_statement', 'apply_plan_update', 'ask_approval', 'assign_fee_plan', 'assign_fee_plan_batch', 'attendance_add_time', 'attendance_ahead', 'attendance_answer_leave', 'attendance_answer_out', 'attendance_answer_task', 'attendance_answer_time', 'attendance_day', 'attendance_dictate', 'attendance_end_weekly', 'attendance_facts', 'attendance_give_task', 'attendance_give_tasks', 'attendance_insight', 'attendance_leave', 'attendance_leave_count', 'attendance_leave_person', 'attendance_mark', 'attendance_me', 'attendance_month', 'attendance_my_ask', 'attendance_my_ask_back', 'attendance_my_count', 'attendance_my_day', 'attendance_my_leave', 'attendance_my_month', 'attendance_my_more_time', 'attendance_my_new_voice', 'attendance_my_not_out', 'attendance_my_out', 'attendance_my_out_late', 'attendance_my_phone', 'attendance_my_photo', 'attendance_my_remove_photo', 'attendance_my_remove_voice', 'attendance_my_send_task', 'attendance_my_task', 'attendance_my_tasks', 'attendance_my_tick', 'attendance_new_voice', 'attendance_out_month', 'attendance_person', 'attendance_photo', 'attendance_profile', 'attendance_remove_person', 'attendance_remove_task', 'attendance_remove_time', 'attendance_remove_voice', 'attendance_save_holiday', 'attendance_save_hours', 'attendance_save_leave', 'attendance_save_leave_ask', 'attendance_save_leave_person', 'attendance_save_looks', 'attendance_save_me', 'attendance_save_outs', 'attendance_save_own_hours', 'attendance_save_person', 'attendance_save_phone', 'attendance_save_tell', 'attendance_save_voice', 'attendance_save_web', 'attendance_save_week', 'attendance_settings', 'attendance_sign_in_ready', 'attendance_sign_in_saved', 'attendance_take_sign_in', 'attendance_task', 'attendance_task_month', 'attendance_tasks', 'attendance_test_push', 'attendance_times', 'attendance_trend', 'attendance_voice', 'attendance_voice_again', 'attendance_voice_file', 'attendance_voice_tasks', 'attendance_voices', 'bulk_add_charge', 'bulk_assign_fee_plan', 'bulk_give_rule_discount', 'bulk_set_batch', 'bulk_set_status', 'cancel_bank_deposit', 'cancel_receipt_now', 'cash_book', 'check_integrity_now', 'check_receipt_paper', 'close_cash', 'close_exam', 'correct_former_student', 'course_overview', 'current_staff_role', 'decide_approval', 'decide_exam_students', 'default_campus_id', 'delete_exam', 'ensure_student_cards', 'exam_list', 'exam_sheet', 'former_due_left', 'gateway_settings_status', 'gateway_test_allowed', 'give_discount', 'give_rule_discount', 'has_staff_role', 'import_students', 'institution_profile', 'is_staff', 'late_fee_preview', 'lms_trainees', 'lock_my_session', 'log_receipt_print', 'log_staff_security', 'my_cash_today', 'my_student_ids', 'normalize_bd_phone', 'online_payment_recheck_allowed', 'online_payment_recheck_gateway', 'online_payments_overview', 'open_exam', 'open_price_approvals', 'pay_link_info', 'pay_link_result', 'plan_update_preview', 'queue_due_reminders', 'queue_test_sms', 'receipt_gaps', 'receipt_series_overview', 'record_bank_deposit', 'record_payment', 'refresh_exam_list', 'reissue_receipt', 'remove_allowed_ip', 'reorder_fee_heads', 'report_collection', 'report_dues', 'report_insights', 'request_receipt_cancel', 'request_refund', 'request_service_price', 'resolve_online_mismatch', 'reverse_entry', 'revoke_student_card', 'save_eps_settings', 'save_exam', 'save_fee_plan', 'save_former_student', 'save_gateway_settings', 'save_money_limits', 'save_payment_gateway', 'save_receipt_template', 'save_security_settings', 'save_service', 'save_sms_settings', 'save_student_plan', 'security_overview', 'set_cash_book_start', 'set_former_due', 'set_ip_lock', 'set_ip_lock_website', 'set_other_amount', 'set_smtp_confirmed', 'sign_out_staff', 'sms_batch_allowed', 'sms_batch_left', 'sms_retry', 'sms_settings_status', 'staff_app_login', 'staff_app_login_enable', 'staff_app_login_saved', 'staff_app_login_target', 'staff_app_login_unlock', 'staff_attendance_device_key', 'staff_attendance_status', 'staff_attendance_viewer_saved', 'staff_batch_app_logins', 'staff_batch_dues', 'staff_daily_collections', 'staff_dashboard', 'staff_pay_link', 'staff_session_check', 'start_receipt_series', 'suspicious_activity', 'take_old_due', 'take_service_payment', 'today_dhaka', 'uncheck_receipt_paper', 'unlock_my_session', 'verify_card', 'verify_exam_card', 'verify_receipt', 'withdraw_approval'
], 'callable functions for signed-in users');
select tests.eq((
  select array_agg(p.proname::text order by p.proname)
  from pg_proc p
  where p.pronamespace = 'public'::regnamespace
    and has_function_privilege('anon', p.oid, 'execute')
), array['institution_profile', 'pay_link_info', 'pay_link_result', 'verify_card', 'verify_exam_card', 'verify_receipt'], 'callable functions for anon');

\echo '01_fees: ok'
