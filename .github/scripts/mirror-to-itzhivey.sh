#!/bin/bash
# Mirror CARZZYAPPS/carzzyapps.github.io main -> itzhivey/itzhivey.github.io main as a snapshot commit.
# Drops CNAME (custom domain belongs to carzzyapps.com) and the backend workflow (runs only on the main site).
set -e
REPO=${1:-/home/claude/carzzyapps.github.io}
cd "$REPO"
git fetch -q origin main
git fetch -q https://github.com/itzhivey/itzhivey.github.io main:refs/mirror/itzhivey 2>/dev/null || true
IDX=$(mktemp); export GIT_INDEX_FILE=$IDX
git read-tree origin/main
git update-index --force-remove CNAME .github/workflows/lazer-arcade.yml
TREE=$(git write-tree); unset GIT_INDEX_FILE; rm -f $IDX
MSG="Mirror of CARZZYAPPS/carzzyapps.github.io@$(git rev-parse --short origin/main): $(git log -1 --format=%s origin/main)"
if git rev-parse -q --verify refs/mirror/itzhivey >/dev/null; then
  [ "$(git rev-parse refs/mirror/itzhivey^{tree})" = "$TREE" ] && { echo "mirror up to date"; exit 0; }
  C=$(git -c user.name=itzhivey -c user.email=itzhivey@users.noreply.github.com commit-tree $TREE -p refs/mirror/itzhivey -m "$MSG")
else
  C=$(git -c user.name=itzhivey -c user.email=itzhivey@users.noreply.github.com commit-tree $TREE -m "$MSG")
fi
git push -q https://github.com/itzhivey/itzhivey.github.io $C:refs/heads/main
echo "mirrored $(git rev-parse --short origin/main) -> itzhivey.github.io $(git rev-parse --short $C)"
