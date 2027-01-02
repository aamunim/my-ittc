-- Importing a batch that started before MY ITTC: with a fee plan, what each student had already paid, so
-- their instalments go on from where they are; and the blood group.

CREATE OR REPLACE FUNCTION public.receipts_number()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v jsonb := nullif(current_setting('ittc.next_receipt', true), '')::jsonb;
  v_by uuid;
  v_at timestamptz;
  v_import uuid;
begin
  -- Paid before MY ITTC and brought in by an import: no number of a series is used for it.
  if new.import_batch_id is not null and new.receipt_no like 'PRE-%' then
    return new;
  end if;
  if v is null or v ->> 'no' <> new.receipt_no then
    raise exception 'receipt_no_not_issued' using errcode = 'P0001';
  end if;
  new.series_id := (v ->> 'series_id')::uuid;
  new.serial_year := (v ->> 'year')::integer;
  new.serial_no := (v ->> 'serial')::integer;
  new.replaces_id := nullif(current_setting('ittc.replaces', true), '')::uuid;
  new.reissued_by := null;
  if new.replaces_id is not null then
    -- The money was taken when, and by whom, the wrong receipt says: the correcting receipt keeps
    -- that, so day-end cash counts do not move to whoever corrects it. Who corrected is kept apart.
    -- One paid before MY ITTC stays so, out of every day's cash.
    select r.received_by, r.received_at, r.import_batch_id into v_by, v_at, v_import from public.receipts r where r.id = new.replaces_id;
    new.reissued_by := new.received_by;
    new.received_by := coalesce(v_by, new.received_by);
    new.received_at := v_at;
    new.import_batch_id := coalesce(new.import_batch_id, v_import);
  end if;
  perform set_config('ittc.next_receipt', '', true);
  perform set_config('ittc.replaces', '', true);
  return new;
end
$function$;

-- What a student had paid before MY ITTC, as one receipt of the import: it lowers the earliest instalments,
-- but has no number of a receipt series and counts in no day's cash or collection. Once only: false for
-- somebody who already has a fee payment.
create function public._paid_before(p_student_id uuid, p_amount numeric, p_on date, p_batch_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  s public.students;
  v_receipt uuid;
  v_left numeric := p_amount;
  v_take numeric;
  v_no text;
  r record;
begin
  perform public._check_amount(p_amount);
  if p_on > public.today_dhaka() then
    raise exception 'the date of the payment is still to come';
  end if;
  s := public._lock_student(p_student_id);
  if exists (select 1 from public.receipts x where x.student_id = s.id and x.purpose = 'fee' and x.kind = 'payment' and x.cancelled_at is null) then
    return false;
  end if;
  if p_amount > public._payable(s.id) then
    raise exception 'paid % but the fee is %', p_amount, public._payable(s.id);
  end if;
  -- A second one only after the first was cancelled.
  select 'PRE-' || s.student_code || case when count(*) > 0 then '-' || count(*) + 1 else '' end into v_no
  from public.receipts x where x.student_id = s.id and x.import_batch_id is not null and x.receipt_no like 'PRE-%';
  insert into public.receipts (receipt_no, kind, student_id, amount, method, note, received_at, received_by, import_batch_id)
  values (v_no, 'payment', s.id, p_amount, 'other', 'MY ITTC চালুর আগের জমা / Paid before MY ITTC',
          coalesce(p_on::timestamp at time zone 'Asia/Dhaka' + interval '12 hours', now()), auth.uid(), p_batch_id)
  returning id into v_receipt;
  for r in
    select d.* from public._due_lines(s.id) d order by d.due_on, d.inst_seq, d.head_sort, d.fee_head_id
  loop
    exit when v_left <= 0;
    v_take := least(v_left, r.due);
    perform public._post(s.id, 'payment', v_take, r.installment_id, r.fee_head_id, v_receipt, null, null);
    v_left := v_left - v_take;
  end loop;
  return true;
end
$$;
revoke execute on function public._paid_before(uuid, numeric, date, uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public._import_students(p_file_name text, p_rows jsonb, p_skipped jsonb DEFAULT '[]'::jsonb, p_client_request_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_replay jsonb;
  v_batch uuid;
  v_opening uuid;
  r jsonb;
  v_row integer;
  s public.students;
  v_new public.students;
  v_found boolean;
  v_code text;
  v_name text;
  v_phone text;
  v_gname text;
  v_gphone text;
  v_course uuid;
  v_batch_id uuid;
  v_admitted date;
  v_due numeric;
  v_blood text;
  v_inst uuid;
  v_seq integer;
  v_action text;
  v_before jsonb;
  v_after jsonb;
  v_created integer := 0;
  v_updated integer := 0;
  v_unchanged integer := 0;
  v_skipped integer := 0;
  v_opening_count integer := 0;
  v_opening_total numeric := 0;
  v_result jsonb;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_replay := public._claim_request(p_client_request_id, 'import_students');
  if v_replay is not null then
    return v_replay || '{"replayed": true}'::jsonb;
  end if;
  perform public._require_text(p_file_name, 'file_name_required');
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'import_empty' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'import_too_large' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_skipped, '[]'::jsonb)) is distinct from 'array' then
    raise exception 'import_empty' using errcode = '22023';
  end if;

  select id into v_opening from public.fee_heads where code = 'OPENING';
  insert into public.import_batches (file_name, source)
  values (left(btrim(p_file_name), 200), 'tracker')
  returning id into v_batch;

  for r in select value from jsonb_array_elements(p_rows) loop
    v_row := (r ->> 'row_no')::integer;
    begin
      v_code := btrim(r ->> 'student_code');
      v_name := nullif(btrim(coalesce(r ->> 'full_name', '')), '');
      v_phone := nullif(btrim(coalesce(r ->> 'phone', '')), '');
      v_gname := nullif(btrim(coalesce(r ->> 'guardian_name', '')), '');
      v_gphone := nullif(btrim(coalesce(r ->> 'guardian_phone', '')), '');
      v_course := nullif(r ->> 'course_id', '')::uuid;
      v_batch_id := nullif(r ->> 'batch_id', '')::uuid;
      v_admitted := nullif(r ->> 'admitted_on', '')::date;
      v_due := nullif(r ->> 'opening_due', '')::numeric;
      v_blood := nullif(btrim(coalesce(r ->> 'blood_group', '')), '');
      if v_row is null or v_row < 1 then
        raise exception 'row number missing';
      end if;
      if v_code is null or v_code = '' then
        raise exception 'student ID missing';
      end if;

      select * into s from public.students where upper(student_code) = upper(v_code) for update;
      v_found := found;
      if not v_found then
        if v_name is null then
          raise exception 'name missing';
        end if;
        insert into public.students
          (student_code, full_name, phone, guardian_name, guardian_phone, course_id, batch_id, admitted_on, blood_group, import_batch_id)
        values (v_code, v_name, v_phone, v_gname, v_gphone, v_course, v_batch_id, v_admitted, v_blood, v_batch)
        returning * into v_new;
        v_action := 'created';
        v_before := null;
        v_created := v_created + 1;
      else
        -- Only filled-in cells count. A new course takes the row's batch with it (or none),
        -- since a batch always belongs to its course.
        v_new := s;
        v_new.full_name := coalesce(v_name, s.full_name);
        v_new.phone := coalesce(v_phone, s.phone);
        v_new.guardian_name := coalesce(v_gname, s.guardian_name);
        v_new.guardian_phone := coalesce(v_gphone, s.guardian_phone);
        v_new.admitted_on := coalesce(v_admitted, s.admitted_on);
        v_new.blood_group := coalesce(v_blood, s.blood_group);
        if v_course is not null and v_course is distinct from s.course_id then
          v_new.course_id := v_course;
          v_new.batch_id := v_batch_id;
        elsif v_batch_id is not null then
          v_new.batch_id := v_batch_id;
        end if;
        v_before := jsonb_build_object('full_name', s.full_name, 'phone', s.phone, 'guardian_name', s.guardian_name,
          'guardian_phone', s.guardian_phone, 'course_id', s.course_id, 'batch_id', s.batch_id, 'admitted_on', s.admitted_on, 'blood_group', s.blood_group);
        if (v_new.full_name, v_new.phone, v_new.guardian_name, v_new.guardian_phone, v_new.course_id, v_new.batch_id, v_new.admitted_on, v_new.blood_group)
           is distinct from (s.full_name, s.phone, s.guardian_name, s.guardian_phone, s.course_id, s.batch_id, s.admitted_on, s.blood_group) then
          update public.students
          set full_name = v_new.full_name, phone = v_new.phone, guardian_name = v_new.guardian_name,
              guardian_phone = v_new.guardian_phone, course_id = v_new.course_id, batch_id = v_new.batch_id,
              admitted_on = v_new.admitted_on, blood_group = v_new.blood_group
          where id = s.id
          returning * into v_new;
          v_action := 'updated';
          v_updated := v_updated + 1;
        else
          v_action := 'unchanged';
          v_unchanged := v_unchanged + 1;
        end if;
      end if;
      v_after := jsonb_build_object('full_name', v_new.full_name, 'phone', v_new.phone, 'guardian_name', v_new.guardian_name,
        'guardian_phone', v_new.guardian_phone, 'course_id', v_new.course_id, 'batch_id', v_new.batch_id,
        'admitted_on', v_new.admitted_on, 'blood_group', v_new.blood_group);

      -- The old balance, once per student.
      if v_due is not null and v_due > 0
         and not exists (select 1 from public.ledger_entries e where e.student_id = v_new.id and e.fee_head_id = v_opening) then
        perform public._check_amount(v_due);
        select coalesce(max(seq), 0) + 1 into v_seq from public.student_installments where student_id = v_new.id;
        insert into public.student_installments (student_id, seq, label, due_on)
        values (v_new.id, v_seq, 'পূর্বের হিসাব', public.today_dhaka())
        returning id into v_inst;
        insert into public.ledger_entries (student_id, kind, amount, installment_id, fee_head_id, note, import_batch_id)
        values (v_new.id, 'charge', v_due, v_inst, v_opening, 'Tracker থেকে আনা পুরনো বাকি', v_batch);
        v_opening_count := v_opening_count + 1;
        v_opening_total := v_opening_total + v_due;
        v_after := v_after || jsonb_build_object('opening_due', v_due);
      end if;

      insert into public.import_rows (batch_id, row_no, student_id, action, before_data, after_data)
      values (v_batch, v_row, v_new.id, v_action, v_before, v_after);
    exception when others then
      raise exception 'import_row_invalid' using errcode = 'P0001', detail = format('row=%s %s', v_row, sqlerrm);
    end;
  end loop;

  insert into public.import_rows (batch_id, row_no, action, problem)
  select v_batch, (x ->> 'row_no')::integer, 'skipped', left(coalesce(x ->> 'problem', ''), 300)
  from jsonb_array_elements(coalesce(p_skipped, '[]'::jsonb)) x
  where (x ->> 'row_no') ~ '^[0-9]+$' and (x ->> 'row_no')::integer >= 1
  on conflict (batch_id, row_no) do nothing;
  get diagnostics v_skipped = row_count;

  v_result := jsonb_build_object('batch_id', v_batch, 'created', v_created, 'updated', v_updated,
    'unchanged', v_unchanged, 'skipped', v_skipped, 'opening_count', v_opening_count, 'opening_total', v_opening_total);
  update public.import_batches set counts = v_result - 'batch_id' where id = v_batch;
  return public._finish_request(p_client_request_id, v_result);
end
$function$;

CREATE OR REPLACE FUNCTION public.import_students(p_file_name text, p_rows jsonb, p_skipped jsonb DEFAULT '[]'::jsonb, p_client_request_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_result jsonb;
  r jsonb;
  v_plan uuid;
  v_student uuid;
  v_given integer := 0;
  v_paid numeric;
  v_paid_count integer := 0;
  v_paid_total numeric := 0;
  v_step text;
begin
  v_result := public._import_students(p_file_name, p_rows, p_skipped, p_client_request_id);
  if coalesce((v_result ->> 'replayed')::boolean, false) then
    return v_result;
  end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    begin
      v_step := 'plan';
      v_plan := nullif(r ->> 'fee_plan_id', '')::uuid;
      if v_plan is not null then
        select id into v_student from public.students where upper(student_code) = upper(btrim(r ->> 'student_code'));
        if exists (
          select 1 from public.fee_plans where id = v_plan and student_id is not null
        ) then
          raise exception 'fee_plan_not_found';
        end if;
        if not exists (select 1 from public.student_installments where student_id = v_student and fee_plan_id = v_plan) then
          perform public.assign_fee_plan(v_student, v_plan, null);
          v_given := v_given + 1;
        end if;
      end if;
      v_step := 'paid';
      v_paid := nullif(r ->> 'paid_before', '')::numeric;
      if v_paid is not null and v_paid <> 0 then
        select id into v_student from public.students where upper(student_code) = upper(btrim(r ->> 'student_code'));
        if public._paid_before(v_student, v_paid, nullif(r ->> 'paid_on', '')::date, (v_result ->> 'batch_id')::uuid) then
          v_paid_count := v_paid_count + 1;
          v_paid_total := v_paid_total + v_paid;
        end if;
      end if;
    exception when others then
      raise exception 'import_row_invalid' using errcode = 'P0001',
        detail = format('row=%s %s: %s', r ->> 'row_no', v_step, sqlerrm);
    end;
  end loop;
  v_result := v_result || jsonb_build_object('plans_given', v_given, 'paid_count', v_paid_count, 'paid_total', v_paid_total);
  update public.import_batches set counts = v_result - 'batch_id' where id = (v_result ->> 'batch_id')::uuid;
  return v_result;
end
$function$;
