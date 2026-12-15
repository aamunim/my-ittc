-- MY ITTC: bring students over from the old Tracker in one go.
--   * import_students(): rows already checked by the admin panel, written all or nothing.
--     A student is found by ID (case ignored): new IDs are created, known ones get only the
--     fields that are filled in and differ. Each student's old balance goes on an installment
--     "পূর্বের হিসাব" (fee head OPENING), due on the import day, once per student: sending the
--     same file again adds no money. Rows the panel left out are logged as skipped.
--   * Every row is kept in import_rows with what it was before and after.

create function public.import_students(
  p_file_name text,
  p_rows jsonb,
  p_skipped jsonb default '[]'::jsonb,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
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
          (student_code, full_name, phone, guardian_name, guardian_phone, course_id, batch_id, admitted_on, import_batch_id)
        values (v_code, v_name, v_phone, v_gname, v_gphone, v_course, v_batch_id, v_admitted, v_batch)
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
        if v_course is not null and v_course is distinct from s.course_id then
          v_new.course_id := v_course;
          v_new.batch_id := v_batch_id;
        elsif v_batch_id is not null then
          v_new.batch_id := v_batch_id;
        end if;
        v_before := jsonb_build_object('full_name', s.full_name, 'phone', s.phone, 'guardian_name', s.guardian_name,
          'guardian_phone', s.guardian_phone, 'course_id', s.course_id, 'batch_id', s.batch_id, 'admitted_on', s.admitted_on);
        if (v_new.full_name, v_new.phone, v_new.guardian_name, v_new.guardian_phone, v_new.course_id, v_new.batch_id, v_new.admitted_on)
           is distinct from (s.full_name, s.phone, s.guardian_name, s.guardian_phone, s.course_id, s.batch_id, s.admitted_on) then
          update public.students
          set full_name = v_new.full_name, phone = v_new.phone, guardian_name = v_new.guardian_name,
              guardian_phone = v_new.guardian_phone, course_id = v_new.course_id, batch_id = v_new.batch_id,
              admitted_on = v_new.admitted_on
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
        'admitted_on', v_new.admitted_on);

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
$$;

revoke execute on function public.import_students(text, jsonb, jsonb, uuid) from public, anon;
grant execute on function public.import_students(text, jsonb, jsonb, uuid) to authenticated;
