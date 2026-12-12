#!/usr/bin/env bash
# Build a fresh database from the migrations and run the SQL tests against it.
#
#   supabase/tests/run.sh
#
# Uses the usual libpq variables (PGHOST, PGPORT, PGUSER, PGPASSWORD) to reach a Postgres 15+
# server; the user must be able to create databases and roles (CI: the postgres superuser).
# The test database is dropped and created again on every run.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
root="$(cd "$here/.." && pwd)"
db="${TEST_DB:-my_ittc_test}"
psql_cmd=(psql -X -v ON_ERROR_STOP=1 -q)

"${psql_cmd[@]}" -d postgres -c "drop database if exists ${db} with (force)"
"${psql_cmd[@]}" -d postgres -c "create database ${db}"

"${psql_cmd[@]}" -d "$db" -f "$here/supabase_shim.sql"
for f in "$root"/migrations/*.sql; do
  echo "migration: $(basename "$f")"
  "${psql_cmd[@]}" -d "$db" -f "$f"
done
for f in "$here"/[0-9]*_*.sql; do
  echo "test: $(basename "$f")"
  "${psql_cmd[@]}" -o /dev/null -d "$db" -f "$f"
done
echo "all database tests passed"
