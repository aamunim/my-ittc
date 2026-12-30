-- The website's LMS reads its trainees with one function.
--
-- With the IP list on, current_staff_role() needs a session the panel's server approved. A session
-- of the website never is, so it saw no trainees at all and the LMS could not be kept up to date.
-- lms_trainees() gives such a session just what the LMS holds: rolls, names, batches and overdue
-- instalments. No phone, address, payment or receipt, and nothing can be changed with it.
-- Everything else about the session counts as before, and with "Also the website" on
-- (ip_lock_website) the visitor's address, kept by staff_session_check(), must be on the list too.

create function public.lms_trainees()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- As current_staff_role(), but for the panel's approval of the session. Null: not for them.
  if not exists (
    select 1
    from public.staff s
    cross join public.app_settings a
    join public.staff_sessions ss on ss.session_id = public._jwt_session_id() and ss.user_id = s.user_id
    where s.user_id = auth.uid()
      and s.active
      and (not a.require_staff_mfa or coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
      and public._jwt_auth_time() > now() - make_interval(hours => a.max_session_hours)
      and (s.signed_out_at is null or public._jwt_auth_time() > s.signed_out_at)
      and ss.locked_at is null
      and ss.last_seen_at >= now() - make_interval(mins => public._idle_minutes(s.role))
      and (not a.ip_lock_enabled or not a.ip_lock_website or ss.ip_approved_at is not null
        or coalesce(public._ip_listed(public._ip_or_null(ss.ip)), false))
  ) then
    return null;
  end if;

  return jsonb_build_object(
    'students', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', st.id, 'student_code', st.student_code, 'full_name', st.full_name, 'status', st.status,
        'course', c.name, 'batch', b.name,
        'balance', coalesce(l.balance, 0), 'late', coalesce(l.late, '[]'::jsonb)) order by st.id), '[]'::jsonb)
      from public.students st
      left join public.courses c on c.id = st.course_id
      left join public.batches b on b.id = st.batch_id
      left join (
        select i.student_id, min(sb.balance) as balance,
          jsonb_agg(jsonb_build_object('due_on', i.due_on, 'balance', i.balance, 'status', i.status) order by i.due_on) as late
        from public.installment_balances i
        join public.student_balances sb on sb.student_id = i.student_id
        where i.status = 'overdue' and i.balance > 0
        group by i.student_id
      ) l on l.student_id = st.id),
    'batches', (
      select coalesce(jsonb_agg(jsonb_build_object('course', c.name, 'name', b.name) order by b.id), '[]'::jsonb)
      from public.batches b
      left join public.courses c on c.id = b.course_id));
end
$$;

revoke execute on function public.lms_trainees() from public, anon;
grant execute on function public.lms_trainees() to authenticated;
