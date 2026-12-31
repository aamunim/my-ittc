-- On a weak network the app may not hear that a task was given, and the principal presses again:
-- the staff then had it twice. The very same task within ten minutes is given once.
create or replace function public._attendance_give(p_people uuid[], p_title text, p_things text[], p_due date, p_at time, p_photo boolean, p_weekly boolean, p_voice uuid, p_said text)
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
  -- One at a time, so that two of the same do not pass each other.
  perform pg_advisory_xact_lock(hashtext('attendance_give'));
  foreach v_person in array v_people loop
    -- The very same a moment ago: the answer was lost on the way, and the button pressed again.
    continue when exists (
      select 1 from public.attendance_tasks t
      where t.person_id = v_person and t.state = 'open' and t.given_at > v_now - interval '10 minutes'
        and t.title = btrim(p_title) and t.due = p_due and t.due_at is not distinct from p_at
        and t.photo = coalesce(p_photo, false) and t.weekly = coalesce(p_weekly, false)
        and t.voice_id is not distinct from p_voice and t.said = btrim(coalesce(p_said, ''))
        and array(select g.text from public.attendance_task_things g where g.task_id = t.id order by g.place) = v_things
    );
    insert into public.attendance_tasks (person_id, title, due, due_at, photo, weekly, given_at, voice_id, said)
    values (v_person, btrim(p_title), p_due, p_at, coalesce(p_photo, false), coalesce(p_weekly, false), v_now, p_voice, btrim(coalesce(p_said, ''))) returning id into v_id;
    insert into public.attendance_task_things (task_id, place, text)
    select v_id, x.n, x.t from unnest(v_things) with ordinality x(t, n);
  end loop;
  return v_people;
end
$$;
