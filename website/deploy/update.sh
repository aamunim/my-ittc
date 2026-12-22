#!/usr/bin/env bash
# Runs on the hosting server, from cPanel's Cron Jobs every five minutes: bash ~/ittc-web/update.sh
# When GitHub has a new release of the website it puts it online; else it ends at once. The server
# fetches it by itself because the host's firewall lets nobody in from GitHub.
#
# The folder this file is in holds .env, storage/ (uploads, logs) and releases/<commit>, with
# "current" pointing at the one in use. public_html has only a link to its public/.
# What happened last is in status.txt there; the commands' own output is in storage/logs/deploy.log.
set -euo pipefail
export PATH="/usr/local/bin:/usr/bin:/bin:$PATH"
umask 022

path=$(cd "$(dirname "$0")" && pwd)
cd "$path"
source=${WEBSITE_SOURCE:-https://github.com/aamunim/my-ittc/releases/download/website}
status="$path/status.txt" failed="$path/failed" log="$path/storage/logs/deploy.log"

# One at a time. A lock left by a run the server killed is dropped after an hour.
lock="$path/update.lock"
[[ -z "$(find "$lock" -maxdepth 0 -mmin +60 2> /dev/null)" ]] || rmdir "$lock"
mkdir "$lock" 2> /dev/null || exit 0
trap 'rmdir "$lock"' EXIT

mkdir -p "$path/releases" "$path/storage/logs" "$path/storage/app/public" "$path/storage/app/private" \
  "$path/storage/framework/cache/data" "$path/storage/framework/sessions" "$path/storage/framework/views"

release=
say() { echo "$1"; echo "$1" >> "$status" || true; }
fail() {
  say "❌ $1"
  say "সাইট আগের মতোই আছে। ঠিক করার পর ১৫ মিনিটের মধ্যে নিজে থেকে আবার চেষ্টা হবে।"
  echo "$release" > "$failed" || true
  # What was half put there would only take up room.
  [[ -z "${new:-}" || "$(readlink "$path/current" 2> /dev/null || true)" == "$new" ]] || rm -rf "$new"
  rm -f "$path/site.tar.gz"
  exit 1
}
full="হোস্টিংয়ের জায়গা বা ফাইলের সংখ্যার সীমা শেষ: cPanel → Statistics-এ Disk Usage আর File Usage দেখে জায়গা খালি করুন"
step() {
  local name=$1
  shift
  "$@" >> "$log" 2>&1 < /dev/null || fail "$name: হয়নি (বিস্তারিত storage/logs/deploy.log-এ)"
  say "✅ $name"
}
point() { ln -sfn "$1" "$path/current.new"; mv -Tf "$path/current.new" "$path/current"; }
fetch() { curl -fsSL --proto '=https,file' --retry 2 --connect-timeout 20 --max-time 300 "$source/$1"; }

php=
for p in php /opt/alt/php84/usr/bin/php /opt/alt/php83/usr/bin/php /opt/cpanel/ea-php84/root/usr/bin/php /opt/cpanel/ea-php83/root/usr/bin/php; do
  if "$p" -r 'exit(PHP_VERSION_ID >= 80300 ? 0 : 1);' > /dev/null 2>&1; then php=$p; break; fi
done

current=$(readlink "$path/current" 2> /dev/null || true)

# The settings are cached: a changed .env is read again.
if [[ -n "$current" && -n "$php" && "$path/.env" -nt "$current/bootstrap/cache/config.php" ]]; then
  echo "== $(date) .env changed" >> "$log"
  (cd "$current" && "$php" artisan optimize) >> "$log" 2>&1 < /dev/null || true
fi

# Once a day: new videos of the reviews' playlist, for staff to turn on; the trash of a month ago goes; and links are looked at.
if [[ -n "$current" && -n "$php" && -z "$(find "$path/daily" -mmin -1435 2> /dev/null)" ]]; then
  touch "$path/daily"
  "$php" "$current/artisan" site:fetch-reviews >> "$log" 2>&1 < /dev/null || true
  "$php" "$current/artisan" site:empty-trash >> "$log" 2>&1 < /dev/null || true
  "$php" "$current/artisan" site:check-links >> "$log" 2>&1 < /dev/null || true
fi

# latest.txt: the release's commit and its file's sha256. For a moment while a new one is being put
# there it is missing: the next run finds it.
read -r release sum <<< "$(fetch latest.txt 2> /dev/null || true)" || true
if [[ ! "$release" =~ ^[0-9a-f]{40}$ || ! "$sum" =~ ^[0-9a-f]{64}$ ]]; then
  [[ -n "$current" ]] || echo "GitHub-এ এখনো কোনো সংস্করণ পাওয়া যায়নি। ৫ মিনিট পরে আবার দেখা হবে।" > "$status"
  exit 0
fi
new="$path/releases/$release"
[[ "$current" != "$new" ]] || exit 0
# One that failed is tried again after a while or once .env changes; one visitors saw broken, never.
if [[ "$(cat "$failed" 2> /dev/null || true)" == "$release broken" ]]; then exit 0; fi
if [[ "$(cat "$failed" 2> /dev/null || true)" == "$release" && ! "$path/.env" -nt "$failed" \
  && -z "$(find "$failed" -mmin +13)" ]]; then
  exit 0
fi

echo "$(date '+%Y-%m-%d %H:%M') নতুন সংস্করণ ${release:0:7}" > "$status"
echo "== $(date) $release" >> "$log"
[[ -n "$php" ]] || fail "PHP 8.3 বা তার বেশি পাওয়া যায়নি: cPanel → Select PHP Version"

rm -rf "$new"
mkdir -p "$new" || fail "$full"
got=0
fetch "site-$release.tar.gz" > "$path/site.tar.gz" 2>> "$log" || got=$?
[[ $got != 23 ]] || fail "$full" # curl could not write
[[ $got == 0 ]] || fail "GitHub থেকে ফাইল নামানো যায়নি"
echo "$sum  $path/site.tar.gz" | sha256sum -c --quiet - >> "$log" 2>&1 || fail "নামানো ফাইলটা ঠিক নেই"
if ! tar -xzf "$path/site.tar.gz" -C "$new" > "$path/tar.out" 2>&1 < /dev/null; then
  tail -n 20 "$path/tar.out" >> "$log" || true
  why="নামানো ফাইল খোলা যায়নি (বিস্তারিত storage/logs/deploy.log-এ)"
  if [[ ! -f "$path/tar.out" ]] || grep -qE 'quota exceeded|No space left' "$path/tar.out"; then why=$full; fi
  rm -f "$path/tar.out"
  fail "$why"
fi
rm -f "$path/tar.out"
say "✅ ফাইল নামানো ও খোলা"
rm -f "$path/site.tar.gz"

# This script itself, for the next run: another file in its place, never this one changed. Before the
# rest, so that a mistake below can be corrected by a later release.
cp "$new/deploy/update.sh" "$path/update.sh.new"
mv -f "$path/update.sh.new" "$path/update.sh"

[[ ! -f "$path/.env" ]] || chmod 600 "$path/.env"
url=
bad=0
"$php" -d display_errors=0 "$new/deploy/check.php" "$path" > "$path/check.out" 2>> "$log" < /dev/null || bad=1
while IFS= read -r line; do
  case "$line" in
    "ok "*) say "✅ ${line#ok }" ;;
    "warn "*) say "⚠️ ${line#warn }" ;;
    "fail "*) say "❌ ${line#fail }"; bad=1 ;;
    "url "*) url=${line#url } ;;
  esac
done < "$path/check.out"
rm -f "$path/check.out"
[[ $bad == 0 && -n "$url" ]] || fail "ওপরের ❌ চিহ্নের জায়গাগুলো ঠিক করুন"

# Where visitors come in: a link in public_html named after the address's last part.
door="$(dirname "$path")/public_html/${url##*/}"
if [[ -e "$door" && ! -L "$door" ]]; then
  rmdir "$door" 2> /dev/null || fail "public_html-এ ${url##*/} নামে একটা ফোল্ডার আছে, ভেতরে ফাইলও আছে: দেখে সরান"
fi

ln -sfn "$path/storage" "$new/storage"
ln -sfn "$path/.env" "$new/.env"
ln -sfn "$path/storage/app/public" "$new/public/storage"
cd "$new"
if ! grep -q '^APP_KEY=.*base64:' "$path/.env"; then
  step "APP_KEY বসানো" "$php" artisan key:generate --force
fi
step "ডাটাবেস সাজানো" "$php" artisan migrate --force
step "শুরুর লেখা" "$php" artisan db:seed --force
step "সেটিং সাজানো" "$php" artisan optimize
step "নতুন সংস্করণ খুলে দেখা" "$php" artisan site:check

point "$new"
ln -sfn "$path/current/public" "$door"

# From outside, the page must carry the new release's name. PHP remembers for up to two minutes where
# "current" pointed, so the release before may answer for a while: that is waited out. An error page
# three times in a row is not. The number after "?" gets past the server's cache, which may still hold
# the old website's "not found" for this address. No answer at all (000) means only that the server cannot reach itself.
errors=0 opened=0 code=
for ((try = 1; try <= 36; try++)); do
  code=$(curl -sS --max-time 30 -o "$path/page.out" -w '%{http_code}' "$url/?$RANDOM$try" 2>> "$log") || true
  if [[ "$code" == 000 ]] || { [[ "$code" == 200 ]] && grep -q "data-release=\"$release\"" "$path/page.out"; }; then
    opened=1
    break
  fi
  if [[ "$code" == 200 ]]; then errors=0; else errors=$((errors + 1)); fi
  [[ $errors -lt 3 ]] || break
  sleep 5
done
rm -f "$path/page.out"

if [[ $opened == 0 ]]; then
  say "❌ নতুন সংস্করণ ব্রাউজারে খুলছে না (উত্তর: ${code:-নেই})। cPanel → Select PHP Version-এ সাইটের PHP 8.3 বা তার বেশি কি না দেখুন।"
  if [[ -n "$current" && -d "$current" ]]; then
    point "$current"
    say "আগের সংস্করণে ফেরা হয়েছে।"
    echo "$release broken" > "$failed"
  else
    rm -f "$path/current"
    echo "$release" > "$failed"
  fi
  exit 1
fi
rm -f "$failed"
say "🎉 সাইট চালু: $url"
if [[ "$(curl -s --max-time 30 -o /dev/null -w '%{http_code}' "$url/" 2>> "$log" || true)" == 404 ]]; then
  say "⚠️ ঠিকানাটায় এখনো পুরোনো সাইটের জমানো পাতা আসছে: পুরোনো WordPress → LiteSpeed Cache → Purge All চাপুন"
fi

"$php" artisan site:import-old >> "$log" 2>&1 < /dev/null || say "⚠️ পুরোনো সাইটের সব ফাইল আসেনি, পরের বার আবার চেষ্টা হবে"

# Keeps this release and the one that was online before it: each is some 7,000 files of the host's limit.
find "$path/releases" -mindepth 1 -maxdepth 1 -type d \
  | while IFS= read -r old; do [[ "$old" == "$new" || "$old" == "$current" ]] || rm -rf "$old"; done
exit 0
