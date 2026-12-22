-- Calls the student app's API every 5 minutes, so it is less often started cold for the first
-- student after a quiet spell. Run once, by hand, in Supabase -> SQL Editor, with <project-ref>
-- replaced by the project's reference id. The address answers only "is the API up": no key, no data.
--
-- To stop it:  select cron.unschedule('keep-app-api-warm');

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'keep-app-api-warm',
  '*/5 * * * *',
  $$ select net.http_get('https://<project-ref>.supabase.co/functions/v1/app-api/v1/health') $$
);
