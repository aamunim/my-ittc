#!/usr/bin/env bash
# Is Sleep mode on? Prints until when and succeeds, or says it is off and fails.
# Needs gh with access to the repository's Actions: sleep-mode.sh [owner/repo]
set -euo pipefail

repo="${1:-${GITHUB_REPOSITORY:-aamunim/my-ittc}}"
off() {
  echo "Sleep mode: OFF ($1)"
  exit 1
}

# The newest run is the switch, whatever its state: an OFF counts from the moment it is started.
run="$(gh api "repos/$repo/actions/workflows/sleep-mode.yml/runs?branch=main&event=workflow_dispatch&per_page=1" \
  --jq '.workflow_runs[0] // empty | [.display_title, .conclusion // "running", .created_at, .triggering_actor.login] | join("|")')" \
  || off "its runs could not be read"
[[ -n "$run" ]] || off "never switched on"
IFS='|' read -r title conclusion started who <<< "$run"

[[ "$title" =~ ^Sleep\ mode\ ON,\ ([0-9]{1,2})\ hours$ ]] || off "switched off"
hours="${BASH_REMATCH[1]}"
[[ "$conclusion" == success ]] || off "the last run is not a finished ON: $conclusion"
[[ "$who" == "${repo%%/*}" ]] || off "not switched on by the owner"
end=$(( $(date -d "$started" +%s) + 10#$hours * 3600 ))
(( $(date +%s) < end )) || off "its time is over"
echo "Sleep mode: ON until $(TZ=Asia/Dhaka date -d "@$end" '+%-I:%M %p, %-d %b') (Dhaka)"
