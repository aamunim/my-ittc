-- MY ITTC: the receipt designer. Templates and their versions exist since 20261212180400;
-- this adds saving (one call makes a new version), picking the template for a receipt, and
-- stamping each new receipt with the version in force, so it is always drawn the same way.
--
-- Which template a receipt uses: the student's course's active template, else the active default.
-- No template at all: the panel's built-in design (also used for receipts from before this).

-- One active template per course.
create unique index receipt_templates_one_per_course on public.receipt_templates (course_id)
  where active and course_id is not null;

create function public._current_template_version(p_student_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.id
  from public.receipt_templates t
  join public.receipt_template_versions v on v.template_id = t.id
  where t.active
    and (t.course_id = (select s.course_id from public.students s where s.id = p_student_id)
         or (t.course_id is null and t.is_default))
  order by (t.course_id is not null) desc, v.version desc
  limit 1
$$;

create function public.receipts_stamp_template()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.template_version_id is null then
    new.template_version_id := public._current_template_version(new.student_id);
  end if;
  return new;
end
$$;

create trigger receipts_stamp_template
  before insert on public.receipts
  for each row execute function public.receipts_stamp_template();

-- Save a template: a new one (p_template_id null) or a new version of one. The config is
-- checked by the panel; here only its shape. The first template saved becomes the default.
create function public.save_receipt_template(
  p_template_id uuid,
  p_name text,
  p_course_id uuid,
  p_is_default boolean,
  p_config jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := p_template_id;
  v_name text := public._require_text(p_name, 'name_required');
  v_paper text := p_config ->> 'paper';
  v_default boolean := coalesce(p_is_default, false);
  v_version integer;
  v_version_id uuid;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if p_config is null or jsonb_typeof(p_config) <> 'object' or v_paper is null or v_paper not in ('a4', 'a5', 'thermal80')
     or length(p_config::text) > 20000 then
    raise exception 'invalid_config' using errcode = '22023';
  end if;
  if length(v_name) > 80 then
    raise exception 'name_too_long' using errcode = '22023';
  end if;
  if p_course_id is not null and not exists (select 1 from public.courses where id = p_course_id) then
    raise exception 'course_not_found' using errcode = 'P0002';
  end if;
  if v_default and p_course_id is not null then
    raise exception 'default_has_no_course' using errcode = '22023';
  end if;
  if v_id is null and p_course_id is null
     and not exists (select 1 from public.receipt_templates where is_default and active) then
    v_default := true;
  end if;

  if v_default then
    update public.receipt_templates set is_default = false where is_default and id is distinct from v_id;
  end if;

  begin
    if v_id is null then
      insert into public.receipt_templates (name, course_id, paper, is_default)
      values (v_name, p_course_id, v_paper, v_default)
      returning id into v_id;
    else
      update public.receipt_templates
      set name = v_name, course_id = p_course_id, paper = v_paper, is_default = v_default
      where id = v_id;
      if not found then
        raise exception 'template_not_found' using errcode = 'P0002';
      end if;
    end if;
  exception when unique_violation then
    raise exception 'template_conflict' using errcode = 'P0001', detail = sqlerrm;
  end;

  -- Under the template row's lock, so two saves never take the same number.
  perform 1 from public.receipt_templates where id = v_id for update;
  select coalesce(max(version), 0) + 1 into v_version from public.receipt_template_versions where template_id = v_id;
  insert into public.receipt_template_versions (template_id, version, config)
  values (v_id, v_version, p_config)
  returning id into v_version_id;

  return jsonb_build_object('template_id', v_id, 'version', v_version, 'version_id', v_version_id, 'is_default', v_default);
end
$$;

grant execute on function public.save_receipt_template(uuid, text, uuid, boolean, jsonb) to authenticated;
