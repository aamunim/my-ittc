-- Supabase's API connections refuse an UPDATE or DELETE with no WHERE (pg-safeupdate), which the
-- plain Postgres here does not: so no function may hold one.

\set QUIET on
set client_min_messages = warning;

select tests.eq(
  (select coalesce(string_agg(distinct p.proname, ', '), '')
   from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace,
   lateral regexp_split_to_table(regexp_replace(p.prosrc, '--[^\n]*', '', 'g'), ';') as st(sql)
   where n.nspname in ('public', 'private')
     and st.sql ~* '\m(update\s+(public\.)?\w+(\s+(as\s+)?\w+)?\s+set|delete\s+from\s+[\w.]+)\M'
     and st.sql !~* '\mwhere\M'),
  '', 'every UPDATE and DELETE in a function has a WHERE');

\echo '48_safe_updates: ok'
