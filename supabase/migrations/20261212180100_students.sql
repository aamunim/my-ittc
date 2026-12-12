-- MY ITTC: courses, sessions, batches, students.

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null default public.default_campus_id() references public.campuses (id),
  code text check (code is null or code ~ '^[A-Za-z0-9._-]{1,24}$'),
  name text not null check (btrim(name) <> ''),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (campus_id, name),
  unique (campus_id, code)
);

create table public.academic_sessions (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (btrim(name) <> ''),
  starts_on date,
  ends_on date,
  created_at timestamptz not null default now(),
  check (ends_on is null or starts_on is null or ends_on >= starts_on)
);

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id),
  academic_session_id uuid references public.academic_sessions (id),
  name text not null check (btrim(name) <> ''),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (course_id, name),
  unique (id, course_id) -- lets students point at (batch, course) together
);

create table public.students (
  id uuid primary key default gen_random_uuid(),
  campus_id uuid not null default public.default_campus_id() references public.campuses (id),
  -- The ID printed on cards and encoded in the barcode; comes from Tracker on import.
  student_code text not null check (student_code ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,39}$'),
  full_name text not null check (btrim(full_name) <> ''),
  phone text check (phone ~ '^01[3-9][0-9]{8}$'),
  guardian_name text,
  guardian_phone text check (guardian_phone ~ '^01[3-9][0-9]{8}$'),
  course_id uuid references public.courses (id),
  batch_id uuid,
  admitted_on date,
  status public.student_status not null default 'active',
  photo_path text,
  import_batch_id uuid, -- foreign key added with the import tables
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  -- A batch always belongs to the student's course.
  foreign key (batch_id, course_id) references public.batches (id, course_id),
  check (batch_id is null or course_id is not null)
);

-- Codes are unique whatever their case: 'ittc-24-0153' and 'ITTC-24-0153' are one student.
create unique index students_code_key on public.students (upper(student_code));
create index students_phone_idx on public.students (phone);
create index students_guardian_phone_idx on public.students (guardian_phone);
create index students_batch_idx on public.students (batch_id);
create index students_course_idx on public.students (course_id);

create trigger students_created_by
  before insert or update on public.students
  for each row execute function public.stamp_created_by();

create trigger students_updated_at
  before update on public.students
  for each row execute function public.set_updated_at();

create trigger courses_audit
  after insert or update or delete on public.courses
  for each row execute function public.audit_trigger();
create trigger academic_sessions_audit
  after insert or update or delete on public.academic_sessions
  for each row execute function public.audit_trigger();
create trigger batches_audit
  after insert or update or delete on public.batches
  for each row execute function public.audit_trigger();
create trigger students_audit
  after insert or update or delete on public.students
  for each row execute function public.audit_trigger();

-- Students a signed-in user may see: their own record, and their children's as guardian.
-- The phone is read from the live auth user, not the token, and counts only once it has
-- been confirmed by OTP; deleted, banned and anonymous users get nothing.
-- Archived students are hidden.
create function public.my_student_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
  from auth.users u
  cross join lateral (select public.normalize_bd_phone(u.phone) as phone) me
  join public.students s on s.phone = me.phone or s.guardian_phone = me.phone
  where u.id = auth.uid()
    and u.phone_confirmed_at is not null
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until < now())
    and not coalesce(u.is_anonymous, false)
    and me.phone is not null
    and s.status <> 'archived'
$$;
