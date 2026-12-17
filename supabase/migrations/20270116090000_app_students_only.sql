-- The student app is for students only. A student signs in with their own phone number; a
-- guardian's number gets no code and, signed in some other way, sees no student.

-- Who may get a sign-in code (app_otp_check, app_otp_sms_allowed): a student's own number.
create or replace function public._phone_known(p_phone text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_phone is not null and exists (
    select 1 from public.students s
    where s.phone = p_phone and s.status <> 'archived'
  )
$$;

-- Students a signed-in user may see: those whose own phone is the user's. Several students can
-- share one number (e.g. siblings with the family phone). The phone is read from the live auth
-- user, not the token, and counts only once it has been confirmed by OTP; deleted, banned and
-- anonymous users get nothing. Archived students are hidden.
create or replace function public.my_student_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
  from auth.users u
  cross join lateral (select public.normalize_bd_phone(u.phone) as phone) me
  join public.students s on s.phone = me.phone
  where u.id = auth.uid()
    and u.phone_confirmed_at is not null
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until < now())
    and not coalesce(u.is_anonymous, false)
    and me.phone is not null
    and s.status <> 'archived'
$$;

-- The signed-in student (or students, when they share the number), without "relation".
create or replace function public.app_me()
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
      'status', s.status
    ) order by s.student_code), '[]'::jsonb)
  from public.students s
  left join public.courses c on c.id = s.course_id
  left join public.batches b on b.id = s.batch_id
  where s.id in (select public.my_student_ids())
$$;
