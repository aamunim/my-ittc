-- Fee amounts covered in the students' app.
--
-- Who looks over a student's shoulder, or borrows the phone for a moment, should not learn what that
-- student pays in all. While app_hide_fees is on, the app shows no totals, covers each amount until the
-- phone's own lock is opened, and blocks screenshots there. Off: the app as it was before. The rule goes
-- with the fees and the statement, so that the app, its kept copy and its notices all follow the same one.

alter table public.app_settings add column app_hide_fees boolean not null default true;
comment on column public.app_settings.app_hide_fees is
  'The students'' app shows no totals and covers the amounts; receipts are printed without the balance.';
grant update (app_hide_fees) on public.app_settings to authenticated;

CREATE OR REPLACE FUNCTION public.app_fees(p_student_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v jsonb := public._app_fees_base(p_student_id);
begin
  return v || jsonb_build_object(
    'today', public.today_dhaka(),
    'hide_fees', (select a.app_hide_fees from public.app_settings a),
    'late_fees', public._app_late_fees(p_student_id)
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.app_statement(p_student_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s public.students := public._app_student(p_student_id);
begin
  return jsonb_build_object(
    'hide_fees', (select a.app_hide_fees from public.app_settings a),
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
$function$;
