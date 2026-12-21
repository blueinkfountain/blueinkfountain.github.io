# update!  : pull 후 기록창 없이 바로 빌드·커밋·push
# update!! : 기록창(Daily Record)을 띄운 뒤 빌드·커밋·push
setopt NO_BANG_HIST
alias 'update!'='cd /Users/persist/math-blog && DAILY_RECORD_SKIP=1 ./update-notes.sh && git add . && git commit -m "Update notes" && git push'
alias 'update!!'='cd /Users/persist/math-blog && ./update-notes.sh && git add . && git commit -m "Update notes" && git push'
