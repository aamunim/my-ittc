-- The student app's password sign-in, on the panel: each student's state, setting the office's
-- password, stopping and unlocking a sign-in, and a batch at a time.
--
-- The password itself never reaches the database. The panel's server makes (or updates) the
-- student's Supabase Auth user with the service key, and then links it here as the signed-in
-- staff member, so the role check and the audit log apply as for everything else. Every change
-- is in the audit log as action APP_LOGIN on the student.

-- Shown in the audit log: what happened to a student's app sign-in.
create function public._app_login_audit(p_student_id uuid, p_event text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_log (actor, action, table_name, row_id, new_data)
  select auth.uid(), 'APP_LOGIN', 'students', s.id::text,
    jsonb_build_object('student_code', s.student_code, 'full_name', s.full_name, 'event', p_event)
  from public.students s
  where s.id = p_student_id
$$;
revoke execute on function public._app_login_audit(uuid, text) from public, anon, authenticated;

-- One student's app sign-in, for the student's page. Any staff member may look.
create function public.staff_app_login(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  select jsonb_build_object(
      'enabled', l.enabled,
      'must_change', l.must_change,
      'locked_until', case when l.locked_until > now() then l.locked_until end,
      'password_set_at', l.password_set_at,
      'password_set_by', st.full_name,
      'changed_at', l.changed_at,
      'last_login_at', l.last_login_at)
    into v
  from public.app_student_logins l
  left join public.staff st on st.user_id = l.password_set_by
  where l.student_id = p_student_id;
  return v;
end
$$;

-- For the panel's server, before it sets a password: the Auth user already linked (to update),
-- or null (to make one; also when the linked one was deleted in Auth). Only those who may set
-- passwords.
create function public.staff_app_login_target(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_student public.students;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  select * into v_student from public.students where id = p_student_id;
  if not found then
    raise exception 'student_not_found' using errcode = 'P0002';
  end if;
  if v_student.status = 'archived' then
    raise exception 'student_archived' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'student_code', v_student.student_code,
    'user_id', (select l.user_id from public.app_student_logins l
                join auth.users u on u.id = l.user_id
                where l.student_id = p_student_id and u.deleted_at is null));
end
$$;

-- Link the student's Auth user, before the panel's server gives an existing one the office's
-- password (so the student has to choose their own even if setting it fails half way) or after
-- it made a new one. Clears the lock, asks for a new password on first sign-in, and ends the
-- account's sessions, so a lost phone's session does not come back after the reset. The Auth
-- user must be a student one (its address ends @students.invalid) and nobody's staff account,
-- so no other account can be tied to a student. A student keeps their Auth user, unless it was
-- deleted in Auth. Two staff members doing it at once: the second gets login_exists.
create function public.staff_app_login_saved(p_student_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current uuid;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if not exists (select 1 from public.students where id = p_student_id and status <> 'archived') then
    raise exception 'student_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id and u.email like '%@students.invalid' and u.deleted_at is null)
     or exists (select 1 from public.staff where user_id = p_user_id) then
    raise exception 'not_a_student_account' using errcode = '22023';
  end if;
  if exists (select 1 from public.app_student_logins where user_id = p_user_id and student_id <> p_student_id) then
    raise exception 'not_a_student_account' using errcode = '22023';
  end if;
  select l.user_id into v_current from public.app_student_logins l where l.student_id = p_student_id for update;
  if v_current is not null and v_current <> p_user_id
     and exists (select 1 from auth.users u where u.id = v_current and u.deleted_at is null) then
    raise exception 'login_exists' using errcode = '23505';
  end if;
  insert into public.app_student_logins as l (student_id, user_id, password_set_by)
  values (p_student_id, p_user_id, auth.uid())
  on conflict (student_id) do update
    set user_id = excluded.user_id, enabled = true, must_change = true, failed_count = 0, locked_until = null,
        password_set_at = now(), password_set_by = auth.uid(), changed_at = null
    where l.user_id = excluded.user_id or l.user_id = v_current;
  if not found then
    -- Someone else linked another account in the meantime.
    raise exception 'login_exists' using errcode = '23505';
  end if;
  begin
    delete from auth.sessions where user_id = p_user_id;
  exception when insufficient_privilege or undefined_table then
    raise warning 'app login: could not end the sessions of %', p_user_id;
  end;
  perform public._app_login_audit(p_student_id, 'password_set');
end
$$;

-- Stop (or allow again) one student's password sign-in. Their sessions see nothing at once.
create function public.staff_app_login_enable(p_student_id uuid, p_enabled boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts');
  update public.app_student_logins set enabled = p_enabled
  where student_id = p_student_id and enabled is distinct from p_enabled;
  if found then
    perform public._app_login_audit(p_student_id, case when p_enabled then 'enabled' else 'disabled' end);
  end if;
end
$$;

-- Open a roll number locked by wrong passwords, before the 15 minutes are up.
create function public.staff_app_login_unlock(p_student_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts');
  update public.app_student_logins set locked_until = null, failed_count = 0
  where student_id = p_student_id and (locked_until > now() or failed_count > 0);
  if found then
    perform public._app_login_audit(p_student_id, 'unlocked');
  end if;
end
$$;

-- A batch's students (not archived) and their app sign-in, for the batch page.
create function public.staff_batch_app_logins(p_batch_id uuid)
returns table (
  student_id uuid,
  student_code text,
  full_name text,
  has_login boolean,
  enabled boolean,
  must_change boolean,
  locked_until timestamptz,
  last_login_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  return query
  select s.id, s.student_code, s.full_name, l.student_id is not null, coalesce(l.enabled, false),
    coalesce(l.must_change, false), case when l.locked_until > now() then l.locked_until end, l.last_login_at
  from public.students s
  left join public.app_student_logins l on l.student_id = s.id
  where s.batch_id = p_batch_id and s.status <> 'archived'
  order by s.student_code;
end
$$;

-- How many students have a password, for the settings page.
create function public.app_login_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  return (
    select jsonb_build_object(
      'with_password', count(*) filter (where l.enabled),
      'changed', count(*) filter (where l.enabled and not l.must_change))
    from public.app_student_logins l
    join public.students s on s.id = l.student_id and s.status <> 'archived');
end
$$;

revoke execute on function public.staff_app_login(uuid) from public, anon;
revoke execute on function public.staff_app_login_target(uuid) from public, anon;
revoke execute on function public.staff_app_login_saved(uuid, uuid) from public, anon;
revoke execute on function public.staff_app_login_enable(uuid, boolean) from public, anon;
revoke execute on function public.staff_app_login_unlock(uuid) from public, anon;
revoke execute on function public.staff_batch_app_logins(uuid) from public, anon;
revoke execute on function public.app_login_overview() from public, anon;
grant execute on function public.staff_app_login(uuid) to authenticated;
grant execute on function public.staff_app_login_target(uuid) to authenticated;
grant execute on function public.staff_app_login_saved(uuid, uuid) to authenticated;
grant execute on function public.staff_app_login_enable(uuid, boolean) to authenticated;
grant execute on function public.staff_app_login_unlock(uuid) to authenticated;
grant execute on function public.staff_batch_app_logins(uuid) to authenticated;
grant execute on function public.app_login_overview() to authenticated;
