#!/usr/bin/env bash
# Pull request check for supabase/migrations:
#   - a migration that exists on the base branch is never edited, renamed or deleted
#     (it may already be applied to a project);
#   - every migration is named YYYYMMDDHHMMSS_name.sql, and no two share a timestamp
#     (Supabase uses it as the version);
#   - a new migration's timestamp is later than every one on the base branch, so it runs last.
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

# Read git output into variables first, so a failing git command stops the script.
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.quotePath GIT_CONFIG_VALUE_0=false
# Compare with the commit this branch starts from, not the base branch's tip: the tip may have
# moved on since the pull request's merge commit was made.
fork_point="$(git merge-base "$base" HEAD)"
tracked="$(git ls-files -- "$dir")"
on_base="$(git ls-tree --name-only "$fork_point" -- "$dir/")"
changes="$(git diff --name-status --no-renames "$fork_point" HEAD -- "$dir/")"

declare -A seen=()
while IFS= read -r path; do
  [[ -z "$path" ]] && continue
  name="$(basename "$path")"
  if [[ ! "$name" =~ $pattern ]]; then
    fail "$path" "Migration names must look like YYYYMMDDHHMMSS_name.sql (lower case)."
    continue
  fi
  version="${name:0:14}"
  if [[ -n "${seen[$version]:-}" ]]; then
    fail "$path" "Timestamp $version is also used by ${seen[$version]}; each migration needs its own."
  fi
  seen[$version]="$name"
done <<< "$tracked"

latest_on_base=""
while IFS= read -r path; do
  [[ -z "$path" ]] && continue
  version="$(basename "$path")"
  version="${version:0:14}"
  [[ "$version" =~ ^[0-9]{14}$ && "$version" > "$latest_on_base" ]] && latest_on_base="$version"
done <<< "$on_base"

while IFS=$'\t' read -r status path; do
  [[ -z "$status" ]] && continue
  if [[ "$status" == "A" ]]; then
    version="$(basename "$path")"
    version="${version:0:14}"
    # Both are 14 digits, so comparing them as strings compares them as numbers.
    if [[ -n "$latest_on_base" && ! "$version" > "$latest_on_base" ]]; then
      fail "$path" "A new migration's timestamp must be later than the newest on the base branch ($latest_on_base)."
    fi
  else
    fail "$path" "Migrations on the base branch may already be applied: never edit, rename or delete one. Add a new migration instead."
  fi
done <<< "$changes"

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "migrations: ok"
