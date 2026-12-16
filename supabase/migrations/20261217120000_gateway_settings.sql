-- MY ITTC: SSLCommerz settings, entered by a super admin on the panel's Settings page.
--
-- The store ID and password are kept encrypted in Supabase Vault. They are written through
-- save_gateway_settings() and never read back by the panel or any app: only the edge functions
-- (service role) get them, from gateway_config(). The panel shows only whether they are set and
-- the store ID's last characters.

-- Vault is on in every hosted Supabase project; this only makes sure.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'supabase_vault') then
    create extension if not exists supabase_vault with schema vault;
  end if;
end
$$;

alter table public.app_settings
  add column online_payment_enabled boolean not null default false,
  add column sslcommerz_live boolean not null default false,
  -- The panel's address, where students come back to after paying. Set from the panel itself.
  add column public_site_url text check (public_site_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?$'),
  add column gateway_updated_at timestamptz,
  add column gateway_updated_by uuid;

create function public._vault_put(p_name text, p_value text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := (select s.id from vault.secrets s where s.name = p_name);
begin
  if v_id is null then
    perform vault.create_secret(p_value, p_name, 'MY ITTC: set on the Settings page');
  else
    perform vault.update_secret(v_id, p_value);
  end if;
end
$$;

create function public._vault_get(p_name text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.decrypted_secret from vault.decrypted_secrets s where s.name = p_name
$$;

-- Super admin. Blank store ID or password keeps the one already saved. Payments can be switched
-- on only once both are saved.
create function public.save_gateway_settings(
  p_enabled boolean,
  p_live boolean,
  p_site_url text,
  p_store_id text default null,
  p_store_password text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text := nullif(btrim(p_store_id), '');
  v_pass text := nullif(btrim(p_store_password), '');
begin
  perform public.require_staff_role('super_admin');
  if p_enabled is null or p_live is null then
    raise exception 'invalid_settings' using errcode = '22023';
  end if;
  if p_site_url is null or p_site_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?$' then
    raise exception 'invalid_site_url' using errcode = '22023';
  end if;
  if v_id is not null and v_id !~ '^[A-Za-z0-9_.-]{3,64}$' then
    raise exception 'invalid_store_id' using errcode = '22023';
  end if;
  if v_pass is not null and (length(v_pass) > 200 or v_pass ~ '\s') then
    raise exception 'invalid_store_password' using errcode = '22023';
  end if;

  if v_id is not null then
    perform public._vault_put('sslcommerz_store_id', v_id);
  end if;
  if v_pass is not null then
    perform public._vault_put('sslcommerz_store_password', v_pass);
  end if;
  if p_enabled and (public._vault_get('sslcommerz_store_id') is null or public._vault_get('sslcommerz_store_password') is null) then
    raise exception 'gateway_not_set' using errcode = 'P0001';
  end if;

  update public.app_settings
  set online_payment_enabled = p_enabled, sslcommerz_live = p_live, public_site_url = p_site_url,
      gateway_updated_at = now(), gateway_updated_by = auth.uid()
  where id;
  return public.gateway_settings_status();
end
$$;

-- What the Settings page shows. Never the password; the store ID only by its last characters.
create function public.gateway_settings_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  a public.app_settings;
  v_id text := public._vault_get('sslcommerz_store_id');
begin
  perform public.require_staff_role('super_admin');
  select * into a from public.app_settings;
  return jsonb_build_object(
    'enabled', a.online_payment_enabled,
    'live', a.sslcommerz_live,
    'site_url', a.public_site_url,
    'store_id_hint', case when v_id is null then null else '…' || right(v_id, 3) end,
    'has_password', public._vault_get('sslcommerz_store_password') is not null,
    'updated_at', a.gateway_updated_at,
    'updated_by', (select st.full_name from public.staff st where st.user_id = a.gateway_updated_by)
  );
end
$$;

-- Edge functions only: everything they need to talk to SSLCommerz. Null until set up. Switched
-- off ('enabled' false) still answers, so payments already made can be confirmed.
create function public.gateway_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'store_id', public._vault_get('sslcommerz_store_id'),
    'store_password', public._vault_get('sslcommerz_store_password'),
    'live', a.sslcommerz_live,
    'site_url', a.public_site_url,
    'enabled', a.online_payment_enabled
  )
  from public.app_settings a
  where a.public_site_url is not null
    and public._vault_get('sslcommerz_store_id') is not null
    and public._vault_get('sslcommerz_store_password') is not null
$$;

-- The pay page says when online payment is off, and no attempt starts while it is.
create or replace function public.pay_link_info(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'student_name', public._mask_name(s.full_name),
    'student_code', s.student_code,
    'payable', public._payable(s.id),
    'partial_allowed', (select a.partial_payment_enabled from public.app_settings a),
    'enabled', (select a.online_payment_enabled from public.app_settings a),
    'installments', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.installment_id, 'label', d.label, 'due_on', d.due_on, 'due', d.due)
                       order by d.due_on)
      from public._due_installments(s.id) d
    ), '[]'::jsonb)
  )
  from public.students s
  where s.id = public._pay_link_student(p_token)
$$;

create function public._online_start_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not (select a.online_payment_enabled from public.app_settings a) then
    raise exception 'not_enabled' using errcode = 'P0001';
  end if;
  return new;
end
$$;

create trigger online_payments_enabled
  before insert on public.online_payments
  for each row execute function public._online_start_guard();

revoke execute on function public._vault_put(text, text) from public, anon, authenticated, service_role;
revoke execute on function public._vault_get(text) from public, anon, authenticated, service_role;
grant execute on function public.save_gateway_settings(boolean, boolean, text, text, text) to authenticated;
grant execute on function public.gateway_settings_status() to authenticated;
revoke execute on function public.gateway_config() from public, anon, authenticated;
grant execute on function public.gateway_config() to service_role;
