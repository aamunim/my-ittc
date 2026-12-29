-- Staff attendance: what a question of the principal is answered from.
--
-- app-api gives these records to a language model with the question. No phone numbers, no reasons, and
-- sick leave is not told apart from other leave.

create function public.attendance_facts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamp := public._attendance_now();
  v_today date := v_now::date;
  v_month date := date_trunc('month', v_today)::date;
  v_before date := (date_trunc('month', v_today) - interval '1 month')::date;
begin
  perform public._attendance_viewer();
  perform public._attendance_voice_count();
  perform public._attendance_tasks_next();
  return (
    with rows as materialized (select r.* from public._attendance_rows(least(v_before, v_today - 13), v_today) r),
    sums as (
      select r.person_id, date_trunc('month', r.day)::date as month, jsonb_build_object(
        'days', count(*) filter (where r.status not in ('off', 'waiting')), 'on_time', count(*) filter (where r.status = 'on_time'), 'late', count(*) filter (where r.status = 'late'),
        'absent', count(*) filter (where r.status = 'absent'), 'leave', count(*) filter (where r.status = 'leave'), 'duty', count(*) filter (where r.status = 'duty'),
        'late_min', coalesce(sum(r.late_min), 0), 'inside_min', coalesce(sum(r.inside_min), 0), 'outs', coalesce(sum(r.outs), 0)) as j
      from rows r group by 1, 2)
    select jsonb_build_object(
      'now', to_char(v_now, 'YYYY-MM-DD"T"HH24:MI'), 'hours', public._attendance_hours_json(v_today), 'off_why', public._attendance_off(v_today),
      'month', v_month, 'before', v_before, 'ahead', public._attendance_ahead(14),
      'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post,
        'today', (select jsonb_build_object('status', r.status, 'came', to_char(r.came, 'HH24:MI'), 'went', to_char(r.went, 'HH24:MI'), 'late_min', r.late_min,
          'out_since', to_char(r.out_since, 'HH24:MI')) from rows r where r.person_id = p.id and r.day = v_today),
        'month', (select s.j from sums s where s.person_id = p.id and s.month = v_month),
        'before', (select s.j from sums s where s.person_id = p.id and s.month = v_before),
        'days', coalesce((select jsonb_object_agg(r.day, r.status) from rows r where r.person_id = p.id and r.day between v_today - 13 and v_today - 1), '{}'),
        'casual_left', (select (l ->> 'due')::integer - (l ->> 'taken')::integer from (select public._attendance_leave_json(p.id, extract(year from v_today)::integer) -> 'casual' as l) x),
        'tasks', coalesce((select jsonb_agg(jsonb_build_object('title', t.title, 'due', t.due, 'state', t.state, 'sent', t.first_sent_at::date) order by t.due desc, t.id desc)
          from (select * from public.attendance_tasks k where k.person_id = p.id and (k.state <> 'done' or k.due >= v_month) order by k.due desc, k.id desc limit 12) t), '[]')
        ) order by p.full_name, p.id) from public.attendance_people p where p.to_day is null), '[]')));
end
$$;

revoke execute on function public.attendance_facts() from public, anon, authenticated;
grant execute on function public.attendance_facts() to authenticated;
