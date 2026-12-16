-- Due reminders by SMS.
--
-- Any Bangladeshi SMS provider with an HTTP API works: a super admin enters the provider's send
-- address as a template, e.g. https://provider.example/send?api_key={api_key}&to={to}&msg={message}
-- (the panel offers a few providers' addresses to start from), the sender ID and the text that
-- the provider's answer holds on success. The API key goes to Supabase Vault and is never read
-- back; only the sms-send edge function (service role) gets it, through sms_config().
--
-- Sending: accounts or super admin pick students on the panel's SMS page. queue_due_reminders()
-- writes one sms_messages row per student (text filled in from the student's dues) under a
-- batch id; the panel then asks the sms-send edge function to send the batch, a few messages at
-- a time (sms_claim / sms_mark). Messages not sent stay queued and can be sent later. Every
-- message, sent or failed, stays in sms_messages.

alter table public.app_settings
  add column sms_enabled boolean not null default false,
  add column sms_url_template text check (sms_url_template is null or (length(sms_url_template) <= 500
    and sms_url_template ~ '^https?://' and position('{to}' in sms_url_template) > 0 and position('{message}' in sms_url_template) > 0)),
  add column sms_method text not null default 'GET' check (sms_method in ('GET', 'POST')),
  add column sms_sender_id text check (sms_sender_id is null or length(sms_sender_id) <= 40),
  -- Text the provider's answer contains when it took the message; blank: any HTTP 2xx answer.
  add column sms_success_match text check (sms_success_match is null or length(sms_success_match) <= 100),
  -- 880 1XXXXXXXXX (true) or 01XXXXXXXXX (false), as the provider wants.
  add column sms_country_code boolean not null default true,
  add column sms_template text not null default
    'প্রিয় অভিভাবক, {name} (ID {id})-এর বকেয়া ৳{due}, এর মধ্যে মেয়াদোত্তীর্ণ ৳{overdue}। অনুগ্রহ করে দ্রুত পরিশোধ করুন। {link} - {institution}'
    check (btrim(sms_template) <> '' and length(sms_template) <= 600),
  add column sms_updated_at timestamptz,
  add column sms_updated_by uuid;

create table public.sms_messages (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null,
  kind text not null default 'due_reminder' check (kind in ('due_reminder', 'test')),
  student_id uuid references public.students (id),
  phone text not null check (phone ~ '^01[3-9][0-9]{8}$'),
  body text not null check (length(body) <= 1000),
  parts integer not null check (parts between 1 and 20),
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed')),
  provider_response text check (provider_response is null or length(provider_response) <= 300),
  created_by uuid not null references public.staff (user_id),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  sent_at timestamptz
);

create index sms_messages_batch on public.sms_messages (batch_id);
create index sms_messages_created on public.sms_messages (created_at desc);
create index sms_messages_student on public.sms_messages (student_id, created_at desc);

alter table public.sms_messages enable row level security;
revoke all on public.sms_messages from anon, authenticated;
grant select on public.sms_messages to authenticated;
create policy sms_messages_read on public.sms_messages for select to authenticated
  using ((select public.has_staff_role('super_admin', 'accounts')));

-- How many SMS parts a text takes: plain English 160 a part (153 when split), anything else
-- (Bangla) 70 (67 when split).
create function public.sms_parts(p_body text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_body ~ '^[ -~\n]*$' then case when length(p_body) <= 160 then 1 else ceil(length(p_body) / 153.0)::int end
    else case when length(p_body) <= 70 then 1 else ceil(length(p_body) / 67.0)::int end
  end
$$;

-- Super admin. A blank API key keeps the saved one; SMS can be switched on only with a key and
-- a send address.
create function public.save_sms_settings(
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
    sms_updated_by = auth.uid();
end
$$;

-- What the panel may know about the API key: only whether it is saved.
create function public.sms_settings_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.has_staff_role('super_admin')
    then jsonb_build_object('has_api_key', public._vault_get('sms_api_key') is not null)
    else null end
$$;

-- The provider settings for the edge function. Service role only.
create function public.sms_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'enabled', a.sms_enabled,
    'url_template', a.sms_url_template,
    'method', a.sms_method,
    'sender_id', a.sms_sender_id,
    'success_match', a.sms_success_match,
    'country_code', a.sms_country_code,
    'api_key', public._vault_get('sms_api_key')
  )
  from public.app_settings a
$$;

-- A number in figures and Bangla digits, e.g. 12,500.
create function public._bn_taka(p_amount numeric)
returns text
language sql
immutable
set search_path = ''
as $$
  select translate(to_char(round(coalesce(p_amount, 0)), 'FM999,999,999,990'), '0123456789', '০১২৩৪৫৬৭৮৯')
$$;

-- One reminder per picked student, its text filled in from their dues. Accounts and super
-- admin. Students skipped (and why): archived, nothing owed, no phone, reminded in the
-- last 20 hours. At most 500 at a time. The guardian's phone first, else the student's.
-- Placeholders: {name} {id} {due} {overdue} {next_date} {next_amount} {course} {batch}
-- {institution} {link} (the student's online pay link, when online payment is on).
create function public.queue_due_reminders(
  p_student_ids uuid[],
  p_template text default null,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev jsonb;
  s public.app_settings;
  v_batch uuid := gen_random_uuid();
  v_template text;
  v_today date := public.today_dhaka();
  v_skipped jsonb := '[]'::jsonb;
  v_queued int := 0;
  v_parts int := 0;
  r record;
  v_phone text;
  v_body text;
  v_link text;
  v_overdue numeric;
  v_next record;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  v_prev := public._claim_request(p_client_request_id, 'queue_due_reminders');
  if v_prev is not null then
    return v_prev || jsonb_build_object('replayed', true);
  end if;
  select * into s from public.app_settings;
  if not s.sms_enabled then
    raise exception 'sms_off' using errcode = 'P0001';
  end if;
  if p_student_ids is null or cardinality(p_student_ids) = 0 then
    raise exception 'no_students' using errcode = '22023';
  end if;
  if cardinality(p_student_ids) > 500 then
    raise exception 'too_many' using errcode = '22023';
  end if;
  v_template := coalesce(nullif(btrim(p_template), ''), s.sms_template);
  if length(v_template) > 600 then
    raise exception 'invalid_template' using errcode = '22023';
  end if;

  for r in
    select st.id, st.student_code, st.full_name, st.phone, st.guardian_phone, st.status,
           coalesce(b.balance, 0) as balance, c.name as course, bt.name as batch
    from (select distinct unnest(p_student_ids) as id) x
    left join public.students st on st.id = x.id
    left join public.student_balances b on b.student_id = st.id
    left join public.courses c on c.id = st.course_id
    left join public.batches bt on bt.id = st.batch_id
  loop
    if r.student_code is null then
      continue;
    end if;
    v_phone := coalesce(r.guardian_phone, r.phone);
    if r.status = 'archived' then
      v_skipped := v_skipped || jsonb_build_object('student_id', r.id, 'reason', 'archived');
      continue;
    elsif r.balance <= 0 then
      v_skipped := v_skipped || jsonb_build_object('student_id', r.id, 'reason', 'nothing_due');
      continue;
    elsif v_phone is null then
      v_skipped := v_skipped || jsonb_build_object('student_id', r.id, 'reason', 'no_phone');
      continue;
    elsif exists (select 1 from public.sms_messages m where m.student_id = r.id and m.kind = 'due_reminder'
                  and m.status in ('queued', 'sending', 'sent') and m.created_at > now() - interval '20 hours') then
      v_skipped := v_skipped || jsonb_build_object('student_id', r.id, 'reason', 'recent');
      continue;
    end if;

    select least(coalesce(sum(i.balance) filter (where i.status = 'overdue'), 0), r.balance) into v_overdue
    from public.installment_balances i where i.student_id = r.id and i.balance > 0;
    select i.due_on, i.balance into v_next
    from public.installment_balances i
    where i.student_id = r.id and i.balance > 0 and i.due_on >= v_today
    order by i.due_on limit 1;

    v_link := '';
    if position('{link}' in v_template) > 0 and s.online_payment_enabled and s.public_site_url is not null then
      insert into public.pay_links as l (student_id, created_by) values (r.id, auth.uid())
      on conflict (student_id) do nothing;
      select s.public_site_url || '/pay/' || l.token into v_link from public.pay_links l where l.student_id = r.id;
    end if;

    v_body := v_template;
    v_body := replace(v_body, '{name}', r.full_name);
    v_body := replace(v_body, '{id}', r.student_code);
    v_body := replace(v_body, '{due}', public._bn_taka(r.balance));
    v_body := replace(v_body, '{overdue}', public._bn_taka(v_overdue));
    v_body := replace(v_body, '{next_date}', coalesce(translate(to_char(v_next.due_on, 'DD/MM/YYYY'), '0123456789', '০১২৩৪৫৬৭৮৯'), ''));
    v_body := replace(v_body, '{next_amount}', case when v_next.due_on is null then '' else public._bn_taka(v_next.balance) end);
    v_body := replace(v_body, '{course}', coalesce(r.course, ''));
    v_body := replace(v_body, '{batch}', coalesce(r.batch, ''));
    v_body := replace(v_body, '{institution}', coalesce(s.institution_name_bn, ''));
    v_body := replace(v_body, '{link}', coalesce(v_link, ''));
    v_body := btrim(regexp_replace(v_body, '[ \t]+', ' ', 'g'));

    insert into public.sms_messages (batch_id, kind, student_id, phone, body, parts, created_by)
    values (v_batch, 'due_reminder', r.id, v_phone, left(v_body, 1000), least(public.sms_parts(left(v_body, 1000)), 20), auth.uid());
    v_queued := v_queued + 1;
    v_parts := v_parts + least(public.sms_parts(left(v_body, 1000)), 20);
  end loop;

  return public._finish_request(p_client_request_id, jsonb_build_object(
    'batch_id', case when v_queued > 0 then v_batch end,
    'queued', v_queued, 'parts', v_parts, 'skipped', v_skipped, 'replayed', false));
end
$$;

-- A test message to one number. Super admin.
create function public.queue_test_sms(p_phone text, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch uuid := gen_random_uuid();
  v_phone text := public.normalize_bd_phone(p_phone);
begin
  perform public.require_staff_role('super_admin');
  if v_phone is null then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  if p_body is null or btrim(p_body) = '' or length(p_body) > 600 then
    raise exception 'invalid_template' using errcode = '22023';
  end if;
  if not (select a.sms_enabled from public.app_settings a) then
    raise exception 'sms_off' using errcode = 'P0001';
  end if;
  insert into public.sms_messages (batch_id, kind, phone, body, parts, created_by)
  values (v_batch, 'test', v_phone, btrim(p_body), least(public.sms_parts(btrim(p_body)), 20), auth.uid());
  return v_batch;
end
$$;

-- Whether the signed-in person may send this batch: accounts or super admin, and it is theirs.
-- The edge function asks this with the caller's own token before it sends anything.
create function public.sms_batch_allowed(p_batch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_staff_role('super_admin', 'accounts')
    and exists (select 1 from public.sms_messages m where m.batch_id = p_batch_id and m.created_by = auth.uid())
$$;

-- The next few messages of a batch to send, marked as being sent. A message left "sending" for
-- ten minutes (the sender stopped) is taken again. Service role only.
create function public.sms_claim(p_batch_id uuid, p_limit integer default 20)
returns table (id uuid, phone text, body text)
language sql
security definer
set search_path = ''
as $$
  update public.sms_messages m set status = 'sending', claimed_at = now()
  where m.id in (
    select x.id from public.sms_messages x
    where x.batch_id = p_batch_id
      and (x.status = 'queued' or (x.status = 'sending' and x.claimed_at < now() - interval '10 minutes'))
    order by x.created_at, x.id
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
    for update skip locked
  )
  returning m.id, m.phone, m.body
$$;

-- The provider's answer for one message. Service role only.
create function public.sms_mark(p_id uuid, p_ok boolean, p_response text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.sms_messages
  set status = case when p_ok then 'sent' else 'failed' end,
      provider_response = left(p_response, 300),
      sent_at = case when p_ok then now() end
  where id = p_id and status = 'sending'
$$;

-- What is left of a batch: queued or sending. For the panel's progress.
create function public.sms_batch_left(p_batch_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when public.has_staff_role('super_admin', 'accounts') then jsonb_build_object(
    'queued', count(*) filter (where m.status in ('queued', 'sending')),
    'sent', count(*) filter (where m.status = 'sent'),
    'failed', count(*) filter (where m.status = 'failed'))
  end
  from public.sms_messages m where m.batch_id = p_batch_id
$$;

-- Send a failed message again: back in its batch's queue. Accounts and super admin.
create function public.sms_retry(p_batch_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  perform public.require_staff_role('super_admin', 'accounts');
  update public.sms_messages set status = 'queued', provider_response = null, claimed_at = null
  where batch_id = p_batch_id and status = 'failed';
  get diagnostics v_n = row_count;
  -- The batch becomes the caller's, so they may send it.
  update public.sms_messages set created_by = auth.uid() where batch_id = p_batch_id and status in ('queued', 'sending');
  return v_n;
end
$$;

revoke execute on function public.sms_parts(text) from public, anon, authenticated;
revoke execute on function public._bn_taka(numeric) from public, anon, authenticated;
revoke execute on function public.save_sms_settings(boolean, text, text, text, text, boolean, text, text) from public, anon;
revoke execute on function public.sms_settings_status() from public, anon;
revoke execute on function public.sms_config() from public, anon, authenticated;
revoke execute on function public.queue_due_reminders(uuid[], text, uuid) from public, anon;
revoke execute on function public.queue_test_sms(text, text) from public, anon;
revoke execute on function public.sms_batch_allowed(uuid) from public, anon;
revoke execute on function public.sms_claim(uuid, integer) from public, anon, authenticated;
revoke execute on function public.sms_mark(uuid, boolean, text) from public, anon, authenticated;
revoke execute on function public.sms_batch_left(uuid) from public, anon;
revoke execute on function public.sms_retry(uuid) from public, anon;
grant execute on function public.save_sms_settings(boolean, text, text, text, text, boolean, text, text) to authenticated;
grant execute on function public.sms_settings_status() to authenticated;
grant execute on function public.queue_due_reminders(uuid[], text, uuid) to authenticated;
grant execute on function public.queue_test_sms(text, text) to authenticated;
grant execute on function public.sms_batch_allowed(uuid) to authenticated;
grant execute on function public.sms_batch_left(uuid) to authenticated;
grant execute on function public.sms_retry(uuid) to authenticated;
grant execute on function public.sms_config() to service_role;
grant execute on function public.sms_claim(uuid, integer) to service_role;
grant execute on function public.sms_mark(uuid, boolean, text) to service_role;
