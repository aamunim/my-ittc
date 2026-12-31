-- One sign-in for the website and for one's own attendance.
--
--   * The principal writes the email of somebody's staff sign-in to the website beside their own. That
--     email and its password then open their attendance too. It gives nobody a website sign-in.
--   * The session is the one of their attendance account, so what they may do stays the same; the
--     password is checked by Auth, as everywhere (app-api).

alter table public.attendance_people
  add column web_email text check (web_email = lower(btrim(web_email)) and web_email <> '' and length(web_email) <= 200);
create unique index attendance_people_web on public.attendance_people (web_email) where to_day is null;

-- Signed in with the website's email, not with the office's first password of the mobile number.
create function public._attendance_by_web()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_array_length(coalesce(auth.jwt() -> 'amr', '[]')) > 0 and not (auth.jwt() -> 'amr' @> '[{"method": "password"}]')
$$;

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
  if not found then
    raise exception 'not_principal' using errcode = '42501';
  end if;
  if v.must_change and not public._attendance_by_web() then
    raise exception 'password_change_required' using errcode = 'P0001';
  end if;
  return v.person_id;
end
$$;

create or replace function public.attendance_photo(p_photo uuid)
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
      where s.person_id = t.person_id and s.user_id = auth.uid() and (not s.must_change or public._attendance_by_web())));
  if v_path is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_path;
end
$$;

create or replace function public.attendance_login_begin(p_email text, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ip text := coalesce(p_ip_hash, 'none');
  v public.attendance_viewers;
  v_email_in text := lower(btrim(coalesce(p_email, '')));
  v_login text;
  v_email text;
  v_first timestamptz;
  v_try bigint;
begin
  select min(created_at) into v_first from (
    select created_at from public.app_password_tries
    where ip_hash = v_ip and ok is not true and created_at > now() - interval '1 hour'
    order by created_at desc limit 30
  ) t having count(*) >= 30;
  if v_first is not null then
    raise exception 'too_many_requests' using errcode = 'P0001',
      detail = format('retry_after=%s', greatest(60, ceil(extract(epoch from (v_first + interval '1 hour' - now())))::integer));
  end if;
  select * into v from public.attendance_viewers where email = v_email_in for update;
  if not found and exists (select 1 from auth.users u join public.staff t on t.user_id = u.id and t.active
      where lower(u.email) = v_email_in and u.deleted_at is null and (u.banned_until is null or u.banned_until < now())) then
    select s.login into v_login
    from public.attendance_people p join public.attendance_staff s on s.person_id = p.id
    where p.web_email = v_email_in and p.to_day is null;
    -- Somebody of the website who has no attendance here: no wrong try of theirs.
    if v_login is null then
      return jsonb_build_object('email', null, 'try_id', null);
    end if;
    -- From here on as with their mobile number: the same limits, counted together.
    return public.attendance_staff_login_begin(v_login, p_ip_hash) || jsonb_build_object('web', v_email_in);
  end if;
  select * into v from public.attendance_viewers where email = v_email_in for update;
  if found and v.locked_until > now() then
    raise exception 'account_locked' using errcode = 'P0001',
      detail = format('retry_after=%s', ceil(extract(epoch from (v.locked_until - now())))::integer);
  end if;
  if found then
    select u.email into v_email from auth.users u
    where u.id = v.user_id and u.deleted_at is null and (u.banned_until is null or u.banned_until < now());
  end if;
  insert into public.app_password_tries (ip_hash, student_code, ok)
  values (v_ip, '@principal', case when v_email is null then false end)
  returning id into v_try;
  if v_email is null then
    return jsonb_build_object('email', null, 'try_id', v_try);
  end if;
  -- Tries sent side by side cannot slip past the lock.
  if v.failed_count >= 5 then
    update public.attendance_viewers set failed_count = 0, locked_until = now() + interval '15 minutes' where user_id = v.user_id;
    update public.app_password_tries set ok = false where id = v_try;
    return jsonb_build_object('email', null, 'try_id', v_try, 'locked_for', 900);
  end if;
  update public.attendance_viewers set failed_count = failed_count + 1 where user_id = v.user_id;
  return jsonb_build_object('email', v_email, 'try_id', v_try);
end
$$;

create function public.attendance_save_web(p_person uuid, p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  perform public._attendance_viewer();
  if v_email is not null and not exists (select 1 from auth.users u join public.staff t on t.user_id = u.id and t.active
      where lower(u.email) = v_email and u.deleted_at is null) then
    raise exception 'web_unknown' using errcode = 'P0001';
  end if;
  update public.attendance_people set web_email = v_email where id = p_person and to_day is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
exception when unique_violation then
  raise exception 'web_taken' using errcode = '23505';
end
$$;

revoke execute on function public._attendance_by_web() from public, anon, authenticated;
revoke execute on function public.attendance_save_web(uuid, text) from public, anon, authenticated;
grant execute on function public.attendance_save_web(uuid, text) to authenticated;
