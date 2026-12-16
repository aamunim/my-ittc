-- The institute's own email server (SMTP) is set in Supabase's dashboard, not here: the
-- database cannot see it. A super admin marks it done on the Settings page after following the
-- steps there, so the setup checklist can stop asking.

alter table public.app_settings
  add column smtp_confirmed_at timestamptz,
  add column smtp_confirmed_by uuid;

create function public.set_smtp_confirmed(p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  update public.app_settings set
    smtp_confirmed_at = case when p_done then now() end,
    smtp_confirmed_by = case when p_done then auth.uid() end;
end
$$;

revoke execute on function public.set_smtp_confirmed(boolean) from public, anon;
grant execute on function public.set_smtp_confirmed(boolean) to authenticated;
