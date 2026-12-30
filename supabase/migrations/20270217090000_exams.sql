-- In-course (and any other) exams: who may sit, the exam fee, and the admit card.
--
-- exams: one exam of one batch. A draft can be changed freely. Opening it charges the exam fee to
-- everyone who may sit, and from then on its batch and fee stay as they are.
-- exam_students: the batch's students in it. Staff decide who may sit; class attendance (from the
-- LMS, kept here as it was when fetched) only suggests. A super admin may open one student's admit
-- card though money or a photo is missing (allowed_*), with the reason.
-- An admit card is never stored as open: _exam_rows() works it out from the ledger each time, so
-- it opens the moment the last taka is paid and shuts again if that payment is cancelled.
-- Both tables are written only by the functions below.

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> '' and length(name) <= 120),
  batch_id uuid not null references public.batches (id),
  starts_on date not null,
  fee numeric(12, 2) not null default 0 check (fee >= 0),
  fee_due_on date check (fee_due_on <= starts_on),
  opens_before integer not null default 5 check (opens_before between 0 and 60),
  need_fee boolean not null default true,
  need_dues boolean not null default true,
  need_photo boolean not null default false,
  min_attendance integer check (min_attendance between 1 and 100),
  classes_from date,
  subjects text[] not null default '{}' check (cardinality(subjects) <= 30),
  routine_url text check (length(routine_url) <= 500 and routine_url ~ '^https://[^\s<>"]+$'),
  status text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  opened_at timestamptz,
  opened_by uuid references public.staff (user_id),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (fee = 0 or fee_due_on is not null),
  check ((status = 'draft') = (opened_at is null))
);

create index exams_batch on public.exams (batch_id);

create table public.exam_students (
  exam_id uuid not null references public.exams (id) on delete cascade,
  student_id uuid not null references public.students (id),
  attendance integer check (attendance between 0 and 100),
  may_sit boolean,
  reason text check (length(reason) <= 300),
  decided_at timestamptz,
  decided_by uuid references public.staff (user_id),
  installment_id uuid references public.student_installments (id),
  allowed_at timestamptz,
  allowed_by uuid references public.staff (user_id),
  allowed_reason text check (length(allowed_reason) <= 300),
  -- The card's number, also the seat; given with the first yes after (or at) the opening, then kept.
  card_no integer check (card_no >= 1),
  token text not null unique default encode(extensions.gen_random_bytes(12), 'hex') check (token ~ '^[0-9a-f]{24}$'),
  card_seen_at timestamptz, -- when the student first took the card in the app
  primary key (exam_id, student_id),
  unique (exam_id, card_no),
  check ((allowed_at is null) = (allowed_reason is null))
);

create index exam_students_student on public.exam_students (student_id);

create trigger exams_audit
  after insert or update or delete on public.exams
  for each row execute function public.audit_trigger('id');
create trigger exam_students_audit
  after update of may_sit, reason, allowed_at, allowed_reason on public.exam_students
  for each row execute function public.audit_trigger('student_id');

alter table public.exams enable row level security;
alter table public.exam_students enable row level security;
revoke all on public.exams, public.exam_students from anon, authenticated;
grant select on public.exams, public.exam_students to authenticated;
create policy exams_read on public.exams for select to authenticated using ((select public.is_staff()));
create policy exam_students_read on public.exam_students for select to authenticated using ((select public.is_staff()));

-- ---------------------------------------------------------------------------
-- Where each student stands
-- ---------------------------------------------------------------------------
-- state: undecided | not_allowed | inactive | draft | closed | fee | dues | photo | waiting | open.
-- The first thing in the way, in that order. dues_left: other installments due on or before the
-- first exam day. A fee that was charged and then taken back counts as nothing to pay.
create function public._exam_rows(p_exam_id uuid, p_student_id uuid default null)
returns table (
  student_id uuid,
  fee_left numeric,
  dues_left numeric,
  dues_since date,
  has_photo boolean,
  opens_on date,
  state text
)
language sql
stable
set search_path = ''
as $$
  select y.student_id, y.fee_left, y.dues_left, y.dues_since, y.has_photo, y.opens_on,
    case
      when y.may_sit is null then 'undecided'
      when not y.may_sit then 'not_allowed'
      when not y.studying then 'inactive'
      when y.exam_status <> 'open' then y.exam_status
      when not y.allowed and y.need_fee and y.fee_left > 0 then 'fee'
      when not y.allowed and y.need_dues and y.dues_left > 0 then 'dues'
      when not y.allowed and y.need_photo and not y.has_photo then 'photo'
      when y.opens_on > public.today_dhaka() then 'waiting'
      else 'open'
    end
  from (
    select x.student_id, x.may_sit, x.allowed_at is not null as allowed, s.status in ('active', 'completed') as studying,
      e.status as exam_status, e.need_fee, e.need_dues, e.need_photo,
      s.photo_path is not null as has_photo,
      e.starts_on - e.opens_before as opens_on,
      coalesce((select greatest(b.balance, 0) from public.installment_balances b where b.installment_id = x.installment_id), 0) as fee_left,
      coalesce(d.due, 0) as dues_left,
      d.since as dues_since
    from public.exam_students x
    join public.exams e on e.id = x.exam_id
    join public.students s on s.id = x.student_id
    left join lateral (
      select sum(b.balance) as due, min(b.due_on) as since
      from public.installment_balances b
      where b.student_id = x.student_id and b.balance > 0 and b.due_on <= e.starts_on
        and b.installment_id is distinct from x.installment_id
    ) d on true
    where x.exam_id = p_exam_id and (p_student_id is null or x.student_id = p_student_id)
  ) y
$$;

-- The exam, locked for the change about to be made.
create function public._exam_lock(p_exam_id uuid)
returns public.exams
language plpgsql
set search_path = ''
as $$
declare
  e public.exams;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  select * into e from public.exams where id = p_exam_id for update;
  if not found then
    raise exception 'exam_not_found' using errcode = 'P0002';
  end if;
  return e;
end
$$;

-- The batch's students who are not on the list yet.
create function public._exam_fill(e public.exams)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_added integer;
begin
  insert into public.exam_students (exam_id, student_id)
  select e.id, s.id from public.students s where s.batch_id = e.batch_id and s.status = 'active'
  on conflict do nothing;
  get diagnostics v_added = row_count;
  return v_added;
end
$$;

-- In an open exam, everyone who may sit and has no number yet: the number, and the fee.
create function public._exam_charge(e public.exams)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  r record;
  v_head uuid;
  v_no integer;
  v_charged integer := 0;
  v_inst uuid;
begin
  if e.fee > 0 then
    select h.id into v_head from public.fee_heads h where h.code = 'EXAM' and h.active;
    if v_head is null then
      raise exception 'exam_fee_head_off' using errcode = 'P0001';
    end if;
  end if;
  select coalesce(max(x.card_no), 0) into v_no from public.exam_students x where x.exam_id = e.id;
  update public.exam_students x set card_no = v_no + n.n
  from (
    select y.student_id, row_number() over (order by upper(s.student_code)) as n
    from public.exam_students y join public.students s on s.id = y.student_id
    where y.exam_id = e.id and y.may_sit and y.card_no is null
  ) n
  where x.exam_id = e.id and x.student_id = n.student_id;

  if e.fee > 0 then
    -- In the order of the ids, as every other charge of many students, so two never wait for each other.
    for r in
      select x.student_id from public.exam_students x join public.students s on s.id = x.student_id
      where x.exam_id = e.id and x.may_sit and x.installment_id is null and s.status <> 'archived'
      order by x.student_id
    loop
      v_inst := public.add_charge(r.student_id, v_head, e.fee, null, e.name, e.fee_due_on, null);
      update public.exam_students set installment_id = v_inst where exam_id = e.id and student_id = r.student_id;
      v_charged := v_charged + 1;
    end loop;
  end if;
  return v_charged;
end
$$;

-- ---------------------------------------------------------------------------
-- The office
-- ---------------------------------------------------------------------------
-- A new exam (p_id null) or a change. Once open, the batch, the fee and its last day stay.
create function public.save_exam(p_id uuid, p_exam jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.exams;
  n public.exams;
  v_subjects text[];
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if p_id is not null then
    e := public._exam_lock(p_id);
    if e.status = 'closed' then
      raise exception 'exam_closed' using errcode = 'P0001';
    end if;
  end if;
  n := jsonb_populate_record(null::public.exams, p_exam - 'subjects');
  n.name := public._require_text(n.name, 'exam_name_required');
  if length(n.name) > 120 then
    raise exception 'exam_name_too_long' using errcode = '22023';
  end if;
  if n.starts_on is null then
    raise exception 'exam_start_required' using errcode = '22023';
  end if;
  n.fee := coalesce(n.fee, 0);
  if n.fee <> 0 then
    perform public._check_amount(n.fee);
    if n.fee_due_on is null then
      raise exception 'due_date_required' using errcode = '22023';
    end if;
  else
    n.fee_due_on := null;
  end if;
  if n.fee_due_on > n.starts_on then
    raise exception 'exam_fee_day_late' using errcode = '22023';
  end if;
  if not exists (select 1 from public.batches where id = n.batch_id) then
    raise exception 'batch_not_found' using errcode = 'P0002';
  end if;
  select coalesce(array_agg(t.s order by t.n), '{}') into v_subjects
  from (
    select btrim(x.s) as s, min(x.n) as n
    from jsonb_array_elements_text(case when jsonb_typeof(p_exam -> 'subjects') = 'array' then p_exam -> 'subjects' else '[]' end)
      with ordinality as x(s, n)
    where btrim(x.s) <> ''
    group by btrim(x.s)
  ) t;
  if cardinality(v_subjects) = 0 then
    raise exception 'exam_subjects_required' using errcode = '22023';
  end if;
  if cardinality(v_subjects) > 30 or exists (select 1 from unnest(v_subjects) x where length(x) > 150) then
    raise exception 'exam_subjects_too_many' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.exams (name, batch_id, starts_on, fee, fee_due_on, opens_before, need_fee, need_dues, need_photo,
      min_attendance, classes_from, subjects, routine_url)
    values (n.name, n.batch_id, n.starts_on, n.fee, n.fee_due_on, coalesce(n.opens_before, 5), coalesce(n.need_fee, true),
      coalesce(n.need_dues, true), coalesce(n.need_photo, false), n.min_attendance, n.classes_from, v_subjects, nullif(btrim(n.routine_url), ''))
    returning * into e;
    perform public._exam_fill(e);
    return e.id;
  end if;

  if e.status = 'open' and (n.batch_id, n.fee) is distinct from (e.batch_id, e.fee)
     or e.status = 'open' and n.fee_due_on is distinct from e.fee_due_on then
    raise exception 'exam_already_open' using errcode = 'P0001';
  end if;
  if n.batch_id <> e.batch_id then
    delete from public.exam_students where exam_id = e.id;
  end if;
  update public.exams set name = n.name, batch_id = n.batch_id, starts_on = n.starts_on, fee = n.fee, fee_due_on = n.fee_due_on,
    opens_before = coalesce(n.opens_before, 5), need_fee = coalesce(n.need_fee, true), need_dues = coalesce(n.need_dues, true),
    need_photo = coalesce(n.need_photo, false), min_attendance = n.min_attendance, classes_from = n.classes_from,
    subjects = v_subjects, routine_url = nullif(btrim(n.routine_url), '')
  where id = e.id
  returning * into e;
  perform public._exam_fill(e);
  return e.id;
end
$$;

-- Bring the list up to date: students who joined the batch, and class attendance from the LMS as
-- {student id: percent}. Students the LMS says nothing about keep what they had.
create function public.refresh_exam_list(p_exam_id uuid, p_attendance jsonb default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.exams := public._exam_lock(p_exam_id);
  v_added integer;
  v_seen integer;
begin
  if e.status = 'closed' then
    raise exception 'exam_closed' using errcode = 'P0001';
  end if;
  v_added := public._exam_fill(e);
  update public.exam_students x set attendance = least(100, greatest(0, a.value::numeric))::integer
  from jsonb_each_text(coalesce(p_attendance, '{}'::jsonb)) a
  where x.exam_id = e.id and x.student_id::text = lower(a.key) and a.value ~ '^\d{1,3}(\.\d+)?$';
  get diagnostics v_seen = row_count;
  return jsonb_build_object('added', v_added, 'attendance', v_seen);
end
$$;

-- Who may sit: true, false, or null to think again. Saying yes below the wanted attendance needs a
-- reason. In an open exam a yes is charged at once, and a no takes an unpaid fee back.
create function public.decide_exam_students(p_exam_id uuid, p_student_ids uuid[], p_may_sit boolean, p_reason text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.exams := public._exam_lock(p_exam_id);
  v_ids uuid[] := public._bulk_ids(p_student_ids);
  v_reason text := nullif(btrim(p_reason), '');
  v_count integer;
  r record;
begin
  if e.status = 'closed' then
    raise exception 'exam_closed' using errcode = 'P0001';
  end if;
  if length(v_reason) > 300 then
    raise exception 'reason_too_long' using errcode = '22023';
  end if;
  if p_may_sit and v_reason is null and exists (
    select 1 from public.exam_students x
    where x.exam_id = e.id and x.student_id = any (v_ids) and x.attendance < e.min_attendance
      and (x.may_sit is distinct from true or x.reason is not null)
  ) then
    raise exception 'exam_reason_required' using errcode = '22023';
  end if;
  if p_may_sit is distinct from true then
    for r in
      select x.student_id, x.installment_id from public.exam_students x
      where x.exam_id = e.id and x.student_id = any (v_ids) and x.installment_id is not null
      order by x.student_id
    loop
      perform public._exam_uncharge(r.student_id, r.installment_id, e.name);
      update public.exam_students set installment_id = null where exam_id = e.id and student_id = r.student_id;
    end loop;
  end if;
  update public.exam_students x
  set may_sit = p_may_sit, reason = v_reason, decided_at = now(), decided_by = auth.uid(),
    allowed_at = case when p_may_sit then x.allowed_at end, allowed_by = case when p_may_sit then x.allowed_by end,
    allowed_reason = case when p_may_sit then x.allowed_reason end
  where x.exam_id = e.id and x.student_id = any (v_ids) and (x.may_sit is distinct from p_may_sit or x.reason is distinct from v_reason);
  get diagnostics v_count = row_count;
  if e.status = 'open' and p_may_sit then
    perform public._exam_charge(e);
  end if;
  return v_count;
end
$$;

-- Yes to everyone not decided whose attendance is enough (or when no attendance is asked for).
create function public.accept_exam_suggestions(p_exam_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.exams := public._exam_lock(p_exam_id);
  v_count integer;
begin
  if e.status = 'closed' then
    raise exception 'exam_closed' using errcode = 'P0001';
  end if;
  update public.exam_students x set may_sit = true, reason = null, decided_at = now(), decided_by = auth.uid()
  where x.exam_id = e.id and x.may_sit is null and (e.min_attendance is null or x.attendance >= e.min_attendance);
  get diagnostics v_count = row_count;
  if e.status = 'open' then
    perform public._exam_charge(e);
  end if;
  return v_count;
end
$$;

-- Finish the list: numbers and the fee for all who may sit. Pressing twice charges once.
create function public.open_exam(p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.exams := public._exam_lock(p_exam_id);
  v_sit integer;
begin
  if e.status <> 'draft' then
    raise exception 'exam_already_open' using errcode = 'P0001';
  end if;
  if e.starts_on < public.today_dhaka() then
    raise exception 'exam_day_past' using errcode = 'P0001';
  end if;
  select count(*) into v_sit from public.exam_students where exam_id = e.id and may_sit;
  if v_sit = 0 then
    raise exception 'exam_nobody' using errcode = 'P0001';
  end if;
  update public.exams set status = 'open', opened_at = now(), opened_by = auth.uid() where id = e.id returning * into e;
  return jsonb_build_object('may_sit', v_sit, 'charged', public._exam_charge(e));
end
$$;

-- After the exam: nobody's card opens any more. It can be opened again.
create function public.close_exam(p_exam_id uuid, p_closed boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.exams := public._exam_lock(p_exam_id);
begin
  if e.status = 'draft' then
    raise exception 'exam_not_open' using errcode = 'P0001';
  end if;
  update public.exams set status = case when p_closed then 'closed' else 'open' end where id = e.id;
end
$$;

-- Only a draft: nobody has been charged for it.
create function public.delete_exam(p_exam_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.exams := public._exam_lock(p_exam_id);
begin
  if e.status <> 'draft' then
    raise exception 'exam_already_open' using errcode = 'P0001';
  end if;
  delete from public.exams where id = e.id;
end
$$;

-- Special permission for one student's card, or (reason null) taking it back. Super admin.
create function public.allow_exam_card(p_exam_id uuid, p_student_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  e public.exams;
  v_reason text := nullif(btrim(p_reason), '');
begin
  perform public.require_staff_role('super_admin');
  e := public._exam_lock(p_exam_id);
  if e.status <> 'open' then
    raise exception 'exam_not_open' using errcode = 'P0001';
  end if;
  if length(v_reason) > 300 then
    raise exception 'reason_too_long' using errcode = '22023';
  end if;
  update public.exam_students
  set allowed_at = case when v_reason is not null then now() end, allowed_by = case when v_reason is not null then auth.uid() end,
    allowed_reason = v_reason
  where exam_id = e.id and student_id = p_student_id and may_sit;
  if not found then
    raise exception 'exam_student_not_found' using errcode = 'P0002';
  end if;
end
$$;

-- Every exam, newest first, with how many stand where.
create function public.exam_list()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'not_staff' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'status', e.status, 'starts_on', e.starts_on, 'fee', e.fee,
        'course', c.name, 'batch', b.name, 'students', n.students, 'may_sit', n.may_sit, 'undecided', n.undecided, 'open', n.open)
      order by e.status = 'closed', e.starts_on desc, e.created_at desc)
    from (select * from public.exams order by starts_on desc, created_at desc limit 100) e
    join public.batches b on b.id = e.batch_id
    join public.courses c on c.id = b.course_id
    cross join lateral (
      select count(*) as students, count(*) filter (where x.may_sit) as may_sit, count(*) filter (where x.may_sit is null) as undecided,
        case when e.status = 'open' then (select count(*) from public._exam_rows(e.id) r where r.state = 'open') else 0 end as open
      from public.exam_students x where x.exam_id = e.id
    ) n
  ), '[]'::jsonb);
end
$$;

-- One exam with all its students.
create function public.exam_sheet(p_exam_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e public.exams;
begin
  if not public.is_staff() then
    raise exception 'not_staff' using errcode = '42501';
  end if;
  select * into e from public.exams where id = p_exam_id;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'exam', to_jsonb(e) - 'opened_by' - 'created_by' || jsonb_build_object('opens_on', e.starts_on - e.opens_before),
    'course', (select c.name from public.batches b join public.courses c on c.id = b.course_id where b.id = e.batch_id),
    'batch', (select b.name from public.batches b where b.id = e.batch_id),
    'session', (select a.name from public.batches b join public.academic_sessions a on a.id = b.academic_session_id where b.id = e.batch_id),
    'today', public.today_dhaka(),
    'fee_collected', coalesce((
      select sum(b.paid - b.refunded) from public.exam_students x join public.installment_balances b on b.installment_id = x.installment_id
      where x.exam_id = e.id), 0),
    'fee_asked', coalesce((
      select sum(b.charged - b.discounted) from public.exam_students x join public.installment_balances b on b.installment_id = x.installment_id
      where x.exam_id = e.id), 0),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'status', s.status, 'photo_path', s.photo_path,
          'attendance', x.attendance, 'may_sit', x.may_sit, 'reason', x.reason, 'allowed_at', x.allowed_at, 'allowed_reason', x.allowed_reason,
          'allowed_by', (select f.full_name from public.staff f where f.user_id = x.allowed_by),
          'card_no', x.card_no, 'token', x.token, 'installment_id', x.installment_id, 'card_seen_at', x.card_seen_at,
          'fee_left', r.fee_left, 'dues_left', r.dues_left, 'state', r.state)
        order by upper(s.student_code))
      from public.exam_students x
      join public.students s on s.id = x.student_id
      join public._exam_rows(e.id) r on r.student_id = x.student_id
      where x.exam_id = e.id), '[]'::jsonb)
  );
end
$$;

-- ---------------------------------------------------------------------------
-- The student's app, and the QR on the card
-- ---------------------------------------------------------------------------
-- The student's exams from the opening until it is closed (or 60 days after the first day). One who
-- may not sit is told so, without the office's note.
create function public.app_exams(p_student_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.students := public._app_student(p_student_id);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.name, 'starts_on', e.starts_on, 'subjects', to_jsonb(e.subjects),
        'routine_url', e.routine_url, 'may_sit', x.may_sit, 'attendance', x.attendance, 'opens_on', r.opens_on, 'state', r.state,
        'allowed', x.allowed_at is not null, 'installment_id', x.installment_id,
        'fee', case when x.may_sit then e.fee else 0 end, 'fee_due_on', e.fee_due_on, 'need_fee', e.need_fee,
        'fee_left', r.fee_left, 'need_dues', e.need_dues, 'dues_left', r.dues_left, 'dues_since', r.dues_since,
        'need_photo', e.need_photo, 'has_photo', r.has_photo)
      order by e.starts_on, e.created_at)
    from public.exam_students x
    join public.exams e on e.id = x.exam_id
    cross join lateral public._exam_rows(e.id, s.id) r
    where x.student_id = s.id and e.status = 'open' and x.may_sit is not null and e.starts_on >= public.today_dhaka() - 60
  ), '[]'::jsonb);
end
$$;

-- What is printed on the student's own card. Only while it is open; the first time is kept.
create function public.app_exam_card(p_student_id uuid, p_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.students := public._app_student(p_student_id);
  e public.exams;
  x public.exam_students;
  v_site text := (select a.public_site_url from public.app_settings a);
begin
  if (select r.state from public._exam_rows(p_exam_id, s.id) r) is distinct from 'open' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.exam_students set card_seen_at = now() where exam_id = p_exam_id and student_id = s.id and card_seen_at is null;
  select * into e from public.exams where id = p_exam_id;
  select * into x from public.exam_students where exam_id = p_exam_id and student_id = s.id;
  return jsonb_build_object('exam', e.name, 'subjects', to_jsonb(e.subjects), 'card_no', x.card_no,
    'name', s.full_name, 'student_code', s.student_code,
    'course', (select c.name from public.courses c where c.id = s.course_id),
    'batch', (select b.name from public.batches b where b.id = e.batch_id),
    'session', (select a.name from public.batches b join public.academic_sessions a on a.id = b.academic_session_id where b.id = e.batch_id),
    'verify_url', case when v_site is not null then v_site || '/e/' || x.token end,
    'signature', (select d.signature from public.id_card_design d));
end
$$;

-- Public: the QR on an admit card opens /e/<token>. Whoever holds the token holds the card, so it
-- says what the card says, and whether the student may sit now. No money, no phone.
create function public.verify_exam_card(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('state', case r.state when 'open' then 'valid' when 'closed' then 'over' else 'not_open' end,
    'exam', e.name, 'subjects', to_jsonb(e.subjects), 'card_no', x.card_no,
    'name', s.full_name, 'student_code', s.student_code, 'course', c.name, 'batch', b.name)
  from public.exam_students x
  join public.exams e on e.id = x.exam_id
  join public.students s on s.id = x.student_id
  join public.batches b on b.id = e.batch_id
  join public.courses c on c.id = b.course_id
  cross join lateral public._exam_rows(e.id, s.id) r
  where p_token ~ '^[0-9a-f]{24}$' and x.token = p_token and x.card_no is not null
$$;

-- Take an unpaid exam fee back. Paid (even partly), or so big that it needs a second person: staff
-- settle it on the student's page first.
create function public._exam_uncharge(p_student_id uuid, p_installment_id uuid, p_name text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  b public.installment_balances;
  r record;
begin
  select * into b from public.installment_balances where installment_id = p_installment_id;
  if b.paid - b.refunded > 0 then
    raise exception 'exam_fee_paid' using errcode = 'P0001';
  end if;
  for r in
    select l.id from public.ledger_entries l
    where l.installment_id = p_installment_id and l.kind in ('discount', 'charge') and not l.is_reversal
      and not exists (select 1 from public.ledger_entries y where y.reverses_id = l.id)
    order by l.kind = 'charge', l.created_at
  loop
    if public.reverse_entry(r.id, 'May not sit: ' || p_name) ->> 'status' <> 'applied' then
      raise exception 'exam_fee_needs_approval' using errcode = 'P0001';
    end if;
  end loop;
end
$$;

-- ---------------------------------------------------------------------------
revoke execute on function
  public._exam_rows(uuid, uuid), public._exam_lock(uuid), public._exam_fill(public.exams), public._exam_charge(public.exams),
  public._exam_uncharge(uuid, uuid, text)
  from public, anon, authenticated;
revoke execute on function
  public.save_exam(uuid, jsonb), public.refresh_exam_list(uuid, jsonb), public.decide_exam_students(uuid, uuid[], boolean, text),
  public.accept_exam_suggestions(uuid), public.open_exam(uuid), public.close_exam(uuid, boolean), public.delete_exam(uuid),
  public.allow_exam_card(uuid, uuid, text), public.exam_list(), public.exam_sheet(uuid),
  public.app_exams(uuid), public.app_exam_card(uuid, uuid), public.verify_exam_card(text)
  from public, anon;
grant execute on function
  public.save_exam(uuid, jsonb), public.refresh_exam_list(uuid, jsonb), public.decide_exam_students(uuid, uuid[], boolean, text),
  public.accept_exam_suggestions(uuid), public.open_exam(uuid), public.close_exam(uuid, boolean), public.delete_exam(uuid),
  public.allow_exam_card(uuid, uuid, text), public.exam_list(), public.exam_sheet(uuid),
  public.app_exams(uuid), public.app_exam_card(uuid, uuid)
  to authenticated;
grant execute on function public.verify_exam_card(text) to anon, authenticated;
