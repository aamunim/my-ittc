#!/usr/bin/env bash
# Packs website/ (with vendor/ installed) for the server: website-pack.sh <commit> <folder for the files>.
set -euo pipefail

release=$1
mkdir -p "$2"
out=$(cd "$2" && pwd)
root=$(cd "$(dirname "$0")/../.." && pwd)

echo "$release" > "$root/website/public/release.txt"
tar -C "$root/website" -czf "$out/site-$release.tar.gz" --owner=0 --group=0 \
  --exclude=./storage --exclude=./public/storage --exclude=./tests --exclude='./.env*' --exclude='./database/*.sqlite' .
sum=$(sha256sum "$out/site-$release.tar.gz")
echo "$release ${sum%% *}" > "$out/latest.txt"
