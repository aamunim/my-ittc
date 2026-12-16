-- Audit lines for password and 2FA work from the staff page.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a1'); -- super admin
select public.log_staff_security('00000000-0000-0000-0000-0000000000a2', 'password_set');
select public.log_staff_security('00000000-0000-0000-0000-0000000000a1', 'mfa_reset');
select tests.eq((
  select count(*) from public.audit_log
  where action = 'SECURITY' and table_name = 'staff' and row_id = '00000000-0000-0000-0000-0000000000a2'
    and actor = '00000000-0000-0000-0000-0000000000a1' and new_data ->> 'event' = 'password_set'
    and new_data ->> 'full_name' is not null
), 1::bigint, 'line written with the name');
select tests.throws($$select public.log_staff_security('00000000-0000-0000-0000-0000000000a2', 'other')$$, 'invalid_event', 'known events only');
select tests.throws($$select public.log_staff_security('00000000-0000-0000-0000-0000000000b9', 'password_set')$$, 'not_staff', 'staff only');
select tests.logout();

-- Accounts and cashiers cannot write one.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select tests.throws($$select public.log_staff_security('00000000-0000-0000-0000-0000000000a4', 'password_set')$$, 'permission denied', 'accounts refused');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.throws($$select public.log_staff_security('00000000-0000-0000-0000-0000000000a2', 'password_set')$$, 'permission denied', 'cashier refused');
select tests.logout();

\echo '20_staff_security: ok'
