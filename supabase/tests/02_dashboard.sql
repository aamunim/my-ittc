-- The admin dashboard RPCs. Runs after 01_fees.sql and reuses its people, students and helpers.

\set QUIET on
set client_min_messages = warning;

-- Who may call them: staff on a 2FA session only.
select tests.login('00000000-0000-0000-0000-0000000000b1');
select tests.throws($$select public.staff_dashboard()$$, 'permission denied%', 'a student gets no dashboard');
select tests.throws($$select * from public.staff_batch_dues()$$, 'permission denied%',
  'a student gets no batch dues');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4', 'aal1');
select tests.throws($$select public.staff_dashboard()$$, 'permission denied%', 'staff without 2FA get no dashboard');
select tests.logout();
select tests.login_anon();
select tests.throws($$select public.staff_dashboard()$$, 'permission denied%', 'anon gets no dashboard');
select tests.logout();

-- The numbers match the ledger, and a payment taken now moves them by exactly its amount.
do $$
declare
  v_before jsonb;
  v_after jsonb;
  v_due numeric;
  v_overdue numeric;
  v_student uuid := tests.id('a');
  v_balance numeric;
begin
  select balance into v_balance from public.student_balances where student_id = v_student;
  perform tests.ok(v_balance >= 100, 'student A still owes something');

  perform tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
  v_before := public.staff_dashboard();
  perform tests.logout();

  select coalesce(sum(b.balance), 0) into v_due
    from public.student_balances b join public.students s on s.id = b.student_id
    where b.balance > 0 and s.status <> 'archived';
  select coalesce(sum(least(l.amt, b.balance)), 0) into v_overdue
    from (select student_id, sum(balance) as amt from public.installment_balances
          where status = 'overdue' and balance > 0 group by student_id) l
    join public.student_balances b on b.student_id = l.student_id
    join public.students s on s.id = l.student_id
    where s.status <> 'archived' and b.balance > 0;
  perform tests.eq((v_before -> 'due' ->> 'amount')::numeric, v_due, 'due matches the balances');
  perform tests.eq((v_before -> 'overdue' ->> 'amount')::numeric, v_overdue, 'overdue matches the installments');
  perform tests.ok((v_before -> 'overdue' ->> 'amount')::numeric <= (v_before -> 'due' ->> 'amount')::numeric,
    'overdue is never more than due');
  perform tests.eq((v_before ->> 'pending_approvals')::bigint,
    (select count(*) from public.approvals where status = 'pending'), 'pending approvals counted');
  perform tests.eq((v_before -> 'refunded_today' ->> 'amount')::numeric, (
    select coalesce(sum(amount), 0) from public.receipts
    where kind = 'refund' and cancelled_at is null and import_batch_id is null
      and received_at >= public.today_dhaka()::timestamp at time zone 'Asia/Dhaka'
  ), 'refunds today counted apart');
  perform tests.eq((v_before ->> 'today')::date, public.today_dhaka(), 'today is the Dhaka date');

  perform tests.login('00000000-0000-0000-0000-0000000000a4');
  perform public.record_payment(v_student, 100, 'cash', null, 'dashboard test');
  v_after := public.staff_dashboard();
  perform tests.logout();

  perform tests.eq((v_after -> 'collected_today' ->> 'amount')::numeric,
    (v_before -> 'collected_today' ->> 'amount')::numeric + 100, 'today grows by the payment');
  perform tests.eq((v_after -> 'collected_today' ->> 'count')::bigint,
    (v_before -> 'collected_today' ->> 'count')::bigint + 1, 'one more receipt today');
  perform tests.eq((v_after -> 'collected_today' ->> 'cash')::numeric,
    (v_before -> 'collected_today' ->> 'cash')::numeric + 100, 'cash grows by the payment');
  perform tests.eq((v_after -> 'collected_month' ->> 'amount')::numeric,
    (v_before -> 'collected_month' ->> 'amount')::numeric + 100, 'month grows by the payment');
  perform tests.eq((v_after -> 'collected_month' ->> 'online')::numeric,
    (v_before -> 'collected_month' ->> 'online')::numeric, 'a counter payment is not online');
  perform tests.eq((v_after -> 'due' ->> 'amount')::numeric,
    (v_before -> 'due' ->> 'amount')::numeric - 100, 'due falls by the payment');

  -- The batch table and the dashboard agree, also once a student who owes is archived.
  update public.students set status = 'archived' where id = v_student;
  perform tests.login('00000000-0000-0000-0000-0000000000a2');
  v_after := public.staff_dashboard();
  perform tests.eq((v_after -> 'due' ->> 'amount')::numeric,
    (v_before -> 'due' ->> 'amount')::numeric - v_balance, 'an archived student owes nothing on the dashboard');
  perform tests.eq((select coalesce(sum(due_amount), 0) from public.staff_batch_dues()),
    (v_after -> 'due' ->> 'amount')::numeric, 'batch dues add up to the dashboard due');
  perform tests.eq((select coalesce(sum(overdue_amount), 0) from public.staff_batch_dues()),
    (v_after -> 'overdue' ->> 'amount')::numeric, 'batch overdue adds up to the dashboard overdue');
  perform tests.eq((select coalesce(sum(students_due), 0) from public.staff_batch_dues())::bigint,
    (v_after -> 'due' ->> 'students')::bigint, 'students owing add up');
  perform tests.logout();
  update public.students set status = 'active' where id = v_student;
end $$;

\echo '02_dashboard: ok'
