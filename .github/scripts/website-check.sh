#!/usr/bin/env bash
# The "Website check" workflow: the secrets and variables here, then the server, over SSH, with
# website-check.php. Prints names and results, never a value.
set -uo pipefail

here=$(cd "$(dirname "$0")" && pwd)
bad=0
report=${GITHUB_STEP_SUMMARY:-/dev/null}

say() { echo "$1"; echo "- $1" >> "$report"; }
ok() { say "✅ $1"; }
warn() { say "⚠️ $1"; }
fail() { say "❌ $1"; bad=1; }
finish() {
  if [[ $bad == 0 ]]; then say "🎉 সব ঠিক আছে"; else say "❌ চিহ্ন দেওয়া জায়গাগুলো ঠিক করে আবার চালান"; fi
  exit "$bad"
}

echo "## Website check" >> "$report"

# 1. The environment
missing=0
for name in WEB_SSH_HOST WEB_SSH_USER WEB_SSH_KEY WEB_SSH_PASSPHRASE WEB_SSH_KNOWN_HOSTS; do
  if [[ -z "${!name:-}" ]]; then fail "Secret নেই: $name"; missing=1; fi
done
for name in WEB_SSH_PORT WEB_URL WEB_DEPLOY_PATH; do
  if [[ -z "${!name:-}" ]]; then fail "Variable নেই: $name"; missing=1; fi
done
[[ $missing == 0 ]] || finish
ok "GitHub-এর সব secret ও variable আছে"

# Their shape: also what makes them safe to put in the commands below.
shape() { [[ "${!1}" =~ $2 ]] || { fail "$1 ঠিক নেই: $3"; missing=1; }; }
shape WEB_SSH_HOST '^[A-Za-z0-9][A-Za-z0-9.-]*$' "শুধু IP বা সার্ভারের নাম, শুরু-শেষে ফাঁকা জায়গা ছাড়া"
shape WEB_SSH_USER '^[A-Za-z0-9_][A-Za-z0-9_.-]*$' "শুধু cPanel username"
shape WEB_SSH_PORT '^[0-9]{1,5}$' "শুধু সংখ্যা, যেমন 21098"
shape WEB_URL '^https://[A-Za-z0-9.-]+(/[A-Za-z0-9._-]+)*$' "https:// দিয়ে শুরু, শেষে / ছাড়া"
shape WEB_DEPLOY_PATH '^/home[0-9]*/[A-Za-z0-9_]+(/[A-Za-z0-9_-]+)+$' "যেমন /home/username/ittc-web, শেষে / ছাড়া"
if [[ "$WEB_DEPLOY_PATH" == */public_html* ]]; then
  fail "WEB_DEPLOY_PATH public_html-এর ভেতরে: কোড ও .env ইন্টারনেট থেকে দেখা যেতে পারে"
  missing=1
fi
[[ $missing == 0 ]] || finish

# 2. The key and the server
tmp=$(mktemp -d)
# shellcheck disable=SC2329 # the trap below calls it
cleanup() {
  [[ ! -S "$tmp/ssh" ]] || ssh -o ControlPath="$tmp/ssh" -O exit "$WEB_SSH_HOST" 2> /dev/null
  [[ -n "${SSH_AGENT_PID:-}" ]] && ssh-agent -k > /dev/null
  rm -rf "$tmp"
}
trap cleanup EXIT
umask 077
printf '%s\n' "$WEB_SSH_KEY" | tr -d '\r' > "$tmp/key"
printf '%s\n' "$WEB_SSH_KNOWN_HOSTS" | tr -d '\r' > "$tmp/known_hosts"
# Answers once: ssh-add asks again and again while a wrong passphrase is given.
cat > "$tmp/askpass" << 'ASKPASS'
#!/bin/sh
mkdir "$0.asked" 2> /dev/null || exit 1
printf '%s\n' "$WEB_SSH_PASSPHRASE"
ASKPASS
chmod 700 "$tmp/askpass"
eval "$(ssh-agent -s)" > /dev/null
if ! SSH_ASKPASS="$tmp/askpass" SSH_ASKPASS_REQUIRE=force ssh-add "$tmp/key" < /dev/null 2> /dev/null; then
  fail "WEB_SSH_KEY খোলা যায়নি: key পুরোটা (BEGIN থেকে END) বসেছে কি না, আর WEB_SSH_PASSPHRASE ঠিক কি না দেখুন"
  finish
fi
ok "SSH key আর passphrase মিলেছে"

name="$WEB_SSH_HOST"
[[ "$WEB_SSH_PORT" == 22 ]] || name="[$WEB_SSH_HOST]:$WEB_SSH_PORT"
if ! ssh-keygen -F "$name" -f "$tmp/known_hosts" > /dev/null 2>&1; then
  fail "WEB_SSH_KNOWN_HOSTS-এ এই host ও port-এর লাইন নেই: WEB_SSH_HOST-এর সাথে হুবহু মিলতে হবে"
  finish
fi

# Every command goes through one connection: many in a row can look like an attack to the host.
server() {
  ssh -p "$WEB_SSH_PORT" -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 \
    -o ControlMaster=auto -o ControlPath="$tmp/ssh" -o ControlPersist=60 -o UserKnownHostsFile="$tmp/known_hosts" -o GlobalKnownHostsFile=/dev/null -o LogLevel=ERROR \
    "$WEB_SSH_USER@$WEB_SSH_HOST" "$@"
}
unreached="timed out|refused|unreachable|resolve|reset by|closed by"
connected=0
for try in 1 2 3 4; do
  if server true < /dev/null > /dev/null 2> "$tmp/error"; then connected=1; break; fi
  grep -qiE "$unreached" "$tmp/error" && [[ $try -lt 4 ]] || break
  echo "সার্ভারে পৌঁছানো যায়নি, একটু পরে আবার চেষ্টা"
  sleep 15
done
if [[ $connected == 0 ]]; then
  if grep -q "Permission denied" "$tmp/error"; then
    fail "সার্ভার key নেয়নি: cPanel → SSH Access-এ public key Authorize করা আছে কি না, আর WEB_SSH_USER ঠিক কি না দেখুন"
  elif grep -q "Host key verification failed" "$tmp/error"; then
    fail "সার্ভারের পরিচয় WEB_SSH_KNOWN_HOSTS-এর সাথে মেলেনি"
  elif grep -qiE "$unreached" "$tmp/error"; then
    case "$(tr '[:upper:]' '[:lower:]' < "$tmp/error")" in
      *resolve*) why="WEB_SSH_HOST ঠিকানাটাই পাওয়া যাচ্ছে না" ;;
      *refused*) why="সার্ভার আছে, কিন্তু SSH বন্ধ (connection refused)" ;;
      *"timed out"* | *unreachable*) why="কোনো উত্তর আসেনি (timeout)" ;;
      *) why="সংযোগ হয়েই কেটে গেছে (connection closed)" ;;
    esac
    # Does the same server answer as a web server? Then only SSH is closed to GitHub.
    if timeout 10 bash -c 'exec 3<> "/dev/tcp/$1/443"' _ "$WEB_SSH_HOST" 2> /dev/null; then
      web="একই সার্ভারের ওয়েব (443) খোলা"
    else
      web="একই সার্ভারের ওয়েবও (443) এখান থেকে খোলে না"
    fi
    fail "সার্ভারে পৌঁছানো যায়নি: $why; $web"
  else
    fail "সার্ভারে ঢোকা গেলেও কমান্ড চলেনি: cPanel → Manage Shell চালু আছে কি না দেখুন"
  fi
  finish
fi
ok "সার্ভারে ঢোকা যাচ্ছে"

# 3. On the server: PHP's own path when the usual one is older (cPanel keeps several).
# shellcheck disable=SC2016 # expanded on the server
php=$(server 'for p in php /opt/alt/php84/usr/bin/php /opt/alt/php83/usr/bin/php /opt/cpanel/ea-php84/root/usr/bin/php /opt/cpanel/ea-php83/root/usr/bin/php; do
  "$p" -r "exit(PHP_VERSION_ID >= 80300 ? 0 : 1);" > /dev/null 2>&1 && { echo "$p"; break; }; done' < /dev/null 2> /dev/null)
case "$php" in
  php) ;;
  /opt/alt/php8[34]/usr/bin/php | /opt/cpanel/ea-php8[34]/root/usr/bin/php)
    warn "সার্ভারের সাধারণ PHP পুরোনো: cPanel → Select PHP Version থেকে 8.3 বা তার বেশি নিন"
    ;;
  *)
    fail "PHP 8.3 বা তার বেশি পাওয়া যায়নি: cPanel → Select PHP Version"
    finish
    ;;
esac
if ! server "$php -d display_errors=0 -- '$WEB_DEPLOY_PATH' '$WEB_URL'" < "$here/website-check.php" > "$tmp/out" 2> /dev/null; then
  bad=1
fi
finished=0
while IFS= read -r line; do
  case "$line" in
    "ok "*) ok "${line#ok }" ;;
    "warn "*) warn "${line#warn }" ;;
    "fail "*) fail "${line#fail }" ;;
    done) finished=1 ;;
  esac
done < "$tmp/out"
[[ $finished == 1 ]] || fail "সার্ভারের পরীক্ষা মাঝপথে থেমে গেছে"

# 4. From outside: the .env must not be readable in a browser. Only the answer's code is looked at.
code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "$WEB_URL/.env" || true)
case "$code" in
  403 | 404 | 410) ok ".env ব্রাউজার থেকে দেখা যায় না" ;;
  200) warn "ব্রাউজারে WEB_URL-এর শেষে /.env দিয়ে খুলে দেখুন: পুরোনো সাইটের পাতা এলে সমস্যা নেই, .env-এর লেখা এলে এখনই ফাইল সরিয়ে সব password বদলান" ;;
  *) warn ".env বাইরে থেকে দেখা যায় কি না জানা যায়নি (উত্তর: $code)" ;;
esac

finish
