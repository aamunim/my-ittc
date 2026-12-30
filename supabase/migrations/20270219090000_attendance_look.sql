-- Staff attendance, for the app's new look: a month as a line of days for each person, when somebody who
-- has not come usually comes, and one's own times of today.

create or replace function public.attendance_month(p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_from date := date_trunc('month', p_month)::date;
  v_to date := least((date_trunc('month', p_month) + interval '1 month - 1 day')::date, v_today);
begin
  perform public._attendance_viewer();
  if v_from is null or v_from > v_today or v_from < '2020-01-01' then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  return jsonb_build_object('month', v_from, 'to', v_to, 'today', v_today, 'people', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.name) from (
      select p.id, p.full_name as name, p.post,
        count(*) filter (where r.status <> 'off') as days,
        count(*) filter (where r.status = 'on_time') as on_time,
        count(*) filter (where r.status = 'late') as late,
        count(*) filter (where r.status = 'absent') as absent,
        count(*) filter (where r.status = 'leave') as leave,
        count(*) filter (where r.status = 'duty') as duty,
        coalesce(sum(r.late_min), 0) as late_min,
        coalesce(sum(r.inside_min) filter (where r.went is not null), 0) as inside_min,
        coalesce(sum(r.outside_min) filter (where r.went is not null), 0) as outside_min,
        coalesce(sum(r.outs), 0) as outs,
        count(r.early_min) as early,
        count(*) filter (where r.no_out) as no_out,
        -- A letter for each day from the first of the month on: "-" a holiday, or before they were on the list.
        repeat('-', min(r.day) - v_from) || string_agg(case r.status when 'on_time' then 'o' when 'late' then 'l' when 'absent' then 'a'
          when 'leave' then 'v' when 'duty' then 'd' when 'waiting' then 'w' else '-' end, '' order by r.day) as line
      from public._attendance_rows(v_from, v_to) r join public.attendance_people p on p.id = r.person_id
      group by p.id
    ) x), '[]'));
end
$$;

create or replace function public.attendance_day(p_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_day date := coalesce(p_day, v_today);
  v_last date;
begin
  perform public._attendance_viewer();
  if v_day > v_today or v_day < '2020-01-01' then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  if v_day = v_today then
    select max(u.at)::date into v_last from public.attendance_punches u
    join public.attendance_people p on p.device_no = u.device_no
    where u.at < v_today and u.at >= v_today - 14 and u.at::date >= p.from_day and (p.to_day is null or u.at::date <= p.to_day);
  end if;
  return jsonb_build_object(
    'day', v_day, 'today', v_today, 'now', to_char(public._attendance_now(), 'HH24:MI'), 'device', public._attendance_device_json(),
    'hours', public._attendance_hours_json(v_day),
    'off_why', coalesce((select title from public.attendance_holidays where day = v_day),
      case when extract(dow from v_day)::integer in (
        select jsonb_array_elements_text(public._attendance_hours_json(v_day) -> 'weekly_off')::integer) then 'Weekly holiday' end),
    'tell', public._attendance_tell_json(),
    'asks', public._attendance_asks_json(),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', p.full_name, 'title', t.title, 'backs', t.backs) order by t.sent_at), '[]')
      from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id where t.state = 'sent' and p.to_day is null),
    -- More time asked for.
    'times', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', p.full_name, 'title', t.title, 'due', t.due, 'more', public._attendance_more_json(t)) order by t.more_at), '[]')
      from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id where t.more = 'asked' and t.state in ('open', 'back') and p.to_day is null),
    'no_out', case when v_last is not null then jsonb_build_object('day', v_last, 'names', coalesce((
      select jsonb_agg(p.full_name order by p.full_name)
      from public._attendance_rows(v_last, v_last) r join public.attendance_people p on p.id = r.person_id where r.no_out), '[]')) end,
    'people', coalesce((
      select jsonb_agg(public._attendance_row_json(r) || jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post, 'phone', p.phone,
          -- Of those nobody has seen today: when they come as a rule, in minutes after midnight, by at least five days of the last thirty.
          'usual', case when v_day = v_today and r.status in ('waiting', 'absent') then (
            select case when count(b.came) >= 5 then round(avg(extract(epoch from b.came) / 60))::integer end
            from public._attendance_rows(v_today - 30, v_today - 1, p.id) b) end)
        order by r.came nulls last, p.full_name)
      from public._attendance_rows(v_day, v_day) r join public.attendance_people p on p.id = r.person_id), '[]'));
end
$$;

create or replace function public.attendance_my_day()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid := public._attendance_mine();
  v_now timestamp := public._attendance_now();
  v_today date := v_now::date;
begin
  perform public._attendance_tasks_next();
  return jsonb_build_object(
    'today', v_today, 'now', to_char(v_now, 'HH24:MI'),
    'person', (select jsonb_build_object('id', id, 'name', full_name, 'post', post) from public.attendance_people where id = v_person),
    'hours', public._attendance_hours_json(v_today),
    'off_why', public._attendance_off(v_today),
    -- With every time in and out.
    'day', (select public._attendance_row_json(r) || jsonb_build_object('times', coalesce((
        select jsonb_agg(public._attendance_time_json(t) order by t.at, t.added) from public._attendance_times(v_today, v_today, v_person) t), '[]')) from public._attendance_rows(v_today, v_today, v_person) r),
    'leave', public._attendance_leave_json(v_person, extract(year from v_today)::integer),
    -- What is still to be done, and what was approved lately, for the news.
    'tasks', coalesce((
      select jsonb_agg(public._attendance_task_json(t) order by t.due, t.id) from public.attendance_tasks t
      where t.person_id = v_person and (t.state <> 'done' or t.answered_at > v_now - interval '3 days')), '[]'),
    'answers', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'from', a.from_day, 'to', a.to_day, 'answer', a.answer, 'answer_why', a.answer_why) order by a.id desc)
      from public.attendance_leave_asks a
      where a.person_id = v_person and a.answer in ('allowed', 'refused') and a.answered_at > now() - interval '7 days'), '[]'));
end
$$;
