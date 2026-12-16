-- Student ID card design: one design for the institute, a single row.
--
-- config holds the choices (portrait or landscape, colour, title, what shows on each side,
-- the rules on the back); the admin panel checks them and fills in defaults for anything
-- missing. signature is the principal's signature as a small image data: URL, printed on the
-- back. Cards are not records (unlike receipts), so a change applies to every card printed
-- after it; the audit log keeps who changed what.

create table public.id_card_design (
  id boolean primary key default true check (id),
  config jsonb not null default '{}' check (jsonb_typeof(config) = 'object' and pg_column_size(config) <= 8000),
  signature text check (signature is null or (
    length(signature) <= 120000 and signature ~ '^data:image/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$'
  )),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

insert into public.id_card_design (id) values (true) on conflict do nothing;

create function public._id_card_design_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger id_card_design_touch
  before update on public.id_card_design
  for each row execute function public._id_card_design_touch();
create trigger id_card_design_audit
  after insert or update or delete on public.id_card_design
  for each row execute function public.audit_trigger('id');

alter table public.id_card_design enable row level security;
revoke all on public.id_card_design from anon, authenticated;
grant select on public.id_card_design to authenticated;
grant update (config, signature) on public.id_card_design to authenticated;
create policy id_card_design_read on public.id_card_design for select to authenticated
  using ((select public.is_staff()));
create policy id_card_design_update on public.id_card_design for update to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')))
  with check ((select public.has_staff_role('super_admin', 'accounts')));

-- The audit page leaves out the signature image as it does the logo; it only says it changed.
-- (A view may only gain columns at the end.)
create or replace view public.audit_entries
with (security_invoker = true)
as
select
  l.id,
  l.at,
  l.actor,
  l.action,
  l.table_name,
  l.row_id,
  l.old_data - 'institution_logo' - 'signature' as old_data,
  l.new_data - 'institution_logo' - 'signature' as new_data,
  (l.old_data -> 'institution_logo') is distinct from (l.new_data -> 'institution_logo') as logo_changed,
  (l.old_data -> 'signature') is distinct from (l.new_data -> 'signature') as signature_changed
from public.audit_log l;
