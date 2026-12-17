-- MY ITTC student app: the institute's name and logo on the sign-in screen and on the receipts
-- the app saves as PDF.
--   * app_config() also gives profile_hash: md5 of the whole public profile (names, address,
--     phone, web, receipt footer, logo). The app keeps the profile and fetches it again only when
--     the hash changes.
--   * The logo itself and the rest of the profile (address, phone, web, receipt footer) come from
--     institution_profile(), already public for the receipt check page, through
--     GET /v1/institution in app-api.

create or replace function public.app_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'min_version', a.app_min_version,
    'institution', jsonb_build_object(
      'name_bn', a.institution_name_bn,
      'name_en', a.institution_name_en,
      'profile_hash', md5(public.institution_profile()::text)
    ),
    'modules', jsonb_build_object('fees', true, 'academic', false),
    'login', public._app_login_methods()
  )
  from public.app_settings a
$$;
