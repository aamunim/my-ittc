-- Receipt design, part two.
--   * A new paper, "a4l": A4 landscape, office copy and student copy side by side in two columns.
--   * Every time a receipt is printed it is logged; the first print is the original and each
--     later one carries a "duplicate · Nth print" stamp, so a reprint is never taken for the
--     original.

alter table public.receipt_templates drop constraint receipt_templates_paper_check;
alter table public.receipt_templates
  add constraint receipt_templates_paper_check check (paper in ('a4', 'a4l', 'a5', 'thermal80'));

create or replace function public.save_receipt_template(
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
  if p_config is null or jsonb_typeof(p_config) <> 'object' or v_paper is null or v_paper not in ('a4', 'a4l', 'a5', 'thermal80')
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

-- ---------------------------------------------------------------------------
-- Print log
-- ---------------------------------------------------------------------------
create table public.receipt_prints (
  id bigint generated always as identity primary key,
  receipt_id uuid not null references public.receipts (id),
  printed_at timestamptz not null default now(),
  printed_by uuid not null default auth.uid()
);

create index receipt_prints_receipt_idx on public.receipt_prints (receipt_id, printed_at);

create trigger receipt_prints_no_change
  before update or delete on public.receipt_prints
  for each row execute function public.forbid_change();
create trigger receipt_prints_no_truncate
  before truncate on public.receipt_prints
  for each statement execute function public.forbid_change();

alter table public.receipt_prints enable row level security;
revoke all on public.receipt_prints from anon, authenticated;
grant select on public.receipt_prints to authenticated;
create policy receipt_prints_read on public.receipt_prints for select to authenticated
  using ((select public.is_staff()));

-- Note one print of a receipt (the panel calls this when the print window closes). Returns how
-- many times it has now been printed. At most one note per person and receipt every 5 seconds,
-- so one print is not counted twice.
create function public.log_receipt_print(p_receipt_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');
  if not exists (select 1 from public.receipts where id = p_receipt_id) then
    raise exception 'receipt_not_found' using errcode = 'P0002';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('receipt-print:' || p_receipt_id::text, 0));
  if not exists (
    select 1 from public.receipt_prints
    where receipt_id = p_receipt_id and printed_by = auth.uid() and printed_at > now() - interval '5 seconds'
  ) then
    insert into public.receipt_prints (receipt_id) values (p_receipt_id);
  end if;
  select count(*) into v_count from public.receipt_prints where receipt_id = p_receipt_id;
  return v_count;
end
$$;

revoke execute on function public.log_receipt_print(uuid) from public, anon;
grant execute on function public.log_receipt_print(uuid) to authenticated;
