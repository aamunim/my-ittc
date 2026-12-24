#!/usr/bin/env bash
# Brings the website's uploaded files back from a backup (docs/backup.md):
#   restore-files.sh <key file> <night, YYYY-MM-DD> <empty folder for the files>
# Needs age, jq and the AWS CLI, and BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_KEY,
# BACKUP_S3_SECRET (and, for Backblaze, BACKUP_S3_REGION).
set -euo pipefail
key=$1 night=$2 out=$3
export AWS_ACCESS_KEY_ID=$BACKUP_S3_KEY AWS_SECRET_ACCESS_KEY=$BACKUP_S3_SECRET AWS_DEFAULT_REGION=${BACKUP_S3_REGION:-auto}
export AWS_RESPONSE_CHECKSUM_VALIDATION=when_required
mkdir -p "$out"
[[ -z "$(ls -A "$out")" ]] || { echo "$out is not empty." >&2; exit 1; }
get() { aws --endpoint-url "$BACKUP_S3_ENDPOINT" s3 cp --only-show-errors "s3://$BACKUP_S3_BUCKET/website/$1" - < /dev/null | age -d -i "$key"; }

get "$night/files.jsonl.age" | jq -r '[.id, .time, .path] | join("\t")' > "$out/.list"
lost=0
while IFS=$'\t' read -r id time path; do
  if [[ "/$path/" == */../* ]]; then
    echo "A strange path was left out." >&2
    lost=$((lost + 1))
    continue
  fi
  mkdir -p "$(dirname "$out/$path")"
  if get "files/$id.age" > "$out/$path"; then
    touch -d "@$time" "$out/$path"
  else
    echo "Missing: $path" >&2
    lost=$((lost + 1))
  fi
done < "$out/.list"
echo "Done. Missing: $lost"
[[ $lost == 0 ]]
