#!/usr/bin/env bash
# Puts website/ (with vendor/ installed) on the server: website-deploy.sh <release name>.
# website-check.sh has just checked every WEB_ setting. Prints steps only, never the server's output.
set -euo pipefail

release=$1
[[ "$release" =~ ^[A-Za-z0-9]+$ ]] || { echo "::error::Bad release name"; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)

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
SSH_ASKPASS="$tmp/askpass" SSH_ASKPASS_REQUIRE=force ssh-add "$tmp/key" < /dev/null 2> /dev/null

server() {
  ssh -p "$WEB_SSH_PORT" -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 \
    -o ServerAliveInterval=20 -o ControlMaster=auto -o ControlPath="$tmp/ssh" -o ControlPersist=60 -o UserKnownHostsFile="$tmp/known_hosts" -o GlobalKnownHostsFile=/dev/null \
    -o LogLevel=ERROR "$WEB_SSH_USER@$WEB_SSH_HOST" "$@"
}

# umask 077 is for the key above, not for files the web server must read.
umask 022
echo "$release" > "$root/website/public/release.txt"
tar -C "$root/website" -czf "$tmp/site.tar.gz" --owner=0 --group=0 \
  --exclude=./storage --exclude=./public/storage --exclude=./tests --exclude='./.env*' --exclude='./database/*.sqlite' .

echo "Sending the files"
server "umask 077; cat > '$WEB_DEPLOY_PATH/$release.tar.gz'" < "$tmp/site.tar.gz"

run() { server "bash -s -- '$1' '$WEB_DEPLOY_PATH' '$release' '$WEB_URL'" < "$here/website-remote.sh"; }
run release

# The page itself must come from the new release and carry its name. PHP remembers for up to two
# minutes where "current" pointed, so the release before may answer for a while: that is waited out.
# An error page three times in a row is not.
errors=0
for ((try = 1; try <= 36; try++)); do
  code=$(curl -sS --max-time 30 -o "$tmp/page" -w '%{http_code}' "$WEB_URL/" 2> /dev/null) || true
  if [[ "$code" == 200 ]] && grep -q "data-release=\"$release\"" "$tmp/page"; then
    echo "The site opens with the new release"
    run finish
    echo "✅ $WEB_URL" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
    exit 0
  fi
  if [[ "$code" == 200 ]]; then errors=0; else errors=$((errors + 1)); fi
  [[ $errors -lt 3 ]] || break
  sleep 5
done
echo "::error::The new release does not open (last answer: ${code:-none}). Look at storage/logs on the server, and in cPanel see that the website's own PHP is 8.3 or newer."
run back
exit 1
