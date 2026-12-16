-- The students page: each student with their balance, what they paid, and whether anything is
-- overdue, so the page can filter and sort on money (only due, only overdue, most due first)
-- across all pages, not just the 50 rows it shows. Reads with the caller's rights, like the
-- views it is built on.
create view public.student_list
with (security_invoker = true)
as
select
  s.id,
  s.student_code,
  s.full_name,
  s.phone,
  s.status,
  s.course_id,
  s.batch_id,
  s.photo_path,
  s.blood_group,
  s.admitted_on,
  coalesce(b.balance, 0)::numeric(12, 2) as balance,
  (coalesce(b.charged, 0) - coalesce(b.discounted, 0))::numeric(12, 2) as fee,
  (coalesce(b.paid, 0) - coalesce(b.refunded, 0))::numeric(12, 2) as paid,
  exists (
    select 1 from public.installment_balances i
    where i.student_id = s.id and i.status = 'overdue'
  ) as overdue
from public.students s
left join public.student_balances b on b.student_id = s.id;

revoke all on public.student_list from anon, authenticated;
grant select on public.student_list to authenticated;
