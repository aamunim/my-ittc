-- Student photos: the bucket's rules and students.photo_path.

\set QUIET on
set client_min_messages = warning;

select tests.keep('photo_student', (select id from public.students order by student_code limit 1));
select tests.ok((select not public from storage.buckets where id = 'student-photos'), 'the bucket is private');

-- A viewer sees photos but cannot add one.
select tests.login('00000000-0000-0000-0000-0000000000a5'); -- viewer
select tests.throws(format($q$insert into storage.objects (bucket_id, name) values ('student-photos', %L)$q$,
  tests.id('photo_student') || '/' || gen_random_uuid() || '.jpg'), '%row-level security%', 'a viewer cannot upload');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
create temp table t_p as select tests.id('photo_student') || '/' || gen_random_uuid() || '.jpg' as name;
insert into storage.objects (bucket_id, name) select 'student-photos', name from t_p;
select tests.eq((select count(*) from storage.objects where name = (select name from t_p)), 1::bigint, 'accounts uploads into the student folder');
select tests.throws(format($q$insert into storage.objects (bucket_id, name) values ('student-photos', %L)$q$,
  gen_random_uuid() || '/' || gen_random_uuid() || '.jpg'), '%row-level security%', 'no folder for a student who does not exist');
select tests.throws(format($q$insert into storage.objects (bucket_id, name) values ('student-photos', %L)$q$,
  tests.id('photo_student') || '/x.png'), '%row-level security%', 'only the expected file name');

update public.students set photo_path = (select name from t_p) where id = tests.id('photo_student');
select tests.eq((select photo_path from public.students where id = tests.id('photo_student')), (select name from t_p), 'photo_path set');
select tests.throws(format($q$update public.students set photo_path = %L where id = %L$q$,
  gen_random_uuid() || '/' || gen_random_uuid() || '.jpg', tests.id('photo_student')), '%students_photo_path_check%',
  'photo_path must be in the student own folder');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier: staff, sees it
select tests.eq((select count(*) from storage.objects where name = (select name from t_p)), 1::bigint, 'staff can see photos');
delete from storage.objects where name = (select name from t_p);
select tests.eq((select count(*) from storage.objects where name = (select name from t_p)), 1::bigint, 'a cashier cannot remove one');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2');
update public.students set photo_path = null where id = tests.id('photo_student');
delete from storage.objects where name = (select name from t_p);
select tests.eq((select count(*) from storage.objects where name = (select name from t_p)), 0::bigint, 'accounts removes it');
select tests.logout();

-- Someone who is neither staff nor that student sees nothing.
select tests.login('00000000-0000-0000-0000-0000000000b9');
select tests.eq((select count(*) from storage.objects where bucket_id = 'student-photos'), 0::bigint, 'outsiders see nothing');
select tests.logout();

\echo '12_student_photos: ok'
