setopt NO_BANG_HIST
# update!  : 태블릿에서 가져오기(연결 안 되면 건너뜀) -> Works 갱신 -> 기록창 없이 커밋/푸시
alias 'update!'='cd /Users/persist/math-blog && { python3 scripts/rm_pull.py || echo "[tablet pull skipped]"; } && { ./update-works.sh || echo "[Works update skipped]"; } && DAILY_RECORD_SKIP=1 ./update-notes.sh && git add . && git commit -m "Update notes" && git push'
# update!! : Works 갱신, 기록창 포함 (가져오기 없음)
alias 'update!!'='cd /Users/persist/math-blog && { ./update-works.sh || echo "[Works update skipped]"; } && ./update-notes.sh && git add . && git commit -m "Update notes" && git push'
