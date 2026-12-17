-- The student app's API (the app-api edge function), part one: signing in with a phone and a
-- one-time code (OTP), and who the signed-in person is.
--
-- The app never talks to the database. app-api does, as the student (their own token, so the
-- row security that already exists decides what they see), or as the service role for the few
-- checks below. Codes are sent by Supabase Auth through the "Send SMS" hook (auth-sms-hook),
-- which uses the SMS provider set on the panel.
--
-- Only numbers the office has (a student's or a guardian's phone) get a code, and not too often:
-- an SMS costs money, and anybody can ask.

alter table public.app_settings
  -- Older app versions than this are asked to update.
  add column app_min_version integer not null default 1 check (app_min_version >= 1);

create table public.app_otp_requests (
  id bigint generated always as identity primary key,
  phone text not null,
  -- sha256 of the caller's IP, not the IP itself; null for codes Supabase Auth sends.
  ip_hash text,
  kind text not null check (kind in ('ask', 'sms', 'verify')),
  known boolean not null,
  created_at timestamptz not null default now()
);
create index app_otp_requests_phone on public.app_otp_requests (phone, kind, created_at);
create index app_otp_requests_ip on public.app_otp_requests (ip_hash, created_at) where ip_hash is not null;
alter table public.app_otp_requests enable row level security;
revoke all on public.app_otp_requests from anon, authenticated;

-- Whether a normalized phone is a student's or guardian's (archived students do not count).
create function public._phone_known(p_phone text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_phone is not null and exists (
    select 1 from public.students s
    where (s.phone = p_phone or s.guardian_phone = p_phone) and s.status <> 'archived'
  )
$$;
revoke execute on function public._phone_known(text) from public, anon, authenticated;

-- app-api, before asking Supabase Auth for a code. The answer is the same for an unknown number
-- as for a known one (send = false only tells app-api not to ask), so the app cannot be used to
-- find out whose number is on file. Limits: one code a minute and five an hour per number,
-- twenty asks an hour per IP.
create function public.app_otp_check(p_phone text, p_ip_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := public.normalize_bd_phone(p_phone);
  v_known boolean;
  v_last timestamptz;
  v_wait integer;
begin
  if v_phone is null then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  delete from public.app_otp_requests where created_at < now() - interval '2 days';

  if p_ip_hash is not null and (select count(*) from public.app_otp_requests
      where ip_hash = p_ip_hash and created_at > now() - interval '1 hour') >= 20 then
    raise exception 'too_many_requests' using errcode = 'P0001', detail = 'retry_after=3600';
  end if;
  select max(created_at) into v_last from public.app_otp_requests where phone = v_phone and kind = 'ask';
  if v_last > now() - interval '60 seconds' then
    v_wait := ceil(extract(epoch from (v_last + interval '60 seconds' - now())))::integer;
    raise exception 'too_many_requests' using errcode = 'P0001', detail = format('retry_after=%s', v_wait);
  end if;
  if (select count(*) from public.app_otp_requests
      where phone = v_phone and kind = 'ask' and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'too_many_requests' using errcode = 'P0001', detail = 'retry_after=3600';
  end if;

  v_known := public._phone_known(v_phone);
  insert into public.app_otp_requests (phone, ip_hash, kind, known) values (v_phone, p_ip_hash, 'ask', v_known);
  return jsonb_build_object('send', v_known, 'phone', v_phone, 'retry_after', 60);
end
$$;

-- auth-sms-hook, before sending a code. Supabase Auth can be asked for a code directly (its
-- public key is in every app and page), so the hook checks again: a known number only, and at
-- most six SMS an hour to it.
create function public.app_otp_sms_allowed(p_phone text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := public.normalize_bd_phone(p_phone);
  v_known boolean := public._phone_known(v_phone);
begin
  if v_phone is null then
    return false;
  end if;
  if (select count(*) from public.app_otp_requests
      where phone = v_phone and kind = 'sms' and created_at > now() - interval '1 hour') >= 6 then
    return false;
  end if;
  insert into public.app_otp_requests (phone, kind, known) values (v_phone, 'sms', v_known);
  return v_known;
end
$$;

-- app-api, before checking a code. Supabase Auth sees every app user as coming from the edge
-- function, so its own per-IP limit cannot guard one number: at most eight tries per number in
-- 15 minutes (six-digit codes, so guessing is hopeless).
create function public.app_otp_verify_check(p_phone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := public.normalize_bd_phone(p_phone);
begin
  if v_phone is null then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if (select count(*) from public.app_otp_requests
      where phone = v_phone and kind = 'verify' and created_at > now() - interval '15 minutes') >= 8 then
    raise exception 'too_many_requests' using errcode = 'P0001', detail = 'retry_after=900';
  end if;
  insert into public.app_otp_requests (phone, kind, known) values (v_phone, 'verify', public._phone_known(v_phone));
end
$$;

-- The signed-in person's students (themself, or their children as guardian).
create function public.app_me()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.id,
      'student_code', s.student_code,
      'full_name', s.full_name,
      'course', c.name,
      'batch', b.name,
      'status', s.status,
      'relation', case when s.phone = me.phone then 'self' else 'guardian' end
    ) order by s.student_code), '[]'::jsonb)
  from public.students s
  left join public.courses c on c.id = s.course_id
  left join public.batches b on b.id = s.batch_id
  cross join lateral (select public.normalize_bd_phone(u.phone) as phone from auth.users u where u.id = auth.uid()) me
  where s.id in (select public.my_student_ids())
$$;

-- What the app needs before signing in: is it new enough, which modules are on.
create function public.app_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'min_version', a.app_min_version,
    'institution', jsonb_build_object('name_bn', a.institution_name_bn, 'name_en', a.institution_name_en),
    'modules', jsonb_build_object('fees', true, 'academic', false)
  )
  from public.app_settings a
$$;

revoke execute on function public.app_otp_check(text, text) from public, anon, authenticated;
revoke execute on function public.app_otp_sms_allowed(text) from public, anon, authenticated;
revoke execute on function public.app_config() from public, anon, authenticated;
revoke execute on function public.app_otp_verify_check(text) from public, anon, authenticated;
grant execute on function public.app_otp_verify_check(text) to service_role;
grant execute on function public.app_otp_check(text, text) to service_role;
grant execute on function public.app_otp_sms_allowed(text) to service_role;
grant execute on function public.app_config() to service_role;
revoke execute on function public.app_me() from public, anon;
grant execute on function public.app_me() to authenticated;
