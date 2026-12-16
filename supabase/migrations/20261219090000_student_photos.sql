-- Student photos, kept in a private Storage bucket.
--
-- Each photo is one small JPEG (the admin panel crops and shrinks it in the browser to
-- 300 x 360) at '<student id>/<random uuid>.jpg'. A new photo gets a new name, so a cached
-- old one is never shown in its place; students.photo_path points at the current one and the
-- panel removes the old file after the switch.
--
-- Staff see photos (through short-lived signed links); a student signed in to the app sees
-- their own. Super admins and accounts, who may edit students, add and remove them.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('student-photos', 'student-photos', false, 204800, array['image/jpeg'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- photo_path must name a file in this student's folder (or be empty).
alter table public.students
  add constraint students_photo_path_check
  check (photo_path is null or photo_path ~ ('^' || id::text || '/[0-9a-f-]{36}\.jpg$'));

create policy student_photos_read on storage.objects for select to authenticated
  using (
    bucket_id = 'student-photos'
    and (
      (select public.is_staff())
      or (storage.foldername(name))[1] in (select s::text from public.my_student_ids() s)
    )
  );

-- Only into an existing student's folder, under the name pattern above.
create policy student_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'student-photos'
    and (select public.has_staff_role('super_admin', 'accounts'))
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'
    and exists (select 1 from public.students st where st.id::text = (storage.foldername(name))[1])
  );

create policy student_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'student-photos' and (select public.has_staff_role('super_admin', 'accounts')));
