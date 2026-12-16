-- Receipt designer: versions, which template a receipt gets, and who may save.

\set QUIET on
set client_min_messages = warning;

-- A student of the test course who still owes something.
select tests.keep('tpl_course_student', (select id from public.students where course_id = tests.id('course') and status = 'active'
  and public._payable(id) >= 10 limit 1));
select tests.ok(tests.id('tpl_course_student') is not null, 'a course student to pay');

select tests.login('00000000-0000-0000-0000-0000000000a4'); -- cashier
select tests.throws($$select public.save_receipt_template(null, 'X', null, false, '{"paper":"a5"}')$$, 'permission denied%',
  'a cashier cannot save a template');
select tests.logout();

-- No template yet: new receipts carry none (the panel draws its built-in design).
select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts
create temp table t_r as select (public.record_payment(tests.id('lf_late'), 10, 'cash') ->> 'receipt_id')::uuid as id;
select tests.eq((select template_version_id from public.receipts where id = (select id from t_r)), null::uuid, 'no template: none stamped');

select tests.throws($$select public.save_receipt_template(null, 'X', null, false, '{"paper":"a3"}')$$, 'invalid_config', 'paper is checked');
select tests.throws($$select public.save_receipt_template(null, ' ', null, false, '{"paper":"a5"}')$$, 'name_required', 'a name is needed');
do $$
declare
  a jsonb := public.save_receipt_template(null, 'সাধারণ', null, false, '{"paper":"a5","title":"এক"}');
  b jsonb;
begin
  perform tests.eq((a ->> 'is_default')::boolean, true, 'the first template becomes the default');
  perform tests.eq((a ->> 'version')::int, 1, 'version 1');
  b := public.save_receipt_template((a ->> 'template_id')::uuid, 'সাধারণ', null, true, '{"paper":"thermal80","title":"দুই"}');
  perform tests.eq((b ->> 'version')::int, 2, 'saving again makes version 2');
  perform tests.eq((select paper from public.receipt_templates where id = (a ->> 'template_id')::uuid), 'thermal80', 'paper follows');
  perform tests.eq((select count(*) from public.receipt_template_versions where template_id = (a ->> 'template_id')::uuid), 2::bigint,
    'version 1 is kept');
  perform tests.keep('tpl_default', (a ->> 'template_id')::uuid);
  perform tests.keep('tpl_default_v2', (b ->> 'version_id')::uuid);
end $$;
select tests.throws(format($q$update public.receipt_template_versions set config = '{}' where id = %L$q$, tests.id('tpl_default_v2')),
  '%', 'versions never change');

-- New receipts get the version in force; the old receipt keeps its (none).
create temp table t_r2 as select (public.record_payment(tests.id('lf_late'), 10, 'cash') ->> 'receipt_id')::uuid as id;
select tests.eq((select template_version_id from public.receipts where id = (select id from t_r2)), tests.id('tpl_default_v2'),
  'a new receipt gets the default template latest version');
select tests.eq((select template_version_id from public.receipts where id = (select id from t_r)), null::uuid, 'older receipt unchanged');

-- A course's own template wins for its students.
do $$
declare
  c jsonb;
  r uuid;
begin
  c := public.save_receipt_template(null, 'কোর্সের', tests.id('course'), false, '{"paper":"a4"}');
  perform tests.eq((c ->> 'is_default')::boolean, false, 'a course template is not the default');
  perform tests.throws(format($q$select public.save_receipt_template(null, 'আরেকটা', %L, false, '{"paper":"a4"}')$q$, tests.id('course')),
    'template_conflict', 'one active template per course');
  perform tests.throws(format($q$select public.save_receipt_template(null, 'ডিফল্ট', %L, true, '{"paper":"a4"}')$q$, tests.id('course')),
    'default_has_no_course', 'the default is for every course');
  r := (public.record_payment(tests.id('tpl_course_student'), 10, 'cash') ->> 'receipt_id')::uuid;
  perform tests.eq((select template_version_id from public.receipts where id = r), (c ->> 'version_id')::uuid,
    'the course template wins');
end $$;
select tests.logout();

\echo '11_receipt_designer: ok'
