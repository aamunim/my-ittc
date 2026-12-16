-- Campuses and academic sessions from the admin panel.
--
-- Campuses: super admin adds one (code, name, address, phone) and edits or switches it off.
-- The first campus (the default for new courses) cannot be switched off. A student's campus now
-- follows their course, so moving a course to another campus moves its students too.
-- Staff are not limited to a campus yet: every staff member still sees every campus.
--
-- Academic sessions: one may be marked current (is_current); a new batch with no session gets
-- the current one.

alter table public.campuses
  add column address text check (address is null or length(address) <= 200),
  add column phone text check (phone is null or length(phone) <= 40),
  add column active boolean not null default true;

grant insert (code, name, address, phone) on public.campuses to authenticated;
grant update (name, address, phone, active) on public.campuses to authenticated;
create policy campuses_insert on public.campuses for insert to authenticated
  with check ((select public.has_staff_role('super_admin')));

create function public.campuses_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not new.active and new.id = public.default_campus_id() then
    raise exception 'default_campus' using errcode = 'P0001', hint = 'The first campus cannot be switched off.';
  end if;
  if new.code is distinct from old.code then
    raise exception 'campus codes cannot change' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger campuses_guard
  before update on public.campuses
  for each row execute function public.campuses_guard();

-- A course goes only to a campus that is switched on (an existing course may stay where it is).
create function public.courses_campus_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (tg_op = 'INSERT' or new.campus_id is distinct from old.campus_id)
     and not exists (select 1 from public.campuses c where c.id = new.campus_id and c.active) then
    raise exception 'campus_closed' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger courses_campus_check
  before insert or update of campus_id on public.courses
  for each row execute function public.courses_campus_check();

-- A student's campus is their course's campus.
create function public.students_campus_from_course()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.course_id is not null then
    select c.campus_id into new.campus_id from public.courses c where c.id = new.course_id;
  end if;
  return new;
end
$$;

create trigger students_campus_from_course
  before insert or update of course_id, campus_id on public.students
  for each row execute function public.students_campus_from_course();

-- Moving a course moves its students.
create function public.courses_move_students()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.students s set campus_id = new.campus_id
  where s.course_id = new.id and s.campus_id is distinct from new.campus_id;
  return null;
end
$$;

create trigger courses_move_students
  after update of campus_id on public.courses
  for each row execute function public.courses_move_students();

update public.students s set campus_id = c.campus_id
from public.courses c
where c.id = s.course_id and s.campus_id is distinct from c.campus_id;

alter table public.academic_sessions
  add column is_current boolean not null default false;
create unique index academic_sessions_one_current on public.academic_sessions (is_current) where is_current;

-- Marking a session current unmarks the one before.
create function public.academic_sessions_one_current()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_current then
    update public.academic_sessions set is_current = false where is_current and id <> new.id;
  end if;
  return new;
end
$$;

create trigger academic_sessions_one_current
  before insert or update of is_current on public.academic_sessions
  for each row when (new.is_current)
  execute function public.academic_sessions_one_current();

-- A new batch without a session gets the current one.
create function public.batches_default_session()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.academic_session_id is null then
    select s.id into new.academic_session_id from public.academic_sessions s where s.is_current;
  end if;
  return new;
end
$$;

create trigger batches_default_session
  before insert on public.batches
  for each row execute function public.batches_default_session();

revoke execute on function public.campuses_guard() from public, anon, authenticated;
revoke execute on function public.courses_campus_check() from public, anon, authenticated;
revoke execute on function public.students_campus_from_course() from public, anon, authenticated;
revoke execute on function public.courses_move_students() from public, anon, authenticated;
revoke execute on function public.academic_sessions_one_current() from public, anon, authenticated;
revoke execute on function public.batches_default_session() from public, anon, authenticated;
