-- MY ITTC: an audit line for account security work done from the staff page: a super admin
-- setting someone's password, sending them a reset link, or removing their 2FA. That work
-- happens in Supabase Auth (through the server's admin key), so no table trigger sees it; the
-- panel calls this right after. Only a super admin may write one, only about a staff member,
-- and only these events. The line is action 'SECURITY' on the staff row.

create function public.log_staff_security(p_user uuid, p_event text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  perform public.require_staff_role('super_admin');
  if p_event is null or p_event not in ('password_set', 'password_link', 'password_email', 'mfa_reset') then
    raise exception 'invalid_event';
  end if;
  select s.full_name into v_name from public.staff s where s.user_id = p_user;
  if not found then
    raise exception 'not_staff';
  end if;
  insert into public.audit_log (actor, action, table_name, row_id, new_data)
  values (auth.uid(), 'SECURITY', 'staff', p_user::text,
    jsonb_build_object('user_id', p_user, 'full_name', v_name, 'event', p_event));
end;
$$;

revoke execute on function public.log_staff_security(uuid, text) from public, anon;
grant execute on function public.log_staff_security(uuid, text) to authenticated;
