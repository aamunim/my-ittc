#!/usr/bin/env bash
# Fails if a file that must never be in git is tracked: signing keys, Firebase config,
# .env files, Google service account keys. Also fails if the admin panel exposes the
# Supabase service_role key to the browser (a NEXT_PUBLIC_ variable).
set -euo pipefail
export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.quotePath GIT_CONFIG_VALUE_0=false

failed=0

git ls-files > /dev/null   # fails the script here if git cannot list the files
mapfile -d '' tracked < <(git ls-files -z)

for path in "${tracked[@]}"; do
  name="$(basename "$path")"
  lower="${name,,}"
  reason=""
  case "$lower" in
    *.jks | *.keystore | *.p12 | *.pfx | *.pem | *.key) reason="signing key or certificate" ;;
    google-services.json | googleservice-info.plist) reason="Firebase config (keep it in a GitHub secret)" ;;
    .env.example | .env.sample) ;;
    .env | .env.*) reason=".env file" ;;
    *service-account*.json | *service_account*.json) reason="Google service account key" ;;
  esac
  if [[ -n "$reason" ]]; then
    echo "::error file=$path::$reason must not be committed. Remove it from git and rotate it if it was ever pushed."
    failed=1
  fi
done

# File names only: printing the matching line could print the key itself into the log.
status=0
exposed="$(git grep -lIE 'NEXT_PUBLIC_[A-Z0-9_]*SERVICE_ROLE' -- admin)" || status=$?
if [[ "$status" -gt 1 ]]; then
  echo "::error::git grep failed"
  exit 1
fi
while IFS= read -r path; do
  [[ -z "$path" ]] && continue
  echo "::error file=$path::A NEXT_PUBLIC_ variable would put the service_role key in the browser. Use it only on the server, without the NEXT_PUBLIC_ prefix."
  failed=1
done <<< "$exposed"

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "forbidden files: none"
