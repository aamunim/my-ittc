-- The institute's profile: set by a super admin only, read by anyone through institution_profile().

\set QUIET on
set client_min_messages = warning;

select tests.login_anon();
select tests.eq(public.institution_profile() ->> 'name_bn', 'ITTC', 'anon reads the default name');
select tests.throws($$update public.app_settings set institution_name_bn = 'X'$$, 'permission denied%', 'anon cannot change it');
select tests.logout();

-- Accounts may not change it: the update reaches no row.
select tests.login('00000000-0000-0000-0000-0000000000a2');
update public.app_settings set institution_name_bn = 'Not allowed';
select tests.logout();
select tests.eq((select institution_name_bn from public.app_settings), 'ITTC', 'accounts cannot change the name');

select tests.login('00000000-0000-0000-0000-0000000000a1'); -- super admin
update public.app_settings set
  institution_name_bn = 'আইটিটিসি', institution_name_en = 'ITTC Training Centre',
  institution_address = 'Road 0, Town', institution_phone = '01700000000',
  institution_logo = 'data:image/png;base64,iVBORw0KGgo=';
select tests.eq(public.institution_profile() ->> 'name_en', 'ITTC Training Centre', 'super admin sets the profile');
select tests.eq(public.institution_profile() ->> 'logo', 'data:image/png;base64,iVBORw0KGgo=', 'logo kept');
select tests.throws($$update public.app_settings set institution_logo = 'data:text/html;base64,PGI+'$$, '%check constraint%',
  'only images as a logo');
select tests.throws($$update public.app_settings set institution_logo = 'https://example.com/logo.png'$$, '%check constraint%',
  'no outside links as a logo');
select tests.throws($$update public.app_settings set institution_name_bn = '  '$$, '%check constraint%', 'a name is required');
select tests.logout();

\echo '06_institution: ok'
