-- The student app's API, part three: profile, digital ID card, account statement, and the next
-- late fee of each installment.
--
-- Each function is asked by app-api as the signed-in student (their own token) and first checks,
-- through _app_student, that the student is one of theirs; anyone else gets not_found.

-- ---------------------------------------------------------------------------
-- Profile
-- ---------------------------------------------------------------------------

-- Who the student is, as the office has it. Read only: changes go through the office.
create function public.app_profile(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.students := public._app_student(p_student_id);
begin
  return jsonb_build_object(
    'id', s.id,
    'student_code', s.student_code,
    'full_name', s.full_name,
    'phone', s.phone,
    'guardian_name', s.guardian_name,
    'guardian_phone', s.guardian_phone,
    'blood_group', s.blood_group,
    'admitted_on', s.admitted_on,
    'status', s.status,
    'course', (select c.name from public.courses c where c.id = s.course_id),
    'batch', (select b.name from public.batches b where b.id = s.batch_id),
    'session', (
      select x.name from public.batches b join public.academic_sessions x on x.id = b.academic_session_id
      where b.id = s.batch_id
    ),
    'campus', (select c.name from public.campuses c where c.id = s.campus_id),
    -- The photo itself comes from /v1/students/<id>/photo; this names the current one, so the
    -- app knows when its saved copy is old.
    'photo', case when s.photo_path is not null then md5(s.photo_path) end
  );
end
$$;

-- Where the student's photo is in Storage (null: none). app-api reads the file with the
-- student's own token, which Storage checks again (student_photos_read).
create function public.app_photo_path(p_student_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select (public._app_student(p_student_id)).photo_path
$$;

-- ---------------------------------------------------------------------------
-- Digital ID card
-- ---------------------------------------------------------------------------

-- The student's ID card as the office printed it. status:
--   none      no card issued yet (the office prints the first one)
--   valid     the live card, student studying
--   inactive  the live card, but the student is not studying now
--   revoked   the last card was cancelled (lost, damaged, details changed) and no new one yet
-- token is the card's QR (the same as on the printed card, which opens /c/<token>); only for
-- a live card.
create function public.app_id_card(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.students := public._app_student(p_student_id);
  c public.student_cards;
  d jsonb := coalesce((select x.config from public.id_card_design x), '{}'::jsonb);
  v_site text := (select a.public_site_url from public.app_settings a);
begin
  select * into c from public.student_cards x
  where x.student_id = s.id
  order by (x.revoked_at is null) desc, x.serial desc
  limit 1;
  return jsonb_build_object(
    'status', case
      when c.id is null then 'none'
      when c.revoked_at is not null then 'revoked'
      when s.status <> 'active' then 'inactive'
      else 'valid'
    end,
    'serial', c.serial,
    'issued_on', (c.issued_at at time zone 'Asia/Dhaka')::date,
    'verify_url', case when c.id is not null and c.revoked_at is null and v_site is not null then v_site || '/c/' || c.token end,
    'color', case when d ->> 'color' ~ '^#[0-9a-fA-F]{6}$' then d ->> 'color' end,
    'valid_until', nullif(btrim(coalesce(d ->> 'valid_until', '')), '')
  );
end
$$;

-- ---------------------------------------------------------------------------
-- Account statement
-- ---------------------------------------------------------------------------

-- Every entry of the student's ledger, oldest first, the way the panel's statement shows them:
-- entries written together are one line (a payment or refund by its receipt, a charge or
-- discount by the moment it was written), each with what it added or took off and the balance
-- after it. kind: charge | late_fee | discount | payment | refund.
create function public.app_statement(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.students := public._app_student(p_student_id);
begin
  return jsonb_build_object(
    'totals', (
      select jsonb_build_object(
        'charged', b.charged,
        'discounted', b.discounted,
        'paid', b.paid - b.refunded,
        'balance', b.balance
      )
      from public.student_balances b where b.student_id = s.id
    ),
    'lines', coalesce((
      with e as (
        select e.*,
          exists (select 1 from public.late_fee_charges l where l.entry_id = coalesce(e.reverses_id, e.id)) as late
        from public.ledger_entries e
        where e.student_id = s.id
      ),
      g as (
        select
          min(e.seq) as ord,
          min(e.entry_date) as entry_date,
          (array_agg(e.kind::text order by e.seq))[1] as kind,
          bool_or(e.late) as late,
          bool_or(e.is_reversal) as reversal,
          sum(e.signed_amount) as signed,
          (array_agg(e.receipt_id order by e.seq))[1] as receipt_id,
          string_agg(distinct i.label, ', ') as installments,
          string_agg(distinct coalesce(nullif(h.name_en, ''), h.name_bn), ', ') as heads
        from e
        join public.student_installments i on i.id = e.installment_id
        join public.fee_heads h on h.id = e.fee_head_id
        group by case
          when e.receipt_id is not null then 'r:' || e.receipt_id::text || ':' || e.is_reversal::text
          else 'm:' || e.created_at::text || ':' || e.kind::text || ':' || e.late::text || ':' || e.is_reversal::text
        end
      ),
      b as (
        select g.*, sum(g.signed) over (order by g.ord) as running from g
      )
      select jsonb_agg(jsonb_build_object(
          'date', g.entry_date,
          'kind', case when g.kind = 'charge' and g.late then 'late_fee' else g.kind end,
          'reversal', g.reversal,
          'installments', g.installments,
          'heads', g.heads,
          'receipt_no', r.receipt_no,
          'method', r.method,
          'debit', greatest(g.signed, 0),
          'credit', greatest(-g.signed, 0),
          'balance', g.running
        ) order by g.ord)
      from b g
      left join public.receipts r on r.id = g.receipt_id
    ), '[]'::jsonb)
  );
end
$$;

-- ---------------------------------------------------------------------------
-- The next late fee of each installment
-- ---------------------------------------------------------------------------

-- Whether a late fee exemption covers this student on this plan and course (the same reasons as
-- _late_fee_candidates).
create function public._late_fee_exempt(p_student_id uuid, p_fee_plan_id uuid, p_course_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from public.late_fee_exemptions x where x.student_id = p_student_id)
    or exists (select 1 from public.late_fee_exemptions x where x.fee_plan_id = p_fee_plan_id)
    or exists (select 1 from public.late_fee_exemptions x where x.course_id = p_course_id)
    or exists (
      select 1 from public.late_fee_exemptions x
      join public.discount_rule_uses u on u.rule_id = x.discount_rule_id and u.student_id = p_student_id
      left join public.approvals ap on ap.id = u.approval_id
      where ap.id is null or ap.status in ('pending', 'approved')
    )
$$;

revoke execute on function public._late_fee_exempt(uuid, uuid, uuid) from public, anon, authenticated;

-- For each installment still owing, the next late fee step the nightly run would charge and the
-- first day it would (it charges once due_on + days has passed). Only a hint for the app: the
-- run decides.
create function public._app_late_fees(p_student_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with a as (select * from public.app_settings limit 1),
  s as (select * from public.students where id = p_student_id),
  i as (
    select b.installment_id, b.due_on, si.fee_plan_id,
      exists (select 1 from public.late_fee_charges c where c.installment_id = b.installment_id and c.tier = 1) as t1,
      exists (
        select 1 from public.late_fee_charges c
        where c.installment_id = b.installment_id and c.tier = 1
          and not exists (select 1 from public.ledger_entries r where r.reverses_id = c.entry_id)
      ) as t1_stands,
      exists (select 1 from public.late_fee_charges c where c.installment_id = b.installment_id and c.tier = 2) as t2
    from public.installment_balances b
    join public.student_installments si on si.id = b.installment_id
    where b.student_id = p_student_id and b.balance > 0 and b.status <> 'cancelled'
      and exists (
        select 1 from public.ledger_entries e
        where e.installment_id = b.installment_id and e.kind = 'charge' and not e.is_reversal
          and e.fee_head_id <> (select id from public.fee_heads where code = 'OPENING')
      )
  )
  select coalesce(jsonb_agg(x.v), '[]'::jsonb)
  from (
    select jsonb_build_object(
        'installment_id', i.installment_id,
        'amount', case when not i.t1 then a.late_fee_amount else a.late_fee_tier2_amount end,
        'from', i.due_on + (case when not i.t1 then a.late_fee_grace_days else a.late_fee_tier2_days end) + 1
      ) as v
    from i, a, s
    where a.late_fee_enabled and a.late_fee_since is not null and i.due_on >= a.late_fee_since
      and s.status = 'active'
      and (select id from public.fee_heads where code = 'LATE_FEE') is not null
      and (
        (not i.t1 and a.late_fee_amount > 0)
        or (i.t1_stands and not i.t2 and a.late_fee_tier2_amount > 0)
      )
      and not public._late_fee_exempt(s.id, i.fee_plan_id, s.course_id)
  ) x
$$;

revoke execute on function public._app_late_fees(uuid) from public, anon, authenticated;

-- app_fees, plus today's date in Dhaka (so the app counts days by the office's calendar, not
-- the phone's) and late_fees: [{ installment_id, amount, from }].
alter function public.app_fees(uuid) rename to _app_fees_base;
revoke execute on function public._app_fees_base(uuid) from public, anon, authenticated;

create function public.app_fees(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v jsonb := public._app_fees_base(p_student_id);
begin
  return v || jsonb_build_object(
    'today', public.today_dhaka(),
    'late_fees', public._app_late_fees(p_student_id)
  );
end
$$;

revoke execute on function public.app_fees(uuid) from public, anon;
revoke execute on function public.app_profile(uuid) from public, anon;
revoke execute on function public.app_photo_path(uuid) from public, anon;
revoke execute on function public.app_id_card(uuid) from public, anon;
revoke execute on function public.app_statement(uuid) from public, anon;
grant execute on function public.app_fees(uuid) to authenticated;
grant execute on function public.app_profile(uuid) to authenticated;
grant execute on function public.app_photo_path(uuid) to authenticated;
grant execute on function public.app_id_card(uuid) to authenticated;
grant execute on function public.app_statement(uuid) to authenticated;
