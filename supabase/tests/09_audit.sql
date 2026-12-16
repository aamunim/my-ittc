-- The audit page's view: same readers as audit_log, and no logo in it.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.eq((select count(*) from public.audit_entries), 0::bigint, 'a cashier reads no audit entries');
select tests.logout();
select tests.login_anon();
select tests.throws($$select count(*) from public.audit_entries$$, 'permission denied%', 'anon reads nothing');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.ok((select count(*) from public.audit_entries) > 0, 'accounts read the entries');
select tests.ok((select count(*) from public.audit_entries) = (select count(*) from public.audit_log), 'every entry');
do $$
declare
  e record;
begin
  -- 06_institution set a logo.
  select * into e from public.audit_entries
  where table_name = 'app_settings' and logo_changed order by id limit 1;
  perform tests.ok(e.id is not null, 'the logo change is flagged');
  perform tests.ok(not (e.new_data ? 'institution_logo'), 'but the logo itself is left out');
  perform tests.ok(e.new_data ? 'institution_name_bn', 'other fields stay');
end $$;
select tests.logout();

\echo '09_audit: ok'
