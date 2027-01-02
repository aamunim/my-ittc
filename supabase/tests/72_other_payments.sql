-- Money outside the fee plan: services, former students and their earlier dues.

\set QUIET on
set client_min_messages = warning;
update public.staff set signed_out_at = null;

insert into public.students (student_code, full_name, phone) values ('OTH-0001', 'Service Student', '01713000001');
select tests.keep('oth', (select id from public.students where student_code = 'OTH-0001'));
insert into auth.users (id, phone, phone_confirmed_at) values ('00000000-0000-0000-0000-0000000000e7', '8801713000001', now());
create function pg_temp.items(p_a numeric, p_b numeric default null) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('service_id', tests.id('sv_a'), 'amount', p_a))
    || case when p_b is null then '[]' else jsonb_build_array(jsonb_build_object('service_id', tests.id('sv_b'), 'amount', p_b)) end $$;
create function pg_temp.row(p_id uuid) returns public.receipts language sql security definer as $$ select r from public.receipts r where r.id = p_id $$;

grant execute on function pg_temp.items(numeric, numeric), pg_temp.row(uuid) to public;

grant usage on schema tests to service_role;
grant execute on all functions in schema tests to service_role;
grant select on tests.ids to service_role;
-- Services: accounts and super admin only.
select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws($$select public.save_service(null, 'প্রশংসাপত্র', 'Testimonial', 200)$$, 'permission denied%', 'a cashier sets no prices');
select tests.throws($$insert into public.services (name_bn, name_en, price) values ('x', 'x', 1)$$, 'permission denied%', 'nor directly');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.keep('sv_a', public.save_service(null, 'প্রশংসাপত্র', 'Testimonial', 200));
select tests.keep('sv_b', public.save_service(null, 'নম্বরপত্র', '', 500));
select tests.throws($$select public.save_service(null, ' প্রশংসাপত্র ', 'Again', 100)$$, 'service_name_used', 'one name once');
select tests.throws($$select public.save_service(null, 'Free', 'Free', 0)$$, 'invalid_amount', 'a price is above zero');
select public.add_charge(tests.id('oth'), (select id from public.fee_heads where code = 'TUITION'), 4000, null, 'কিস্তি ১', public.today_dhaka() - 3);
select tests.logout();
select tests.eq((select name_en from public.services where id = tests.id('sv_b')), 'নম্বরপত্র', 'without an English name, the Bangla one');

-- A regular student pays for two services: one receipt, the course fees unmoved.
select tests.login('00000000-0000-0000-0000-0000000000a5'); -- viewer
select tests.throws($$select public.take_service_payment(tests.id('oth'), pg_temp.items(200), 'cash')$$, 'permission denied%', 'a viewer takes no money');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4');
do $$
declare
  v_fee jsonb := public.record_payment(tests.id('oth'), 1000, 'cash');
  v jsonb := public.take_service_payment(tests.id('oth'), pg_temp.items(200, 500), 'cash', p_client_request_id => '00000000-0000-0000-0000-000000007201');
  again jsonb := public.take_service_payment(tests.id('oth'), pg_temp.items(200, 500), 'cash', p_client_request_id => '00000000-0000-0000-0000-000000007201');
  rc public.receipts := pg_temp.row((v ->> 'receipt_id')::uuid);
  fee public.receipts := pg_temp.row((v_fee ->> 'receipt_id')::uuid);
begin
  perform tests.keep('oth_rc', rc.id);
  perform tests.keep('oth_fee', fee.id);
  perform tests.eq(rc.purpose, 'service', 'what it is for');
  perform tests.eq(fee.purpose, 'fee', 'fees stay fees');
  perform tests.eq(rc.amount, 700.00, 'the sum of its services');
  perform tests.eq(rc.serial_no, fee.serial_no + 1, 'the next number of the same series');
  perform tests.eq(again ->> 'receipt_id', v ->> 'receipt_id', 'pressed twice: one receipt');
  perform tests.eq((again ->> 'replayed')::boolean, true, 'and it says so');
  perform tests.eq((select count(*)::int from public.receipt_items where receipt_id = rc.id), 2, 'its lines');
  perform tests.eq((select count(*)::int from public.ledger_entries where receipt_id = rc.id), 0, 'nothing on the ledger');
  perform tests.eq((select balance from public.student_balances where student_id = tests.id('oth')), 3000.00, 'the dues are the fees only');
end $$;
select tests.throws($$select public.take_service_payment(tests.id('oth'), '[]', 'cash')$$, 'service_required', 'nothing chosen');
select tests.throws($$select public.take_service_payment(tests.id('oth'), null, 'cash', p_client_request_id => gen_random_uuid())$$, 'service_required', 'nothing at all');
select tests.throws($$select public.take_service_payment(tests.id('oth'), pg_temp.items(200) || pg_temp.items(200), 'cash')$$, 'service_not_found', 'the same twice');
select tests.throws($$select public.take_service_payment(tests.id('oth'), pg_temp.items(200), 'online')$$, 'invalid_method', 'online is for the gateway');
select tests.throws($$select public.take_service_payment(tests.id('oth'), pg_temp.items(200.001), 'cash')$$, 'invalid_amount', 'whole paisa');
select tests.eq((pg_temp.row((public.take_service_payment(tests.id('oth'), pg_temp.items(250), 'cash') ->> 'receipt_id')::uuid)).amount, 250.00, 'more than the price is fine');

-- Less than the price: somebody else says yes first, then once.
select tests.throws($$select public.take_service_payment(tests.id('oth'), pg_temp.items(100), 'cash', null, 'poor')$$, 'price_approval_needed', 'not below the price alone');
select tests.throws($$select public.request_service_price(tests.id('oth'), pg_temp.items(200), 'why')$$, 'price_not_lower', 'nothing to ask');
select tests.throws($$select public.request_service_price(tests.id('oth'), pg_temp.items(100), ' ')$$, 'reason_required', 'a reason is needed');
select tests.keep('oth_ap', public.request_service_price(tests.id('oth'), pg_temp.items(100, 500), 'Cannot pay more'));
select tests.throws($$select public.request_service_price(tests.id('oth'), pg_temp.items(50), 'again')$$, 'price_request_waiting', 'one at a time');
select tests.eq(jsonb_array_length(public.open_price_approvals(tests.id('oth'))), 1, 'the counter sees it waiting');
select tests.throws($$select public.take_service_payment(tests.id('oth'), null, 'cash', p_approval_id => tests.id('oth_ap'))$$, 'price_approval_closed', 'not before the yes');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.decide_approval(tests.id('oth_ap'), true, null);
select tests.logout();
select tests.eq((select status::text from public.approvals where id = tests.id('oth_ap')), 'approved', 'approved');
select tests.login('00000000-0000-0000-0000-0000000000a4');
do $$
declare
  k uuid := '00000000-0000-0000-0000-000000007202';
  v jsonb := public.take_service_payment(tests.id('oth'), null, 'cash', p_approval_id => tests.id('oth_ap'), p_client_request_id => k);
begin
  perform tests.keep('oth_low', (v ->> 'receipt_id')::uuid);
  perform tests.eq((pg_temp.row(tests.id('oth_low'))).amount, 600.00, 'the approved amounts');
  perform tests.eq((select list_price from public.receipt_items where receipt_id = tests.id('oth_low') and line = 1), 200.00, 'the set price is kept beside it');
  perform tests.eq(public.take_service_payment(tests.id('oth'), null, 'cash', p_approval_id => tests.id('oth_ap'), p_client_request_id => k) ->> 'receipt_id',
    v ->> 'receipt_id', 'pressed twice');
end $$;
select tests.throws($$select public.take_service_payment(tests.id('oth'), null, 'cash', p_approval_id => tests.id('oth_ap'))$$, 'price_approval_closed', 'used once');
select tests.eq(public.open_price_approvals(tests.id('oth')), '[]'::jsonb, 'nothing open any more');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1'); -- super admin
select tests.throws($$select public.take_service_payment(tests.id('oth'), pg_temp.items(100), 'cash')$$, 'reason_required', 'a super admin notes why');
select tests.eq((pg_temp.row((public.take_service_payment(tests.id('oth'), pg_temp.items(100), 'cash', null, 'Staff child') ->> 'receipt_id')::uuid)).note, 'Staff child', 'and then may');

-- A new price does not change the old receipt.
select public.save_service(tests.id('sv_a'), 'প্রশংসাপত্র', 'Testimonial', 300, false);
select tests.eq((select amount from public.receipt_items where receipt_id = tests.id('oth_rc') and line = 1), 200.00, 'old receipts stay');
select tests.throws($$select public.take_service_payment(tests.id('oth'), pg_temp.items(300), 'cash')$$, 'service_not_found', 'one turned off is not sold');
select tests.throws($$select public.reissue_receipt(tests.id('oth_rc'), 'wrong', tests.id('oth'), 700, 'cash')$$, 'reissue_fee_only', 'correcting in one step is for fees');
select tests.logout();
select tests.throws(format('update public.receipt_items set amount = 1 where receipt_id = %L', tests.id('oth_rc')), 'receipt_items rows cannot be updated', 'lines are fixed');

-- Refunds: part, then the rest, never more; the ledger still untouched.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.request_refund(tests.id('oth_rc'), 701, 'cash', 'x')$$, 'amount_exceeds_refundable', 'not more than taken');
select tests.keep('oth_rf', public.request_refund(tests.id('oth_rc'), 600, 'cash', 'Not needed'));
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a3');
select public.decide_approval(tests.id('oth_rf'), true, null);
select tests.throws($$select public.request_refund(tests.id('oth_rc'), 101, 'cash', 'x')$$, 'amount_exceeds_refundable', 'only the rest is left');
select tests.logout();
do $$
declare
  rf public.receipts := (select r from public.receipts r where r.refund_of = tests.id('oth_rc'));
begin
  perform tests.eq(rf.purpose, 'service', 'a refund is of the same kind');
  perform tests.eq((select array_agg(amount order by line) from public.receipt_items where receipt_id = rf.id), array[100, 500]::numeric(12,2)[], 'the last lines first');
  perform tests.eq((select balance from public.student_balances where student_id = tests.id('oth')), 3000.00, 'dues still the same');
end $$;

-- The public check page says what it was for.
select tests.eq((select v.purpose || v.student_name from public.receipts r, public.verify_receipt(r.verify_token) v where r.id = tests.id('oth_rc')), 'serviceService S.', 'for a service');
select tests.ok(has_function_privilege('anon', 'public.verify_receipt(text)', 'execute'), 'open to everybody');
-- The student's own app.
select tests.login('00000000-0000-0000-0000-0000000000e7', 'aal1');
do $$
declare
  r jsonb := (select x from jsonb_array_elements(public.app_receipts(tests.id('oth'))) x where (x ->> 'id')::uuid = tests.id('oth_rc'));
begin
  perform tests.eq(r ->> 'purpose', 'service', 'the app knows what it was for');
  perform tests.eq(jsonb_array_length(r -> 'lines'), 2, 'with its lines');
  perform tests.eq(r -> 'lines' -> 0 ->> 'fee_head', 'Testimonial', 'by name, in English');
  perform tests.eq(r -> 'lines' -> 0 ->> 'fee_head_bn', 'প্রশংসাপত্র', 'and in Bangla');
  perform tests.eq(r -> 'lines' -> 0 ->> 'label', 'Services and other', 'under what it was for');
  perform tests.ok((select count(*) from public.receipt_items) > 0, 'the lines of their own receipts');
  perform tests.eq((select count(*) from public.receipt_items i where i.receipt_id not in (select id from public.receipts)), 0::bigint, 'and no one else''s');
  perform tests.eq((select count(*) from public.services), 0::bigint, 'not the price list');
end $$;
select tests.logout();

-- A former student.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.throws($$select public.save_former_student('Old One', '123')$$, 'invalid_phone', 'a real mobile number');
select tests.throws($$select public.save_former_student(' ', '01713000077')$$, 'name_required', 'a name');
select tests.throws($$select public.save_former_student('Old One', '01713000001')$$, 'phone_known', 'the number of a student of ours');
select tests.keep('old', public.save_former_student('Old One', '+880 1713-000077', '12', 'B.Ed', '2018', false, '00000000-0000-0000-0000-000000007203'));
select tests.eq(public.save_former_student('Old One', '+880 1713-000077', '12', 'B.Ed', '2018', false, '00000000-0000-0000-0000-000000007203'), tests.id('old'), 'pressed twice: one person');
select tests.throws($$select public.save_former_student('Old Two', '01713000077')$$, 'phone_known', 'somebody has this number');
select tests.ok(public.save_former_student('Old Two', '01713000077', null, null, null, true) <> tests.id('old'), 'a sister with the same phone');
select tests.eq((select count(*) from public.student_list where id = tests.id('old')), 0::bigint, 'not on the students'' list');
select tests.throws($$select public.record_payment(tests.id('old'), 100, 'cash')$$, '%', 'no course fee');
select tests.throws($$select public.take_old_due(tests.id('old'), 100, 'cash')$$, 'amount_exceeds_due', 'nothing noted yet');
select tests.throws($$select public.set_former_due(tests.id('old'), 1500, ' ')$$, 'source_required', 'where it was read');
select tests.throws($$select public.set_former_due(tests.id('oth'), 1500, 'page 4')$$, 'student_not_found', 'only for a former student');
select tests.eq(public.set_former_due(tests.id('old'), 1500, 'Register 4, page 12'), 1500.00, 'the due, once');
select tests.throws($$select public.set_former_due(tests.id('old'), 500, 'x')$$, 'due_already_set', 'a cashier does not change it');
select tests.throws($$select public.set_former_due(tests.id('old'), 0, '')$$, 'due_already_set', 'nor remove it');
select tests.throws($$select public.correct_former_student(tests.id('old'), 'X', '01713000077')$$, 'permission denied%', 'nor their name');
select tests.keep('old_rc', (public.take_old_due(tests.id('old'), 500, 'cash') ->> 'receipt_id')::uuid);
select tests.eq(public.former_due_left(tests.id('old')), 1000.00, 'a thousand left');
select tests.throws($$select public.take_old_due(tests.id('old'), 1001, 'cash')$$, 'amount_exceeds_due', 'not more than that');
select tests.eq((pg_temp.row((public.take_service_payment(tests.id('old'), jsonb_build_array(jsonb_build_object('service_id', tests.id('sv_b'), 'amount', 500)), 'cash') ->> 'receipt_id')::uuid)).purpose, 'service', 'a service too');
select tests.eq(public.former_due_left(tests.id('old')), 1000.00, 'which is no part of the due');
select tests.logout();
select tests.eq((select due_by from public.former_students where student_id = tests.id('old')), '00000000-0000-0000-0000-0000000000a4'::uuid, 'who wrote it is kept');
select tests.eq((select status::text from public.students where id = tests.id('old')), 'archived', 'archived for every list');
select tests.throws(format('update public.students set status = ''active'' where id = %L', tests.id('old')), '%students_former_archived%', 'and stays so');
select tests.throws(format('update public.students set former = false, status = ''active'' where id = %L', tests.id('old')), 'former_fixed', 'nor becomes a regular one');
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.add_charge(tests.id('old'), (select id from public.fee_heads where code = 'TUITION'), 100, null, 'x', public.today_dhaka())$$, 'former_student', 'no charge on the ledger');
select tests.throws($$select public.set_former_due(tests.id('old'), 400, 'x')$$, 'below_paid', 'not below what is paid');
select tests.throws($$select public.set_former_due(tests.id('old'), 0, '')$$, 'below_paid', 'nor removed once some is paid');
select tests.eq(public.set_former_due(tests.id('old'), 1200, 'Receipt 88'), 700.00, 'accounts corrects it');

-- Written for the wrong person: accounts removes it, and corrects a name or a number.
select tests.keep('sis', (select id from public.students where full_name = 'Old Two'));
select tests.throws($$select public.set_former_due(tests.id('sis'), 0, '')$$, 'invalid_amount', 'nothing to remove');
select public.set_former_due(tests.id('sis'), 50, 'Page 1');
select tests.ok(public.set_former_due(tests.id('sis'), 0, '') is null, 'removed');
select tests.eq((select row(due_total, due_source, due_by, due_at)::text from public.former_students where student_id = tests.id('sis')), '(,,,)', 'as if never written');
select tests.throws($$select public.correct_former_student(tests.id('oth'), 'X', '01713000078')$$, 'student_not_found', 'only a former student');
select tests.throws($$select public.correct_former_student(tests.id('sis'), ' ', '01713000078')$$, 'name_required', 'a name');
select tests.throws($$select public.correct_former_student(tests.id('sis'), 'X', '12')$$, 'invalid_phone', 'a number');
select tests.throws($$select public.correct_former_student(tests.id('sis'), 'X', '01713000001')$$, 'phone_known', 'not silently somebody else''s number');
select public.correct_former_student(tests.id('sis'), 'Old Second', '01713000077', '14', 'B.Ed', '2019');
select public.correct_former_student(tests.id('sis'), 'Old Second', '01713000078', '14', 'B.Ed', '2019');
select tests.eq((select s.full_name || s.phone || f.roll || f.session || s.status from public.students s join public.former_students f on f.student_id = s.id where s.id = tests.id('sis')), 'Old Second01713000078142019archived', 'corrected, and still a former student');

-- Giving an old due back opens it again; taking that back is refused once it was paid again.
select tests.keep('old_rq', public.request_refund(tests.id('old_rc'), 200, 'cash', 'Too much'));
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a3');
select public.decide_approval(tests.id('old_rq'), true, null);
select tests.eq(public.former_due_left(tests.id('old')), 900.00, 'the refund opens it again');
select tests.keep('old_all', (public.take_old_due(tests.id('old'), 900, 'cash') ->> 'receipt_id')::uuid);
select tests.logout();
select tests.keep('old_rf', (select id from public.receipts where refund_of = tests.id('old_rc')));
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.cancel_receipt_now(tests.id('old_rf'), 'mistake')$$, 'refund_already_repaid', 'it has been paid again');
select public.cancel_receipt_now(tests.id('old_all'), 'mistake');
select tests.eq(public.former_due_left(tests.id('old')), 900.00, 'a cancelled receipt opens it again');
select tests.logout();

-- Paid, given back, then the dues removed: the refund stays, or the payment would be for nothing.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.set_former_due(tests.id('sis'), 500, 'Page 9');
select tests.keep('gone_rc', (public.take_old_due(tests.id('sis'), 500, 'cash') ->> 'receipt_id')::uuid);
select tests.keep('gone_rq', public.request_refund(tests.id('gone_rc'), 500, 'cash', 'Somebody else''s'));
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a3');
select public.decide_approval(tests.id('gone_rq'), true, null);
select public.set_former_due(tests.id('sis'), 0, '');
select tests.keep('gone_rf', (select id from public.receipts where refund_of = tests.id('gone_rc')));
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.cancel_receipt_now(tests.id('gone_rf'), 'mistake')$$, 'refund_already_repaid', 'no dues for it to go back to');
select tests.logout();

-- The day and the reports: one sum, in three parts; a course counts its fees only.
select tests.login('00000000-0000-0000-0000-0000000000a2');
do $$
declare
  r jsonb := public.report_collection(public.today_dhaka(), public.today_dhaka());
begin
  perform tests.eq((select array_agg(x ->> 'purpose' order by x ->> 'purpose') from jsonb_array_elements(r -> 'by_purpose') x), array['fee', 'old_due', 'service'], 'three parts');
  perform tests.eq((select sum((x ->> 'paid')::numeric) from jsonb_array_elements(r -> 'by_purpose') x), (r -> 'totals' ->> 'paid')::numeric, 'adding up to the day');
  perform tests.eq((select sum((x ->> 'refunded')::numeric) from jsonb_array_elements(r -> 'by_purpose') x), (r -> 'totals' ->> 'refunded')::numeric, 'refunds as well');
end $$;
select tests.logout();
select tests.eq((select count(*) from public.receipts r where r.purpose <> 'fee'
  and r.amount <> (select coalesce(sum(i.amount), 0) from public.receipt_items i where i.receipt_id = r.id)), 0::bigint, 'every receipt adds up to its lines');

-- None of it reaches the apps without a sign-in.
select tests.login_anon();
select tests.throws($$select * from public.former_students$$, 'permission denied%', 'anon reads no former students');
select tests.throws($$select public.set_other_amount(tests.id('oth'), true)$$, 'permission denied%', 'nor allows anything');
select tests.logout();

-- "Another amount", one student at a time.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.throws($$select public.set_other_amount(tests.id('oth'), true)$$, 'permission denied%', 'a cashier does not allow it');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a2');
create temp table t_oth as select public.staff_pay_link(tests.id('oth')) as token;
grant select on t_oth to public;
select public.add_charge(tests.id('oth'), (select id from public.fee_heads where code = 'TUITION'), 4000, null, 'কিস্তি ২', public.today_dhaka() - 1);
select public.add_charge(tests.id('oth'), (select id from public.fee_heads where code = 'TUITION'), 4000, null, 'কিস্তি ৩', public.today_dhaka() + 30);
select tests.logout();
set role service_role;
select tests.throws($$select public.online_payment_start((select token from t_oth), 3500)$$, 'partial_not_allowed', 'by itself only what is set');
select tests.throws($$select public.online_payment_start((select token from t_oth), 4000)$$, 'partial_not_allowed', 'a later one must be named');
select tests.eq((public.online_payment_start((select token from t_oth), 3000) ->> 'amount')::numeric, 3000.00, 'the first instalment');
select tests.eq((public.online_payment_start((select token from t_oth), 7000) ->> 'amount')::numeric, 7000.00, 'the two that are overdue');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.set_other_amount(tests.id('oth'), true, true, 'Called, will pay 3500');
select tests.throws($$select public.set_other_amount(tests.id('old'), true)$$, 'former_student', 'not for a former student');
select tests.logout();
set role service_role;
do $$
declare
  v_first text := public.online_payment_start((select token from t_oth), 7000) ->> 'tran_id';
  v_other text := public.online_payment_start((select token from t_oth), 3500) ->> 'tran_id';
begin
  perform public.online_payment_finish(public.online_payment_start((select token from t_oth), 3000) ->> 'tran_id', 'failed');
  perform tests.ok(exists (select 1 from public.other_amounts where student_id = tests.id('oth')), 'a failed payment uses nothing up');
  perform public.online_payment_finish(v_other, 'paid', 3500, 'BDT', 'oth-1', 'X', 'X1');
  perform tests.ok(not exists (select 1 from public.other_amounts where student_id = tests.id('oth')), 'paid once: it ends');
end $$;
select tests.throws($$select public.online_payment_start((select token from t_oth), 100)$$, 'partial_not_allowed', 'so not again');
reset role;
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.set_other_amount(tests.id('oth'), true, false);
select tests.logout();
set role service_role;
do $$
begin
  perform public.online_payment_finish(public.online_payment_start((select token from t_oth), 100) ->> 'tran_id', 'paid', 100, 'BDT', 'oth-2', 'X', 'X2');
  perform tests.ok(exists (select 1 from public.other_amounts where student_id = tests.id('oth')), 'until turned off: it stays');
end $$;
reset role;
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.set_other_amount(tests.id('oth'), false);
select tests.logout();
select tests.ok(not exists (select 1 from public.other_amounts where student_id = tests.id('oth')), 'turned off');

\echo '72_other_payments: ok'
