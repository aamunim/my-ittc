-- Found while going over the other payments again:
--  * a former student's name, number and details can be corrected, and dues written for the wrong person removed;
--  * the receipt check page says what the money was for;
--  * the app gets the names of services in English too, as the rest of its receipts' words are;
--  * "last paid" in the dues report is the last course fee.

-- Correct a former student. Only for those who may change a student's details.
create function public.correct_former_student(
  p_student_id uuid, p_name text, p_phone text, p_roll text default null, p_course text default null,
  p_session text default null, p_another boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.students;
  v_name text;
  v_phone text := public.normalize_bd_phone(p_phone);
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_name := left(public._require_text(p_name, 'name_required'), 120);
  if v_phone is null then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  -- The same lock as when one is added.
  perform pg_advisory_xact_lock(hashtextextended('former-student:' || v_phone, 0));
  select * into s from public.students where id = p_student_id and former for update;
  if not found then
    raise exception 'student_not_found' using errcode = 'P0002';
  end if;
  if v_phone is distinct from s.phone and not coalesce(p_another, false)
     and exists (select 1 from public.students x where x.phone = v_phone and x.id <> s.id and (x.former or x.status <> 'archived')) then
    raise exception 'phone_known' using errcode = 'P0001';
  end if;
  update public.students set full_name = v_name, phone = v_phone where id = s.id;
  update public.former_students
  set roll = nullif(btrim(left(p_roll, 40)), ''), course = nullif(btrim(left(p_course, 80)), ''),
      session = nullif(btrim(left(p_session, 40)), '')
  where student_id = s.id;
end
$$;
revoke execute on function public.correct_former_student(uuid, text, text, text, text, text, boolean) from public, anon;
grant execute on function public.correct_former_student(uuid, text, text, text, text, text, boolean) to authenticated;

-- A total of 0 takes the dues away again (written for the wrong person), while nothing has been paid of them.
create or replace function public.set_former_due(p_student_id uuid, p_total numeric, p_source text)
returns numeric
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.former_students;
  v_source text;
  v_paid numeric;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier');
  if p_total is distinct from 0 then
    v_source := left(public._require_text(p_source, 'source_required'), 200);
    perform public._check_amount(p_total);
  end if;
  perform 1 from public.students s where s.id = p_student_id and s.former for update;
  if not found then
    raise exception 'student_not_found' using errcode = 'P0002';
  end if;
  select * into f from public.former_students where student_id = p_student_id for update;
  if f.due_total is not null then
    if not public.has_staff_role('super_admin', 'accounts') then
      raise exception 'due_already_set' using errcode = '42501';
    end if;
    v_paid := f.due_total - public._former_due_left(p_student_id);
    if p_total < v_paid then
      raise exception 'below_paid' using errcode = 'P0001', detail = format('paid=%s', v_paid);
    end if;
  end if;
  if p_total = 0 then
    if f.due_total is null then
      raise exception 'invalid_amount' using errcode = '22023';
    end if;
    -- As if it had never been written; the audit log keeps it.
    update public.former_students
    set due_total = null, due_source = null, due_by = null, due_at = null
    where student_id = p_student_id;
    return null;
  end if;
  update public.former_students
  set due_total = p_total, due_source = v_source, due_by = auth.uid(), due_at = now()
  where student_id = p_student_id;
  return public._former_due_left(p_student_id);
end
$$;

-- The public receipt check, now with what the money was for.
drop function public.verify_receipt(text);
create function public.verify_receipt(p_token text)
 RETURNS TABLE(receipt_no text, kind public.receipt_kind, amount numeric, issued_on date, cancelled boolean, refunded_amount numeric, student_name text, purpose text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select
    r.receipt_no,
    r.kind,
    r.amount,
    (r.received_at at time zone 'Asia/Dhaka')::date,
    r.cancelled_at is not null,
    coalesce((
      select sum(x.amount) from public.receipts x where x.refund_of = r.id and x.cancelled_at is null
    ), 0)::numeric,
    -- First word in full, the rest as initials: 'Abdur Rahman Khan' -> 'Abdur R. K.'
    (
      select string_agg(case when w.n = 1 then w.word else left(w.word, 1) || '.' end, ' ' order by w.n)
      from unnest(regexp_split_to_array(btrim(s.full_name), '\s+')) with ordinality as w(word, n)
    ),
    r.purpose
  from public.receipts r
  join public.students s on s.id = r.student_id
  where p_token ~ '^[0-9a-f]{32}$'
    and r.verify_token = p_token
$$;
revoke execute on function public.verify_receipt(text) from public;
grant execute on function public.verify_receipt(text) to anon, authenticated;

-- "Last paid" next to course dues is the last course fee, not a certificate.
create or replace function public.report_dues(p_course_id uuid DEFAULT NULL::uuid, p_batch_id uuid DEFAULT NULL::uuid, p_overdue_only boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_today date := public.today_dhaka();
  v_result jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');

  with owing as (
    select s.id, s.student_code, s.full_name, s.phone, s.guardian_phone, s.course_id, s.batch_id, b.balance
    from public.students s
    join public.student_balances b on b.student_id = s.id
    where s.status <> 'archived' and b.balance > 0
      and (p_course_id is null or s.course_id = p_course_id)
      and (p_batch_id is null or s.batch_id = p_batch_id)
  ),
  inst as (
    select i.student_id,
      sum(i.balance) filter (where i.status = 'overdue') as late,
      sum(i.balance) filter (where i.status = 'overdue' and i.due_on < v_today - 30) as late30,
      sum(i.balance) filter (where i.status <> 'overdue' and i.due_on <= v_today + 7) as soon,
      min(i.due_on) filter (where i.status = 'overdue') as oldest
    from public.installment_balances i
    where i.balance > 0 and i.student_id in (select id from owing)
    group by i.student_id
  ),
  rows as (
    select o.*,
      least(coalesce(n.late, 0), o.balance) as overdue,
      least(coalesce(n.late30, 0), o.balance) as overdue30,
      least(coalesce(n.soon, 0), o.balance) as due_soon,
      n.oldest,
      (select max(x.received_at) from public.receipts x
        where x.student_id = o.id and x.kind = 'payment' and x.purpose = 'fee' and x.cancelled_at is null) as last_paid_at
    from owing o left join inst n on n.student_id = o.id
  ),
  picked as (
    select * from rows where not coalesce(p_overdue_only, false) or overdue > 0
  )
  select jsonb_build_object(
    'today', v_today,
    'totals', (
      select jsonb_build_object(
        'due', coalesce(sum(p.balance), 0), 'students', count(*),
        'overdue', coalesce(sum(p.overdue), 0), 'overdue_students', count(*) filter (where p.overdue > 0),
        'overdue30', coalesce(sum(p.overdue30), 0), 'overdue30_students', count(*) filter (where p.overdue30 > 0),
        'due_soon', coalesce(sum(p.due_soon), 0), 'due_soon_students', count(*) filter (where p.due_soon > 0)
      )
      from picked p
    ),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', p.id, 'student_code', p.student_code, 'full_name', p.full_name,
          'phone', p.phone, 'guardian_phone', p.guardian_phone,
          'course', c.name, 'batch', bt.name,
          'balance', p.balance, 'overdue', p.overdue, 'oldest_due_on', p.oldest, 'last_paid_at', p.last_paid_at)
        order by p.oldest nulls last, p.overdue desc, p.balance desc, p.student_code)
      from picked p
      left join public.courses c on c.id = p.course_id
      left join public.batches bt on bt.id = p.batch_id
    ), '[]'::jsonb)
  )
  into v_result;
  return v_result;
end
$$;

-- The names in English; the Bangla ones go along for an app set to Bangla.
create or replace function public.app_receipts(p_student_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  s public.students := public._app_student(p_student_id);
  v_site text := (select a.public_site_url from public.app_settings a);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'receipt_no', r.receipt_no,
        'kind', r.kind,
        'purpose', r.purpose,
        'amount', r.amount,
        'method', r.method,
        'received_at', r.received_at,
        'cancelled', r.cancelled_at is not null,
        -- The public check page the receipt's QR opens.
        'verify_url', case when v_site is not null then v_site || '/verify/' || r.verify_token end,
        'lines', case when r.purpose <> 'fee' then coalesce((
          select jsonb_agg(jsonb_build_object('label', case r.purpose when 'old_due' then 'Earlier dues' else 'Services and other' end,
                                              'fee_head', i.name_en, 'fee_head_bn', i.name_bn, 'amount', i.amount) order by i.line)
          from public.receipt_items i where i.receipt_id = r.id
        ), '[]'::jsonb) else coalesce((
          select jsonb_agg(jsonb_build_object('label', l.label, 'fee_head', l.fee_head, 'amount', l.amount)
                           order by l.due_on, l.fee_head)
          from (
            select i.label, i.due_on, h.name_bn as fee_head, sum(e.amount) as amount
            from public.ledger_entries e
            join public.student_installments i on i.id = e.installment_id
            join public.fee_heads h on h.id = e.fee_head_id
            where e.receipt_id = r.id and not e.is_reversal
            group by i.label, i.due_on, h.name_bn
          ) l
        ), '[]'::jsonb) end
      ) order by r.received_at desc, r.receipt_no desc)
    from public.receipts r
    where r.student_id = s.id
  ), '[]'::jsonb);
end
$$;
