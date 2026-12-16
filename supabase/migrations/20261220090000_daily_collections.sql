-- Money collected on each of the last p_days days (Dhaka dates, today last), for the dashboard's
-- chart and the sidebar's "today against the usual day". Payments only, not cancelled, not
-- imported; days without any are 0. online: paid through the gateway (no staff receiver).
create function public.staff_daily_collections(p_days integer default 30)
returns table (day date, amount numeric, online numeric, receipts bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.today_dhaka();
  v_days integer := least(greatest(coalesce(p_days, 30), 1), 90);
  v_from timestamptz := (v_today - (v_days - 1))::timestamp at time zone 'Asia/Dhaka';
begin
  perform public.require_staff_role('super_admin', 'accounts', 'cashier', 'viewer');

  return query
  with r as (
    select (x.received_at at time zone 'Asia/Dhaka')::date as d, x.amount, x.received_by
    from public.receipts x
    where x.kind = 'payment' and x.cancelled_at is null and x.import_batch_id is null
      and x.received_at >= v_from
  )
  select g.d::date,
         coalesce(sum(r.amount), 0)::numeric,
         coalesce(sum(r.amount) filter (where r.received_by is null), 0)::numeric,
         count(r.amount)
  from generate_series(v_today - (v_days - 1), v_today, interval '1 day') as g(d)
  left join r on r.d = g.d::date
  group by g.d
  order by g.d;
end
$$;

revoke execute on function public.staff_daily_collections(integer) from public, anon;
grant execute on function public.staff_daily_collections(integer) to authenticated;
