-- Two corrections.
--
-- 1. A dues reminder that did not go keeps the words it was written with. Sent again later, it could
-- ask for money that was paid since, or be the second one that day. Now one that is out of date is not
-- sent: the student has something new in the ledger, is archived, was reminded meanwhile, or the
-- message is more than two days old. The office writes a new reminder instead.
-- 2. When somebody usually comes (attendance_day) is worked out from working days only: a visit on a
-- holiday or on a day of leave says nothing about it.

create or replace function public.sms_retry(p_batch_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  update public.sms_messages m set status = 'failed', claimed_at = null,
    provider_response = 'Not sent: out of date. Write a new reminder.'
  where m.batch_id = p_batch_id and m.kind = 'due_reminder'
    and (m.status in ('queued', 'failed') or (m.status = 'sending' and m.claimed_at < now() - interval '10 minutes'))
    and (
      m.created_at < now() - interval '2 days'
      or exists (select 1 from public.students s where s.id = m.student_id and s.status = 'archived')
      or exists (select 1 from public.ledger_entries l where l.student_id = m.student_id and l.created_at > m.created_at)
      or exists (select 1 from public.sms_messages o where o.student_id = m.student_id and o.kind = 'due_reminder' and o.id <> m.id
        and o.created_at > m.created_at and o.status in ('queued', 'sending', 'sent'))
    );
  update public.sms_messages set status = 'queued', provider_response = null, claimed_at = null
  where batch_id = p_batch_id and status = 'failed'
    and provider_response is distinct from 'Not sent: out of date. Write a new reminder.';
  -- The batch becomes the caller's, so they may send it.
  update public.sms_messages set created_by = auth.uid() where batch_id = p_batch_id and status in ('queued', 'sending');
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

create or replace function public.attendance_day(p_day date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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
            from public._attendance_rows(v_today - 30, v_today - 1, p.id) b where b.status in ('on_time', 'late')) end)
        order by r.came nulls last, p.full_name)
      from public._attendance_rows(v_day, v_day) r join public.attendance_people p on p.id = r.person_id), '[]'));
end
$$;
