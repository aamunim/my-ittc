-- Sign-in and session safety. Runs after 01-33 and reuses their staff.

\set QUIET on
set client_min_messages = warning;

-- A login with a chosen session and times: signed in p_auth ago, last code p_mfa ago (never
-- before signing in; null: none).
create function tests.login_as(p_user uuid, p_session uuid, p_auth interval, p_mfa interval default interval '1 minute')
returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', p_user, 'role', 'authenticated', 'aal', 'aal2', 'session_id', p_session,
    'amr', json_build_array(json_build_object('method', 'password', 'timestamp', floor(extract(epoch from now() - p_auth))))::jsonb
      || case when p_mfa is null then '[]'::jsonb
         else jsonb_build_array(jsonb_build_object('method', 'totp', 'timestamp', floor(extract(epoch from now() - least(p_mfa, p_auth))))) end
  )::text, false);
  execute 'set role authenticated';
end $$;
grant execute on function tests.login_as(uuid, uuid, interval, interval) to authenticated;

-- ---------------------------------------------------------------------------
-- Session age and the token's own claims.
-- ---------------------------------------------------------------------------
select tests.login_as('00000000-0000-0000-0000-0000000000a4', '11111111-0000-0000-0000-000000000001', interval '1 hour');
select tests.eq(public.current_staff_role()::text, 'cashier', 'a fresh session has its role');
select tests.eq(public.staff_session_check('203.0.113.5', 'test') ->> 'state', 'ok', 'the panel sees it as good');
select tests.eq((public.staff_session_check() ->> 'idle_minutes')::int, 15, 'cashiers lock after 15 minutes');
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000000a4', '11111111-0000-0000-0000-000000000002', interval '13 hours');
select tests.eq(public.current_staff_role(), null::public.staff_role, 'a session older than 12 hours has no role');
select tests.eq(public.staff_session_check() ->> 'state', 'expired', 'the panel signs it out');
select tests.throws($$select public.record_payment(null, null, null, null)$$, '%', 'and the database refuses its work');
select tests.logout();

-- No sign-in time at all (not a real Supabase token): nothing.
select set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-0000000000a4', 'role', 'authenticated', 'aal', 'aal2')::text, false);
set role authenticated;
select tests.eq(public.current_staff_role(), null::public.staff_role, 'no sign-in time, no role');
select tests.logout();

-- ---------------------------------------------------------------------------
-- Idle lock.
-- ---------------------------------------------------------------------------
-- The cashier's first session went quiet 20 minutes ago.
update public.staff_sessions set last_seen_at = now() - interval '20 minutes' where session_id = '11111111-0000-0000-0000-000000000001';
select tests.login_as('00000000-0000-0000-0000-0000000000a4', '11111111-0000-0000-0000-000000000001', interval '1 hour', interval '1 hour');
select tests.eq(public.current_staff_role(), null::public.staff_role, 'an idle session has no role, even straight from the API');
select tests.eq(public.staff_session_check() ->> 'state', 'locked', 'the panel locks it');
select tests.throws($$select public.unlock_my_session()$$, 'step_up_required', 'an old code does not unlock it');
select tests.logout();
select tests.eq((select count(*)::int from public.staff_sessions where session_id = '11111111-0000-0000-0000-000000000001' and locked_at is not null), 1, 'and it stays locked');

-- After a fresh code it opens.
select tests.login_as('00000000-0000-0000-0000-0000000000a4', '11111111-0000-0000-0000-000000000001', interval '1 hour', interval '0 seconds');
select tests.eq(public.unlock_my_session(), true, 'a fresh code unlocks');
select tests.eq(public.current_staff_role()::text, 'cashier', 'the role is back');
select tests.eq(public.staff_session_check() ->> 'state', 'ok', 'and the panel goes on');
-- The browser's timer can lock it too.
select public.lock_my_session();
select tests.eq(public.current_staff_role(), null::public.staff_role, 'locked from the browser');
select tests.logout();

-- Someone else's token cannot take over a session row.
select tests.login_as('00000000-0000-0000-0000-0000000000a2', '11111111-0000-0000-0000-000000000001', interval '1 hour');
select tests.eq(public.staff_session_check() ->> 'state', 'expired', 'a session id belongs to one person');
select tests.eq(public.unlock_my_session(), false, 'nor unlock it');
select tests.logout();

-- ---------------------------------------------------------------------------
-- Sign out everywhere.
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.throws($$select public.sign_out_staff('00000000-0000-0000-0000-0000000000a4')$$, 'permission denied%', 'only a super admin signs others out');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.sign_out_staff('00000000-0000-0000-0000-0000000000a4');
select tests.logout();
select tests.eq((select count(*)::int from public.staff_sessions where user_id = '00000000-0000-0000-0000-0000000000a4'), 0, 'their sessions are gone');

select pg_sleep(1.1);
select tests.login_as('00000000-0000-0000-0000-0000000000a4', '11111111-0000-0000-0000-000000000003', interval '5 seconds');
select tests.eq(public.current_staff_role(), null::public.staff_role, 'a session from before the sign-out has no role');
select tests.eq(public.staff_session_check() ->> 'state', 'signed_out', 'the panel signs it out');
select tests.logout();
select tests.login_as('00000000-0000-0000-0000-0000000000a4', '11111111-0000-0000-0000-000000000004', interval '0 seconds');
select tests.eq(public.current_staff_role()::text, 'cashier', 'signing in again works');
select tests.logout();

-- ---------------------------------------------------------------------------
-- Step-up: risky changes need a code from the last five minutes.
-- ---------------------------------------------------------------------------
select tests.login_as('00000000-0000-0000-0000-0000000000a1', '11111111-0000-0000-0000-000000000005', interval '1 hour', interval '10 minutes');
select tests.throws($$update public.app_settings set late_fee_enabled = late_fee_enabled$$, 'step_up_required', 'settings need a fresh code');
select tests.throws($$update public.staff set role = 'accounts' where user_id = '00000000-0000-0000-0000-0000000000a5'$$, 'step_up_required', 'changing a role needs one');
select tests.throws($$update public.staff set active = not active where user_id = '00000000-0000-0000-0000-0000000000a5'$$, 'step_up_required', 'switching access off needs one');
update public.staff set full_name = full_name where user_id = '00000000-0000-0000-0000-0000000000a5';
select tests.throws($$select public.add_allowed_ip('203.0.113.0/24', 'Office')$$, 'step_up_required', 'the IP list needs one');
select tests.logout();

select tests.login_as('00000000-0000-0000-0000-0000000000a2', '11111111-0000-0000-0000-000000000006', interval '1 hour', interval '10 minutes');
select tests.throws($$select public.request_refund((select r.id from public.receipts r where r.kind = 'payment' and r.cancelled_at is null and not exists (select 1 from public.receipts x where x.refund_of = r.id) order by r.amount desc limit 1), 1, 'cash', 'test')$$,
  'step_up_required', 'a refund request needs one');
select tests.throws($$select public.request_receipt_cancel((select id from public.receipts where kind = 'payment' and cancelled_at is null limit 1), 'test')$$,
  'step_up_required', 'a cancel request needs one');
select tests.logout();

-- Turning step-up off needs it too; with a fresh code it is allowed.
select tests.login_as('00000000-0000-0000-0000-0000000000a1', '11111111-0000-0000-0000-000000000005', interval '1 hour', interval '10 minutes');
select tests.throws($$select public.save_security_settings(15, 30, 12, false)$$, 'step_up_required', 'step-up cannot be switched off without a code');
select tests.logout();

-- ---------------------------------------------------------------------------
-- Security settings.
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.save_security_settings(15, 30, 12, true)$$, 'permission denied%', 'accounts cannot change them');
select tests.throws($$select public.security_overview()$$, 'permission denied%', 'nor see the overview');
select tests.eq((select count(*)::int from public.auth_events), 0, 'nor read the sign-in log');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.save_security_settings(2, 30, 12, true)$$, 'invalid_idle', 'at least five minutes');
select tests.throws($$select public.save_security_settings(15, 30, 48, true)$$, 'invalid_hours', 'at most a day');
select public.save_security_settings(10, 20, 8, true);
select tests.eq((select array[idle_lock_cashier_min, idle_lock_other_min, max_session_hours] from public.app_settings), array[10, 20, 8], 'saved');
select tests.ok((public.security_overview() -> 'staff') is not null, 'the overview lists staff');
select tests.ok((select count(*) from public.auth_events where kind = 'signed_out_all') = 1, 'the super admin reads the log');
select public.save_security_settings(15, 30, 12, true);
select tests.logout();

-- ---------------------------------------------------------------------------
-- The IP list.
-- ---------------------------------------------------------------------------
select tests.login('00000000-0000-0000-0000-0000000000a1');
select tests.throws($$select public.add_allowed_ip('not an ip', 'x')$$, 'invalid_ip', 'an address is checked');
select tests.throws($$select public.add_allowed_ip('10.0.0.0/8', 'x')$$, 'too_wide', 'no huge ranges');
select tests.throws($$select public.add_allowed_ip('203.0.113.10', ' ')$$, 'invalid_label', 'a name is needed');
select public.add_allowed_ip('203.0.113.10', 'Office');
select tests.throws($$select public.add_allowed_ip('203.0.113.10/32', 'Again')$$, 'duplicate_ip', 'no duplicates');
select public.add_allowed_ip('198.51.100.0/28', 'Lab');
select tests.throws($$select public.set_ip_lock(true, '192.0.2.1')$$, 'would_lock_out', 'cannot switch on from an address not listed');
select public.set_ip_lock(true, '203.0.113.10');
-- With the list on, the panel's server approves the session (35_money_safety tests this).
select public.staff_session_check('203.0.113.10', 'test');
reset role;
select public.approve_session(md5('00000000-0000-0000-0000-0000000000a1' || 'session')::uuid, '00000000-0000-0000-0000-0000000000a1', '203.0.113.10');
set role authenticated;
select tests.throws($$select public.remove_allowed_ip((select id from public.ip_allowlist where label = 'Office'), '203.0.113.10')$$,
  'would_lock_out', 'cannot remove the entry that lets oneself in');
select public.remove_allowed_ip((select id from public.ip_allowlist where label = 'Lab'), '203.0.113.10');
select tests.logout();

select tests.ok(not has_function_privilege('anon', 'public.ip_gate(text, text)', 'execute'), 'only the panel''s server asks the gate');
select tests.eq(public.ip_gate('203.0.113.10', '/'), 'allowed', 'a listed address is let in');
select tests.eq(public.ip_gate('198.51.100.3', '/login'), 'blocked', 'a removed one is not');
select tests.eq(public.ip_gate('198.51.100.3', '/login'), 'blocked', 'still not');
select tests.eq(public.ip_gate('garbage', '/'), 'blocked', 'nonsense is not');
select tests.eq((select count(*)::int from public.auth_events where kind = 'ip_blocked' and ip = '198.51.100.3'), 1, 'a refusal is logged once in ten minutes');

select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.set_ip_lock(false, null);
select tests.logout();
select tests.eq(public.ip_gate('192.0.2.1', '/'), 'open', 'switched off, everyone is let in');

-- ---------------------------------------------------------------------------
-- Lock-outs (the panel's server, with the service role).
-- ---------------------------------------------------------------------------
select tests.ok(not has_function_privilege('authenticated', 'public.record_auth_event(text, text, uuid, text, text, text)', 'execute'), 'only the server writes the log');
select tests.ok(not has_function_privilege('anon', 'public.auth_lockout(text, uuid, text)', 'execute'), 'nor asks about lock-outs');
select public.record_auth_event('login_failed', 'Someone@Example.org', null, '192.0.2.9', 'ua') from generate_series(1, 4);
select tests.eq(public.auth_lockout('someone@example.org', null, '192.0.2.9'), null::timestamptz, 'four tries are fine');
select public.record_auth_event('login_failed', 'someone@example.org', null, '192.0.2.9', 'ua');
select tests.ok(public.auth_lockout('SOMEONE@example.org', null, '192.0.2.9') > now(), 'the fifth locks the address from that place');
select tests.eq(public.auth_lockout('someone@example.org', null, '203.0.113.50'), null::timestamptz, 'but not from another place (nobody can lock out a colleague from outside)');
select tests.eq(public.auth_lockout('other@example.org', null, '192.0.2.77'), null::timestamptz, 'others are not locked');
select public.record_auth_event('login_failed', 'x' || g || '@example.org', null, '192.0.2.88', 'ua') from generate_series(1, 20) g;
select tests.ok(public.auth_lockout('new@example.org', null, '192.0.2.88') > now(), 'twenty wrong passwords from one place lock that place');
select tests.eq(public.auth_lockout(null, '00000000-0000-0000-0000-0000000000a4', '192.0.2.88'), null::timestamptz, 'the place count is not used for codes');
select public.record_auth_event('mfa_failed', null, '00000000-0000-0000-0000-0000000000a5', null, null) from generate_series(1, 5);
select tests.ok(public.auth_lockout(null, '00000000-0000-0000-0000-0000000000a5', null) > now(), 'five wrong codes lock the user');

-- Access switched off ends every session.
select tests.login_as('00000000-0000-0000-0000-0000000000a1', '11111111-0000-0000-0000-000000000007', interval '1 hour', interval '0 seconds');
update public.staff set active = false where user_id = '00000000-0000-0000-0000-0000000000a5';
update public.staff set active = true where user_id = '00000000-0000-0000-0000-0000000000a5';
select tests.logout();
select tests.ok((select signed_out_at from public.staff where user_id = '00000000-0000-0000-0000-0000000000a5') is not null, 'switching access off signs out');

delete from public.staff_sessions;
\echo '34_security: ok'
