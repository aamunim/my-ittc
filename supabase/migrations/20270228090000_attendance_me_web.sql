-- Who is signed in to staff attendance also says the email of the website that the principal gave them, so
-- that the website can open their part as a teacher (website: Learn\AppController::teacher).
create or replace function public.attendance_me()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('name', full_name, 'email', email, 'must_change', must_change, 'kind', 'principal')
  from public.attendance_viewers where user_id = auth.uid()
  union all
  select jsonb_build_object('name', p.full_name, 'email', s.login, 'must_change', s.must_change, 'kind', 'staff', 'web', p.web_email)
  from public.attendance_staff s join public.attendance_people p on p.id = s.person_id
  where s.user_id = auth.uid() and p.to_day is null
$$;
