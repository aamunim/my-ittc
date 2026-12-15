-- SSLCommerz settings: a super admin saves them; nobody reads the password back.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
select tests.throws($$select public.save_gateway_settings(true, false, 'https://panel.example.com', 'store1', 'pass1')$$,
  'permission denied%', 'accounts cannot save them');
select tests.throws($$select public.gateway_settings_status()$$, 'permission denied%', 'accounts cannot see them');
select tests.throws($$select public.gateway_config()$$, 'permission denied%', 'staff never get the password');
select tests.logout();
select tests.login_anon();
select tests.throws($$select public.gateway_config()$$, 'permission denied%', 'anon never gets the password');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a1'); -- super admin
select tests.throws($$select public.save_gateway_settings(true, false, 'https://panel.example.com')$$, 'gateway_not_set',
  'cannot switch on without a store');
select tests.throws($$select public.save_gateway_settings(false, false, 'http://panel.example.com')$$, 'invalid_site_url',
  'the site must be https');
select tests.throws($$select public.save_gateway_settings(false, false, 'https://panel.example.com', 'bad id!')$$, 'invalid_store_id',
  'store ID format');
do $$
declare
  v jsonb := public.save_gateway_settings(true, false, 'https://panel.example.com', 'teststore001', 'secret-pass');
begin
  perform tests.eq(v ->> 'store_id_hint', '…001', 'only the last characters are shown');
  perform tests.eq((v ->> 'has_password')::boolean, true, 'password saved');
  perform tests.ok(v::text not like '%secret-pass%', 'the password is never shown');
  perform tests.ok(v::text not like '%teststore001%', 'nor the whole store ID');
  -- Blank keeps what is saved.
  v := public.save_gateway_settings(true, true, 'https://panel.example.com', '', null);
  perform tests.eq((v ->> 'live')::boolean, true, 'mode changed');
  perform tests.eq(v ->> 'store_id_hint', '…001', 'store ID kept');
end $$;
select tests.throws($$select * from vault.decrypted_secrets$$, 'permission denied%', 'no direct reading of the vault');
select tests.logout();

-- The edge functions get everything.
set role service_role;
select tests.eq(public.gateway_config() ->> 'store_password', 'secret-pass', 'service role gets the password');
select tests.eq((public.gateway_config() ->> 'live')::boolean, true, 'and the mode');
reset role;

-- Switched off: no config, no new attempts, and the page says so.
select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.add_charge(tests.id('onl'), (select id from public.fee_heads where code = 'EXAM'), 5000, null, 'পরীক্ষা', public.today_dhaka());
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a1');
select public.save_gateway_settings(false, false, 'https://panel.example.com');
select tests.logout();
set role service_role;
select tests.eq((public.gateway_config() ->> 'enabled')::boolean, false, 'off, but payments made can still be confirmed');
select tests.throws(format('select public.online_payment_start(%L, 100)', (select token from public.pay_links where student_id = tests.id('onl'))), 'not_enabled',
  'no payment starts while off');
select tests.eq((public.pay_link_info((select token from public.pay_links where student_id = tests.id('onl'))) ->> 'enabled')::boolean, false, 'the page knows');
reset role;

\echo '08_gateway: ok'
