#!/usr/bin/env bash
# Sets the Supabase Auth settings the student app needs, through the Management API:
#   - phone sign-in on, codes sent by the auth-sms-hook edge function (Send SMS hook)
#   - the hook's signing secret, in Auth and in the edge function's SEND_SMS_HOOK_SECRET
#   - SMS code expiry of five minutes
#   - rate limits raised to at least ours: every app user reaches Auth from the edge function
# Only these fields are sent; every other Auth setting stays as it is. Safe to run on every deploy.
#
# The secret is made here once, and made again only if Auth's hook or the function secret is
# missing. To replace it, delete SEND_SMS_HOOK_SECRET under Edge Functions -> Secrets and deploy.
#
# Needs: SUPABASE_ACCESS_TOKEN, SUPABASE_PROJECT_REF. SUPABASE_API_URL is for tests only.
set -euo pipefail

: "${SUPABASE_ACCESS_TOKEN:?}" "${SUPABASE_PROJECT_REF:?}"
api="${SUPABASE_API_URL:-https://api.supabase.com}/v1/projects/$SUPABASE_PROJECT_REF"
hook_uri="https://$SUPABASE_PROJECT_REF.supabase.co/functions/v1/auth-sms-hook"
secret_name=SEND_SMS_HOOK_SECRET

# Our own wanted floors; a higher value set in the dashboard is kept.
#   sms_sent: per hour, whole project. otp (sign-ins), verify, token_refresh: per 5 minutes per IP.
declare -A floor=([rate_limit_sms_sent]=200 [rate_limit_otp]=600 [rate_limit_verify]=600 [rate_limit_token_refresh]=1800)

call() { # method path [json body on stdin]
  local method=$1 path=$2 out status
  out=$(mktemp)
  if [[ $method == GET ]]; then
    status=$(curl -sS -o "$out" -w '%{http_code}' -X GET "$api$path" \
      -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN")
  else
    status=$(curl -sS -o "$out" -w '%{http_code}' -X "$method" "$api$path" \
      -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" -H 'Content-Type: application/json' \
      --data-binary @-)
  fi
  if [[ $status != 2* ]]; then
    echo "::error::Supabase Management API $method $path answered $status: $(head -c 300 "$out")" >&2
    rm -f "$out"
    return 1
  fi
  cat "$out"
  rm -f "$out"
}

auth=$(call GET /config/auth)
names=$(call GET /secrets | jq -r '.[].name')

hook_ready=$(jq -r --arg uri "$hook_uri" \
  'if .hook_send_sms_enabled == true and .hook_send_sms_uri == $uri then "yes" else "no" end' <<<"$auth")
if grep -qx "$secret_name" <<<"$names"; then secret_there=yes; else secret_there=no; fi

patch=$(jq -n --arg uri "$hook_uri" \
  '{external_phone_enabled: true, hook_send_sms_enabled: true, hook_send_sms_uri: $uri, sms_otp_exp: 300}')
for key in "${!floor[@]}"; do
  current=$(jq -r --arg k "$key" '.[$k] // 0' <<<"$auth")
  if (( current < floor[$key] )); then
    patch=$(jq --arg k "$key" --argjson v "${floor[$key]}" '.[$k] = $v' <<<"$patch")
  fi
done

if [[ $hook_ready == yes && $secret_there == yes ]]; then
  echo "Send SMS hook and $secret_name already set; keeping the secret."
else
  # Standard Webhooks secret: v1,whsec_ + base64 of 32 random bytes.
  secret="v1,whsec_$(openssl rand -base64 32)"
  echo "::add-mask::$secret"
  # Function first: until Auth switches over, the hook is off or still signs with the old one.
  jq -n --arg n "$secret_name" --arg v "$secret" '[{name: $n, value: $v}]' | call POST /secrets >/dev/null
  patch=$(jq --arg s "$secret" '.hook_send_sms_secrets = $s' <<<"$patch")
  echo "New Send SMS hook secret set in Auth and in $secret_name."
fi

call PATCH /config/auth <<<"$patch" >/dev/null
echo "Auth settings sent: $(jq -c 'del(.hook_send_sms_secrets) | keys' <<<"$patch")"
