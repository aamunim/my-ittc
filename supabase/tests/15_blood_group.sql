-- Blood group: only the eight groups; accounts may set it.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
update public.students set blood_group = 'AB+' where student_code = 'GWC-0001';
select tests.eq((select blood_group from public.students where student_code = 'GWC-0001'), 'AB+', 'accounts sets a blood group');
select tests.throws($$update public.students set blood_group = 'C+' where student_code = 'GWC-0001'$$, '%check%', 'only real groups');
select tests.logout();

\echo '15_blood_group: ok'
