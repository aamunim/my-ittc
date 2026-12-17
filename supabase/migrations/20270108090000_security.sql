-- Sign-in and session safety.
--
-- * Every staff session is checked against its signed token: a session older than
--   max_session_hours, one started before the staff member was signed out everywhere, and one
--   locked for being idle get no staff role, so no data, in the panel or straight from the API.
-- * staff_sessions: one row per sign-in session the panel has seen, with when it was last used.
--   Idle longer than the role's limit, it locks; the session's owner unlocks it with a fresh
--   authenticator code.
-- * Risky changes (refund and receipt-cancel requests and approvals, staff roles and access,
--   settings) need an authenticator code from the last five minutes ("step-up").
-- * auth_events: sign-ins, failed passwords and codes, lock-outs, unlocks, visits blocked by
--   the IP list. Written by the panel's server only; read by super admins.
-- * ip_allowlist: where the panel may be opened from, switched on by a super admin. The panel's
--   own gate (proxy) asks ip_gate() on each visit; pages for students stay open to all.

alter table public.app_settings
  add column idle_lock_cashier_min integer not null default 15 check (idle_lock_cashier_min between 5 and 240),
  add column idle_lock_other_min integer not null default 30 check (idle_lock_other_min between 5 and 240),
  add column max_session_hours integer not null default 12 check (max_session_hours between 1 and 24),
  add column step_up_enabled boolean not null default true,
  add column ip_lock_enabled boolean not null default false,
  add column security_updated_at timestamptz,
  add column security_updated_by uuid;

-- Sessions that began before this time stop working (sign out everywhere; access switched off).
alter table public.staff add column signed_out_at timestamptz;

-- ---------------------------------------------------------------------------
-- What the signed token says about the session.
-- ---------------------------------------------------------------------------
create function public._jwt_session_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select case when (auth.jwt() ->> 'session_id') ~ '^[0-9a-fA-F-]{36}$' then (auth.jwt() ->> 'session_id')::uuid end
$$;

-- When the session signed in: the earliest of its sign-in methods. Null without any.
create function public._jwt_auth_time()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select to_timestamp(min((a ->> 'timestamp')::double precision))
  from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
  where (a ->> 'timestamp') ~ '^[0-9]+(\.[0-9]+)?$'
$$;

-- When the session last gave an authenticator code. Null if never.
create function public._jwt_mfa_time()
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select to_timestamp(max((a ->> 'timestamp')::double precision))
  from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
  where a ->> 'method' = 'totp' and (a ->> 'timestamp') ~ '^[0-9]+(\.[0-9]+)?$'
$$;

-- ---------------------------------------------------------------------------
-- Sessions
-- ---------------------------------------------------------------------------
create table public.staff_sessions (
  session_id uuid primary key,
  user_id uuid not null references public.staff (user_id) on delete cascade,
  started_at timestamptz not null,
  last_seen_at timestamptz not null default now(),
  locked_at timestamptz,
  ip text check (ip is null or length(ip) <= 64),
  user_agent text check (user_agent is null or length(user_agent) <= 300)
);

create index staff_sessions_user on public.staff_sessions (user_id, last_seen_at desc);

alter table public.staff_sessions enable row level security;
revoke all on public.staff_sessions from anon, authenticated;

-- How long a role may sit idle.
create function public._idle_minutes(p_role public.staff_role)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_role = 'cashier' then a.idle_lock_cashier_min else a.idle_lock_other_min end
  from public.app_settings a
$$;

-- The caller's staff role, or null: not staff, inactive, not on a 2FA session when 2FA is
-- required, the session older than the limit or begun before a sign-out-everywhere, or locked.
create or replace function public.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select s.role
  from public.staff s
  cross join public.app_settings a
  where s.user_id = auth.uid()
    and s.active
    and (not a.require_staff_mfa or coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
    and public._jwt_auth_time() > now() - make_interval(hours => a.max_session_hours)
    and (s.signed_out_at is null or public._jwt_auth_time() > s.signed_out_at)
    and not exists (
      select 1 from public.staff_sessions ss
      where ss.session_id = public._jwt_session_id()
        and (ss.locked_at is not null
          or ss.last_seen_at < now() - make_interval(mins => case when s.role = 'cashier' then a.idle_lock_cashier_min else a.idle_lock_other_min end))
    )
$$;

-- ---------------------------------------------------------------------------
-- The log of sign-ins and blocked visits.
-- ---------------------------------------------------------------------------
create table public.auth_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  email text check (email is null or length(email) <= 254),
  kind text not null check (kind in (
    'login_ok', 'login_failed', 'mfa_ok', 'mfa_failed', 'locked_out', 'ip_blocked',
    'idle_locked', 'unlocked', 'unlock_failed', 'session_expired', 'signed_out_all', 'step_up_ok', 'step_up_failed'
  )),
  ip text check (ip is null or length(ip) <= 64),
  user_agent text check (user_agent is null or length(user_agent) <= 300),
  detail text check (detail is null or length(detail) <= 200)
);

create index auth_events_at on public.auth_events (at desc);
create index auth_events_email on public.auth_events (lower(email), at desc) where email is not null;
create index auth_events_user on public.auth_events (user_id, at desc) where user_id is not null;
create index auth_events_ip on public.auth_events (ip, at desc) where ip is not null;

alter table public.auth_events enable row level security;
revoke all on public.auth_events from anon, authenticated;
grant select on public.auth_events to authenticated;
create policy auth_events_read on public.auth_events for select to authenticated
  using ((select public.has_staff_role('super_admin')));

-- The panel's server writes these with the service role (before sign-in there is no user).
create function public.record_auth_event(p_kind text, p_email text, p_user uuid, p_ip text, p_user_agent text, p_detail text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.auth_events (kind, email, user_id, ip, user_agent, detail)
  values (p_kind, nullif(lower(left(btrim(p_email), 254)), ''), p_user, left(p_ip, 64), left(p_user_agent, 300), left(p_detail, 200))
$$;

-- Five wrong passwords for an address from one place, or twenty from one place in all, in
-- fifteen minutes: no more password tries from there for fifteen minutes. (Counted per place,
-- so nobody can lock a staff member out from elsewhere.) Five wrong codes for a signed-in user:
-- the same for codes. Returns when it ends, or null.
create function public.auth_lockout(p_email text, p_user uuid, p_ip text)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select max(until) from (
    select max(e.at) + interval '15 minutes' as until
    from public.auth_events e
    where p_email is not null and lower(e.email) = lower(btrim(p_email)) and e.kind = 'login_failed'
      and e.ip is not distinct from p_ip and e.at > now() - interval '15 minutes'
    having count(*) >= 5
    union all
    select max(e.at) + interval '15 minutes'
    from public.auth_events e
    where p_email is not null and p_ip is not null and e.ip = p_ip and e.kind = 'login_failed'
      and e.at > now() - interval '15 minutes'
    having count(*) >= 20
    union all
    select max(e.at) + interval '15 minutes'
    from public.auth_events e
    where p_user is not null and e.user_id = p_user and e.kind in ('mfa_failed', 'unlock_failed', 'step_up_failed')
      and e.at > now() - interval '15 minutes'
    having count(*) >= 5
  ) x
$$;

-- ---------------------------------------------------------------------------
-- The panel's check on every page: is this session still good, and keep it fresh.
-- Returns {state: ok | locked | expired | signed_out | not_staff, role, idle_minutes, expires_at}.
-- ---------------------------------------------------------------------------
create function public.staff_session_check(p_ip text default null, p_user_agent text default null)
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
    'expires_at', v_auth + make_interval(hours => a.max_session_hours));
end
$$;

-- Lock this session now (the panel's timer ran out in the browser).
create function public.lock_my_session()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.staff_sessions set locked_at = coalesce(locked_at, now())
  where session_id = public._jwt_session_id() and user_id = auth.uid();
  if found then
    insert into public.auth_events (kind, user_id) values ('idle_locked', auth.uid());
  end if;
end
$$;

-- Unlock this session: only right after a fresh authenticator code on it.
create function public.unlock_my_session()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.staff_sessions;
begin
  select * into v_row from public.staff_sessions where session_id = public._jwt_session_id() and user_id = auth.uid() for update;
  if v_row.session_id is null then
    return false;
  end if;
  if coalesce(public._jwt_mfa_time(), '-infinity') < now() - interval '2 minutes'
    or (v_row.locked_at is not null and public._jwt_mfa_time() < date_trunc('second', v_row.locked_at)) then
    raise exception 'step_up_required' using errcode = '42501';
  end if;
  update public.staff_sessions set locked_at = null, last_seen_at = now() where session_id = v_row.session_id;
  insert into public.auth_events (kind, user_id) values ('unlocked', auth.uid());
  return true;
end
$$;

-- A super admin signs a staff member out of every device. Their own sessions too, if they
-- choose themselves.
create function public.sign_out_staff(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  update public.staff set signed_out_at = now() where user_id = p_user;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  delete from public.staff_sessions where user_id = p_user;
  insert into public.auth_events (kind, user_id, detail) values ('signed_out_all', p_user, 'by ' || auth.uid()::text);
end
$$;

-- Access switched off: every session ends at once.
create function public._staff_access_off()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.active and not new.active then
    new.signed_out_at := now();
  end if;
  return new;
end
$$;

create trigger staff_access_off
  before update of active on public.staff
  for each row execute function public._staff_access_off();

-- ---------------------------------------------------------------------------
-- Step-up: risky changes need a code from the last five minutes. Only a signed-in user's
-- request is checked (the service role and migrations have no user).
-- ---------------------------------------------------------------------------
create function public._require_fresh_mfa()
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return;
  end if;
  if not coalesce((select a.step_up_enabled from public.app_settings a), true) then
    return;
  end if;
  if coalesce(public._jwt_mfa_time(), '-infinity') < now() - interval '5 minutes' then
    raise exception 'step_up_required' using errcode = '42501';
  end if;
end
$$;

create function public._step_up_approvals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.kind in ('refund', 'cancel_receipt') then
      perform public._require_fresh_mfa();
    end if;
  elsif new.status = 'approved' and old.status is distinct from 'approved'
    and new.kind in ('refund', 'cancel_receipt', 'reverse_entry') then
    perform public._require_fresh_mfa();
  end if;
  return new;
end
$$;

create trigger approvals_step_up
  before insert or update of status on public.approvals
  for each row execute function public._step_up_approvals();

create function public._step_up_staff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform public._require_fresh_mfa();
    return old;
  end if;
  if tg_op = 'INSERT' or new.role is distinct from old.role or new.active is distinct from old.active then
    perform public._require_fresh_mfa();
  end if;
  return new;
end
$$;

create trigger staff_step_up
  before insert or delete or update of role, active on public.staff
  for each row execute function public._step_up_staff();

-- Any settings change; turning step-up off needs it too (the old value counts).
create function public._step_up_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and old.step_up_enabled
    and coalesce(public._jwt_mfa_time(), '-infinity') < now() - interval '5 minutes' then
    raise exception 'step_up_required' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger app_settings_step_up
  before update on public.app_settings
  for each row execute function public._step_up_settings();

-- ---------------------------------------------------------------------------
-- Security settings (super admin).
-- ---------------------------------------------------------------------------
create function public.save_security_settings(p_idle_cashier integer, p_idle_other integer, p_max_hours integer, p_step_up boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  if p_idle_cashier is null or p_idle_cashier not between 5 and 240
    or p_idle_other is null or p_idle_other not between 5 and 240 then
    raise exception 'invalid_idle' using errcode = '22023';
  end if;
  if p_max_hours is null or p_max_hours not between 1 and 24 then
    raise exception 'invalid_hours' using errcode = '22023';
  end if;
  update public.app_settings set
    idle_lock_cashier_min = p_idle_cashier,
    idle_lock_other_min = p_idle_other,
    max_session_hours = p_max_hours,
    step_up_enabled = coalesce(p_step_up, true),
    security_updated_at = now(),
    security_updated_by = auth.uid();
end
$$;

-- ---------------------------------------------------------------------------
-- Where the panel may be opened from.
-- ---------------------------------------------------------------------------
create table public.ip_allowlist (
  id uuid primary key default gen_random_uuid(),
  cidr cidr not null unique,
  label text not null check (btrim(label) <> '' and length(label) <= 60),
  created_by uuid not null,
  created_at timestamptz not null default now()
);

alter table public.ip_allowlist enable row level security;
revoke all on public.ip_allowlist from anon, authenticated;
grant select on public.ip_allowlist to authenticated;
create policy ip_allowlist_read on public.ip_allowlist for select to authenticated
  using ((select public.has_staff_role('super_admin')));

create trigger ip_allowlist_audit
  after insert or update or delete on public.ip_allowlist
  for each row execute function public.audit_trigger('id');

create function public._ip_or_null(p_ip text)
returns inet
language plpgsql
immutable
set search_path = ''
as $$
begin
  return btrim(p_ip)::inet;
exception when others then
  return null;
end
$$;

create function public._ip_listed(p_ip inet)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_ip is not null and exists (select 1 from public.ip_allowlist l where p_ip <<= l.cidr)
$$;

create function public.add_allowed_ip(p_cidr text, p_label text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cidr cidr;
  v_id uuid;
begin
  perform public.require_staff_role('super_admin');
  perform public._require_fresh_mfa();
  begin
    v_cidr := btrim(p_cidr)::cidr;
  exception when others then
    raise exception 'invalid_ip' using errcode = '22023';
  end;
  -- No wider than a /16 (IPv4) or /48 (IPv6): a list that lets in everyone is no list.
  if (family(v_cidr) = 4 and masklen(v_cidr) < 16) or (family(v_cidr) = 6 and masklen(v_cidr) < 48) then
    raise exception 'too_wide' using errcode = '22023';
  end if;
  if p_label is null or btrim(p_label) = '' or length(btrim(p_label)) > 60 then
    raise exception 'invalid_label' using errcode = '22023';
  end if;
  insert into public.ip_allowlist (cidr, label, created_by) values (v_cidr, btrim(p_label), auth.uid())
  on conflict (cidr) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'duplicate_ip' using errcode = '23505';
  end if;
  return v_id;
end
$$;

-- Removing an entry may not shut out the super admin doing it while the list is on.
create function public.remove_allowed_ip(p_id uuid, p_current_ip text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ip inet := public._ip_or_null(p_current_ip);
begin
  perform public.require_staff_role('super_admin');
  perform public._require_fresh_mfa();
  delete from public.ip_allowlist where id = p_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if (select ip_lock_enabled from public.app_settings) and not public._ip_listed(v_ip) then
    raise exception 'would_lock_out' using errcode = 'P0001';
  end if;
end
$$;

create function public.set_ip_lock(p_enabled boolean, p_current_ip text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  if p_enabled and not public._ip_listed(public._ip_or_null(p_current_ip)) then
    raise exception 'would_lock_out' using errcode = 'P0001';
  end if;
  update public.app_settings set ip_lock_enabled = coalesce(p_enabled, false),
    security_updated_at = now(), security_updated_by = auth.uid();
end
$$;

-- The panel's gate on each visit (its server asks, with the service role): 'open' (the list is
-- off), 'allowed' or 'blocked'. A refusal is logged at most once per address per ten minutes,
-- and at most 200 an hour in all.
create function public.ip_gate(p_ip text, p_path text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ip inet := public._ip_or_null(p_ip);
begin
  if not (select ip_lock_enabled from public.app_settings) then
    return 'open';
  end if;
  if public._ip_listed(v_ip) then
    return 'allowed';
  end if;
  if not exists (
      select 1 from public.auth_events e
      where e.kind = 'ip_blocked' and e.ip = left(coalesce(host(v_ip), p_ip), 64) and e.at > now() - interval '10 minutes')
    and (select count(*) from public.auth_events e where e.kind = 'ip_blocked' and e.at > now() - interval '1 hour') < 200 then
    insert into public.auth_events (kind, ip, detail) values ('ip_blocked', left(coalesce(host(v_ip), p_ip), 64), left(p_path, 200));
  end if;
  return 'blocked';
end
$$;

-- What the security page shows about each staff member: 2FA comes from Auth's admin API in
-- the panel; this gives their last sign-in, sessions now, and failures today.
create function public.security_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  return jsonb_build_object(
    'failed_today', (select count(*) from public.auth_events e
      where e.kind in ('login_failed', 'mfa_failed', 'unlock_failed', 'step_up_failed') and (e.at at time zone 'Asia/Dhaka')::date = public.today_dhaka()),
    'blocked_today', (select count(*) from public.auth_events e
      where e.kind = 'ip_blocked' and (e.at at time zone 'Asia/Dhaka')::date = public.today_dhaka()),
    'staff', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', s.user_id,
        'last_login', (select max(e.at) from public.auth_events e where e.user_id = s.user_id and e.kind = 'mfa_ok'),
        'sessions', (select count(*) from public.staff_sessions ss
          where ss.user_id = s.user_id and ss.locked_at is null
            and ss.last_seen_at > now() - interval '12 hours'
            and (s.signed_out_at is null or ss.started_at > s.signed_out_at)),
        'signed_out_at', s.signed_out_at))
      from public.staff s where s.active), '[]'::jsonb));
end
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on function public._jwt_session_id() from public, anon, authenticated;
revoke execute on function public._jwt_auth_time() from public, anon, authenticated;
revoke execute on function public._jwt_mfa_time() from public, anon, authenticated;
revoke execute on function public._idle_minutes(public.staff_role) from public, anon, authenticated;
revoke execute on function public.record_auth_event(text, text, uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.auth_lockout(text, uuid, text) from public, anon, authenticated;
revoke execute on function public.staff_session_check(text, text) from public, anon;
revoke execute on function public.lock_my_session() from public, anon;
revoke execute on function public.unlock_my_session() from public, anon;
revoke execute on function public.sign_out_staff(uuid) from public, anon;
revoke execute on function public._staff_access_off() from public, anon, authenticated;
revoke execute on function public._require_fresh_mfa() from public, anon, authenticated;
revoke execute on function public._step_up_approvals() from public, anon, authenticated;
revoke execute on function public._step_up_staff() from public, anon, authenticated;
revoke execute on function public._step_up_settings() from public, anon, authenticated;
revoke execute on function public.save_security_settings(integer, integer, integer, boolean) from public, anon;
revoke execute on function public._ip_or_null(text) from public, anon, authenticated;
revoke execute on function public._ip_listed(inet) from public, anon, authenticated;
revoke execute on function public.add_allowed_ip(text, text) from public, anon;
revoke execute on function public.remove_allowed_ip(uuid, text) from public, anon;
revoke execute on function public.set_ip_lock(boolean, text) from public, anon;
revoke execute on function public.ip_gate(text, text) from public, anon, authenticated;
revoke execute on function public.security_overview() from public, anon;

grant execute on function public.record_auth_event(text, text, uuid, text, text, text) to service_role;
grant execute on function public.auth_lockout(text, uuid, text) to service_role;
grant execute on function public.staff_session_check(text, text) to authenticated;
grant execute on function public.lock_my_session() to authenticated;
grant execute on function public.unlock_my_session() to authenticated;
grant execute on function public.sign_out_staff(uuid) to authenticated;
grant execute on function public.save_security_settings(integer, integer, integer, boolean) to authenticated;
grant execute on function public.add_allowed_ip(text, text) to authenticated;
grant execute on function public.remove_allowed_ip(uuid, text) to authenticated;
grant execute on function public.set_ip_lock(boolean, text) to authenticated;
grant execute on function public.ip_gate(text, text) to service_role;
grant execute on function public.security_overview() to authenticated;
