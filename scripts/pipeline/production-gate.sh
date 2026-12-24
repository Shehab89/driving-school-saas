#!/usr/bin/env bash
# The production gate. A commit may reach production only if exactly that
# code passed the test stage (CI) and the dev stage (deployed to the dev
# server and smoke tested there). The dev stage leaves a commit status
# "pipeline/dev" = success on the commit it approved.
#
# Usage on a pull request into production: production-gate.sh pr <head-ref> <head-sha>
# Usage on a push to production:           production-gate.sh push <sha>
set -euo pipefail
REPO="${GITHUB_REPOSITORY:?}"

dev_state() {
  gh api "repos/$REPO/commits/$1/status" --jq '[.statuses[] | select(.context=="pipeline/dev")][0].state // "none"'
}
dev_passed() { # commit status pipeline/dev on $1 is success
  local state; state=$(dev_state "$1")
  echo "pipeline/dev on ${1:0:8}: $state"
  [ "$state" = "success" ]
}
wait_for_dev() { # a pull request opened right after merging into develop: wait for the dev stage
  local sha="$1" deadline=$(( $(date +%s) + ${GATE_WAIT_SECONDS:-2400} )) state
  while :; do
    state=$(dev_state "$sha"); echo "pipeline/dev on ${sha:0:8}: $state"
    [ "$state" = "success" ] && return 0
    [ "$state" = "failure" ] || [ "$state" = "error" ] && return 1
    [ "$(date +%s)" -ge "$deadline" ] && return 1
    sleep 30
  done
}
tree_of() { gh api "repos/$REPO/git/commits/$1" --jq '.tree.sha'; }

case "$1" in
  pr)
    head_ref="$2"; sha="$3"
    if [ "$head_ref" != "develop" ]; then
      echo "::error::Production only takes changes from the develop branch (this pull request comes from '$head_ref'). Merge into develop first, let it pass the dev server, then open develop -> production."
      exit 1
    fi
    wait_for_dev "$sha" || { echo "::error::Commit ${sha:0:8} has not passed the dev stage yet. Wait for the 'Dev stage' workflow to finish on the dev server, then re-run this check."; exit 1; }
    ;;
  push)
    sha="$2"
    if dev_passed "$sha"; then exit 0; fi
    # A merge commit from the GitHub "Merge pull request" button: the code it
    # brings in (second parent, the develop commit) must have passed dev, and
    # the merge result must be byte-for-byte the same code (same tree).
    parents=$(gh api "repos/$REPO/git/commits/$sha" --jq '[.parents[].sha] | join(" ")')
    set -- $parents
    if [ "$#" -eq 2 ] && dev_passed "$2" && [ "$(tree_of "$sha")" = "$(tree_of "$2")" ]; then
      echo "Merge of develop commit ${2:0:8}, identical code. Allowed."
      exit 0
    fi
    echo "::error::Commit ${sha:0:8} on production did not pass the dev stage. Railway will not deploy it (Wait for CI). Revert it and go through develop."
    exit 1
    ;;
  *) echo "usage: $0 pr <head-ref> <sha> | push <sha>"; exit 2 ;;
esac
