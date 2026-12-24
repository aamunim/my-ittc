#!/usr/bin/env bash
# Puts the data of a backup into a NEW Supabase project (docs/backup.md):
#   restore-db.sh <key file> <...-db.dump.age>
# First run "Deploy database" on the new project: it makes the tables, rules, nightly jobs and the
# photos' bucket. PGHOST, PGPORT, PGUSER, PGDATABASE and PGPASSWORD say which project. Needs age and PostgreSQL 17.
set -euo pipefail
umask 077
[[ -f "$1" && -f "$2" ]] || { echo "Give the key file and the backup." >&2; exit 1; }

# Never over a college's real data: a new project has no student.
[[ "$(psql -qXAt -c 'select exists (select from public.students) or exists (select from auth.users)')" == f ]] \
  || { echo "This project already has students or accounts (or could not be read). Nothing was changed." >&2; exit 1; }

work=$(mktemp -d)
trap 'rm -rf "${work:?}"' EXIT
age -d -i "$1" -o "$work/db.dump" "$2"
pg_restore --data-only --no-owner --schema=auth --file="$work/auth.sql" "$work/db.dump"
pg_restore --data-only --no-owner --schema=public --file="$work/public.sql" "$work/db.dump"
{
  # Nothing is counted or logged a second time while the rows go in.
  echo 'set session_replication_role = replica;'
  # What the migrations themselves put in the tables is in the backup too.
  echo "do \$\$ declare t text; begin select string_agg(format('public.%I', tablename), ', ') into t from pg_tables where schemaname = 'public'; execute 'truncate ' || t; end \$\$;"
  cat "$work/auth.sql" "$work/public.sql"
} > "$work/all.sql"
# All of it or nothing.
psql -qX -v ON_ERROR_STOP=1 --single-transaction -f "$work/all.sql" > /dev/null
echo "Done."
