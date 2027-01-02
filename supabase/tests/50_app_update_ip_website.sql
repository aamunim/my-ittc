-- The oldest app that still works, and the IP list on the website's staff pages.

\set QUIET on
set client_min_messages = warning;
update public.staff set signed_out_at = null;

select tests.login('00000000-0000-0000-0000-0000000000a2');
update public.app_settings set app_min_version = 7 where id;
select tests.throws($$select public.set_ip_lock_website(true)$$, 'permission denied', 'only a super admin');
select tests.logout();
select tests.eq((public.app_config() ->> 'min_version')::integer, 1, 'others change nothing');

select tests.login('00000000-0000-0000-0000-0000000000a1');
update public.app_settings set app_min_version = 1571 where id;
select tests.throws($$update public.app_settings set app_min_version = 157100 where id$$, 'new row for relation "app_settings" violates check constraint "app_min_version_sane"', 'a slip of the keyboard');
select tests.logout();
select tests.eq((public.app_config() ->> 'min_version')::integer, 1571, 'the app is told');
update public.app_settings set app_min_version = 1 where id;

-- The fee amounts covered in the app: on from the start, turned off and on by a super admin only, and told
-- with the fees and the statement.
select tests.eq((select app_hide_fees from public.app_settings), true, 'covered from the start');
select tests.login('00000000-0000-0000-0000-0000000000a2');
update public.app_settings set app_hide_fees = false where id;
select tests.logout();
select tests.eq((select app_hide_fees from public.app_settings), true, 'others do not turn it off');
select tests.login('00000000-0000-0000-0000-0000000000a1');
update public.app_settings set app_hide_fees = false where id;
select tests.logout();
select tests.eq((select app_hide_fees from public.app_settings), false, 'a super admin does');
update public.app_settings set app_hide_fees = true where id;

select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.add_allowed_ip('203.0.113.77/32', 'Website test');
select public.set_ip_lock_website(true);
select tests.eq(public.staff_session_check('192.0.2.9', 'Browser (website)') ->> 'state', 'ok', 'the list itself is off');
select public.set_ip_lock(true, '203.0.113.77');
select tests.eq(public.staff_session_check('192.0.2.9', 'Browser (website)') ->> 'state', 'ip_blocked', 'the website from elsewhere');
select tests.eq(public.staff_session_check(null, 'Browser (website)') ->> 'state', 'ip_blocked', 'nor from nowhere');
select tests.eq(public.staff_session_check('203.0.113.77', 'Browser (website)') ->> 'state', 'ok', 'a listed address');
select tests.eq(public.staff_session_check('192.0.2.9', 'Browser') ->> 'state', 'ok', 'the panel has its own gate');
reset role;
select public.approve_session(md5('00000000-0000-0000-0000-0000000000a1' || 'session')::uuid, '00000000-0000-0000-0000-0000000000a1', '203.0.113.77');
set role authenticated;
select public.set_ip_lock_website(false);
select tests.eq(public.staff_session_check('192.0.2.9', 'Browser (website)') ->> 'state', 'ok', 'the website left out');
select public.set_ip_lock(false, null);
select public.remove_allowed_ip((select id from public.ip_allowlist where label = 'Website test'), null);
select tests.logout();
select tests.eq((select count(*)::int from public.auth_events where kind = 'ip_blocked' and ip = '192.0.2.9'), 1, 'logged once');

\echo '50_app_update_ip_website: ok'
