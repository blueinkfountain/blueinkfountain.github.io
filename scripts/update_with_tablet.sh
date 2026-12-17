#!/bin/sh
# Tablet pull (if connected) -> update-notes.sh (Daily Record + build + staging) -> git commit.
# Does not push.
set -eu
REPO_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$REPO_ROOT"

if curl -s -m 3 -o /dev/null http://10.11.99.1/documents/; then
    echo "reMarkable connected: pulling '1. Math Note'..."
    python3 scripts/rm_pull.py
else
    echo "reMarkable USB web interface not reachable (cable / Settings > Storage > USB web interface)." >&2
    printf "Continue without pulling? [y/N] "
    read ans
    [ "$ans" = "y" ] || exit 1
fi

./update-notes.sh

if git diff --cached --quiet; then
    echo "Nothing to commit."
else
    git commit -m "Update notes"
    echo "Committed. (Not pushed.)"
fi
