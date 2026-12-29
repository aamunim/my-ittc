-- Staff attendance: the staff answer a task by voice and ask for more time.
--
--   * Who has a task may hear what the principal said of it, when the principal let them.
--   * They may answer in their own voice; it is written down like the principal's. One for a task.
--   * They may ask for a later day. The task keeps its day until the principal says yes.

alter table public.attendance_tasks
  add column reply_id uuid references public.attendance_voices (id) on delete set null,
  -- More time: asked, given or refused; for the last time it was asked.
  add column more text check (more in ('asked', 'given', 'refused')),
  add column more_due date,
  add column more_why text not null default '' check (length(more_why) <= 300),
  add column more_answer text not null default '' check (length(more_answer) <= 300),
  add column more_at timestamp,
  -- The first day it was due, once it was moved: a weekly one goes on from there.
  add column was_due date;
create index attendance_tasks_reply on public.attendance_tasks (reply_id) where reply_id is not null;
create index attendance_tasks_more on public.attendance_tasks (more_at) where more = 'asked';

create function public._attendance_more_json(t public.attendance_tasks)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select case when t.more is not null then jsonb_build_object('state', t.more, 'due', t.more_due, 'why', t.more_why, 'answer', t.more_answer, 'at', to_char(t.more_at, 'YYYY-MM-DD"T"HH24:MI')) end
$$;

-- As before, with the answer by voice and the time asked for.
create or replace function public._attendance_task_json(t public.attendance_tasks)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'due', t.due, 'at', to_char(t.due_at, 'HH24:MI'), 'photo', t.photo, 'weekly', t.weekly, 'state', t.state,
    'given_at', to_char(t.given_at, 'YYYY-MM-DD"T"HH24:MI'), 'sent_at', to_char(t.sent_at, 'YYYY-MM-DD"T"HH24:MI'),
    'backs', t.backs, 'answer', t.answer, 'has_comment', t.comment <> '' or t.reply_id is not null, 'more', public._attendance_more_json(t),
    -- Days after the due one: until it was first sent, or until today.
    'late', greatest(0, coalesce(t.first_sent_at, public._attendance_now())::date - t.due),
    'things', (select count(*) from public.attendance_task_things where task_id = t.id),
    'ticked', (select count(done_at) from public.attendance_task_things where task_id = t.id),
    'photos', (select count(*) from public.attendance_task_photos where task_id = t.id))
$$;

create or replace function public._attendance_task_whole(p_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public._attendance_task_json(t) || jsonb_build_object(
    'today', public._attendance_now()::date, 'person', p.id, 'name', p.full_name, 'comment', t.comment, 'said', t.said,
    'voice', (select jsonb_build_object('id', v.id, 'seconds', v.seconds) from public.attendance_voices v where v.id = t.voice_id),
    'reply', (select jsonb_build_object('id', v.id, 'seconds', v.seconds, 'text', public._attendance_voice_text(v)) from public.attendance_voices v where v.id = t.reply_id),
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'text', g.text, 'done', g.done_at is not null) order by g.place)
      from public.attendance_task_things g where g.task_id = t.id), '[]'),
    'pictures', coalesce((select jsonb_agg(f.id order by f.added_at, f.id) from public.attendance_task_photos f where f.task_id = t.id), '[]'))
  from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id where t.id = p_id
$$;

-- As before; one that was moved goes on from its first day.
create or replace function public._attendance_tasks_next()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamp := public._attendance_now();
  t public.attendance_tasks;
  v_id bigint;
begin
  for t in
    select x.* from (select distinct on (series) * from public.attendance_tasks order by series, coalesce(was_due, due) desc) x
    join public.attendance_people p on p.id = x.person_id
    where x.weekly and coalesce(x.was_due, x.due) < v_now::date and p.to_day is null
  loop
    insert into public.attendance_tasks (person_id, title, due, due_at, photo, weekly, series, given_at)
    values (t.person_id, t.title, coalesce(t.was_due, t.due) + 7 * ((v_now::date - coalesce(t.was_due, t.due) + 6) / 7), t.due_at, t.photo, true, t.series, v_now)
    on conflict (series, due) do nothing returning id into v_id;
    if v_id is not null then
      insert into public.attendance_task_things (task_id, place, text)
      select v_id, place, text from public.attendance_task_things where task_id = t.id;
    end if;
    v_id := null;
  end loop;
end
$$;

-- As before, and the answers of tasks not finished yet stay too.
create or replace function public.attendance_voices_old()
returns text[]
language sql
security definer
set search_path = ''
as $$
  delete from public.attendance_voice_use where day < public._attendance_now()::date - 30;
  with gone as (
    delete from public.attendance_voices where id in (
      select v.id from public.attendance_voices v where v.made_at < public._attendance_now() - interval '30 days'
        and not exists (select 1 from public.attendance_tasks t where (t.voice_id = v.id or t.reply_id = v.id) and t.state <> 'done') order by v.made_at limit 20)
    returning id)
  select coalesce(array_agg(id || '.m4a'), '{}') from gone
$$;

-- As before; what is sent needs no more time.
create or replace function public.attendance_my_send_task(p_id bigint, p_comment text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_tasks := public._attendance_my_open(p_id);
  v_now timestamp := public._attendance_now();
begin
  if exists (select 1 from public.attendance_task_things where task_id = p_id and done_at is null) then
    raise exception 'not_ticked' using errcode = 'P0001';
  end if;
  if v.photo and not exists (select 1 from public.attendance_task_photos where task_id = p_id) then
    raise exception 'photo_needed' using errcode = 'P0001';
  end if;
  update public.attendance_tasks set state = 'sent', comment = left(btrim(coalesce(p_comment, '')), 1000),
    sent_at = v_now, first_sent_at = coalesce(first_sent_at, v_now),
    more = nullif(more, 'asked') where id = p_id;
end
$$;

-- As before, and the answer's recording goes with it.
create or replace function public.attendance_remove_task(p_id bigint)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paths text[];
  v_reply uuid;
begin
  perform public.attendance_end_weekly(p_id);
  v_paths := array(select task_id || '/' || id || '.jpg' from public.attendance_task_photos where task_id = p_id);
  delete from public.attendance_tasks where id = p_id returning reply_id into v_reply;
  if v_reply is not null then
    delete from public.attendance_voices where id = v_reply;
    v_paths := v_paths || (v_reply || '.m4a');
  end if;
  return v_paths;
end
$$;

-- As before, with what helps to decide.
create or replace function public._attendance_asks_json()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'person', p.id, 'name', p.full_name, 'post', p.post, 'kind', a.kind,
    'from', a.from_day, 'to', a.to_day, 'why', a.why,
    'days', (select count(*) from generate_series(a.from_day::timestamp, a.to_day::timestamp, interval '1 day') g
      where public._attendance_off(g::date) is null),
    -- What is left of that leave this year, null when none is set; and who else is away on one of the days.
    'left', (select (l ->> 'due')::integer - (l ->> 'taken')::integer from (select public._attendance_leave_json(p.id, extract(year from a.from_day)::integer) -> a.kind as l) x),
    'others', coalesce((select jsonb_agg(o.full_name order by o.full_name) from public.attendance_people o where o.id <> p.id and o.to_day is null and exists (
      select 1 from (select distinct on (k.day) k.day, k.kind from public.attendance_marks k
        where k.person_id = o.id and k.day between a.from_day and a.to_day order by k.day, k.id desc) m where m.kind in ('leave', 'duty'))), '[]')) order by a.id), '[]')
  from public.attendance_leave_asks a join public.attendance_people p on p.id = a.person_id
  where a.answer is null and p.to_day is null
$$;

-- As before, with the time asked for, and the numbers to call.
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
      select jsonb_agg(public._attendance_row_json(r) || jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post, 'phone', p.phone)
        order by r.came nulls last, p.full_name)
      from public._attendance_rows(v_day, v_day) r join public.attendance_people p on p.id = r.person_id), '[]'));
end
$$;

-- Makes room for an answer by voice; gone: the file of the one before it.
create function public.attendance_my_new_voice(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_tasks := public._attendance_my_open(p_id);
  v_id uuid;
  v_names jsonb := public.attendance_dictate();
begin
  insert into public.attendance_voices (person_id, made_at) values (v.person_id, public._attendance_now()) returning id into v_id;
  update public.attendance_tasks set reply_id = v_id where id = p_id;
  delete from public.attendance_voices where id = v.reply_id;
  return v_names || jsonb_build_object('id', v_id, 'gone', case when v.reply_id is null then '[]' else jsonb_build_array(v.reply_id || '.m4a') end);
end
$$;

-- p_id: the task's. The file comes back, for app-api to delete it.
create function public.attendance_my_remove_voice(p_id bigint)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_tasks := public._attendance_my_open(p_id);
begin
  if v.reply_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  delete from public.attendance_voices where id = v.reply_id;
  return array[v.reply_id || '.m4a'];
end
$$;

-- As before, and the staff: their own answers, and what the principal let them hear of their tasks.
create or replace function public.attendance_voice_file(p_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_person uuid;
begin
  if exists (select 1 from public.attendance_viewers where user_id = auth.uid()) then
    perform public._attendance_viewer();
    if exists (select 1 from public.attendance_voices where id = p_id) then
      return p_id || '.m4a';
    end if;
  else
    v_person := public._attendance_mine();
    if exists (select 1 from public.attendance_tasks where person_id = v_person and (voice_id = p_id or reply_id = p_id)) then
      return p_id || '.m4a';
    end if;
  end if;
  raise exception 'not_found' using errcode = 'P0002';
end
$$;

create function public.attendance_my_more_time(p_id bigint, p_due date, p_why text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_tasks := public._attendance_my_open(p_id);
  v_now timestamp := public._attendance_now();
begin
  if v.more = 'asked' then
    raise exception 'time_asked' using errcode = 'P0001';
  end if;
  if p_due is null or p_due <= v.due or p_due < v_now::date or p_due > v_now::date + 366 then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  -- The next one of a weekly task is due seven days later.
  if v.weekly and p_due >= coalesce(v.was_due, v.due) + 7 then
    raise exception 'week_over' using errcode = 'P0001';
  end if;
  if btrim(coalesce(p_why, '')) = '' then
    raise exception 'reason_needed' using errcode = '22023';
  end if;
  update public.attendance_tasks set more = 'asked', more_due = p_due, more_why = left(btrim(p_why), 300), more_answer = '', more_at = v_now where id = p_id;
end
$$;

-- Yes moves the task to the day that was asked for. The person comes back, for their phone to be woken.
create function public.attendance_answer_time(p_id bigint, p_ok boolean, p_why text)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_tasks;
begin
  perform public._attendance_viewer();
  if p_ok is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  select * into v from public.attendance_tasks where id = p_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.more is distinct from 'asked' or v.state not in ('open', 'back') then
    raise exception 'already_answered' using errcode = 'P0001';
  end if;
  update public.attendance_tasks set more = case when p_ok then 'given' else 'refused' end, more_answer = left(btrim(coalesce(p_why, '')), 300),
    due = case when p_ok then v.more_due else v.due end, was_due = case when p_ok then coalesce(v.was_due, v.due) else v.was_due end where id = p_id;
  return array[v.person_id];
end
$$;

revoke execute on function public._attendance_more_json(public.attendance_tasks) from public, anon, authenticated;
revoke execute on function public.attendance_my_new_voice(bigint) from public, anon, authenticated;
revoke execute on function public.attendance_my_remove_voice(bigint) from public, anon, authenticated;
revoke execute on function public.attendance_my_more_time(bigint, date, text) from public, anon, authenticated;
revoke execute on function public.attendance_answer_time(bigint, boolean, text) from public, anon, authenticated;
grant execute on function public.attendance_my_new_voice(bigint) to authenticated;
grant execute on function public.attendance_my_remove_voice(bigint) to authenticated;
grant execute on function public.attendance_my_more_time(bigint, date, text) to authenticated;
grant execute on function public.attendance_answer_time(bigint, boolean, text) to authenticated;
