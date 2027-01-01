#!/bin/bash
# Puts a finished branch live: merge, check, main, GitHub, office, Google Drive. One branch at a time, the rest wait their turn.
set -euo pipefail
cd "$(dirname "$0")"

main=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
branch=$(git branch --show-current)
stop() { echo "Not shipped: $1" >&2; exit 1; }

[ "$PWD" != "$main" ] || stop "this is the folder the office runs from. Work in a worktree: git worktree add ../coding-cubicle-<topic> -b <topic> main"
[ -n "$branch" ] || stop "this worktree isn't on a branch"
[ -z "$(git status --porcelain)" ] || stop "commit your work first"
[ "$(git -C "$main" branch --show-current)" = main ] || stop "$main isn't on main"

# The lock goes when this process does, however it ends.
[ -n "${SHIP_LOCKED:-}" ] || SHIP_LOCKED=1 exec lockf -k "$main/.git/ship.lock" "$PWD/ship.sh"

git fetch -q origin
for theirs in main origin/main; do
  git merge -q --no-edit "$theirs" || stop "resolve the conflicts with $theirs, commit, and ship again"
done
bun install --frozen-lockfile
bun run check
bun test

# The public page, before main: if this fails, shipping again tries it again.
if ! git diff --quiet origin/main HEAD -- site web/front.ts docs/social.png; then
  bun run site
  (cd site && bunx wrangler@4 deploy)
fi

git -C "$main" merge -q --ff-only "$branch"
(cd "$main" && bun install --frozen-lockfile)
git -C "$main" push -q origin main
echo "On main and on GitHub: $(git log -1 --format='%h %s')"

# Asked to stop, the office waits until nobody is talking, and launchd opens it again.
office() { lsof -nP -tiTCP:4747 -sTCP:LISTEN || true; }
before=$(office)
[ -n "$before" ] || stop "it's on main and GitHub, but no office is running on 4747"
kill -TERM "$before"
for _ in $(seq 300); do
  sleep 1
  now=$(office)
  if [ -n "$now" ] && [ "$now" != "$before" ]; then echo "Live in the office"; exec ./share.sh; fi
done
stop "it's on main and GitHub, but the office didn't come back within 5 minutes"
