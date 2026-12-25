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
tree_of() { gh api "repos/$REPO/git/commits/$1" --jq '.tree.sha'; }

case "$1" in
  pr)
    # Only the source branch is checked here. This check runs on the develop
    # commit itself, and Railway's "Wait for CI" on the dev server waits for
    # every Actions run on that commit, so waiting here for the dev stage
    # would deadlock. The dev stage is enforced by the required commit status
    # "pipeline/dev" in the production ruleset, and again on push below.
    head_ref="$2"
    if [ "$head_ref" != "develop" ]; then
      echo "::error::Production only takes changes from the develop branch (this pull request comes from '$head_ref'). Merge into develop first, let it pass the dev server, then open develop -> production."
      exit 1
    fi
    echo "Source branch is develop. The required status pipeline/dev shows whether the dev stage passed."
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
