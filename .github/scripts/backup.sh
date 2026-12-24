#!/usr/bin/env bash
# The nightly backup of Supabase (.github/workflows/backup.yml, docs/backup.md): dump, try the dump
# in an empty database, encrypt, upload, remove old ones, and look whether the website's own backup
# still comes. Its output is public: names of tables at most, never a row, a count or a password.
set -euo pipefail
umask 077

work=$(mktemp -d)
cleanup() {
  [[ ! -f "$work/try/postmaster.pid" ]] || pg_ctl -D "$work/try" -m immediate stop > /dev/null 2>&1 || true
  rm -rf "${work:?}"
}
trap cleanup EXIT

summary=${GITHUB_STEP_SUMMARY:-/dev/null}
ok() { echo "✅ $1" | tee -a "$summary"; }
warn() { echo "⚠️ $1" | tee -a "$summary"; }
fail() { echo "❌ $1" >> "$summary"; echo "::error::$1"; exit 1; }

for name in BACKUP_DB_URL SUPABASE_DB_PASSWORD BACKUP_S3_KEY BACKUP_S3_SECRET BACKUP_S3_ENDPOINT BACKUP_S3_BUCKET BACKUP_PUBLIC_KEY; do
  [[ -n "${!name:-}" ]] || fail "\"backup\" environment-এ $name নেই"
done
[[ "$BACKUP_PUBLIC_KEY" =~ ^age1[a-z0-9]{58}$ ]] || fail "BACKUP_PUBLIC_KEY ঠিক নেই: age1 দিয়ে শুরু হওয়া ৬২ অক্ষর। AGE-SECRET-KEY এখানে কখনো বসাবেন না।"

# --- Where to read from. The password comes on its own, so the address can stay as Supabase shows it.
[[ "$BACKUP_DB_URL" =~ ^postgres(ql)?://([A-Za-z0-9_.-]+)(:[^@]*)?@([A-Za-z0-9.-]+)(:[0-9]+)?/([A-Za-z0-9_]+) ]] \
  || fail "BACKUP_DB_URL ঠিক নেই: Supabase → Connect → Session pooler-এর ঠিকানাটা যেমন আছে তেমনই বসান"
export PGUSER=${BASH_REMATCH[2]} PGHOST=${BASH_REMATCH[4]} PGPORT=${BASH_REMATCH[5]#:} PGDATABASE=${BASH_REMATCH[6]}
export PGPASSWORD=$SUPABASE_DB_PASSWORD PGCONNECT_TIMEOUT=30 PGSSLMODE=${BACKUP_SSLMODE:-require}
[[ "$PGHOST" != db.*.supabase.co ]] || fail "BACKUP_DB_URL-এ Direct connection বসেছে, GitHub থেকে ওটা খোলে না: Session pooler-এর ঠিকানা দিন"
# The transaction pooler cannot serve a dump; the session pooler is the same host's 5432.
[[ "${PGPORT:-6543}" != 6543 ]] || export PGPORT=5432

# --- The storage
endpoint=${BACKUP_S3_ENDPOINT%/}
region=auto
[[ ! "$endpoint" =~ ^https://s3\.([a-z0-9-]+)\.backblazeb2\.com$ ]] || region=${BASH_REMATCH[1]}
export AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required AWS_EC2_METADATA_DISABLED=true
store() {
  AWS_ACCESS_KEY_ID=$BACKUP_S3_KEY AWS_SECRET_ACCESS_KEY=$BACKUP_S3_SECRET AWS_DEFAULT_REGION=$region \
    aws --endpoint-url "$endpoint" "$@"
}
# The nights (YYYY-MM-DD) kept under a folder; the folder "files" is none.
nights() {
  store s3api list-objects-v2 --bucket "$BACKUP_S3_BUCKET" --prefix "$1/" --delimiter / --query 'CommonPrefixes[].Prefix' --output text > "$work/nights" 2> /dev/null \
    || return 1
  tr '\t' '\n' < "$work/nights" | { grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' || true; } | sort
}
kept=$(nights supabase) || fail "backup-এর storage খোলা যায়নি: BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_KEY আর BACKUP_S3_SECRET দেখুন"

# A run of the same day never writes over another's: the bucket may be locked against that.
today=$(date -u +%F) at=$(date -u +%H%M%S)
put() { # <file> <name>: encrypts, uploads, and looks that all of it arrived
  local there
  age -r "$BACKUP_PUBLIC_KEY" -o "$work/closed.age" "$1"
  store s3 cp --only-show-errors "$work/closed.age" "s3://$BACKUP_S3_BUCKET/supabase/$today/$at-$2.age" > /dev/null 2>&1 || fail "$2 পাঠানো যায়নি"
  there=$(store s3api head-object --bucket "$BACKUP_S3_BUCKET" --key "supabase/$today/$at-$2.age" --query ContentLength --output text 2> /dev/null || true)
  [[ "$there" == "$(stat -c %s "$work/closed.age")" ]] || fail "$2 পুরোটা পৌঁছায়নি"
}

# --- The database: ours, the sign-in accounts and the list of files. Not who is signed in now
# (those rows open an account), nor Supabase's own record of its versions. The gateway and SMS keys
# in the Vault are encrypted with a key only that project has, so they are typed in again.
skip=()
for t in sessions refresh_tokens mfa_amr_claims mfa_challenges one_time_tokens flow_state audit_log_entries saml_relay_states oauth_authorizations; do
  skip+=("--exclude-table-data=auth.$t")
done
# Supabase keeps a few new tables of its own there that nobody else may read; those are not ours to keep.
closed=$(psql -qXAt -c "select format('%I.%I', n.nspname, c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('auth', 'storage') and c.relkind in ('r', 'p', 'S', 'v') and not has_table_privilege(c.oid, 'select')" 2> /dev/null || true)
for t in $closed; do skip+=("--exclude-table=$t"); done
if ! pg_dump --format=custom --compress=6 --no-owner --schema=public --schema=auth --schema=storage --schema=supabase_migrations \
  --exclude-table=auth.schema_migrations --exclude-table=storage.migrations "${skip[@]}" --file="$work/db.dump" 2> "$work/dump.err"; then
  # Only the kind of error: the server's own words could hold more.
  case "$(cat "$work/dump.err")" in
    *"password authentication failed"* | *SASL*) fail "ডাটাবেসে ঢোকা যায়নি: SUPABASE_DB_PASSWORD ভুল" ;;
    *"Tenant or user not found"* | *"could not translate host"* | *"tenant/user"*) fail "ডাটাবেস পাওয়া যায়নি: BACKUP_DB_URL দেখুন" ;;
    *"server version mismatch"*) fail "Supabase-এর PostgreSQL আমাদের pg_dump-এর চেয়ে নতুন: backup.yml-এ সংস্করণ বাড়াতে হবে" ;;
    *"permission denied"*) fail "ডাটাবেসের একটা অংশ পড়ার অনুমতি নেই: $(grep -oE 'permission denied for [a-z]+ [a-z_0-9]+' "$work/dump.err" | head -1)" ;;
    *) fail "ডাটাবেসের কপি নেওয়া যায়নি" ;;
  esac
fi
ok "ডাটাবেসের কপি নেওয়া হয়েছে"

# --- A backup nobody has opened is only a hope: put it in an empty database and look that every
# table of ours came back. Errors in Supabase's own schemas (its extensions are not here) do not count.
opens() {
  unset PGUSER PGPASSWORD PGSSLMODE PGDATABASE
  export PGHOST=$work PGPORT=5999
  initdb -D "$work/try" -U postgres -A trust -E UTF8 --no-sync > "$work/try.log" 2>&1 || return 1
  pg_ctl -D "$work/try" -w -o "-k $work -p 5999 -c listen_addresses='' -c fsync=off" -l "$work/server.log" start > /dev/null || return 1
  psql -qX -U postgres -v ON_ERROR_STOP=1 > /dev/null 2>&1 <<'SQL' || return 1
create role anon; create role authenticated; create role service_role bypassrls; create role supabase_auth_admin; create role authenticator;
drop schema public cascade; create schema extensions; create extension pgcrypto schema extensions; create extension "uuid-ossp" schema extensions;
SQL
  pg_restore -U postgres -d postgres --no-owner --no-acl "$work/db.dump" 2> "$work/restore.err" || true
  pg_restore --list "$work/db.dump" | awk '$4 == "TABLE" && $5 == "DATA" && $6 == "public" { print $7 }' | sort > "$work/want"
  [[ -s "$work/want" ]] || return 1
  psql -qXAt -U postgres -c "select tablename from pg_tables where schemaname = 'public' order by 1" | sort > "$work/have"
  [[ -z "$(comm -23 "$work/want" "$work/have")" ]] || return 1
  # 'COPY failed for table "receipts"': rows of ours that did not go in.
  { grep -oE 'COPY failed for table "[^"]+"' "$work/restore.err" || true; } | cut -d'"' -f2 | sort -u > "$work/bad"
  [[ -z "$(comm -12 "$work/want" "$work/bad")" ]] || return 1
  # The people are in it, not only empty tables.
  [[ "$(psql -qXAt -U postgres -c 'select exists (select from public.staff) and exists (select from auth.users)' 2> /dev/null)" == t ]]
}
(opens) || fail "কপিটা ফিরিয়ে বসিয়ে দেখতে গিয়ে সব টেবিল পাওয়া যায়নি। এটা পাঠানো হয়নি, আগের কপিগুলো আছে।"
ok "কপিটা ফাঁকা ডাটাবেসে বসিয়ে দেখা হয়েছে, সব টেবিল আছে"
put "$work/db.dump" db.dump
ok "ডাটাবেস এনক্রিপ্ট করে পাঠানো হয়েছে"

# --- The students' photos. The project and its region are in the pooler's address.
late=
if [[ -n "${BACKUP_PHOTOS_KEY:-}" && -n "${BACKUP_PHOTOS_SECRET:-}" ]]; then
  photos=${BACKUP_PHOTOS_ENDPOINT:-https://${PGUSER#*.}.storage.supabase.co/storage/v1/s3}
  place=us-east-1
  [[ ! "$PGHOST" =~ ^aws-[0-9]+-([a-z0-9-]+)\.pooler\.supabase\.com$ ]] || place=${BASH_REMATCH[1]}
  mkdir "$work/photos"
  if AWS_ACCESS_KEY_ID=$BACKUP_PHOTOS_KEY AWS_SECRET_ACCESS_KEY=$BACKUP_PHOTOS_SECRET AWS_DEFAULT_REGION=$place \
    aws --endpoint-url "$photos" s3 sync --only-show-errors s3://student-photos "$work/photos" > /dev/null 2>&1; then
    tar -C "$work" -cf "$work/photos.tar" photos
    put "$work/photos.tar" photos.tar
    ok "ছাত্রদের ছবি এনক্রিপ্ট করে পাঠানো হয়েছে"
  else
    late="ছাত্রদের ছবি নামানো যায়নি: BACKUP_PHOTOS_KEY আর BACKUP_PHOTOS_SECRET দেখুন"
  fi
else
  warn "ছাত্রদের ছবির backup চালু নয়: BACKUP_PHOTOS_KEY আর BACKUP_PHOTOS_SECRET দেওয়া নেই"
fi

# --- Old ones: every night of the last 35 days stays, and the first of each month for 13 months.
day=$(date -u -d '-35 days' +%F) month=$(date -u -d '-400 days' +%F)
for night in $kept; do
  if [[ "$night" < "$month" ]] || [[ "$night" < "$day" && "$night" != *-01 ]]; then
    store s3 rm --only-show-errors --recursive "s3://$BACKUP_S3_BUCKET/supabase/$night/" > /dev/null 2>&1 || late="${late:-পুরোনো backup মোছা যায়নি}"
  fi
done

# --- The website's server sends its own. If it stops, nobody there may notice: say it here. (It
# looks at this one in the same way.)
last=$({ nights website || true; } | tail -1)
if [[ -z "$last" ]]; then
  warn "ওয়েবসাইট ও LMS-এর কোনো backup এখনো আসেনি"
elif [[ "$last" < "$(date -u -d '-2 days' +%F)" ]]; then
  late="ওয়েবসাইট ও LMS-এর শেষ backup $last তারিখের: সার্ভারের ittc-web/backup.txt দেখুন"
else
  ok "ওয়েবসাইট ও LMS-এর backup ঠিকমতো আসছে ($last)"
fi
[[ -z "$late" ]] || fail "$late"
