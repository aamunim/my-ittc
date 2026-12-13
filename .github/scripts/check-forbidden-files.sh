#!/usr/bin/env bash
# Fails if a file that must never be in git is tracked: signing keys, Firebase config,
# .env files, Google service account keys. Also fails if the admin panel exposes the
# Supabase service_role key to the browser (a NEXT_PUBLIC_ variable).
set -euo pipefail

failed=0

while IFS= read -r -d '' path; do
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
done < <(git ls-files -z)

mapfile -d '' admin_files < <(git ls-files -z -- admin)
if [[ ${#admin_files[@]} -gt 0 ]] && grep -HnIE 'NEXT_PUBLIC_[A-Z0-9_]*SERVICE_ROLE' -- "${admin_files[@]}"; then
  echo "::error::A NEXT_PUBLIC_ variable would put the service_role key in the browser. Use it only on the server, without the NEXT_PUBLIC_ prefix."
  failed=1
fi

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "forbidden files: none"
