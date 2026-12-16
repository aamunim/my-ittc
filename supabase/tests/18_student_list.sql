-- The students page's list view.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a5'); -- viewer: any staff may read it
select tests.eq((select count(*) from public.student_list), (select count(*) from public.students), 'every student');
select tests.eq((select count(*) from public.student_list l join public.student_balances b on b.student_id = l.id where l.balance <> b.balance), 0::bigint, 'balance as the balance view');
select tests.eq((select count(*) from public.student_list where overdue), (
  select count(distinct student_id) from public.installment_balances where status = 'overdue'), 'overdue flag');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000b9'); -- not staff: no one else's rows
select tests.eq((select count(*) from public.student_list where id not in (select public.my_student_ids())), 0::bigint, 'only own rows');
select tests.logout();

select tests.login_anon();
select tests.throws($$select 1 from public.student_list$$, 'permission denied%', 'not for anon');
select tests.logout();

\echo '18_student_list: ok'
