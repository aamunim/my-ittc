-- Due reminders by SMS. Runs after 01-32 and reuses their students.

\set QUIET on
set client_min_messages = warning;

-- Settings: super admin only; the key is never read back.
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.throws($$select public.save_sms_settings(false, null, 'GET', null, null, true, 'x')$$, 'permission denied%', 'accounts cannot change SMS settings');
select tests.eq(public.sms_settings_status(), null::jsonb, 'accounts are not told about the key');
select tests.throws($$select public.queue_due_reminders(array[(select id from public.students limit 1)])$$, 'sms_off', 'nothing goes out while SMS is off');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1'); -- super admin
select tests.throws($$select public.save_sms_settings(true, 'https://sms.example/send?key={api_key}&to={to}&m={message}', 'GET', 'ITTC', 'OK', true, 'Hi {name}')$$,
  'sms_not_ready', 'not on without the key the address needs');
select tests.throws($$select public.save_sms_settings(false, 'https://sms.example/send?to={to}', 'GET', null, null, true, 'x')$$,
  'invalid_url_template', 'the address must take the message');
select tests.throws($$select public.save_sms_settings(false, 'ftp://x/{to}{message}', 'GET', null, null, true, 'x')$$,
  'invalid_url_template', 'only http(s)');
select public.save_sms_settings(true, 'https://sms.example/send?key={api_key}&to={to}&m={message}', 'GET', ' ITTC ', '"ok"', true,
  '{name} ({id}): due {due}, overdue {overdue}. {institution}', 'test-key-123');
select tests.eq((public.sms_settings_status() ->> 'has_api_key')::boolean, true, 'the key is saved');
select tests.eq((select sms_sender_id from public.app_settings), 'ITTC', 'sender trimmed');
-- A blank key keeps the saved one.
select public.save_sms_settings(true, 'https://sms.example/send?key={api_key}&to={to}&m={message}', 'POST', 'ITTC', '"ok"', false,
  '{name} ({id}): due {due}, overdue {overdue}. {institution}');
select tests.eq((public.sms_settings_status() ->> 'has_api_key')::boolean, true, 'still saved');
select tests.throws($$select public.sms_config()$$, 'permission denied%', 'the panel cannot read the config');
select tests.logout();

select tests.ok(not has_function_privilege('authenticated', 'public.sms_claim(uuid, integer)', 'execute'), 'only the service role claims');
select tests.ok(not has_function_privilege('authenticated', 'public.sms_mark(uuid, boolean, text)', 'execute'), 'only the service role marks');
select tests.eq((public.sms_config() ->> 'api_key'), 'test-key-123', 'the edge function gets the key');

-- Queue reminders for students who owe, one with no phone and one who owes nothing.
select tests.login('00000000-0000-0000-0000-0000000000a2');
create temp table t_pick as
  select s.id, s.full_name, s.student_code, coalesce(s.guardian_phone, s.phone) as phone, b.balance
  from public.students s join public.student_balances b on b.student_id = s.id
  where s.status <> 'archived' and b.balance > 0 and coalesce(s.guardian_phone, s.phone) is not null
  order by s.student_code limit 2;
create temp table t_none as
  select s.id from public.students s join public.student_balances b on b.student_id = s.id
  where s.status <> 'archived' and b.balance <= 0 limit 1;
create temp table t_q as select public.queue_due_reminders(
  array(select id from t_pick) || array(select id from t_none),
  null, '00000000-0000-0000-0000-00000000d001') as j;
select tests.eq((select (j ->> 'queued')::int from t_q), (select count(*)::int from t_pick), 'one message per student who owes');
select tests.ok((select j -> 'skipped' @> jsonb_build_array(jsonb_build_object('student_id', (select id from t_none), 'reason', 'nothing_due')) from t_q)
  or not exists (select 1 from t_none), 'nothing owed: skipped');
select tests.eq((select body from public.sms_messages where student_id = (select id from t_pick order by student_code limit 1)),
  (select full_name || ' (' || student_code || '): due ' || translate(to_char(round(balance), 'FM999,999,999,990'), '0123456789', '০১২৩৪৫৬৭৮৯')
   from t_pick order by student_code limit 1) || ', overdue ' ||
  (select translate(to_char(round(least(coalesce(sum(i.balance) filter (where i.status = 'overdue'), 0), max(p.balance))), 'FM999,999,999,990'), '0123456789', '০১২৩৪৫৬৭৮৯')
   from (select * from t_pick order by student_code limit 1) p join public.installment_balances i on i.student_id = p.id and i.balance > 0) ||
  '. ' || (select institution_name_bn from public.app_settings), 'the text is filled in');
select tests.eq((select phone from public.sms_messages where student_id = (select id from t_pick order by student_code limit 1)),
  (select phone from t_pick order by student_code limit 1), 'guardian phone first');
select tests.eq((select (public.queue_due_reminders(array(select id from t_pick), null, '00000000-0000-0000-0000-00000000d001') ->> 'replayed')::boolean), true,
  'a retry is replayed');
-- The same students again within 20 hours are skipped.
select tests.eq((select (public.queue_due_reminders(array(select id from t_pick)) ->> 'queued')::int), 0, 'not twice in a day');
select tests.eq(public.sms_batch_allowed((select (j ->> 'batch_id')::uuid from t_q)), true, 'the sender may send their batch');
select tests.throws($$select public.queue_due_reminders('{}'::uuid[])$$, 'no_students', 'someone to send to');
select tests.logout();

-- Another staff member may not send someone else's batch; a cashier sees no messages.
select tests.login('00000000-0000-0000-0000-0000000000a3');
select tests.eq(public.sms_batch_allowed((select (j ->> 'batch_id')::uuid from t_q)), false, 'not someone else''s batch');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.eq((select count(*) from public.sms_messages), 0::bigint, 'a cashier sees no messages');
select tests.throws($$select public.queue_due_reminders(array(select id from t_pick))$$, 'permission denied%', 'a cashier cannot send');
select tests.logout();

-- The edge function claims, sends and marks.
create temp table t_claim as select * from public.sms_claim((select (j ->> 'batch_id')::uuid from t_q), 1);
select tests.eq((select count(*) from t_claim), 1::bigint, 'claims as many as asked');
select tests.eq((select status from public.sms_messages where id = (select id from t_claim)), 'sending', 'marked sending');
select public.sms_mark((select id from t_claim), false, 'provider said no');
select tests.eq((select status from public.sms_messages where id = (select id from t_claim)), 'failed', 'failed recorded');
select public.sms_mark(id, true, 'ok') from public.sms_claim((select (j ->> 'batch_id')::uuid from t_q), 10);
select tests.eq((select count(*) from public.sms_messages where batch_id = (select (j ->> 'batch_id')::uuid from t_q) and status = 'sent'),
  (select count(*) - 1 from t_pick), 'the rest sent');

-- A failed one goes back to the queue.
select tests.login('00000000-0000-0000-0000-0000000000a3');
select tests.eq(public.sms_retry((select (j ->> 'batch_id')::uuid from t_q)), 1, 'one to retry');
select tests.eq(public.sms_batch_allowed((select (j ->> 'batch_id')::uuid from t_q)), true, 'and the retrier may send it');
select tests.eq((public.sms_batch_left((select (j ->> 'batch_id')::uuid from t_q)) ->> 'queued')::int, 1, 'one left');
select tests.logout();

-- One that is out of date is not sent again: money moved since, or it is some days old.
update public.sms_messages set status = 'failed' where id = (select id from t_claim);
update public.sms_messages set created_at = now() - interval '3 days' where id = (select id from t_claim);
select tests.login('00000000-0000-0000-0000-0000000000a3');
select tests.eq(public.sms_retry((select (j ->> 'batch_id')::uuid from t_q)), 0, 'three days old');
select tests.logout();
select tests.eq((select status || '|' || provider_response from public.sms_messages where id = (select id from t_claim)),
  'failed|Not sent: out of date. Write a new reminder.', 'and it says why');
update public.sms_messages set provider_response = 'no', created_at = (select max(l.created_at) from public.ledger_entries l
  where l.student_id = sms_messages.student_id) - interval '1 second' where id = (select id from t_claim);
select tests.login('00000000-0000-0000-0000-0000000000a3');
select tests.eq(public.sms_retry((select (j ->> 'batch_id')::uuid from t_q)), 0, 'the dues have changed');
select tests.logout();
update public.sms_messages set provider_response = 'no', status = 'failed', created_at = now() where id = (select id from t_claim);
select tests.login('00000000-0000-0000-0000-0000000000a3');
select tests.eq(public.sms_retry((select (j ->> 'batch_id')::uuid from t_q)), 1, 'a fresh one goes');
select tests.logout();

-- A test message, super admin only.
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.queue_test_sms('12345', 'hello')$$, 'invalid_phone', 'a real number');
select tests.ok(public.queue_test_sms('+8801711000000', 'hello') is not null, 'test queued');
select tests.eq((select phone || '|' || parts from public.sms_messages where kind = 'test'), '01711000000|1', 'number normalized, one part');
select tests.logout();

select tests.eq(public.sms_parts(repeat('a', 160)), 1, '160 English letters: one part');
select tests.eq(public.sms_parts(repeat('a', 161)), 2, '161: two');
select tests.eq(public.sms_parts(repeat('ক', 70)), 1, '70 Bangla letters: one part');
select tests.eq(public.sms_parts(repeat('ক', 71)), 2, '71: two');

-- The email server mark: super admin only.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.set_smtp_confirmed(true)$$, 'permission denied%', 'accounts cannot mark the email server');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.set_smtp_confirmed(true);
select tests.ok((select smtp_confirmed_at is not null and smtp_confirmed_by = auth.uid() from public.app_settings), 'marked done');
select public.set_smtp_confirmed(false);
select tests.ok((select smtp_confirmed_at is null and smtp_confirmed_by is null from public.app_settings), 'unmarked');
select tests.logout();

\echo '33_sms: ok'
