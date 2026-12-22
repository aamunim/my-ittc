# shellcheck shell=bash
# Runs on the server, from website-deploy.sh: bash -s -- <release|finish|back> <path> <release> <url>
# What the commands print goes to storage/logs/deploy.log there; here only the steps' names.
set -euo pipefail
what=$1 path=$2 release=$3 url=$4
new="$path/releases/$release"
umask 022

mkdir -p "$path/releases" "$path/storage/logs" "$path/storage/app/public" "$path/storage/app/private" \
  "$path/storage/framework/cache/data" "$path/storage/framework/sessions" "$path/storage/framework/views"
log="$path/storage/logs/deploy.log"
echo "== $(date) $what $release" >> "$log"
fail() { echo "::error::$1"; exit 1; }
step() { local name=$1; shift; echo "$name"; "$@" >> "$log" 2>&1 < /dev/null || fail "$name: হয়নি (বিস্তারিত সার্ভারের storage/logs/deploy.log-এ)"; }
point() { ln -sfn "$1" "$path/current.new"; mv -Tf "$path/current.new" "$path/current"; }

php=
for p in php /opt/alt/php84/usr/bin/php /opt/alt/php83/usr/bin/php /opt/cpanel/ea-php84/root/usr/bin/php /opt/cpanel/ea-php83/root/usr/bin/php; do
  if "$p" -r 'exit(PHP_VERSION_ID >= 80300 ? 0 : 1);' > /dev/null 2>&1; then php=$p; break; fi
done
[[ -n "$php" ]] || fail "PHP 8.3 পাওয়া যায়নি"

case "$what" in
  release)
    # Where visitors come in: a link in public_html named after the address's last part.
    name=${url#https://*/}
    [[ "$name" != "$url" && "$name" != */* && -n "$name" ]] || fail "WEB_URL-এর শেষে একটা ফোল্ডারের নাম থাকতে হবে"
    door="$(dirname "$path")/public_html/$name"
    if [[ -e "$door" && ! -L "$door" ]]; then
      rmdir "$door" 2> /dev/null || fail "public_html-এ এই নামে একটা ফোল্ডার আছে, ভেতরে ফাইলও আছে: দেখে সরান, তারপর আবার চালান"
    fi

    if [[ "$(readlink "$path/current" 2> /dev/null)" != "$new" ]]; then rm -rf "$new"; fi
    mkdir -p "$new"
    step "ফাইল খোলা" tar -xzf "$path/$release.tar.gz" -C "$new"
    rm -f "$path/$release.tar.gz"
    ln -sfn "$path/storage" "$new/storage"
    ln -sfn "$path/.env" "$new/.env"
    ln -sfn "$path/storage/app/public" "$new/public/storage"
    cd "$new"
    if ! grep -q '^APP_KEY=.*base64:' "$path/.env"; then
      step "APP_KEY বসানো" "$php" artisan key:generate --force
    fi
    chmod 600 "$path/.env"
    step "ডাটাবেস" "$php" artisan migrate --force
    step "শুরুর লেখা" "$php" artisan db:seed --force
    step "সেটিং সাজানো" "$php" artisan optimize
    step "নতুন সংস্করণ খুলে দেখা" "$php" artisan site:check

    # The same release put on again leaves the one before it as the one to go back to.
    before=$(readlink "$path/current" 2> /dev/null || true)
    [[ "$before" == "$new" ]] || echo "$before" > "$path/previous"
    point "$new"
    ln -sfn "$path/current/public" "$door"
    echo "নতুন সংস্করণ চালু"
    ;;
  finish)
    cd "$new"
    echo "পুরোনো সাইটের ছবি ও ফাইল আনা"
    "$php" artisan site:import-old >> "$log" 2>&1 < /dev/null || echo "::warning::পুরোনো সাইটের সব ফাইল আসেনি, পরের বার আবার চেষ্টা হবে"
    # Keeps the newest three, and always this one and the one to go back to.
    current=$(readlink "$path/current")
    before=$(cat "$path/previous" 2> /dev/null || true)
    find "$path/releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -rn | cut -d' ' -f2- | tail -n +4 \
      | while IFS= read -r old; do [[ "$old" == "$current" || "$old" == "$before" ]] || rm -rf "$old"; done
    ;;
  back)
    before=$(cat "$path/previous" 2> /dev/null || true)
    if [[ -n "$before" && "$before" != "$new" && -d "$before" ]]; then
      point "$before"
      echo "আগের সংস্করণে ফেরা হয়েছে"
    else
      echo "আগের কোনো সংস্করণ নেই"
    fi
    ;;
esac
