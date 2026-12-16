-- A student's blood group, optional; shown on the student page and, if chosen, on ID cards.
alter table public.students
  add column blood_group text check (blood_group in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'));
grant insert (blood_group), update (blood_group) on public.students to authenticated;
