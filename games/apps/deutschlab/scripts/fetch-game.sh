#!/usr/bin/env bash
# Builds the game from its own repository at one commit and puts the build
# where the site serves it: public/games/deutschlab/oyun/. Only the build
# comes over; the repository's other folders stay where they are.
#
#   ARTIKEL_REPO=<path or URL of the game's repository> scripts/fetch-game.sh <commit>
set -euo pipefail
repo=${ARTIKEL_REPO:?set ARTIKEL_REPO to the game repository}
rev=${1:?the commit to build}
out=$(cd "$(dirname "$0")/../../../.." && pwd)/public/games/deutschlab/oyun

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
git clone --quiet --no-checkout "$repo" "$tmp/src"
git -C "$tmp/src" checkout --quiet --detach "$rev"
(cd "$tmp/src" && pnpm install --frozen-lockfile --silent && pnpm build)
mkdir -p "$out"
rsync -a --delete "$tmp/src/dist/" "$out/"
echo "oyun: $(git -C "$tmp/src" rev-parse --short HEAD) → $out"
