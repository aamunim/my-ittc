-- course_overview: the numbers of the courses page. Runs after 01-29 and reuses their data.
-- The main promise: its totals agree with report_dues and the students table.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000b9');
select tests.throws($$select * from public.course_overview()$$, 'permission denied%', 'a non-staff user gets no overview');
select tests.logout();
select tests.login('00000000-0000-0000-0000-0000000000a4', 'aal1');
select tests.throws($$select * from public.course_overview()$$, 'permission denied%', 'staff without 2FA get no overview');
select tests.logout();
select tests.login_anon();
select tests.throws($$select * from public.course_overview()$$, 'permission denied%', 'anon gets no overview');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier

do $$
declare
  r jsonb := public.report_dues();
  n int;
  rows int;
begin
  perform tests.eq((select coalesce(sum(due), 0) from public.course_overview()), (r -> 'totals' ->> 'due')::numeric,
    'the dues add up to report_dues');
  perform tests.eq((select coalesce(sum(overdue), 0) from public.course_overview()), (r -> 'totals' ->> 'overdue')::numeric,
    'the overdue parts add up to report_dues');
  select count(*) into n from public.students where status <> 'archived';
  perform tests.eq((select coalesce(sum(students), 0)::int from public.course_overview()), n,
    'every student who is not archived is counted once');
  select count(*) into n from public.students where status = 'active';
  perform tests.eq((select coalesce(sum(active), 0)::int from public.course_overview()), n, 'active students are counted');
  select count(distinct (course_id, batch_id)) into rows from public.students where status <> 'archived';
  perform tests.eq((select count(*)::int from public.course_overview()), rows, 'one row per course and batch');
  perform tests.ok(not exists (select 1 from public.course_overview() where overdue > due), 'overdue never above what is owed');
  perform tests.ok(not exists (select 1 from public.course_overview() where due < 0), 'no negative dues');
end
$$;

select tests.logout();
