-- Approving less, questions and answers on a request.

\set QUIET on
set client_min_messages = warning;

select tests.login('00000000-0000-0000-0000-0000000000a2'); -- accounts, asks
do $$
declare v uuid; j jsonb;
begin
  insert into public.students (student_code, full_name) values ('APF-0001', 'Follow One') returning id into v;
  perform tests.keep('fs1', v);
  perform public.add_charge(v, (select id from public.fee_heads where code = 'TUITION'), 10000, null, 'Course fee', public.today_dhaka() + 30);
  j := public.give_discount(v, greatest(4000, (select discount_approval_threshold + 1 from public.app_settings)), 'Hardship');
  perform tests.eq(j ->> 'status', 'pending_approval', 'waits');
  perform tests.keep('fa1', (j ->> 'approval_id')::uuid);
  -- Above whatever threshold earlier tests left.
  j := public.give_discount(v, (select discount_approval_threshold + 1 from public.app_settings), 'Sibling');
  perform tests.keep('fa2', (j ->> 'approval_id')::uuid);
end $$;
select tests.throws($$select public.ask_approval(tests.id('fa1'), 'Why?')$$, 'cannot_approve_own_request', 'not on own request');
select tests.throws($$select public.answer_approval(tests.id('fa1'), 'x')$$, 'no_open_question', 'nothing to answer yet');
select tests.logout();

-- Another accounts user asks; only one open question at a time.
select tests.login('00000000-0000-0000-0000-0000000000a3');
select public.ask_approval(tests.id('fa1'), '  Papers?  ');
select tests.ok((select question_open from public.approvals where id = tests.id('fa1')), 'question open');
select tests.eq((select body from public.approval_messages where approval_id = tests.id('fa1')), 'Papers?', 'question kept, trimmed');
select tests.throws($$select public.ask_approval(tests.id('fa1'), 'Again?')$$, 'question_open', 'one at a time');
select tests.throws($$select public.ask_approval(tests.id('fa1'), '  ')$$, 'invalid_message', 'empty refused');
select tests.throws($$select public.answer_approval(tests.id('fa1'), 'x')$$, 'approval_not_found', 'only the asker answers');
select tests.throws($$insert into public.approval_messages (approval_id, author, kind, body) values (tests.id('fa1'), auth.uid(), 'question', 'x')$$,
  'permission denied%', 'only through the functions');
select tests.logout();

select tests.login('00000000-0000-0000-0000-0000000000a2');
select public.answer_approval(tests.id('fa1'), 'Will bring them');
select tests.ok(not (select question_open from public.approvals where id = tests.id('fa1')), 'answered, back to deciders');
select tests.eq((select array_agg(kind order by created_at) from public.approval_messages where approval_id = tests.id('fa1')),
  array['question', 'answer'], 'thread');
select tests.logout();

-- Approve less: 4000 asked, 3000 given.
select tests.login('00000000-0000-0000-0000-0000000000a3');
select tests.throws($$select public.decide_approval(tests.id('fa1'), true, null, 5000)$$, 'invalid_amount', 'not more than asked');
select tests.throws($$select public.decide_approval(tests.id('fa1'), true, null, 0)$$, 'invalid_amount', 'positive');
select tests.throws($$select public.decide_approval(tests.id('fa1'), false, null, 100)$$, 'partial_not_allowed', 'only with approval');
select tests.eq(public.decide_approval(tests.id('fa1'), true, 'part', 3000) ->> 'status', 'approved', 'approved less');
select tests.eq((select approved_amount from public.approvals where id = tests.id('fa1')), 3000.00, 'approved amount kept');
select tests.eq((select amount from public.approvals where id = tests.id('fa1')), 4000.00, 'asked amount kept');
select tests.eq((select sum(amount) from public.ledger_entries where approval_id = tests.id('fa1')), 3000.00, 'discount of 3000 applied');

-- Asking and then deciding closes the question; the full amount leaves approved_amount empty.
select public.ask_approval(tests.id('fa2'), 'Which sibling?');
select public.decide_approval(tests.id('fa2'), true, null, (select amount from public.approvals where id = tests.id('fa2')));
select tests.ok((select approved_amount is null and not question_open from public.approvals where id = tests.id('fa2')), 'full amount, question closed');
select tests.throws($$select public.ask_approval(tests.id('fa2'), 'x')$$, 'approval_not_pending', 'no questions after deciding');
select tests.logout();

-- Cashiers cannot ask.
select tests.login('00000000-0000-0000-0000-0000000000a4');
select tests.throws($$select public.ask_approval(tests.id('fa2'), 'x')$$, 'permission denied', 'cashier cannot ask');
select tests.logout();

\echo '21_approval_followups: ok'
