-- MY ITTC: the institute's name, address and logo, set by a super admin in the panel's
-- settings and shown on receipts, the public receipt check and later the student app.
--   * New columns on app_settings. The logo is a small data: URL (PNG, JPEG or SVG, up to
--     about 200 KB of image), so receipts print it without any file storage. The panel only
--     ever shows it with <img>, where an SVG cannot run scripts.
--   * institution_profile(): the public part, for everyone including anon (the receipt check
--     page has no session). app_settings itself stays readable by staff and students only.

alter table public.app_settings
  add column institution_name_bn text not null default 'ITTC'
    check (btrim(institution_name_bn) <> '' and length(institution_name_bn) <= 120),
  add column institution_name_en text
    check (institution_name_en is null or length(institution_name_en) <= 120),
  add column institution_address text
    check (institution_address is null or length(institution_address) <= 300),
  add column institution_phone text
    check (institution_phone is null or length(institution_phone) <= 80),
  add column institution_web text
    check (institution_web is null or length(institution_web) <= 120),
  add column receipt_footer text
    check (receipt_footer is null or length(receipt_footer) <= 200),
  add column institution_logo text
    check (institution_logo is null or (
      length(institution_logo) <= 280000
      and institution_logo ~ '^data:image/(png|jpeg|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$'
    ));

grant update (
  institution_name_bn, institution_name_en, institution_address, institution_phone,
  institution_web, receipt_footer, institution_logo
) on public.app_settings to authenticated;

create function public.institution_profile()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'name_bn', a.institution_name_bn,
    'name_en', a.institution_name_en,
    'address', a.institution_address,
    'phone', a.institution_phone,
    'web', a.institution_web,
    'receipt_footer', a.receipt_footer,
    'logo', a.institution_logo
  )
  from public.app_settings a
$$;

grant execute on function public.institution_profile() to anon, authenticated;
