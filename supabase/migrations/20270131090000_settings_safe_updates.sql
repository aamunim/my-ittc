-- On Supabase the API's connections load pg-safeupdate, which refuses an UPDATE with no WHERE,
-- inside these functions too: saving from the panel failed. Each writes the one settings row, so
-- each now says so. Nothing else in them changes; their grants stay.

create or replace function public.save_money_limits(
  p_refund_limit numeric,
  p_cancel_limit integer,
  p_large_discount numeric,
  p_office_start time,
  p_office_end time
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  if (p_refund_limit is not null and (p_refund_limit <= 0 or p_refund_limit >= 10000000000 or p_refund_limit <> round(p_refund_limit, 2)))
    or (p_cancel_limit is not null and p_cancel_limit not between 1 and 1000)
    or (p_large_discount is not null and (p_large_discount <= 0 or p_large_discount >= 10000000000 or p_large_discount <> round(p_large_discount, 2))) then
    raise exception 'invalid_limit' using errcode = '22023';
  end if;
  if p_office_start is null or p_office_end is null or p_office_start >= p_office_end then
    raise exception 'invalid_hours' using errcode = '22023';
  end if;
  update public.app_settings set
    daily_refund_approve_limit = p_refund_limit,
    daily_cancel_approve_limit = p_cancel_limit,
    large_discount_alert = p_large_discount,
    office_start = p_office_start,
    office_end = p_office_end,
    security_updated_at = now(),
    security_updated_by = auth.uid()
  where id;
end
$$;

create or replace function public.save_security_settings(p_idle_cashier integer, p_idle_other integer, p_max_hours integer, p_step_up boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  if p_idle_cashier is null or p_idle_cashier not between 5 and 240
    or p_idle_other is null or p_idle_other not between 5 and 240 then
    raise exception 'invalid_idle' using errcode = '22023';
  end if;
  if p_max_hours is null or p_max_hours not between 1 and 24 then
    raise exception 'invalid_hours' using errcode = '22023';
  end if;
  update public.app_settings set
    idle_lock_cashier_min = p_idle_cashier,
    idle_lock_other_min = p_idle_other,
    max_session_hours = p_max_hours,
    step_up_enabled = coalesce(p_step_up, true),
    security_updated_at = now(),
    security_updated_by = auth.uid()
  where id;
end
$$;

create or replace function public.save_sms_settings(
  p_enabled boolean,
  p_url_template text,
  p_method text,
  p_sender_id text,
  p_success_match text,
  p_country_code boolean,
  p_template text,
  p_api_key text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := nullif(btrim(p_url_template), '');
  v_key text := nullif(btrim(p_api_key), '');
begin
  perform public.require_staff_role('super_admin');
  if v_url is not null and (length(v_url) > 500 or v_url !~ '^https?://' or position('{to}' in v_url) = 0 or position('{message}' in v_url) = 0) then
    raise exception 'invalid_url_template' using errcode = '22023';
  end if;
  if p_method not in ('GET', 'POST') then
    raise exception 'invalid_method' using errcode = '22023';
  end if;
  if p_template is null or btrim(p_template) = '' or length(p_template) > 600 then
    raise exception 'invalid_template' using errcode = '22023';
  end if;
  if v_key is not null then
    if length(v_key) > 300 then
      raise exception 'invalid_api_key' using errcode = '22023';
    end if;
    perform public._vault_put('sms_api_key', v_key);
  end if;
  if p_enabled and (v_url is null or (position('{api_key}' in v_url) > 0 and public._vault_get('sms_api_key') is null)) then
    raise exception 'sms_not_ready' using errcode = 'P0001';
  end if;
  update public.app_settings set
    sms_enabled = coalesce(p_enabled, false),
    sms_url_template = v_url,
    sms_method = p_method,
    sms_sender_id = nullif(btrim(left(p_sender_id, 40)), ''),
    sms_success_match = nullif(btrim(left(p_success_match, 100)), ''),
    sms_country_code = coalesce(p_country_code, true),
    sms_template = btrim(p_template),
    sms_updated_at = now(),
    sms_updated_by = auth.uid()
  where id;
end
$$;

create or replace function public.set_cash_book_start(p_from date, p_opening numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  if p_from is not null and p_from > public.today_dhaka() then
    raise exception 'invalid_date' using errcode = '22023';
  end if;
  if p_opening is null or p_opening < 0 or p_opening >= 10000000000 or p_opening <> round(p_opening, 2) then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  update public.app_settings set cash_book_from = p_from, cash_book_opening = case when p_from is null then 0 else p_opening end
  where id;
end
$$;

create or replace function public.set_ip_lock(p_enabled boolean, p_current_ip text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  if p_enabled and not public._ip_listed(public._ip_or_null(p_current_ip)) then
    raise exception 'would_lock_out' using errcode = 'P0001';
  end if;
  update public.app_settings set ip_lock_enabled = coalesce(p_enabled, false),
    security_updated_at = now(), security_updated_by = auth.uid()
  where id;
end
$$;

create or replace function public.set_smtp_confirmed(p_done boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_staff_role('super_admin');
  update public.app_settings set
    smtp_confirmed_at = case when p_done then now() end,
    smtp_confirmed_by = case when p_done then auth.uid() end
  where id;
end
$$;
