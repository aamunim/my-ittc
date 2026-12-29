-- Staff attendance: tasks made out of what the principal said.
--
--   * A language model reads the words (app-api) and proposes tasks. They are kept beside the words;
--     nobody hears of them until the principal looks them over and gives them.
--   * Several tasks are given at once, or none of them.
--   * A task can have an hour it is due by. On time still goes by the day.

alter table public.attendance_voices
  -- What was proposed, for the text as it stands; null: not asked, or the text was changed since.
  add column drafts jsonb,
  add column given_at timestamp;

alter table public.attendance_tasks
  add column due_at time,
  -- The recording, when the one whose task it is may hear it.
  add column voice_id uuid references public.attendance_voices (id) on delete set null,
  -- The principal's own words it was made of.
  add column said text not null default '' check (length(said) <= 1000);
create index attendance_tasks_voice on public.attendance_tasks (voice_id) where voice_id is not null;

create function public._attendance_voice_text(v public.attendance_voices)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(coalesce(v.own, (select string_agg(w.value ->> 't', '' order by w.ordinality) from jsonb_array_elements(v.heard) with ordinality w), ''))
$$;

-- As before, with what was proposed.
create or replace function public.attendance_voice(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.attendance_voices;
begin
  perform public._attendance_viewer();
  select * into v from public.attendance_voices where id = p_id and person_id is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return jsonb_build_object('id', v.id, 'made_at', to_char(v.made_at, 'YYYY-MM-DD"T"HH24:MI'), 'seconds', v.seconds, 'heard', v.heard, 'own', v.own,
    'drafts', v.drafts, 'given', v.given_at is not null);
end
$$;

-- As before; other words need other tasks.
create or replace function public.attendance_save_voice(p_id uuid, p_own text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  if length(p_own) > 8000 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  update public.attendance_voices set own = nullif(btrim(p_own), ''),
    drafts = case when own is distinct from nullif(btrim(p_own), '') then null else drafts end
  where id = p_id and person_id is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end
$$;

-- As before, but one that a task not finished yet was made of stays.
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
        and not exists (select 1 from public.attendance_tasks t where t.voice_id = v.id and t.state <> 'done') order by v.made_at limit 20)
    returning id)
  select coalesce(array_agg(id || '.m4a'), '{}') from gone
$$;

-- What was said and not given yet, the newest first.
create function public.attendance_voices()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  return jsonb_build_object('today', public._attendance_now()::date, 'voices', coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'made_at', to_char(x.made_at, 'YYYY-MM-DD"T"HH24:MI'), 'seconds', x.seconds,
      'text', left(public._attendance_voice_text(x), 120)) order by x.made_at desc)
    from (select * from public.attendance_voices where person_id is null and given_at is null and made_at > public._attendance_now() - interval '30 days'
      order by made_at desc limit 30) x), '[]'));
end
$$;

-- The next p_days days: which of them the office is closed, and who is on leave or duty when.
create function public._attendance_ahead(p_days integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with d as (select public._attendance_now()::date as today)
  select jsonb_build_object(
    'off', coalesce((select jsonb_agg(jsonb_build_object('day', g::date, 'title', public._attendance_off(g::date)) order by g)
      from d, generate_series(d.today::timestamp, (d.today + p_days)::timestamp, interval '1 day') g where public._attendance_off(g::date) is not null), '[]'),
    'away', coalesce((select jsonb_agg(jsonb_build_object('person', m.person_id, 'day', m.day, 'kind', m.kind) order by m.day, m.person_id)
      from (select distinct on (k.person_id, k.day) k.person_id, k.day, k.kind from public.attendance_marks k, d
        where k.day between d.today and d.today + p_days order by k.person_id, k.day, k.id desc) m
      join public.attendance_people p on p.id = m.person_id and p.to_day is null
      where m.kind in ('leave', 'duty')), '[]'))
$$;

create function public.attendance_ahead()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  return public._attendance_ahead(60);
end
$$;

-- What the language model needs to propose tasks. No phone numbers, no times of coming.
create function public.attendance_voice_tasks(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.attendance_voices;
begin
  perform public._attendance_viewer();
  select * into v from public.attendance_voices where id = p_id and person_id is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if public._attendance_voice_text(v) = '' then
    raise exception 'nothing_said' using errcode = 'P0001';
  end if;
  perform public._attendance_voice_count();
  return jsonb_build_object('text', public._attendance_voice_text(v), 'now', to_char(public._attendance_now(), 'YYYY-MM-DD"T"HH24:MI'),
    'off', public._attendance_ahead(30) -> 'off',
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'post', p.post) order by p.full_name)
      from public.attendance_people p where p.to_day is null), '[]'));
end
$$;

-- For app-api alone. Not kept when the words were changed while it was being asked.
create function public.attendance_voice_drafted(p_id uuid, p_text text, p_drafts jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.attendance_voices v set drafts = p_drafts where v.id = p_id and public._attendance_voice_text(v) = p_text
$$;

-- One task for each of the people. Everything is checked here, whoever asks.
create function public._attendance_give(p_people uuid[], p_title text, p_things text[], p_due date, p_at time, p_photo boolean, p_weekly boolean, p_voice uuid, p_said text)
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
  v_people := array(select distinct u from unnest(p_people) u);
  v_things := array(select btrim(x.t) from unnest(p_things) with ordinality x(t, n) where btrim(coalesce(x.t, '')) <> '' order by x.n);
  if btrim(coalesce(p_title, '')) = '' or length(btrim(p_title)) > 150 then
    raise exception 'title_needed' using errcode = '22023';
  end if;
  if p_due is null or p_due < v_now::date or p_due > v_now::date + 366 then
    raise exception 'invalid_day' using errcode = '22023';
  end if;
  if cardinality(v_people) not between 1 and 200 or cardinality(v_things) > 20 or exists (select 1 from unnest(v_things) t where length(t) > 200)
    or length(p_said) > 1000 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if (select count(*) from public.attendance_people where id = any (v_people) and to_day is null) <> cardinality(v_people) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  foreach v_person in array v_people loop
    insert into public.attendance_tasks (person_id, title, due, due_at, photo, weekly, given_at, voice_id, said)
    values (v_person, btrim(p_title), p_due, p_at, coalesce(p_photo, false), coalesce(p_weekly, false), v_now, p_voice, btrim(coalesce(p_said, ''))) returning id into v_id;
    insert into public.attendance_task_things (task_id, place, text)
    select v_id, x.n, x.t from unnest(v_things) with ordinality x(t, n);
  end loop;
  return v_people;
end
$$;

create or replace function public.attendance_give_task(p_people uuid[], p_title text, p_things text[], p_due date, p_photo boolean, p_weekly boolean)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  return public._attendance_give(p_people, p_title, p_things, p_due, null, p_photo, p_weekly, null, null);
end
$$;

-- p_tasks: [{ people, title, things, due, at, photo, weekly, said }], all of them or none. p_voice: what
-- they were made of, which can be given once; p_hear: those who get one may hear it.
create function public.attendance_give_tasks(p_tasks jsonb, p_voice uuid, p_hear boolean)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  t jsonb;
  v_all uuid[] := '{}';
begin
  perform public._attendance_viewer();
  if jsonb_typeof(p_tasks) is distinct from 'array' or jsonb_array_length(p_tasks) not between 1 and 30 then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if p_voice is not null then
    update public.attendance_voices set given_at = public._attendance_now() where id = p_voice and person_id is null and given_at is null;
    if not found then
      if exists (select 1 from public.attendance_voices where id = p_voice and person_id is null) then
        raise exception 'already_given' using errcode = 'P0001';
      end if;
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  end if;
  for t in select value from jsonb_array_elements(p_tasks) loop
    if jsonb_typeof(t) <> 'object' or jsonb_typeof(t -> 'people') is distinct from 'array' or jsonb_typeof(coalesce(t -> 'things', '[]')) <> 'array'
      or jsonb_typeof(coalesce(nullif(t -> 'photo', 'null'), 'false')) <> 'boolean' or jsonb_typeof(coalesce(nullif(t -> 'weekly', 'null'), 'false')) <> 'boolean' then
      raise exception 'invalid_request' using errcode = '22023';
    end if;
    v_all := v_all || public._attendance_give(array(select jsonb_array_elements_text(t -> 'people')::uuid), t ->> 'title', array(select jsonb_array_elements_text(coalesce(t -> 'things', '[]'))),
      (t ->> 'due')::date, nullif(t ->> 'at', '')::time, (t ->> 'photo')::boolean, (t ->> 'weekly')::boolean, case when p_hear then p_voice end, t ->> 'said');
  end loop;
  return array(select distinct u from unnest(v_all) u);
end
$$;

-- As before, with the hour.
create or replace function public._attendance_task_json(t public.attendance_tasks)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'due', t.due, 'at', to_char(t.due_at, 'HH24:MI'), 'photo', t.photo, 'weekly', t.weekly, 'state', t.state,
    'given_at', to_char(t.given_at, 'YYYY-MM-DD"T"HH24:MI'), 'sent_at', to_char(t.sent_at, 'YYYY-MM-DD"T"HH24:MI'),
    'backs', t.backs, 'answer', t.answer, 'has_comment', t.comment <> '',
    -- Days after the due one: until it was first sent, or until today.
    'late', greatest(0, coalesce(t.first_sent_at, public._attendance_now())::date - t.due),
    'things', (select count(*) from public.attendance_task_things where task_id = t.id),
    'ticked', (select count(done_at) from public.attendance_task_things where task_id = t.id),
    'photos', (select count(*) from public.attendance_task_photos where task_id = t.id))
$$;

-- As before, with the principal's words.
create or replace function public._attendance_task_whole(p_id bigint)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public._attendance_task_json(t) || jsonb_build_object(
    'today', public._attendance_now()::date, 'person', p.id, 'name', p.full_name, 'comment', t.comment, 'said', t.said,
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'text', g.text, 'done', g.done_at is not null) order by g.place)
      from public.attendance_task_things g where g.task_id = t.id), '[]'),
    'pictures', coalesce((select jsonb_agg(f.id order by f.added_at, f.id) from public.attendance_task_photos f where f.task_id = t.id), '[]'))
  from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id where t.id = p_id
$$;

-- As before, with the hour. What was said belongs to the first one only.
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
    select x.* from (select distinct on (series) * from public.attendance_tasks order by series, due desc) x
    join public.attendance_people p on p.id = x.person_id
    where x.weekly and x.due < v_now::date and p.to_day is null
  loop
    insert into public.attendance_tasks (person_id, title, due, due_at, photo, weekly, series, given_at)
    values (t.person_id, t.title, t.due + 7 * ((v_now::date - t.due + 6) / 7), t.due_at, t.photo, true, t.series, v_now)
    on conflict (series, due) do nothing returning id into v_id;
    if v_id is not null then
      insert into public.attendance_task_things (task_id, place, text)
      select v_id, place, text from public.attendance_task_things where task_id = t.id;
    end if;
    v_id := null;
  end loop;
end
$$;

revoke execute on function public._attendance_voice_text(public.attendance_voices) from public, anon, authenticated;
revoke execute on function public._attendance_ahead(integer) from public, anon, authenticated;
revoke execute on function public._attendance_give(uuid[], text, text[], date, time, boolean, boolean, uuid, text) from public, anon, authenticated;
revoke execute on function public.attendance_voices() from public, anon, authenticated;
revoke execute on function public.attendance_ahead() from public, anon, authenticated;
revoke execute on function public.attendance_voice_tasks(uuid) from public, anon, authenticated;
revoke execute on function public.attendance_voice_drafted(uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.attendance_give_tasks(jsonb, uuid, boolean) from public, anon, authenticated;
grant execute on function public.attendance_voices() to authenticated;
grant execute on function public.attendance_ahead() to authenticated;
grant execute on function public.attendance_voice_tasks(uuid) to authenticated;
grant execute on function public.attendance_give_tasks(jsonb, uuid, boolean) to authenticated;
grant execute on function public.attendance_voice_drafted(uuid, text, jsonb) to service_role;
