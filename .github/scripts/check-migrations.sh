#!/usr/bin/env bash
# Pull request check for supabase/migrations:
#   - a migration that exists on the base branch is never edited, renamed or deleted
#     (it may already be applied to a project);
#   - every migration is named YYYYMMDDHHMMSS_name.sql;
#   - a new migration sorts after every migration on the base branch, so it runs last.
#
#   .github/scripts/check-migrations.sh <base-ref>     e.g. origin/main
set -euo pipefail

base="${1:?usage: check-migrations.sh <base-ref>}"
dir="supabase/migrations"
pattern='^[0-9]{14}_[a-z0-9_]+\.sql$'
failed=0

fail() {
  echo "::error file=$1::$2"
  failed=1
}

for path in $(git ls-files -- "$dir"); do
  name="$(basename "$path")"
  [[ "$name" =~ $pattern ]] || fail "$path" "Migration names must look like YYYYMMDDHHMMSS_name.sql (lower case)."
done

latest_on_base="$(git ls-tree --name-only "$base" -- "$dir/" | xargs -r -n1 basename | sort | tail -n1)"

while IFS=$'\t' read -r status path; do
  [[ -z "$status" ]] && continue
  if [[ "$status" == "A" ]]; then
    name="$(basename "$path")"
    if [[ -n "$latest_on_base" && ! "$name" > "$latest_on_base" ]]; then
      fail "$path" "A new migration must sort after the newest one on the base branch ($latest_on_base)."
    fi
  else
    fail "$path" "Migrations on the base branch may already be applied: never edit, rename or delete one. Add a new migration instead."
  fi
done < <(git diff --name-status --no-renames "$base"...HEAD -- "$dir/")

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "migrations: ok"
