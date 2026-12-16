-- MY ITTC: bringing students already on a fee plan up to its latest version.
--
-- A student's installments from a plan are matched to the plan's installments by position (the
-- plan's first with items <-> the student's first from that plan). For each matched pair, each
-- fee head's charges move to the plan's amount: more is charged as the difference; less is
-- charged anew at the plan's amount and the old charges are reversed. Installments the plan
-- gained are added; ones it lost go to zero. With p_dates the due date follows the plan too,
-- but only where the plan's date for that installment changed since the version the student
-- has (so a due date moved by hand for one student stays). Only the heads of the plan's
-- installment (then or now) change; a charge added by hand to the same installment stays.
--
-- Never touched: students who are not active, installments already due (before today), and in
-- mode 'untouched' (the default) any installment with a payment, discount, refund or late fee
-- on it. In mode 'partial' such installments change too, as long as no head goes below what was
-- already paid on it. One installment is changed whole or not at all.
--
-- Rows written by an update carry ledger_entries.plan_update_id; they are not discounts, so
-- they do not count towards the discount approval threshold.

create table public.plan_updates (
  id uuid primary key default gen_random_uuid(),
  fee_plan_id uuid not null references public.fee_plans (id),
  version integer not null,
  mode text not null check (mode in ('untouched', 'partial')),
  dates boolean not null,
  students integer not null default 0,
  installments integer not null default 0,
  amount_change numeric(12, 2) not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

-- Audited once its figures are in (apply_plan_update fills them at the end).
create trigger plan_updates_audit
  after update on public.plan_updates
  for each row execute function public.audit_trigger();

alter table public.plan_updates enable row level security;
revoke all on public.plan_updates from anon, authenticated;
grant select on public.plan_updates to authenticated;
create policy plan_updates_read on public.plan_updates for select to authenticated
  using ((select public.is_staff()));

-- The plan version each student was last brought to (none: the version when they got the plan).
create table public.student_plan_versions (
  student_id uuid not null references public.students (id),
  fee_plan_id uuid not null references public.fee_plans (id),
  version integer not null,
  updated_at timestamptz not null default now(),
  primary key (student_id, fee_plan_id)
);

alter table public.student_plan_versions enable row level security;
revoke all on public.student_plan_versions from anon, authenticated;
grant select on public.student_plan_versions to authenticated;
create policy student_plan_versions_read on public.student_plan_versions for select to authenticated
  using ((select public.is_staff()));

alter table public.ledger_entries
  add column plan_update_id uuid references public.plan_updates (id);

create or replace function public._direct_reductions_recent(p_student_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(e.amount), 0)
  from public.ledger_entries e
  where e.student_id = p_student_id
    and e.entry_date > public.today_dhaka() - 30
    and e.approval_id is null
    and e.plan_update_id is null
    and ((e.kind = 'discount' and not e.is_reversal) or (e.kind = 'charge' and e.is_reversal))
$$;

-- ---------------------------------------------------------------------------
-- What an update would change: one row per (student, installment position, fee head) whose
-- amount changes, or per installment whose due date alone changes (fee_head_id null). skip
-- says why that row's installment is left alone (null: it changes).
-- ---------------------------------------------------------------------------

create function public._plan_update_rows(p_fee_plan_id uuid, p_mode text, p_dates boolean, p_ids uuid[] default null)
returns table (
  student_id uuid,
  pos integer,
  installment_id uuid,
  label text,
  old_due date,
  new_due date,
  fee_head_id uuid,
  old_amount numeric,
  new_amount numeric,
  skip text
)
language plpgsql
stable
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_late uuid := (select h.id from public.fee_heads h where h.code = 'LATE_FEE');
  v_today date := public.today_dhaka();
  v_n_plan integer;
  v_n_stu integer;
  v_base integer;
  v_snap jsonb;
  v_start date;
  v_first date;
  s record;
  h record;
  k integer;
  b jsonb;
  v_pi_id uuid;
  v_pi_label text;
  v_pi_due date;
  v_pi_offset integer;
  v_si_id uuid;
  v_si_due date;
  v_si_label text;
  v_due date;
  v_new_due date;
  v_skip text;
  v_any boolean;
begin
  select count(*) into v_n_plan
  from public.fee_plan_installments fi
  where fi.fee_plan_id = p_fee_plan_id
    and exists (select 1 from public.fee_plan_items x where x.plan_installment_id = fi.id);

  for s in
    select st.id, st.status, st.admitted_on, min(i.created_at) as first_at
    from public.students st
    join public.student_installments i on i.student_id = st.id and i.fee_plan_id = p_fee_plan_id
    where p_ids is null or st.id = any (p_ids)
    group by st.id
    order by st.student_code
  loop
    if s.status <> 'active' then
      return query select s.id, null::integer, null::uuid, null::text, null::date, null::date, null::uuid, null::numeric,
        null::numeric, 'inactive'::text;
      continue;
    end if;

    -- The version the student has, and its installments with items, in order.
    v_base := coalesce(
      (select v.version from public.student_plan_versions v where v.student_id = s.id and v.fee_plan_id = p_fee_plan_id),
      (select max(v.version) from public.fee_plan_versions v where v.fee_plan_id = p_fee_plan_id and v.saved_at <= s.first_at),
      1);
    select coalesce(jsonb_agg(x order by (x ->> 'seq')::int), '[]'::jsonb) into v_snap
    from public.fee_plan_versions v, jsonb_array_elements(v.installments) x
    where v.fee_plan_id = p_fee_plan_id and v.version = v_base and jsonb_array_length(x -> 'items') > 0;

    select count(*), min(i.due_on) filter (where i.seq = (select min(j.seq) from public.student_installments j
      where j.student_id = s.id and j.fee_plan_id = p_fee_plan_id))
    into v_n_stu, v_first
    from public.student_installments i where i.student_id = s.id and i.fee_plan_id = p_fee_plan_id;
    -- The day the plan was counted from for this student.
    v_start := case when v_snap -> 0 ->> 'due_offset_days' is not null
      then v_first - (v_snap -> 0 ->> 'due_offset_days')::int
      else coalesce(s.admitted_on, v_today) end;

    for k in 1 .. greatest(v_n_plan, v_n_stu) loop
      b := v_snap -> (k - 1);
      v_pi_id := null; v_pi_label := null; v_pi_due := null; v_pi_offset := null;
      select fi.id, fi.label, fi.due_on, fi.due_offset_days into v_pi_id, v_pi_label, v_pi_due, v_pi_offset
      from public.fee_plan_installments fi
      where fi.fee_plan_id = p_fee_plan_id
        and exists (select 1 from public.fee_plan_items x where x.plan_installment_id = fi.id)
      order by fi.seq offset k - 1 limit 1;
      v_si_id := null; v_si_due := null; v_si_label := null;
      select i.id, i.due_on, i.label into v_si_id, v_si_due, v_si_label
      from public.student_installments i
      where i.student_id = s.id and i.fee_plan_id = p_fee_plan_id
      order by i.seq offset k - 1 limit 1;
      v_due := case when v_pi_id is null then null else coalesce(v_pi_due, v_start + v_pi_offset) end;

      if v_si_id is null then
        -- The plan gained an installment.
        return query select s.id, k, null::uuid, v_pi_label, null::date, v_due, x.fee_head_id, 0::numeric, x.amount::numeric,
          case when v_due < v_today then 'past_due' end
        from public.fee_plan_items x where x.plan_installment_id = v_pi_id;
        continue;
      end if;

      v_skip := case
        when v_si_due < v_today then 'past_due'
        when p_mode = 'untouched' and exists (
          select 1 from public.ledger_entries e where e.installment_id = v_si_id and e.kind <> 'charge') then 'paid'
        when p_mode = 'untouched' and exists (
          select 1 from public.late_fee_charges c where c.installment_id = v_si_id) then 'late_fee'
      end;
      v_new_due := case
        when p_dates and v_pi_id is not null and v_due <> v_si_due
          and (b is null or (b ->> 'due_on') is distinct from v_pi_due::text
               or (b ->> 'due_offset_days')::int is distinct from v_pi_offset)
        then v_due else v_si_due end;

      v_any := false;
      for h in
        with cur as (
          select e.fee_head_id,
            coalesce(sum(e.signed_amount) filter (where e.kind = 'charge'), 0) as charged,
            coalesce(sum(e.signed_amount), 0) as due
          from public.ledger_entries e
          where e.installment_id = v_si_id and e.fee_head_id is distinct from v_late
            -- only the plan's heads: a charge added by hand to this installment stays
            and (e.fee_head_id in (select (y ->> 'fee_head_id')::uuid from jsonb_array_elements(coalesce(b -> 'items', '[]'::jsonb)) y)
                 or e.fee_head_id in (select x.fee_head_id from public.fee_plan_items x where x.plan_installment_id = v_pi_id))
          group by e.fee_head_id
        ),
        tgt as (select x.fee_head_id, x.amount from public.fee_plan_items x where x.plan_installment_id = v_pi_id)
        select coalesce(c.fee_head_id, t.fee_head_id) as head, coalesce(c.charged, 0) as old, coalesce(t.amount, 0) as new,
          coalesce(c.charged, 0) - coalesce(c.due, 0) as paid
        from cur c full join tgt t on t.fee_head_id = c.fee_head_id
      loop
        if h.old <> h.new then
          v_any := true;
          return query select s.id, k, v_si_id, coalesce(v_pi_label, v_si_label), v_si_due, v_new_due, h.head, h.old::numeric,
            h.new::numeric, coalesce(v_skip, case when h.new < h.paid then 'settled' end);
        end if;
      end loop;
      if not v_any and v_new_due <> v_si_due then
        return query select s.id, k, v_si_id, coalesce(v_pi_label, v_si_label), v_si_due, v_new_due, null::uuid, null::numeric,
          null::numeric, v_skip;
      end if;
    end loop;
  end loop;
end
$$;

revoke execute on function public._plan_update_rows(uuid, text, boolean, uuid[]) from public, anon, authenticated;

-- Per student: installments that change, the change to what they owe, installments left alone
-- and the first reason why. Students with nothing to change are not listed.
create function public.plan_update_preview(p_fee_plan_id uuid, p_mode text default 'untouched', p_dates boolean default true)
returns table (
  student_id uuid,
  student_code text,
  full_name text,
  changes integer,
  amount_change numeric,
  skipped integer,
  reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if p_mode not in ('untouched', 'partial') then
    raise exception 'invalid_mode' using errcode = '22023';
  end if;
  return query
  with r as (select * from public._plan_update_rows(p_fee_plan_id, p_mode, p_dates)),
  inst as (
    select r.student_id, r.pos, bool_and(r.skip is null) as ok, min(r.skip) as why,
      coalesce(sum(r.new_amount - r.old_amount), 0) as change
    from r group by r.student_id, r.pos
  )
  select s.id, s.student_code, s.full_name,
    (count(*) filter (where i.ok and i.pos is not null))::int,
    coalesce(sum(i.change) filter (where i.ok and i.pos is not null), 0)::numeric,
    (count(*) filter (where not i.ok))::int,
    min(i.why)
  from inst i
  join public.students s on s.id = i.student_id
  group by s.id, s.student_code, s.full_name
  order by (count(*) filter (where i.ok and i.pos is not null)) = 0, s.student_code;
end
$$;

revoke execute on function public.plan_update_preview(uuid, text, boolean) from public, anon;
grant execute on function public.plan_update_preview(uuid, text, boolean) to authenticated;

-- Do it for the students given (the ones ticked on the preview). Returns
-- {"update_id", "students", "installments", "amount_change"}; a resend gives the first answer.
create function public.apply_plan_update(
  p_fee_plan_id uuid,
  p_ids uuid[],
  p_mode text default 'untouched',
  p_dates boolean default true,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.fee_plans;
  v_version integer;
  v_ids uuid[];
  v_id uuid;
  v_note text;
  v_inst uuid;
  v_seq integer;
  v_students integer := 0;
  v_insts integer := 0;
  v_change numeric := 0;
  v_did boolean;
  v_replay jsonb;
  v_input jsonb;
  v_result jsonb;
  s record;
  g record;
  r record;
  e record;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if p_mode not in ('untouched', 'partial') then
    raise exception 'invalid_mode' using errcode = '22023';
  end if;
  v_ids := public._bulk_ids(p_ids);
  v_input := jsonb_build_object('plan', p_fee_plan_id, 'ids', v_ids, 'mode', p_mode, 'dates', p_dates);
  v_replay := public._claim_request(p_client_request_id, 'apply_plan_update');
  if v_replay is not null then
    if v_replay -> 'input' is distinct from v_input then
      raise exception 'request_id_reused' using errcode = 'P0001';
    end if;
    return v_replay - 'input';
  end if;

  select * into p from public.fee_plans where id = p_fee_plan_id for share;
  if not found then
    raise exception 'fee_plan_not_found' using errcode = 'P0002';
  end if;
  if not p.active then
    raise exception 'fee_plan_inactive' using errcode = 'P0001';
  end if;
  select max(v.version) into v_version from public.fee_plan_versions v where v.fee_plan_id = p.id;
  insert into public.plan_updates (fee_plan_id, version, mode, dates)
  values (p.id, v_version, p_mode, p_dates) returning id into v_id;
  v_note := format('প্ল্যান হালনাগাদ (সংস্করণ %s)', v_version);

  for s in select st.id from public.students st where st.id = any (v_ids) order by st.id loop
    perform public._lock_student(s.id);
    v_did := false;
    -- Installments that change, in order; one with any row left alone is skipped whole.
    for g in
      select r0.pos, r0.installment_id, max(r0.label) as label, max(r0.old_due) as old_due, max(r0.new_due) as new_due
      from public._plan_update_rows(p.id, p_mode, p_dates, array[s.id]) r0
      where r0.pos is not null
      group by r0.pos, r0.installment_id
      having bool_and(r0.skip is null)
      order by r0.pos
    loop
      v_inst := g.installment_id;
      if v_inst is null then
        select coalesce(max(i.seq), 0) + 1 into v_seq from public.student_installments i where i.student_id = s.id;
        insert into public.student_installments (student_id, seq, label, due_on, fee_plan_id)
        values (s.id, v_seq, g.label, g.new_due, p.id) returning id into v_inst;
      elsif g.new_due is distinct from g.old_due then
        update public.student_installments set due_on = g.new_due, label = g.label where id = v_inst;
      end if;

      for r in
        select r1.fee_head_id, r1.old_amount, r1.new_amount
        from public._plan_update_rows(p.id, p_mode, p_dates, array[s.id]) r1
        where r1.pos = g.pos and r1.fee_head_id is not null
      loop
        if r.new_amount > r.old_amount then
          insert into public.ledger_entries (student_id, kind, amount, installment_id, fee_head_id, note, plan_update_id)
          values (s.id, 'charge', r.new_amount - r.old_amount, v_inst, r.fee_head_id, v_note, v_id);
        else
          -- Charge the new amount first, then take the old charges away (a reversal mirrors its row whole).
          if r.new_amount > 0 then
            insert into public.ledger_entries (student_id, kind, amount, installment_id, fee_head_id, note, plan_update_id)
            values (s.id, 'charge', r.new_amount, v_inst, r.fee_head_id, v_note, v_id);
          end if;
          for e in
            select x.* from public.ledger_entries x
            where x.installment_id = v_inst and x.fee_head_id = r.fee_head_id and x.kind = 'charge' and not x.is_reversal
              and (x.plan_update_id is distinct from v_id)
              and not exists (select 1 from public.ledger_entries y where y.reverses_id = x.id)
          loop
            insert into public.ledger_entries
              (student_id, kind, amount, is_reversal, reverses_id, installment_id, fee_head_id, note, plan_update_id)
            values (s.id, 'charge', e.amount, true, e.id, v_inst, r.fee_head_id, v_note, v_id);
          end loop;
        end if;
        v_change := v_change + (r.new_amount - r.old_amount);
      end loop;
      v_insts := v_insts + 1;
      v_did := true;
    end loop;

    if v_did then
      v_students := v_students + 1;
      insert into public.student_plan_versions (student_id, fee_plan_id, version)
      values (s.id, p.id, v_version)
      on conflict (student_id, fee_plan_id) do update set version = excluded.version, updated_at = now();
    end if;
  end loop;

  update public.plan_updates
  set students = v_students, installments = v_insts, amount_change = v_change
  where id = v_id;
  v_result := jsonb_build_object('update_id', v_id, 'students', v_students, 'installments', v_insts, 'amount_change', v_change);
  perform public._finish_request(p_client_request_id, v_result || jsonb_build_object('input', v_input));
  return v_result;
end
$$;

revoke execute on function public.apply_plan_update(uuid, uuid[], text, boolean, uuid) from public, anon;
grant execute on function public.apply_plan_update(uuid, uuid[], text, boolean, uuid) to authenticated;
