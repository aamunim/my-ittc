-- Student app: the helpline numbers behind the dashboard's floating button (Principal, Registrar,
-- Developer...). The office adds and changes them on the panel (Settings → App).
--   * Only a super admin changes them, with a fresh authenticator code, as for other settings.
--   * Students read them through app_helplines(): not public, as these are people's phone numbers.

create table public.app_helplines (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> '' and length(title) <= 40),
  name text check (name is null or (btrim(name) <> '' and length(name) <= 60)),
  phone text not null check (phone ~ '^\+?[0-9]{3,15}$'),
  sort_order integer not null default 0 check (sort_order between 0 and 999),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.app_helplines enable row level security;
revoke all on public.app_helplines from anon, authenticated;
grant select, insert, update, delete on public.app_helplines to authenticated;
create policy app_helplines_read on public.app_helplines for select to authenticated
  using ((select public.is_staff()));
create policy app_helplines_insert on public.app_helplines for insert to authenticated
  with check ((select public.has_staff_role('super_admin')));
create policy app_helplines_update on public.app_helplines for update to authenticated
  using ((select public.has_staff_role('super_admin')))
  with check ((select public.has_staff_role('super_admin')));
create policy app_helplines_delete on public.app_helplines for delete to authenticated
  using ((select public.has_staff_role('super_admin')));

create function public._step_up_helplines()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._require_fresh_mfa();
  return coalesce(new, old);
end
$$;
revoke execute on function public._step_up_helplines() from public, anon, authenticated;

create trigger app_helplines_step_up
  before insert or update or delete on public.app_helplines
  for each row execute function public._step_up_helplines();
create trigger app_helplines_audit
  after insert or update or delete on public.app_helplines
  for each row execute function public.audit_trigger('id');

-- The numbers to show, in the office's order. Anyone who is not a student gets none.
create function public.app_helplines()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('title', h.title, 'name', h.name, 'phone', h.phone)
    order by h.sort_order, h.title), '[]'::jsonb)
  from public.app_helplines h
  where h.active and exists (select 1 from public.my_student_ids())
$$;
revoke execute on function public.app_helplines() from public, anon;
grant execute on function public.app_helplines() to authenticated;
