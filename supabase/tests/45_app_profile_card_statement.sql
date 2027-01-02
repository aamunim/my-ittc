-- The student app's profile, digital ID card, statement and late fee hints (after 41_app_fees:
-- FEE-0001 was charged 3000 + 2000 together and paid the 3000 online).

\set QUIET on
set client_min_messages = warning;

update public.students
set guardian_name = 'Test Guardian', blood_group = 'B+', batch_id = tests.id('batch'), course_id = tests.id('course')
where id = tests.id('fee1');

-- Strangers and anon: nothing.
select tests.login_anon();
select tests.throws(format('select public.app_profile(%L)', tests.id('fee1')), 'permission denied%', 'anon gets no profile');
select tests.throws(format('select public.app_statement(%L)', tests.id('fee1')), 'permission denied%', 'nor a statement');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000d3', 'aal1');
select tests.throws(format('select public.app_profile(%L)', tests.id('fee1')), 'not_found', 'a stranger gets no profile');
select tests.throws(format('select public.app_id_card(%L)', tests.id('fee1')), 'not_found', 'nor the card');
select tests.throws(format('select public.app_statement(%L)', tests.id('fee1')), 'not_found', 'nor the statement');
select tests.throws(format('select public.app_photo_path(%L)', tests.id('fee1')), 'not_found', 'nor the photo');
select tests.throws(format('select public._app_late_fees(%L)', tests.id('fee1')), 'permission denied%', 'the helpers are closed');
select tests.logout();

-- Profile.
select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1');
do $$
declare
  v jsonb := public.app_profile(tests.id('fee1'));
begin
  perform tests.eq(v ->> 'student_code', 'FEE-0001', 'their roll');
  perform tests.eq(v ->> 'phone', '01712000001', 'their phone');
  perform tests.eq(v ->> 'guardian_name', 'Test Guardian', 'the guardian');
  perform tests.eq(v ->> 'blood_group', 'B+', 'blood group');
  perform tests.ok(v ->> 'course' is not null and v ->> 'batch' is not null, 'course and batch');
  perform tests.eq(v ->> 'photo', null, 'no photo yet');
  perform tests.eq(public.app_photo_path(tests.id('fee1')), null, 'no photo path');
end $$;

-- ID card: none until the office prints one.
select tests.eq(public.app_id_card(tests.id('fee1')) ->> 'status', 'none', 'no card yet');
select tests.eq(public.app_id_card(tests.id('fee1')) ->> 'verify_url', null, 'and no QR');
select tests.logout();
insert into public.student_cards (student_id, serial) values (tests.id('fee1'), 1);
select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1');
do $$
declare
  v jsonb := public.app_id_card(tests.id('fee1'));
begin
  perform tests.eq(v ->> 'status', 'valid', 'a valid card');
  perform tests.eq((v ->> 'serial')::int, 1, 'card 1');
  perform tests.ok(v ->> 'verify_url' ~ '^https://pay\.example\.com/c/[0-9a-f]{24}$', 'the printed QR');
end $$;
select tests.logout();
update public.student_cards set revoked_at = now(), revoked_by = '00000000-0000-0000-0000-0000000000a1', revoke_reason = 'lost'
where student_id = tests.id('fee1');
select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1');
select tests.eq(public.app_id_card(tests.id('fee1')) ->> 'status', 'revoked', 'a cancelled card shows so');
select tests.eq(public.app_id_card(tests.id('fee1')) ->> 'verify_url', null, 'with no QR');
select tests.logout();
insert into public.student_cards (student_id, serial) values (tests.id('fee1'), 2);
update public.students set status = 'dropped' where id = tests.id('fee1');
select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1');
select tests.eq(public.app_id_card(tests.id('fee1')) ->> 'status', 'inactive', 'not studying: not valid');
select tests.eq((public.app_id_card(tests.id('fee1')) ->> 'serial')::int, 2, 'the new card');
select tests.logout();
update public.students set status = 'active' where id = tests.id('fee1');

-- Statement: the two charges written together are one line, then the payment.
select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1');
do $$
declare
  v jsonb := public.app_statement(tests.id('fee1'));
  l jsonb := v -> 'lines';
begin
  perform tests.eq(jsonb_array_length(l), 2, 'two lines');
  perform tests.eq(l -> 0 ->> 'kind', 'charge', 'first the charge');
  perform tests.eq((l -> 0 ->> 'debit')::numeric, 5000.00, 'of 5000');
  perform tests.eq((l -> 0 ->> 'balance')::numeric, 5000.00, 'owing 5000');
  perform tests.eq(l -> 1 ->> 'kind', 'payment', 'then the payment');
  perform tests.eq((l -> 1 ->> 'credit')::numeric, 3000.00, 'of 3000');
  perform tests.eq((l -> 1 ->> 'balance')::numeric, 2000.00, 'owing 2000');
  perform tests.ok(l -> 1 ->> 'receipt_no' is not null, 'with its receipt');
  perform tests.eq((v -> 'totals' ->> 'balance')::numeric, 2000.00, 'the total balance');
end $$;

-- Late fees off: no hints, but today's date.
select tests.eq(public.app_fees(tests.id('fee1')) -> 'late_fees', '[]'::jsonb, 'late fees off: no hints');
select tests.eq(public.app_fees(tests.id('fee1')) -> 'hide_fees', 'true'::jsonb, 'whether the amounts are covered');
select tests.eq(public.app_statement(tests.id('fee1')) -> 'hide_fees', 'true'::jsonb, 'with the statement too');
select tests.eq((public.app_fees(tests.id('fee1')) ->> 'today')::date, public.today_dhaka(), 'today in Dhaka');
select tests.eq(public.app_fees(tests.id('fee1')) -> 'student' ->> 'student_code', 'FEE-0001', 'the rest as before');
select tests.logout();

-- On: the installment still owing gets the first step, from the day after due + grace.
update public.app_settings set late_fee_enabled = true, late_fee_amount = 200, late_fee_grace_days = 5;
select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1');
do $$
declare
  l jsonb := public.app_fees(tests.id('fee1')) -> 'late_fees';
begin
  perform tests.eq(jsonb_array_length(l), 1, 'only the unpaid installment');
  perform tests.eq((l -> 0 ->> 'installment_id')::uuid, tests.id('fee_i2'), 'the second one');
  perform tests.eq((l -> 0 ->> 'amount')::numeric, 200.00, 'Tk 200');
  perform tests.eq((l -> 0 ->> 'from')::date, public.today_dhaka() + 26, 'from due + 5 + 1');
end $$;
select tests.logout();

-- Exempt: no hint.
insert into public.late_fee_exemptions (student_id) values (tests.id('fee1'));
select tests.login('00000000-0000-0000-0000-0000000000d1', 'aal1');
select tests.eq(public.app_fees(tests.id('fee1')) -> 'late_fees', '[]'::jsonb, 'an exempt student gets no hint');
select tests.logout();
delete from public.late_fee_exemptions where student_id = tests.id('fee1');
update public.app_settings set late_fee_enabled = false;

\echo '45_app_profile_card_statement: ok'
