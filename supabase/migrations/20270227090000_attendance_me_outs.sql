-- Staff attendance: as before, and the goings out that the principal denied for somebody they had picked
-- by mistake are no longer said to be their own.
create or replace function public.attendance_save_me(p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by uuid := public._attendance_viewer();
  v_old uuid;
begin
  if not exists (select 1 from public.attendance_people where id = p_person and to_day is null) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select person_id into v_old from public.attendance_viewers where user_id = v_by for update;
  update public.attendance_viewers set person_id = p_person where user_id = v_by;
  -- What they wrote of themselves before saying so counts too, and no more of somebody picked by mistake.
  update public.attendance_marks set by_self = person_id = p_person where created_by = v_by and person_id in (p_person, v_old) and by_self <> (person_id = p_person);
  update public.attendance_added set by_self = person_id = p_person where created_by = v_by and person_id in (p_person, v_old) and by_self <> (person_id = p_person);
  update public.attendance_outs set by_self = false where person_id = v_old and person_id <> p_person and by_self;
end
$$;
