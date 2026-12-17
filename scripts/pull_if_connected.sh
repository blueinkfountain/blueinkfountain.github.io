#!/bin/sh
# Pull the tablet's "1. Math Note" if the USB web interface is reachable.
# Exit 0: pulled (or skipped on purpose). Exit 1: user chose to stop.
REPO_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$REPO_ROOT" || exit 1
if curl -s -m 3 -o /dev/null http://10.11.99.1/documents/; then
    echo "reMarkable connected: pulling '1. Math Note'..."
    python3 scripts/rm_pull.py || exit 1
else
    echo "reMarkable USB web interface not reachable (cable / Settings > Storage > USB web interface)." >&2
    printf "Continue without pulling? [y/N] "
    read ans
    [ "$ans" = "y" ] || [ "$ans" = "Y" ] || exit 1
fi
