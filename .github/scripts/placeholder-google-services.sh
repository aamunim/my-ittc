#!/usr/bin/env bash
# Writes a fake google-services.json for builds that must not see the real one (CI checks).
# Firebase calls fail at run time with it; the app still compiles.
#   placeholder-google-services.sh <path>
set -euo pipefail
out="${1:?usage: placeholder-google-services.sh <path>}"
cat > "$out" <<'JSON'
{
  "project_info": {
    "project_number": "000000000000",
    "project_id": "my-ittc-placeholder",
    "storage_bucket": "my-ittc-placeholder.appspot.com"
  },
  "client": [
    {
      "client_info": {
        "mobilesdk_app_id": "1:000000000000:android:0000000000000000",
        "android_client_info": { "package_name": "bd.edu.ittc.my" }
      },
      "oauth_client": [],
      "api_key": [{ "current_key": "placeholder-not-a-real-key" }],
      "services": { "appinvite_service": { "other_platform_oauth_client": [] } }
    }
  ],
  "configuration_version": "1"
}
JSON
