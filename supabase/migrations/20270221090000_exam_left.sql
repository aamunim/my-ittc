-- Exams: a student who left the batch (moved to another, or archived) before getting a card stayed
-- on the list. Saying yes to all who fit then said yes to them too, and opening the exam charged
-- them its fee. Now they come off the list before the list is filled, accepted, decided or opened.
-- Those with a card or a fee stay, and so does a no.

create function public._exam_tidy(e public.exams)
returns void
language sql
set search_path = ''
as $$
  delete from public.exam_students x using public.students s
  where x.exam_id = e.id and s.id = x.student_id
    and x.may_sit is distinct from false and x.card_no is null and x.installment_id is null
    and (s.batch_id is distinct from e.batch_id or s.status not in ('active', 'completed'))
$$;
revoke execute on function public._exam_tidy(public.exams) from public, anon, authenticated;

create or replace function public._exam_fill(e public.exams)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_added integer;
begin
  perform public._exam_tidy(e);
  insert into public.exam_students (exam_id, student_id)
  select e.id, s.id from public.students s where s.batch_id = e.batch_id and s.status = 'active'
  on conflict do nothing;
  get diagnostics v_added = row_count;
  return v_added;
end
$$;

create or replace function public.decide_exam_students(p_exam_id uuid, p_student_ids uuid[], p_may_sit boolean, p_reason text default null)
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
  if p_may_sit then
    perform public._exam_tidy(e);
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

create or replace function public.accept_exam_suggestions(p_exam_id uuid)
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
  perform public._exam_tidy(e);
  update public.exam_students x set may_sit = true, reason = null, decided_at = now(), decided_by = auth.uid()
  where x.exam_id = e.id and x.may_sit is null and (e.min_attendance is null or x.attendance >= e.min_attendance);
  get diagnostics v_count = row_count;
  if e.status = 'open' then
    perform public._exam_charge(e);
  end if;
  return v_count;
end
$$;

create or replace function public.open_exam(p_exam_id uuid)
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
  perform public._exam_tidy(e);
  select count(*) into v_sit from public.exam_students where exam_id = e.id and may_sit;
  if v_sit = 0 then
    raise exception 'exam_nobody' using errcode = 'P0001';
  end if;
  update public.exams set status = 'open', opened_at = now(), opened_by = auth.uid() where id = e.id returning * into e;
  return jsonb_build_object('may_sit', v_sit, 'charged', public._exam_charge(e));
end
$$;
