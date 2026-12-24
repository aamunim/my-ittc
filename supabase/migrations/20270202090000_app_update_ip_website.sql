-- * The oldest version of the MY ITTC app that still works (app_min_version) can be set from the
--   panel. An older app asks its user to update and shows nothing else.
-- * The IP list can also cover the staff pages of the website (and so the staff's part of the
--   app, which goes through them). Off unless a super admin turns it on.

grant update (app_min_version) on public.app_settings to authenticated;

-- A slip of the keyboard here would shut every app out.
alter table public.app_settings
  add constraint app_min_version_sane check (app_min_version < 100000),
  add column ip_lock_website boolean not null default false;

create function public.set_ip_lock_website(p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  update public.app_settings set ip_lock_website = coalesce(p_enabled, false),
    security_updated_at = now(), security_updated_by = auth.uid()
  where id;
end
$$;

revoke execute on function public.set_ip_lock_website(boolean) from public, anon;
grant execute on function public.set_ip_lock_website(boolean) to authenticated;

create or replace function public.staff_session_check(p_ip text default null, p_user_agent text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.staff;
  a public.app_settings;
  v_sid uuid := public._jwt_session_id();
  v_auth timestamptz := public._jwt_auth_time();
  v_row public.staff_sessions;
  v_idle integer;
begin
  select * into s from public.staff where user_id = auth.uid();
  select * into a from public.app_settings;
  if s.user_id is null or not s.active
    or (a.require_staff_mfa and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2') then
    return jsonb_build_object('state', 'not_staff');
  end if;
  if v_sid is null or v_auth is null or v_auth <= now() - make_interval(hours => a.max_session_hours) then
    return jsonb_build_object('state', 'expired');
  end if;
  if s.signed_out_at is not null and v_auth <= s.signed_out_at then
    return jsonb_build_object('state', 'signed_out');
  end if;
  -- The website's own server names itself so (StaffAuth). A refusal is logged as ip_gate does.
  if a.ip_lock_enabled and a.ip_lock_website and p_user_agent like '%(website)'
    and not coalesce(public._ip_listed(public._ip_or_null(p_ip)), false) then
    if not exists (
        select 1 from public.auth_events e
        where e.kind = 'ip_blocked' and e.ip = left(p_ip, 64) and e.at > now() - interval '10 minutes') then
      insert into public.auth_events (kind, user_id, ip, user_agent, detail)
      values ('ip_blocked', s.user_id, left(p_ip, 64), left(p_user_agent, 300), 'website');
    end if;
    return jsonb_build_object('state', 'ip_blocked');
  end if;
  v_idle := public._idle_minutes(s.role);

  select * into v_row from public.staff_sessions where session_id = v_sid for update;
  if v_row.session_id is null then
    insert into public.staff_sessions (session_id, user_id, started_at, ip, user_agent)
    values (v_sid, s.user_id, v_auth, left(p_ip, 64), left(p_user_agent, 300))
    on conflict (session_id) do nothing;
  elsif v_row.user_id <> s.user_id then
    return jsonb_build_object('state', 'expired');
  elsif v_row.locked_at is not null then
    return jsonb_build_object('state', 'locked', 'role', s.role);
  elsif v_row.last_seen_at < now() - make_interval(mins => v_idle) then
    update public.staff_sessions set locked_at = now() where session_id = v_sid;
    insert into public.auth_events (kind, user_id, ip, user_agent) values ('idle_locked', s.user_id, left(p_ip, 64), left(p_user_agent, 300));
    return jsonb_build_object('state', 'locked', 'role', s.role);
  elsif v_row.last_seen_at < now() - interval '20 seconds' then
    update public.staff_sessions set last_seen_at = now(), ip = coalesce(left(p_ip, 64), ip), user_agent = coalesce(left(p_user_agent, 300), user_agent)
    where session_id = v_sid;
  end if;
  return jsonb_build_object(
    'state', 'ok', 'role', s.role, 'idle_minutes', v_idle,
    'expires_at', v_auth + make_interval(hours => a.max_session_hours),
    'ip_ok', not a.ip_lock_enabled or v_row.ip_approved_at is not null,
    'session_id', v_sid);
end
$$;
