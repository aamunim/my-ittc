-- Money safety.
--
-- * With the IP list on, a session gets staff data only once the panel has approved it: the
--   panel's server does that (service role) for a request that came through its IP gate. A
--   session signed in straight against Supabase from elsewhere never is, so it sees nothing.
-- * Nobody approves the refund or cancel of a receipt they took themselves.
-- * Daily limits on what one person may approve (refund money, receipt cancels); past them only
--   a super admin can approve. Empty means no limit.
-- * suspicious_activity(): the last seven days' receipts taken outside office hours, many
--   cancel requests from one person within an hour, large discounts, and a failed nightly check.
-- * Nightly check (integrity_checks): every receipt's amount against its ledger rows, reversals
--   against their originals, day-end cash counts, and the triggers that guard the books.

alter table public.app_settings
  add column daily_refund_approve_limit numeric(12, 2) check (daily_refund_approve_limit > 0),
  add column daily_cancel_approve_limit integer check (daily_cancel_approve_limit between 1 and 1000),
  add column large_discount_alert numeric(12, 2) default 5000 check (large_discount_alert > 0),
  add column office_start time not null default '08:00',
  add column office_end time not null default '18:00',
  add constraint app_settings_office_hours check (office_start < office_end);

-- ---------------------------------------------------------------------------
-- Sessions approved by the panel while the IP list is on.
-- ---------------------------------------------------------------------------
alter table public.staff_sessions add column ip_approved_at timestamptz;

create or replace function public.current_staff_role()
returns public.staff_role
language sql
stable
security definer
set search_path = ''
as $$
  select s.role
  from public.staff s
  cross join public.app_settings a
  where s.user_id = auth.uid()
    and s.active
    and (not a.require_staff_mfa or coalesce(auth.jwt() ->> 'aal', '') = 'aal2')
    and public._jwt_auth_time() > now() - make_interval(hours => a.max_session_hours)
    and (s.signed_out_at is null or public._jwt_auth_time() > s.signed_out_at)
    and not exists (
      select 1 from public.staff_sessions ss
      where ss.session_id = public._jwt_session_id()
        and (ss.locked_at is not null
          or ss.last_seen_at < now() - make_interval(mins => case when s.role = 'cashier' then a.idle_lock_cashier_min else a.idle_lock_other_min end))
    )
    and (not a.ip_lock_enabled or exists (
      select 1 from public.staff_sessions ss
      where ss.session_id = public._jwt_session_id() and ss.user_id = s.user_id and ss.ip_approved_at is not null
    ))
$$;

-- As before, and says whether the session still needs the panel's approval (IP list on).
create or replace function public.staff_session_check(p_ip text default null, p_user_agent text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.staff;
  a public.app_settings;
  v_sid uuid := public._jwt_session_id();
  v_auth timestamptz := public._jwt_auth_time();
  v_row public.staff_sessions;
  v_idle integer;
begin
  select * into s from public.staff where user_id = auth.uid();
  select * into a from public.app_settings;
  if s.user_id is null or not s.active
    or (a.require_staff_mfa and coalesce(auth.jwt() ->> 'aal', '') <> 'aal2') then
    return jsonb_build_object('state', 'not_staff');
  end if;
  if v_sid is null or v_auth is null or v_auth <= now() - make_interval(hours => a.max_session_hours) then
    return jsonb_build_object('state', 'expired');
  end if;
  if s.signed_out_at is not null and v_auth <= s.signed_out_at then
    return jsonb_build_object('state', 'signed_out');
  end if;
  v_idle := public._idle_minutes(s.role);

  select * into v_row from public.staff_sessions where session_id = v_sid for update;
  if v_row.session_id is null then
    insert into public.staff_sessions (session_id, user_id, started_at, ip, user_agent)
    values (v_sid, s.user_id, v_auth, left(p_ip, 64), left(p_user_agent, 300))
    on conflict (session_id) do nothing;
  elsif v_row.user_id <> s.user_id then
    return jsonb_build_object('state', 'expired');
  elsif v_row.locked_at is not null then
    return jsonb_build_object('state', 'locked', 'role', s.role);
  elsif v_row.last_seen_at < now() - make_interval(mins => v_idle) then
    update public.staff_sessions set locked_at = now() where session_id = v_sid;
    insert into public.auth_events (kind, user_id, ip, user_agent) values ('idle_locked', s.user_id, left(p_ip, 64), left(p_user_agent, 300));
    return jsonb_build_object('state', 'locked', 'role', s.role);
  elsif v_row.last_seen_at < now() - interval '20 seconds' then
    update public.staff_sessions set last_seen_at = now(), ip = coalesce(left(p_ip, 64), ip), user_agent = coalesce(left(p_user_agent, 300), user_agent)
    where session_id = v_sid;
  end if;
  return jsonb_build_object(
    'state', 'ok', 'role', s.role, 'idle_minutes', v_idle,
    'expires_at', v_auth + make_interval(hours => a.max_session_hours),
    'ip_ok', not a.ip_lock_enabled or v_row.ip_approved_at is not null,
    'session_id', v_sid);
end
$$;

-- The panel's server approves a session whose request came through its IP gate. The address
-- is checked again here (the gate keeps answers for a minute); p_emergency: it is one of the
-- server's own emergency addresses (EMERGENCY_ALLOWED_IPS, not kept in the database).
create function public.approve_session(p_session uuid, p_user uuid, p_ip text default null, p_emergency boolean default false)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select a.ip_lock_enabled from public.app_settings a) and not coalesce(p_emergency, false)
    and not coalesce(public._ip_listed(public._ip_or_null(p_ip)), false) then
    return false;
  end if;
  update public.staff_sessions
  set ip_approved_at = coalesce(ip_approved_at, now()), ip = coalesce(left(p_ip, 64), ip)
  where session_id = p_session and user_id = p_user and locked_at is null;
  return found;
end
$$;

-- ---------------------------------------------------------------------------
-- Approval rules: not one's own receipt; daily limits.
-- ---------------------------------------------------------------------------
create function public._approval_rules()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.app_settings;
  v_done numeric;
begin
  if auth.uid() is null or new.status <> 'approved' or old.status = 'approved'
    or new.kind not in ('refund', 'cancel_receipt') then
    return new;
  end if;
  if exists (select 1 from public.receipts r where r.id = new.receipt_id and r.received_by = auth.uid()) then
    raise exception 'cannot_approve_own_receipt' using errcode = '42501';
  end if;
  if public.current_staff_role() = 'super_admin' then
    return new;
  end if;
  select * into a from public.app_settings;
  if (new.kind = 'refund' and a.daily_refund_approve_limit is null)
    or (new.kind = 'cancel_receipt' and a.daily_cancel_approve_limit is null) then
    return new;
  end if;
  -- One person's approvals one at a time, so two at once cannot both slip under the limit.
  perform pg_advisory_xact_lock(hashtextextended('approve-limit:' || auth.uid()::text, 0));
  select case when new.kind = 'refund' then coalesce(sum(coalesce(p.approved_amount, p.amount)), 0) else count(*) end
    into v_done
  from public.approvals p
  where p.decided_by = auth.uid() and p.kind = new.kind and p.status = 'approved' and p.id <> new.id
    and (p.decided_at at time zone 'Asia/Dhaka')::date = public.today_dhaka();
  if (new.kind = 'refund' and v_done + coalesce(new.approved_amount, new.amount) > a.daily_refund_approve_limit)
    or (new.kind = 'cancel_receipt' and v_done + 1 > a.daily_cancel_approve_limit) then
    raise exception 'daily_limit' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger approvals_rules
  before update of status on public.approvals
  for each row execute function public._approval_rules();

-- Limits and office hours (super admin).
create function public.save_money_limits(
  p_refund_limit numeric,
  p_cancel_limit integer,
  p_large_discount numeric,
  p_office_start time,
  p_office_end time
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  if (p_refund_limit is not null and (p_refund_limit <= 0 or p_refund_limit >= 10000000000 or p_refund_limit <> round(p_refund_limit, 2)))
    or (p_cancel_limit is not null and p_cancel_limit not between 1 and 1000)
    or (p_large_discount is not null and (p_large_discount <= 0 or p_large_discount >= 10000000000 or p_large_discount <> round(p_large_discount, 2))) then
    raise exception 'invalid_limit' using errcode = '22023';
  end if;
  if p_office_start is null or p_office_end is null or p_office_start >= p_office_end then
    raise exception 'invalid_hours' using errcode = '22023';
  end if;
  update public.app_settings set
    daily_refund_approve_limit = p_refund_limit,
    daily_cancel_approve_limit = p_cancel_limit,
    large_discount_alert = p_large_discount,
    office_start = p_office_start,
    office_end = p_office_end,
    security_updated_at = now(),
    security_updated_by = auth.uid();
end
$$;

-- ---------------------------------------------------------------------------
-- Nightly check of the books.
-- ---------------------------------------------------------------------------
create table public.integrity_checks (
  id bigint generated always as identity primary key,
  run_at timestamptz not null default now(),
  run_by uuid, -- null: the nightly job
  ok boolean not null,
  -- {"receipts": 0, "reversals": 0, "cash": 1, "guards": 0}: problems found by each check.
  counts jsonb not null,
  -- [{"check": "cash", ...}], at most 200.
  problems jsonb not null default '[]'
);

create index integrity_checks_run_at on public.integrity_checks (run_at desc);

alter table public.integrity_checks enable row level security;
revoke all on public.integrity_checks from anon, authenticated;
grant select on public.integrity_checks to authenticated;
create policy integrity_checks_read on public.integrity_checks for select to authenticated
  using ((select public.has_staff_role('super_admin')));

create function public.run_integrity_check(p_by uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_receipts jsonb;
  v_reversals jsonb;
  v_cash jsonb;
  v_guards jsonb;
  v_counts jsonb;
  v_problems jsonb;
  v_ok boolean;
  v_id bigint;
begin
  -- Each receipt against its ledger rows: a live one adds up to its amount, a cancelled one to 0.
  select coalesce(jsonb_agg(x), '[]') into v_receipts from (
    select 'receipts' as "check", r.id as receipt_id, r.receipt_no, r.student_id,
           case when r.cancelled_at is null then r.amount else 0 end as expected,
           coalesce(l.net, 0) as found
    from public.receipts r
    left join (
      select e.receipt_id, sum(case when e.is_reversal then -e.amount else e.amount end) as net
      from public.ledger_entries e where e.receipt_id is not null group by e.receipt_id
    ) l on l.receipt_id = r.id
    where coalesce(l.net, 0) <> case when r.cancelled_at is null then r.amount else 0 end
    order by r.received_at desc
    limit 50
  ) x;

  -- A reversal must undo exactly the row it names, and only a cancelled receipt's rows are all undone.
  select coalesce(jsonb_agg(x), '[]') into v_reversals from (
    select 'reversals' as "check", v.id as entry_id, v.student_id
    from public.ledger_entries v
    join public.ledger_entries o on o.id = v.reverses_id
    where v.is_reversal and (o.is_reversal or o.student_id <> v.student_id or o.kind <> v.kind or o.amount <> v.amount
      or o.installment_id <> v.installment_id or o.fee_head_id <> v.fee_head_id
      or o.receipt_id is distinct from v.receipt_id)
    order by v.seq desc
    limit 50
  ) x;

  -- Day-end counts of the last week: money short or over, or the cash taken has changed since.
  select coalesce(jsonb_agg(x), '[]') into v_cash from (
    select 'cash' as "check", c.id as closing_id, c.staff_id, c.day, c.difference,
           c.cash_in, c.cash_out, n.cash_in as cash_in_now, n.cash_out as cash_out_now
    from public.cash_closings c
    cross join lateral (
      select coalesce(sum(r.amount) filter (where r.kind = 'payment'), 0) as cash_in,
             coalesce(sum(r.amount) filter (where r.kind = 'refund'), 0) as cash_out
      from public.receipts r
      where r.received_by = c.staff_id and r.method = 'cash' and r.cancelled_at is null
        and r.import_batch_id is null
        and r.received_at >= c.day::timestamp at time zone 'Asia/Dhaka'
        and r.received_at < (c.day + 1)::timestamp at time zone 'Asia/Dhaka'
    ) n
    where c.day >= public.today_dhaka() - 7
      and (c.difference <> 0 or n.cash_in <> c.cash_in or n.cash_out <> c.cash_out)
    order by c.day desc
    limit 50
  ) x;

  -- The triggers that stop the books being changed must all be there and switched on.
  select coalesce(jsonb_agg(jsonb_build_object('check', 'guards', 'trigger', g.name)), '[]') into v_guards
  from unnest(array[
    'ledger_no_change', 'ledger_no_truncate', 'ledger_check_reversal',
    'receipts_guard', 'receipts_no_truncate', 'approvals_no_delete',
    'audit_log_no_update', 'audit_log_no_truncate', 'approvals_step_up', 'approvals_rules'
  ]) g(name)
  where not exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and t.tgname = g.name and t.tgenabled <> 'D'
  );

  v_counts := jsonb_build_object(
    'receipts', jsonb_array_length(v_receipts), 'reversals', jsonb_array_length(v_reversals),
    'cash', jsonb_array_length(v_cash), 'guards', jsonb_array_length(v_guards));
  v_problems := v_guards || v_receipts || v_reversals || v_cash;
  v_ok := jsonb_array_length(v_problems) = 0;

  insert into public.integrity_checks (run_by, ok, counts, problems)
  values (p_by, v_ok, v_counts, v_problems)
  returning id into v_id;
  delete from public.integrity_checks where run_at < now() - interval '180 days';

  return jsonb_build_object('id', v_id, 'ok', v_ok, 'counts', v_counts);
end
$$;

-- The "check now" button (super admin), at most once a minute.
create function public.check_integrity_now()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  perform pg_advisory_xact_lock(hashtextextended('integrity-check', 0));
  if exists (select 1 from public.integrity_checks where run_at > now() - interval '1 minute') then
    raise exception 'too_soon' using errcode = 'P0001';
  end if;
  return public.run_integrity_check(auth.uid());
end
$$;

-- ---------------------------------------------------------------------------
-- What looks wrong in the last seven days (super admin, accounts).
-- ---------------------------------------------------------------------------
create function public.suspicious_activity()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a public.app_settings;
  v_from timestamptz := now() - interval '7 days';
  v_check public.integrity_checks;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  select * into a from public.app_settings;
  select * into v_check from public.integrity_checks order by run_at desc limit 1;

  return jsonb_build_object(
    -- Receipts taken at the counter outside office hours (online payments are not counted).
    'off_hours', coalesce((select jsonb_agg(x) from (
      select r.id, r.receipt_no, r.amount, r.received_at, coalesce(s.full_name, '') as staff_name
      from public.receipts r
      left join public.staff s on s.user_id = r.received_by
      where r.kind = 'payment' and r.received_by is not null and r.import_batch_id is null
        and r.received_at >= v_from
        and ((r.received_at at time zone 'Asia/Dhaka')::time < a.office_start
          or (r.received_at at time zone 'Asia/Dhaka')::time >= a.office_end)
      order by r.received_at desc
      limit 20) x), '[]'),
    -- More than three receipt-cancel requests from one person within an hour.
    'many_cancels', coalesce((select jsonb_agg(x) from (
      select w.requested_by, coalesce(s.full_name, '') as staff_name, max(w.n) as count, min(w.requested_at) as first_at
      from (
        select p.requested_by, p.requested_at,
               (select count(*) from public.approvals q
                where q.kind = 'cancel_receipt' and q.requested_by = p.requested_by
                  and q.requested_at >= p.requested_at and q.requested_at < p.requested_at + interval '1 hour') as n
        from public.approvals p
        where p.kind = 'cancel_receipt' and p.requested_at >= v_from
      ) w
      left join public.staff s on s.user_id = w.requested_by
      where w.n > 3
      group by w.requested_by, s.full_name
      order by min(w.requested_at) desc
      limit 20) x), '[]'),
    -- Discounts given by hand above the alert amount that still stand. One discount is spread
    -- over several ledger rows (one per installment line), so the rows of one go are added up;
    -- discounts from a discount rule and plan updates are routine and left out.
    'big_discounts', coalesce((select jsonb_agg(x) from (
      select min(e.id::text)::uuid as id, e.student_id, st.full_name as student_name, sum(e.amount) as amount, e.created_at
      from public.ledger_entries e
      join public.students st on st.id = e.student_id
      where a.large_discount_alert is not null
        and e.kind = 'discount' and not e.is_reversal
        and e.plan_update_id is null and coalesce(e.note, '') not like 'ছাড়ের নিয়ম: %'
        and e.created_at >= v_from
        and not exists (select 1 from public.ledger_entries y where y.reverses_id = e.id)
      group by e.student_id, st.full_name, e.created_at, e.approval_id
      having sum(e.amount) > a.large_discount_alert
      order by e.created_at desc
      limit 20) x), '[]'),
    -- The latest nightly check, if it found anything in the last week.
    'integrity', case when v_check.id is not null and not v_check.ok and v_check.run_at >= v_from
      then jsonb_build_object('run_at', v_check.run_at, 'counts', v_check.counts) end);
end
$$;

-- Every night at 02:00 Dhaka (20:00 UTC).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('integrity-check', '0 20 * * *', 'select public.run_integrity_check()');
  else
    raise notice 'pg_cron not available: the nightly check is not scheduled';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on function public.approve_session(uuid, uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public._approval_rules() from public, anon, authenticated;
revoke execute on function public.save_money_limits(numeric, integer, numeric, time, time) from public, anon;
revoke execute on function public.run_integrity_check(uuid) from public, anon, authenticated;
revoke execute on function public.check_integrity_now() from public, anon;
revoke execute on function public.suspicious_activity() from public, anon;

grant execute on function public.approve_session(uuid, uuid, text, boolean) to service_role;
grant execute on function public.save_money_limits(numeric, integer, numeric, time, time) to authenticated;
grant execute on function public.run_integrity_check(uuid) to service_role;
grant execute on function public.check_integrity_now() to authenticated;
grant execute on function public.suspicious_activity() to authenticated;
