#!/bin/sh
# Works 폴더에서 이름이 "분야/주제/제목.pdf"인 파일을 읽어 블로그의 Works를 갱신합니다.
set -eu
REPO_ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if [ -x "$REPO_ROOT/.venv/bin/python" ]; then PYTHON="$REPO_ROOT/.venv/bin/python"; else PYTHON=python3; fi
exec "$PYTHON" "$REPO_ROOT/scripts/build_works.py" "$@"
