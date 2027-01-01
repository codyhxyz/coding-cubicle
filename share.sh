#!/bin/bash
# Keeps the promo in Google Drive, where every assistant can get at it: what's in promo/ goes up, with the project's source
# as it is on main, and what others put there comes down. Nothing in Drive's promo is ever deleted from here.
# `promo:` is an rclone remote that holds the Drive folder by its id, so the folder can be moved or renamed.
set -euo pipefail
cd "$(dirname "$0")"

main=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
there=promo:coding-cubicle
stop() { echo "Not in Drive: $1" >&2; exit 1; }

# Drive lets two files have the same name, so two of these at once would leave doubles.
[ -n "${SHARE_LOCKED:-}" ] || SHARE_LOCKED=1 exec lockf -k "$main/.git/share.lock" "$PWD/share.sh"

rclone listremotes | grep -qx promo: || stop "this computer has no rclone remote called promo"
# A folder in the trash looks empty, and would swallow everything without a word.
rclone lsf "$there" | grep -qx "START HERE.md" || stop "START HERE.md isn't in $there. Is the folder in the trash, or renamed?"

media=(--update --drive-skip-gdocs --exclude "/source/**" --exclude "/START HERE.md" --exclude ".DS_Store")
mkdir -p promo "$main/promo"
rclone copy promo "$there" "${media[@]}"
rclone copy "$there" "$main/promo" "${media[@]}"

source=$(mktemp -d)
trap 'rm -rf "${source:?}"' EXIT
git archive main | tar -x -C "$source"
rclone sync "$source" "$there/source" --checksum --transfers 8
rclone copyto "$source/docs/promo.md" "$there/START HERE.md" --checksum
echo "In Drive: $(rclone lsf "$there" --files-only | wc -l | tr -d ' ') files, and the source at $(git rev-parse --short main)"
