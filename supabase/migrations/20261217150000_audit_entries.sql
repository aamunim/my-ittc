-- MY ITTC: audit_log for the panel's audit page, without the logo. A settings change logs the
-- whole row twice, logo included (up to ~280 KB); the page only needs to know it changed.
-- security_invoker: audit_log's own policy (super admin and accounts) still decides who reads.
create view public.audit_entries
with (security_invoker = true)
as
select
  l.id,
  l.at,
  l.actor,
  l.action,
  l.table_name,
  l.row_id,
  l.old_data - 'institution_logo' as old_data,
  l.new_data - 'institution_logo' as new_data,
  (l.old_data -> 'institution_logo') is distinct from (l.new_data -> 'institution_logo') as logo_changed
from public.audit_log l;

grant select on public.audit_entries to authenticated;
