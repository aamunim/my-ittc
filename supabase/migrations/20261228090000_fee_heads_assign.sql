-- MY ITTC: fee head order and default amounts, and which plans each student has (for the
-- fee set-up's "assign" tab, which gives plans through bulk_assign_fee_plan).

-- A head's usual amount: the charge forms fill it in when the head is picked (it can be changed).
alter table public.fee_heads
  add column default_amount numeric(12, 2) check (default_amount is null or default_amount > 0);

-- New order for the heads, as one list of ids (receipts show heads in this order). The system
-- head OPENING keeps its place first; every head not in the list keeps its order after them.
create function public.reorder_fee_heads(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin', 'accounts');
  if p_ids is null or cardinality(p_ids) = 0 or cardinality(p_ids) > 200 then
    raise exception 'invalid_order' using errcode = '22023';
  end if;
  if cardinality(p_ids) <> (select count(distinct x) from unnest(p_ids) x) then
    raise exception 'invalid_order' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(p_ids) x where not exists (select 1 from public.fee_heads h where h.id = x)) then
    raise exception 'fee_head_not_found' using errcode = 'P0002';
  end if;

  with want as (
    select h.id,
      case
        when h.code = 'OPENING' then 5
        when o.pos is not null then 10 * o.pos::integer
        else 10 * cardinality(p_ids) + 10 + (row_number() over (order by h.sort_order, h.name_bn))::integer
      end as pos
    from public.fee_heads h
    left join unnest(p_ids) with ordinality as o(id, pos) on o.id = h.id
  )
  update public.fee_heads h set sort_order = w.pos
  from want w
  where w.id = h.id and h.sort_order is distinct from w.pos;
end
$$;

revoke execute on function public.reorder_fee_heads(uuid[]) from public, anon;
grant execute on function public.reorder_fee_heads(uuid[]) to authenticated;

-- Which plans each student has (one row per student and plan).
create view public.student_fee_plans
with (security_invoker = true)
as
select distinct si.student_id, si.fee_plan_id
from public.student_installments si
where si.fee_plan_id is not null;

revoke all on public.student_fee_plans from anon, authenticated;
grant select on public.student_fee_plans to authenticated;
