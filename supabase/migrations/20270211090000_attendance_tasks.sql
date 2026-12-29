-- Staff attendance: tasks the principal gives.
--
--   * The principal gives one or several people a task: a title, the things to do, the day it is due.
--     Each person gets one of their own.
--   * They tick the things, add photos and a comment, and send it. The principal approves it or sends
--     it back.
--   * A weekly task comes again by itself: the next is made the day after the last was due, when
--     somebody looks (_attendance_tasks_next).
--   * On time is by the day it was first sent, so that waiting for the principal makes nobody late.

create table public.attendance_tasks (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.attendance_people (id) on delete cascade,
  title text not null check (btrim(title) <> '' and length(title) <= 150),
  due date not null,
  photo boolean not null default false,
  -- Comes again seven days later. series: the first one's, for all that came of it.
  weekly boolean not null default false,
  series uuid not null default gen_random_uuid(),
  given_at timestamp not null,
  -- back: sent back by the principal, to be done again.
  state text not null default 'open' check (state in ('open', 'sent', 'back', 'done')),
  comment text not null default '' check (length(comment) <= 1000),
  first_sent_at timestamp,
  sent_at timestamp,
  answer text not null default '' check (length(answer) <= 300),
  answered_at timestamp,
  backs integer not null default 0,
  unique (series, due),
  check (state = 'open' or sent_at is not null)
);
create index attendance_tasks_person on public.attendance_tasks (person_id, due);
create index attendance_tasks_open on public.attendance_tasks (due) where state <> 'done';

create table public.attendance_task_things (
  id bigint generated always as identity primary key,
  task_id bigint not null references public.attendance_tasks (id) on delete cascade,
  place integer not null,
  text text not null check (btrim(text) <> '' and length(text) <= 200),
  done_at timestamp
);
create index attendance_task_things_task on public.attendance_task_things (task_id, place);

-- The file is <task>/<id>.jpg in the bucket.
create table public.attendance_task_photos (
  id uuid primary key default gen_random_uuid(),
  task_id bigint not null references public.attendance_tasks (id) on delete cascade,
  added_at timestamp not null
);
create index attendance_task_photos_task on public.attendance_task_photos (task_id);

alter table public.attendance_tasks enable row level security;
revoke all on public.attendance_tasks from anon, authenticated;
alter table public.attendance_task_things enable row level security;
revoke all on public.attendance_task_things from anon, authenticated;
alter table public.attendance_task_photos enable row level security;
revoke all on public.attendance_task_photos from anon, authenticated;

-- No policies: only app-api reads and writes it, after asking the functions below.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-photos', 'task-photos', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

-- --- Reading --------------------------------------------------------------------------------

-- One line of a list.
create function public._attendance_task_json(t public.attendance_tasks)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'due', t.due, 'photo', t.photo, 'weekly', t.weekly, 'state', t.state,
    'given_at', to_char(t.given_at, 'YYYY-MM-DD"T"HH24:MI'), 'sent_at', to_char(t.sent_at, 'YYYY-MM-DD"T"HH24:MI'),
    'backs', t.backs, 'answer', t.answer, 'has_comment', t.comment <> '',
    -- Days after the due one: until it was first sent, or until today.
    'late', greatest(0, coalesce(t.first_sent_at, public._attendance_now())::date - t.due),
    'things', (select count(*) from public.attendance_task_things where task_id = t.id),
    'ticked', (select count(done_at) from public.attendance_task_things where task_id = t.id),
    'photos', (select count(*) from public.attendance_task_photos where task_id = t.id))
$$;

-- All of it, with who it is for.
create function public._attendance_task_whole(p_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public._attendance_task_json(t) || jsonb_build_object(
    'today', public._attendance_now()::date, 'person', p.id, 'name', p.full_name, 'comment', t.comment,
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'text', g.text, 'done', g.done_at is not null) order by g.place)
      from public.attendance_task_things g where g.task_id = t.id), '[]'),
    'pictures', coalesce((select jsonb_agg(f.id order by f.added_at, f.id) from public.attendance_task_photos f where f.task_id = t.id), '[]'))
  from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id where t.id = p_id
$$;

-- The next of each weekly task whose last one was due before today. Weeks nobody looked are left out.
create function public._attendance_tasks_next()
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
    select x.* from (select distinct on (series) * from public.attendance_tasks order by series, due desc) x
    join public.attendance_people p on p.id = x.person_id
    where x.weekly and x.due < v_now::date and p.to_day is null
  loop
    insert into public.attendance_tasks (person_id, title, due, photo, weekly, series, given_at)
    values (t.person_id, t.title, t.due + 7 * ((v_now::date - t.due + 6) / 7), t.photo, true, t.series, v_now)
    on conflict (series, due) do nothing returning id into v_id;
    if v_id is not null then
      insert into public.attendance_task_things (task_id, place, text)
      select v_id, place, text from public.attendance_task_things where task_id = t.id;
    end if;
    v_id := null;
  end loop;
end
$$;

-- --- The principal --------------------------------------------------------------------------

-- What is not finished, and what was in the last 30 days; people: whom one can be given to.
create function public.attendance_tasks()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
begin
  perform public._attendance_viewer();
  perform public._attendance_tasks_next();
  return jsonb_build_object('today', v_today,
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post,
        'signs_in', exists (select 1 from public.attendance_staff s where s.person_id = p.id)) order by p.full_name)
      from public.attendance_people p where p.to_day is null), '[]'),
    'tasks', coalesce((select jsonb_agg(public._attendance_task_json(t) || jsonb_build_object('person', p.id, 'name', p.full_name) order by t.due, p.full_name, t.id)
      from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id
      where (t.state <> 'done' and p.to_day is null) or (t.state = 'done' and t.answered_at > v_today - 30)), '[]'));
end
$$;

create function public.attendance_task(p_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb;
begin
  perform public._attendance_viewer();
  v := public._attendance_task_whole(p_id);
  if v is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v;
end
$$;

-- Those who got it come back, for app-api to wake their phones.
create function public.attendance_give_task(p_people uuid[], p_title text, p_things text[], p_due date, p_photo boolean, p_weekly boolean)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamp := public._attendance_now();
  v_people uuid[];
  v_things text[];
  v_person uuid;
  v_id bigint;
begin
  perform public._attendance_viewer();
  v_people := array(select distinct u from unnest(p_people) u);
  v_things := array(select btrim(x.t) from unnest(p_things) with ordinality x(t, n) where btrim(coalesce(x.t, '')) <> '' order by x.n);
  if btrim(coalesce(p_title, '')) = '' or length(btrim(p_title)) > 150 then
    raise exception 'title_needed' using errcode = '22023';
  end if;
  if p_due is null or p_due < v_now::date or p_due > v_now::date + 366 then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  if cardinality(v_people) not between 1 and 200 or cardinality(v_things) > 20 or exists (select 1 from unnest(v_things) t where length(t) > 200) then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if (select count(*) from public.attendance_people where id = any (v_people) and to_day is null) <> cardinality(v_people) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  foreach v_person in array v_people loop
    insert into public.attendance_tasks (person_id, title, due, photo, weekly, given_at)
    values (v_person, btrim(p_title), p_due, coalesce(p_photo, false), coalesce(p_weekly, false), v_now) returning id into v_id;
    insert into public.attendance_task_things (task_id, place, text)
    select v_id, x.n, x.t from unnest(v_things) with ordinality x(t, n);
  end loop;
  return v_people;
end
$$;

-- Approved, or sent back to be done again; the ticks stay as they are.
create function public.attendance_answer_task(p_id bigint, p_ok boolean, p_why text)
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
  if v.state <> 'sent' then
    raise exception 'already_answered' using errcode = 'P0001';
  end if;
  update public.attendance_tasks set state = case when p_ok then 'done' else 'back' end, backs = backs + case when p_ok then 0 else 1 end,
    answer = left(btrim(coalesce(p_why, '')), 300), answered_at = public._attendance_now() where id = p_id;
  return array[v.person_id];
end
$$;

create function public.attendance_end_weekly(p_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  update public.attendance_tasks set weekly = false where series = (select series from public.attendance_tasks where id = p_id);
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end
$$;

-- Its photos come back, for app-api to delete the files. A weekly one does not come again.
create function public.attendance_remove_task(p_id bigint)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paths text[];
begin
  perform public.attendance_end_weekly(p_id);
  v_paths := array(select task_id || '/' || id || '.jpg' from public.attendance_task_photos where task_id = p_id);
  delete from public.attendance_tasks where id = p_id;
  return v_paths;
end
$$;

-- Of the tasks due in a month, for each person: finished on time, finished late, and not yet.
create function public.attendance_task_month(p_month date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
  v_from date := date_trunc('month', p_month)::date;
begin
  perform public._attendance_viewer();
  if v_from is null or v_from < '2020-01-01' or v_from > v_today + 366 then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  perform public._attendance_tasks_next();
  return jsonb_build_object('month', v_from, 'today', v_today, 'people', coalesce((
    select jsonb_agg(to_jsonb(x) order by x.name) from (
      select p.id, p.full_name as name, p.post, count(*) as given,
        count(*) filter (where t.state = 'done' and t.first_sent_at::date <= t.due) as on_time,
        count(*) filter (where t.state = 'done' and t.first_sent_at::date > t.due) as late,
        count(*) filter (where t.state <> 'done') as not_yet
      from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id
      where t.due >= v_from and t.due < v_from + interval '1 month' group by p.id
    ) x), '[]'));
end
$$;

-- --- The staff's own ------------------------------------------------------------------------

create function public.attendance_my_tasks()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid := public._attendance_mine();
  v_today date := public._attendance_now()::date;
begin
  perform public._attendance_tasks_next();
  return jsonb_build_object('today', v_today, 'tasks', coalesce((
    select jsonb_agg(public._attendance_task_json(t) order by t.due, t.id) from public.attendance_tasks t
    where t.person_id = v_person and (t.state <> 'done' or t.answered_at > v_today - 30)), '[]'));
end
$$;

create function public.attendance_my_task(p_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_person uuid := public._attendance_mine();
begin
  if not exists (select 1 from public.attendance_tasks where id = p_id and person_id = v_person) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return public._attendance_task_whole(p_id);
end
$$;

-- One's own task that may still be worked on, held until the end of the transaction.
create function public._attendance_my_open(p_id bigint)
returns public.attendance_tasks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_person uuid := public._attendance_mine();
  v public.attendance_tasks;
begin
  select * into v from public.attendance_tasks where id = p_id and person_id = v_person for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.state not in ('open', 'back') then
    raise exception 'task_sent' using errcode = 'P0001';
  end if;
  return v;
end
$$;

-- p_id: the thing's.
create function public.attendance_my_tick(p_id bigint, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_my_open((select task_id from public.attendance_task_things where id = p_id));
  if p_on is null then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  update public.attendance_task_things set done_at = case when p_on then coalesce(done_at, public._attendance_now()) end where id = p_id;
end
$$;

create function public.attendance_my_send_task(p_id bigint, p_comment text)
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
    sent_at = v_now, first_sent_at = coalesce(first_sent_at, v_now) where id = p_id;
end
$$;

-- Makes room for a photo; app-api then puts the file at the path that comes back.
create function public.attendance_my_photo(p_id bigint)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_photo uuid;
begin
  perform public._attendance_my_open(p_id);
  if (select count(*) from public.attendance_task_photos where task_id = p_id) >= 5 then
    raise exception 'photos_full' using errcode = 'P0001';
  end if;
  insert into public.attendance_task_photos (task_id, added_at) values (p_id, public._attendance_now()) returning id into v_photo;
  return p_id || '/' || v_photo || '.jpg';
end
$$;

-- The path comes back, for app-api to delete the file.
create function public.attendance_my_remove_photo(p_photo uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task bigint := (select task_id from public.attendance_task_photos where id = p_photo);
begin
  perform public._attendance_my_open(v_task);
  delete from public.attendance_task_photos where id = p_photo;
  return array[v_task || '/' || p_photo || '.jpg'];
end
$$;

-- Where a photo is, for the principal or the one whose task it is of.
create function public.attendance_photo(p_photo uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_path text;
begin
  select f.task_id || '/' || f.id || '.jpg' into v_path
  from public.attendance_task_photos f join public.attendance_tasks t on t.id = f.task_id
  where f.id = p_photo and (exists (select 1 from public.attendance_viewers where user_id = auth.uid() and not must_change)
    or exists (select 1 from public.attendance_staff s join public.attendance_people p on p.id = s.person_id and p.to_day is null
      where s.person_id = t.person_id and s.user_id = auth.uid() and not s.must_change));
  if v_path is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_path;
end
$$;

-- As before, with what waits for the principal to check.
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
    'no_out', case when v_last is not null then jsonb_build_object('day', v_last, 'names', coalesce((
      select jsonb_agg(p.full_name order by p.full_name)
      from public._attendance_rows(v_last, v_last) r join public.attendance_people p on p.id = r.person_id where r.no_out), '[]')) end,
    'people', coalesce((
      select jsonb_agg(public._attendance_row_json(r) || jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post)
        order by r.came nulls last, p.full_name)
      from public._attendance_rows(v_day, v_day) r join public.attendance_people p on p.id = r.person_id), '[]'));
end
$$;

-- As before, with one's tasks.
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
    'day', (select public._attendance_row_json(r) from public._attendance_rows(v_today, v_today, v_person) r),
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

-- --- Who may call what ----------------------------------------------------------------------

revoke execute on function public._attendance_task_json(public.attendance_tasks) from public, anon, authenticated;
revoke execute on function public._attendance_task_whole(bigint) from public, anon, authenticated;
revoke execute on function public._attendance_tasks_next() from public, anon, authenticated;
revoke execute on function public._attendance_my_open(bigint) from public, anon, authenticated;
revoke execute on function public.attendance_tasks() from public, anon, authenticated;
revoke execute on function public.attendance_task(bigint) from public, anon, authenticated;
revoke execute on function public.attendance_give_task(uuid[], text, text[], date, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.attendance_answer_task(bigint, boolean, text) from public, anon, authenticated;
revoke execute on function public.attendance_end_weekly(bigint) from public, anon, authenticated;
revoke execute on function public.attendance_remove_task(bigint) from public, anon, authenticated;
revoke execute on function public.attendance_task_month(date) from public, anon, authenticated;
revoke execute on function public.attendance_my_tasks() from public, anon, authenticated;
revoke execute on function public.attendance_my_task(bigint) from public, anon, authenticated;
revoke execute on function public.attendance_my_tick(bigint, boolean) from public, anon, authenticated;
revoke execute on function public.attendance_my_send_task(bigint, text) from public, anon, authenticated;
revoke execute on function public.attendance_my_photo(bigint) from public, anon, authenticated;
revoke execute on function public.attendance_my_remove_photo(uuid) from public, anon, authenticated;
revoke execute on function public.attendance_photo(uuid) from public, anon, authenticated;
grant execute on function public.attendance_tasks() to authenticated;
grant execute on function public.attendance_task(bigint) to authenticated;
grant execute on function public.attendance_give_task(uuid[], text, text[], date, boolean, boolean) to authenticated;
grant execute on function public.attendance_answer_task(bigint, boolean, text) to authenticated;
grant execute on function public.attendance_end_weekly(bigint) to authenticated;
grant execute on function public.attendance_remove_task(bigint) to authenticated;
grant execute on function public.attendance_task_month(date) to authenticated;
grant execute on function public.attendance_my_tasks() to authenticated;
grant execute on function public.attendance_my_task(bigint) to authenticated;
grant execute on function public.attendance_my_tick(bigint, boolean) to authenticated;
grant execute on function public.attendance_my_send_task(bigint, text) to authenticated;
grant execute on function public.attendance_my_photo(bigint) to authenticated;
grant execute on function public.attendance_my_remove_photo(uuid) to authenticated;
grant execute on function public.attendance_photo(uuid) to authenticated;
