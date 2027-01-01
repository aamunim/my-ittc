-- Staff attendance: the principal is one of the staff too. They say once which of the people they are;
-- then their own times, reasons and leave open from their sign-in, and what they set right for
-- themselves is marked so.

alter table public.attendance_viewers
  add column person_id uuid unique references public.attendance_people (id) on delete set null;

-- Written by the principal about themselves. Kept as it was when another principal follows.
alter table public.attendance_marks add column by_self boolean not null default false;
alter table public.attendance_added add column by_self boolean not null default false;
alter table public.attendance_outs add column by_self boolean not null default false;

create function public._attendance_by_self()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.by_self := exists (select 1 from public.attendance_viewers where user_id = auth.uid() and person_id = new.person_id);
  return new;
end
$$;
create trigger attendance_marks_by_self before insert on public.attendance_marks for each row execute function public._attendance_by_self();
create trigger attendance_added_by_self before insert or update of why on public.attendance_added for each row execute function public._attendance_by_self();
create trigger attendance_outs_by_self before insert or update of denied on public.attendance_outs for each row execute function public._attendance_by_self();

-- Who of the staff the principal is; null when they have not said, or are off the list.
create function public._attendance_self()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.id from public.attendance_viewers v join public.attendance_people p on p.id = v.person_id where p.to_day is null
$$;

-- The principal: "this is me".
create function public.attendance_save_me(p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by uuid := public._attendance_viewer();
  v_old uuid;
begin
  if not exists (select 1 from public.attendance_people where id = p_person and to_day is null) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select person_id into v_old from public.attendance_viewers where user_id = v_by for update;
  update public.attendance_viewers set person_id = p_person where user_id = v_by;
  -- What they wrote of themselves before saying so counts too, and no more of somebody picked by mistake.
  update public.attendance_marks set by_self = person_id = p_person where created_by = v_by and person_id in (p_person, v_old) and by_self <> (person_id = p_person);
  update public.attendance_added set by_self = person_id = p_person where created_by = v_by and person_id in (p_person, v_old) and by_self <> (person_id = p_person);
end
$$;

-- As before; and the principal as the one of the staff they said they are.
create or replace function public._attendance_mine()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.attendance_staff;
begin
  select s.* into v from public.attendance_staff s join public.attendance_people p on p.id = s.person_id
  where s.user_id = auth.uid() and p.to_day is null;
  if not found and exists (select 1 from public.attendance_viewers where user_id = auth.uid()) then
    perform public._attendance_viewer();
    if public._attendance_self() is null then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    return public._attendance_self();
  end if;
  if v.person_id is null then
    raise exception 'not_principal' using errcode = '42501';
  end if;
  if v.must_change and not public._attendance_by_web() then
    raise exception 'password_change_required' using errcode = 'P0001';
  end if;
  return v.person_id;
end
$$;

-- As before. The principal has nobody to ask: they write what happened, and it counts at once.
create or replace function public.attendance_my_not_out(p_out time, p_why text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_self boolean := exists (select 1 from public.attendance_viewers where user_id = auth.uid());
  o record;
begin
  if v_self and btrim(coalesce(p_why, '')) = '' then
    raise exception 'reason_needed' using errcode = '22023';
  end if;
  select * into o from public._attendance_my_outing(p_out);
  if o.denied is not null then
    raise exception 'already_answered' using errcode = 'P0001';
  end if;
  if o.id is null then
    insert into public.attendance_outs (person_id, day, out_at, denied, denied_why)
    values (o.person, public._attendance_now()::date, o.at, case when v_self then 'yes' else 'asked' end, left(btrim(coalesce(p_why, '')), 200));
  else
    update public.attendance_outs set denied = case when v_self then 'yes' else 'asked' end, denied_why = left(btrim(coalesce(p_why, '')), 200), updated_at = now() where id = o.id;
  end if;
end
$$;

-- As before, without the principal's own: they know of themselves.
create or replace function public._attendance_news()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with n as (select public._attendance_now() as now),
  h as (select x.* from n, public._attendance_hours_on(n.now::date) x),
  r as (select x.* from n, public._attendance_rows(n.now::date, n.now::date) x where x.status <> 'off' and x.person_id is distinct from public._attendance_self()),
  o as (select x.* from n, public._attendance_outing_json(n.now::date) x where x.open and x.person_id is distinct from public._attendance_self())
  select coalesce(array_agg(k.key), '{}') from public.attendance_device d, n, h, lateral (
    select 'absent' as key where n.now::time >= d.tell_absent_at
      and (d.tell_absent_at >= h.starts or n.now::time - h.starts >= make_interval(mins => h.late_after)) and exists (select 1 from r where status in ('waiting', 'absent'))
    union all
    select 'no_out' where d.tell_no_out and n.now::time between h.starts and h.ends and exists (select 1 from r)
    union all
    select 'out ' || r.person_id || ' ' || r.out_since from r
    where r.state = 'out' and n.now::time <= h.ends and n.now::time - r.out_since >= make_interval(mins => d.tell_out_min)
      and not exists (select 1 from o where o.person_id = r.person_id and (o.planned or o.info -> 'not_back' = 'true'))
    union all
    select 'late_back ' || o.person_id || ' ' || o.out_at from o where d.tell_late_back and o.planned and o.late_min is not null
    union all
    select 'early ' || r.person_id || ' ' || r.went from r where d.tell_early and r.state = 'left' and r.early_min is not null
      and not exists (select 1 from o where o.person_id = r.person_id and o.planned)
    union all
    select 'summary' where d.tell_summary and n.now::time - h.ends >= interval '10 minutes' and exists (select 1 from r)
  ) k
$$;

-- As before; and the principal's phones, when it was the principal who looked.
create or replace function public.attendance_outs_to_push()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select array(
    select f.token from (
      select s.token, s.person_id from public.attendance_staff_phones s
      union select o.token, v.person_id from public.attendance_phones o join public.attendance_viewers v on v.user_id = o.user_id) f
    join public.attendance_people p on p.id = f.person_id
    where exists (select 1 from public.attendance_punches u where u.device_no = p.device_no and u.received_at > now() - interval '30 seconds' and u.at > public._attendance_now() - interval '10 minutes')
      and exists (select 1 from public._attendance_outing_json(public._attendance_now()::date, p.id) o where o.info ->> 'needs' is not null))
$$;

-- As before, with who wrote the correction.
create or replace function public._attendance_row_json(r public._attendance_day_row)
returns jsonb
language sql
stable
set search_path = ''
as $$ select jsonb_build_object(
  'day', r.day, 'status', r.status, 'came', to_char(r.came, 'HH24:MI'), 'went', to_char(r.went, 'HH24:MI'),
  'late_min', r.late_min, 'corrected', r.corrected, 'why', r.why, 'until', r.until, 'off_why', r.off_why,
  'marked', r.marked, 'by_self', r.marked and (
    select k.by_self from public.attendance_marks k where k.person_id = r.person_id and k.day = r.day order by k.id desc limit 1), 'inside_min', r.inside_min, 'outside_min', r.outside_min, 'outs', r.outs, 'early_min', r.early_min,
  'state', r.state, 'out_since', to_char(r.out_since, 'HH24:MI'), 'no_out', r.no_out,
  'leave_kind', case when r.status = 'leave' then (
    select coalesce(k.leave_kind, 'casual') from public.attendance_marks k where k.person_id = r.person_id and k.day = r.day order by k.id desc limit 1) end) $$;

create or replace function public._attendance_time_json(t public._attendance_time)
returns jsonb
language sql
stable
set search_path = ''
as $$ select jsonb_build_object('at', to_char(t.at, 'HH24:MI'), 'kind', t.kind, 'button', t.button, 'made', t.made,
  'why', t.why, 'added', t.added,
  -- A time of its own, or the coming and leaving of a day corrected whole.
  'by_self', t.made = 'principal' and case when t.added is not null then (select a.by_self from public.attendance_added a where a.id = t.added)
    else (select k.by_self from public.attendance_marks k where k.person_id = t.person_id and k.day = t.day order by k.id desc limit 1) end) $$;

-- What the principal set for themselves in these days, as it stands now.
create function public._attendance_self_json(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with marked as (
    select distinct on (k.person_id, k.day) k.* from public.attendance_marks k where k.day between p_from and p_to order by k.person_id, k.day, k.id desc
  ),
  x as (
    -- The days given at once are one.
    select m.person_id, min(m.day) as day, max(m.day) as till, null::time as at, m.kind as what, m.leave_kind, null::text as button, m.why
    from marked m where m.by_self and m.kind <> 'device' and public._attendance_off(m.day) is null group by m.person_id, m.created_at, m.kind, m.leave_kind, m.why
    union all
    select a.person_id, a.day, a.day, a.at, 'time', null, a.button, a.why from public.attendance_added a where a.by_self and a.day between p_from and p_to
    union all
    select o.person_id, o.day, o.day, o.out_at, 'not_out', null, null, o.denied_why from public.attendance_outs o where o.by_self and o.denied = 'yes' and o.day between p_from and p_to
  )
  select coalesce(jsonb_agg(jsonb_build_object('name', p.full_name, 'from', x.day, 'to', x.till, 'what', x.what, 'leave_kind', x.leave_kind,
    'at', to_char(x.at, 'HH24:MI'), 'button', x.button, 'why', x.why) order by x.day, x.at nulls first, p.full_name), '[]')
  from x join public.attendance_people p on p.id = x.person_id
  where x.day >= p.from_day and (p.to_day is null or x.day <= p.to_day)
$$;

-- As before, with what the principal set for themselves.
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
  return jsonb_build_object('month', v_from, 'to', v_to, 'today', v_today, 'self', public._attendance_self_json(v_from, v_to), 'people', coalesce((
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

-- As before, with who of them the principal is.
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
    'day', v_day, 'today', v_today, 'me', public._attendance_self(), 'now', to_char(public._attendance_now(), 'HH24:MI'), 'device', public._attendance_device_json(),
    'hours', public._attendance_hours_json(v_day),
    'off_why', coalesce((select title from public.attendance_holidays where day = v_day),
      case when extract(dow from v_day)::integer in (
        select jsonb_array_elements_text(public._attendance_hours_json(v_day) -> 'weekly_off')::integer) then 'Weekly holiday' end),
    'tell', public._attendance_tell_json(),
    'outings', coalesce((select jsonb_agg(o.info order by o.out_at) from public._attendance_outing_json(v_day) o), '[]'),
    'out_rules', public._attendance_out_rules(),
    'asks', public._attendance_asks_json(),
    'tasks', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', p.full_name, 'title', t.title, 'backs', t.backs) order by t.sent_at), '[]')
      from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id where t.state = 'sent' and p.to_day is null),
    -- More time asked for.
    'times', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', p.full_name, 'title', t.title, 'due', t.due, 'more', public._attendance_more_json(t)) order by t.more_at), '[]')
      from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id where t.more = 'asked' and t.state in ('open', 'back') and p.to_day is null),
    'no_out', case when v_last is not null then jsonb_build_object('day', v_last, 'names', coalesce((
      select jsonb_agg(p.full_name order by p.full_name)
      from public._attendance_rows(v_last, v_last) r join public.attendance_people p on p.id = r.person_id where r.no_out and p.id is distinct from public._attendance_self()), '[]')) end,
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

create or replace function public.attendance_settings()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public._attendance_now()::date;
begin
  perform public._attendance_viewer();
  return jsonb_build_object(
    'today', v_today, 'me', public._attendance_self(), 'device', public._attendance_device_json(), 'hours', public._attendance_hours_json(v_today),
    'tell', public._attendance_tell_json(),
    'out_rules', public._attendance_out_rules(),
    'looks', (select jsonb_build_object('once_min', once_min, 'guess', guess) from public.attendance_device),
    -- Of today's records: how many came with a button.
    'pressed', (select jsonb_build_object('all', count(*), 'button', count(button)) from public.attendance_punches where at >= v_today),
    'holidays', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'title', title) order by day)
      from public.attendance_holidays where day >= date_trunc('year', v_today)::date), '[]'),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'post', post, 'phone', phone,
        'device_no', device_no, 'web', web_email,
        'sign_in', (select jsonb_build_object('must_change', s.must_change, 'last_login_at', s.last_login_at)
          from public.attendance_staff s where s.person_id = p.id)) order by full_name)
      from public.attendance_people p where to_day is null), '[]'),
    -- Numbers the device sent in the last 30 days that are nobody's on the list.
    'unknown', coalesce((select jsonb_agg(jsonb_build_object('device_no', x.device_no, 'name', x.name) order by x.device_no) from (
        select u.device_no, max(u.name) as name from public.attendance_punches u
        where u.at > public._attendance_now() - interval '30 days'
          and not exists (select 1 from public.attendance_people p where p.device_no = u.device_no
            and (p.to_day is null or u.at::date <= p.to_day))
        group by u.device_no order by u.device_no limit 100) x), '[]'));
end
$$;

-- As before: the principal gives nobody tasks who is themselves.
create or replace function public.attendance_tasks()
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
      from public.attendance_people p where p.to_day is null and p.id is distinct from public._attendance_self()), '[]'),
    'tasks', coalesce((select jsonb_agg(public._attendance_task_json(t) || jsonb_build_object('person', p.id, 'name', p.full_name) order by t.due, p.full_name, t.id)
      from public.attendance_tasks t join public.attendance_people p on p.id = t.person_id
      where (t.state <> 'done' and p.to_day is null) or (t.state = 'done' and t.answered_at > v_today - 30)), '[]'));
end
$$;

create or replace function public.attendance_voice_tasks(p_id uuid)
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
      from public.attendance_people p where p.to_day is null and p.id is distinct from public._attendance_self()), '[]'));
end
$$;

-- As before; a new password for the same principal, known by the email, leaves them who they are.
create or replace function public.staff_attendance_viewer_saved(p_user_id uuid, p_name text, p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old uuid;
  v_email text;
  v_person uuid;
begin
  perform public.require_staff_role('super_admin');
  perform public._require_fresh_mfa();
  if not exists (select 1 from auth.users u where u.id = p_user_id and u.email like '%@principal.invalid' and u.deleted_at is null)
     or exists (select 1 from public.staff where user_id = p_user_id) then
    raise exception 'not_a_principal_account' using errcode = '22023';
  end if;
  select user_id, email, person_id into v_old, v_email, v_person from public.attendance_viewers for update;
  delete from public.attendance_viewers where user_id = v_old;
  insert into public.attendance_viewers (user_id, full_name, email, person_id)
  values (p_user_id, btrim(p_name), lower(btrim(p_email)), case when v_email = lower(btrim(p_email)) then v_person end);
  begin
    delete from auth.sessions where user_id in (p_user_id, v_old);
  exception when insufficient_privilege or undefined_table then
    raise warning 'attendance: could not end the sessions';
  end;
  return case when v_old <> p_user_id then v_old end;
end
$$;

revoke execute on function public._attendance_by_self() from public, anon, authenticated;
revoke execute on function public._attendance_self() from public, anon, authenticated;
revoke execute on function public._attendance_self_json(date, date) from public, anon, authenticated;
revoke execute on function public.attendance_save_me(uuid) from public, anon, authenticated;
grant execute on function public.attendance_save_me(uuid) to authenticated;
