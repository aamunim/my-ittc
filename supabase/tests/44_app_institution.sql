-- The institute's name and logo for the student app.

\set QUIET on
set client_min_messages = warning;

update public.app_settings set institution_logo = null, institution_name_en = null;
select tests.eq(public.app_config() -> 'institution' ->> 'profile_hash', md5(public.institution_profile()::text), 'the hash of the profile');
create temp table h as select public.app_config() -> 'institution' ->> 'profile_hash' as v;

update public.app_settings set institution_name_en = 'Test Institute';
select tests.eq(public.app_config() -> 'institution' ->> 'name_en', 'Test Institute', 'the English name');
select tests.ok(public.app_config() -> 'institution' ->> 'profile_hash' <> (select v from h), 'a new name, a new hash');
update h set v = public.app_config() -> 'institution' ->> 'profile_hash';

update public.app_settings set institution_logo = 'data:image/png;base64,iVBORw0KGgo=';
select tests.ok(public.app_config() -> 'institution' ->> 'profile_hash' <> (select v from h), 'a new logo, a new hash');
select tests.eq(public.institution_profile() ->> 'logo', 'data:image/png;base64,iVBORw0KGgo=', 'the logo itself');
update h set v = public.app_config() -> 'institution' ->> 'profile_hash';

update public.app_settings set institution_address = 'New address';
select tests.ok(public.app_config() -> 'institution' ->> 'profile_hash' <> (select v from h), 'a new address, a new hash');
select tests.eq(public.app_config() -> 'institution' ->> 'profile_hash', md5(public.institution_profile()::text), 'still the hash of the profile');

-- Still only for app-api (the service role), not read directly.
select tests.login_anon();
select tests.throws($$select public.app_config()$$, 'permission denied%', 'not readable directly');
reset role;

drop table h;
update public.app_settings set institution_name_en = null, institution_logo = null, institution_address = null;

\echo '44_app_institution: ok'
