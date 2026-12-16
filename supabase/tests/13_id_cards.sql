-- ID card design: one row, who may change it, and the audit view leaving out the signature.

\set QUIET on
set client_min_messages = warning;

select tests.eq((select count(*) from public.id_card_design), 1::bigint, 'one design row');

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier: reads, cannot change
select tests.eq((select count(*) from public.id_card_design), 1::bigint, 'staff read the design');
update public.id_card_design set config = '{"color":"#000000"}';
select tests.eq((select config from public.id_card_design), '{}'::jsonb, 'a cashier cannot change it');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
update public.id_card_design set config = '{"color":"#0f4c81"}', signature = 'data:image/png;base64,AAAA';
select tests.eq((select config ->> 'color' from public.id_card_design), '#0f4c81', 'accounts changes it');
select tests.throws($$update public.id_card_design set signature = 'javascript:alert(1)'$$, '%check%', 'only an image data URL');
select tests.throws($$update public.id_card_design set config = '[]'$$, '%check%', 'config is an object');
select tests.throws($$insert into public.id_card_design (id) values (false)$$, '%', 'no second row');
select tests.ok((select signature_changed from public.audit_entries where table_name = 'id_card_design' order by id desc limit 1),
  'the audit view says the signature changed');
select tests.eq((select new_data ? 'signature' from public.audit_entries where table_name = 'id_card_design' order by id desc limit 1),
  false, 'without the image itself');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000b9'); -- not staff
select tests.eq((select count(*) from public.id_card_design), 0::bigint, 'outsiders see nothing');
select tests.logout();

\echo '13_id_cards: ok'
