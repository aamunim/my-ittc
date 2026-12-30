-- Staff attendance: one's own profile, for the principal and for each of the staff.

create function public.attendance_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_id uuid;
begin
  if exists (select 1 from public.attendance_viewers where user_id = auth.uid()) then
    perform public._attendance_viewer();
    return (select jsonb_build_object('today', v_today, 'kind', 'principal', 'name', v.full_name, 'login', v.email,
        'hours', public._attendance_hours_json(v_today), 'last_login_at', v.last_login_at, 'password_set_at', v.password_set_at,
        'people', (select count(*) from public.attendance_people where to_day is null))
      from public.attendance_viewers v where v.user_id = auth.uid());
  end if;
  v_id := public._attendance_mine();
  return (select jsonb_build_object('today', v_today, 'kind', 'staff', 'id', p.id, 'name', p.full_name, 'post', p.post,
      'login', s.login, 'phone', p.phone, 'device_no', p.device_no, 'from_day', p.from_day,
      'hours', public._attendance_hours_json(v_today), 'last_login_at', s.last_login_at, 'password_set_at', s.password_set_at,
      'month', (select jsonb_build_object('on_time', count(*) filter (where r.status = 'on_time'), 'late', count(*) filter (where r.status = 'late'),
          'absent', count(*) filter (where r.status = 'absent'), 'leave', count(*) filter (where r.status = 'leave'), 'duty', count(*) filter (where r.status = 'duty'))
        from public._attendance_rows(date_trunc('month', v_today)::date, v_today, p.id) r))
    from public.attendance_people p join public.attendance_staff s on s.person_id = p.id where p.id = v_id);
end
$$;

revoke execute on function public.attendance_profile() from public, anon, authenticated;
grant execute on function public.attendance_profile() to authenticated;
