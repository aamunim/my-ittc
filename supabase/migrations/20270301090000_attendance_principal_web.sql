-- The principal's one sign-in: when the email they sign in to attendance with is also that of an active staff
-- sign-in to the website, the website's password opens attendance too ("also"; app-api checks it with Auth), as it
-- does for the staff since 20270223100000. Not before they have chosen their own password in place of the office's.
-- The limits are the same ones: a wrong password counts once, whichever of the two it was meant for.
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
  return jsonb_build_object('email', v_email, 'try_id', v_try) || case when not v.must_change and exists (
      select 1 from auth.users u join public.staff t on t.user_id = u.id and t.active
      where lower(u.email) = v_email_in and u.deleted_at is null and (u.banned_until is null or u.banned_until < now()))
    then jsonb_build_object('also', v_email_in) else '{}' end;
end
$$;
