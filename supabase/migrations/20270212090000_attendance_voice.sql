-- Staff attendance: what the principal says, written down word for word.
--
--   * The app sends a recording to app-api. It is kept in a private bucket, and a speech service
--     writes down each word with its time and how sure it is.
--   * What was heard is never changed. The principal may write their own version beside it.
--   * Each person's recordings of a day are counted, so that a leaked sign-in can't run up a bill.

create table public.attendance_voices (
  id uuid primary key default gen_random_uuid(),
  -- One of the staff's; null: the principal's.
  person_id uuid references public.attendance_people (id) on delete cascade,
  made_at timestamp not null,
  seconds numeric(6, 1),
  -- [{ t, s, e, sure }]: a word with the space after it, when it begins and ends, and false when it
  -- was not heard clearly. Null until it is written down.
  heard jsonb,
  -- The speaker's own version, when they corrected it.
  own text check (length(own) <= 8000)
);
create index attendance_voices_made on public.attendance_voices (made_at);
create index attendance_voices_person on public.attendance_voices (person_id) where person_id is not null;

create table public.attendance_voice_use (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  many integer not null default 1,
  primary key (user_id, day)
);

alter table public.attendance_voices enable row level security;
revoke all on public.attendance_voices from anon, authenticated;
alter table public.attendance_voice_use enable row level security;
revoke all on public.attendance_voice_use from anon, authenticated;

-- The file is <id>.m4a. No policies: only app-api reads and writes it, after asking the functions below.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('task-voices', 'task-voices', false, 4194304, array['audio/mp4'])
on conflict (id) do nothing;

-- Counts one use of a paid service by who is signed in; 200 a day are plenty.
create function public._attendance_voice_count()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_many integer;
begin
  insert into public.attendance_voice_use as u (user_id, day) values (auth.uid(), public._attendance_now()::date)
  on conflict (user_id, day) do update set many = u.many + 1 returning many into v_many;
  if v_many > 200 then
    raise exception 'too_many_requests' using errcode = 'P0001';
  end if;
end
$$;

-- May who is signed in, the principal or one of the staff, have something written down that is not
-- kept? names: those of the list in Bangla letters, which the service then hears better.
create function public.attendance_dictate()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.attendance_viewers where user_id = auth.uid()) then
    perform public._attendance_viewer();
  else
    perform public._attendance_mine();
  end if;
  perform public._attendance_voice_count();
  return jsonb_build_object('names', coalesce((
    select jsonb_agg(x.full_name) from (
      select distinct full_name from public.attendance_people
      where to_day is null and full_name ~ '[ঀ-৿]' and length(full_name) <= 50 order by full_name limit 100) x), '[]'));
end
$$;

-- Makes room for a recording; app-api then puts the file there.
create function public.attendance_new_voice()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public._attendance_viewer();
  insert into public.attendance_voices (made_at) values (public._attendance_now()) returning id into v_id;
  return public.attendance_dictate() || jsonb_build_object('id', v_id);
end
$$;

-- To write one down again that failed.
create function public.attendance_voice_again(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  if not exists (select 1 from public.attendance_voices where id = p_id and person_id is null) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return public.attendance_dictate() || jsonb_build_object('id', p_id);
end
$$;

-- For app-api alone: what the service heard.
create function public.attendance_voice_heard(p_id uuid, p_seconds numeric, p_heard jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.attendance_voices set seconds = p_seconds, heard = p_heard where id = p_id
$$;

create function public.attendance_voice(p_id uuid)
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
  return jsonb_build_object('id', v.id, 'made_at', to_char(v.made_at, 'YYYY-MM-DD"T"HH24:MI'), 'seconds', v.seconds, 'heard', v.heard, 'own', v.own);
end
$$;

-- p_own null or empty: back to what was heard.
create function public.attendance_save_voice(p_id uuid, p_own text)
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
  update public.attendance_voices set own = nullif(btrim(p_own), '') where id = p_id and person_id is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end
$$;

-- Where the file is, for who may hear it.
create function public.attendance_voice_file(p_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  if not exists (select 1 from public.attendance_voices where id = p_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return p_id || '.m4a';
end
$$;

-- The files come back, for app-api to delete them.
create function public.attendance_remove_voice(p_id uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._attendance_viewer();
  delete from public.attendance_voices where id = p_id and person_id is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return array[p_id || '.m4a'];
end
$$;

-- For app-api alone: recordings of more than 30 days ago go, a few at a time, and old counts.
create function public.attendance_voices_old()
returns text[]
language sql
security definer
set search_path = ''
as $$
  delete from public.attendance_voice_use where day < public._attendance_now()::date - 30;
  with gone as (
    delete from public.attendance_voices where id in (
      select id from public.attendance_voices where made_at < public._attendance_now() - interval '30 days' order by made_at limit 20)
    returning id)
  select coalesce(array_agg(id || '.m4a'), '{}') from gone
$$;

revoke execute on function public._attendance_voice_count() from public, anon, authenticated;
revoke execute on function public.attendance_dictate() from public, anon, authenticated;
revoke execute on function public.attendance_new_voice() from public, anon, authenticated;
revoke execute on function public.attendance_voice_again(uuid) from public, anon, authenticated;
revoke execute on function public.attendance_voice_heard(uuid, numeric, jsonb) from public, anon, authenticated;
revoke execute on function public.attendance_voice(uuid) from public, anon, authenticated;
revoke execute on function public.attendance_save_voice(uuid, text) from public, anon, authenticated;
revoke execute on function public.attendance_voice_file(uuid) from public, anon, authenticated;
revoke execute on function public.attendance_remove_voice(uuid) from public, anon, authenticated;
revoke execute on function public.attendance_voices_old() from public, anon, authenticated;
grant execute on function public.attendance_dictate() to authenticated;
grant execute on function public.attendance_new_voice() to authenticated;
grant execute on function public.attendance_voice_again(uuid) to authenticated;
grant execute on function public.attendance_voice(uuid) to authenticated;
grant execute on function public.attendance_save_voice(uuid, text) to authenticated;
grant execute on function public.attendance_voice_file(uuid) to authenticated;
grant execute on function public.attendance_remove_voice(uuid) to authenticated;
grant execute on function public.attendance_voice_heard(uuid, numeric, jsonb) to service_role;
grant execute on function public.attendance_voices_old() to service_role;
