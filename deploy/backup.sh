#!/usr/bin/env bash
# DB 백업(하루 1회 크론, kant 사용자로 실행). 14일 지난 백업은 지운다.
# 수동 실행: sudo -u kant /usr/local/bin/kant-backup
set -euo pipefail
DB=/var/lib/kant/game.db
DIR=/var/lib/kant/backups
[ -f "$DB" ] || { echo "DB 가 없습니다: $DB" >&2; exit 1; }
OUT="$DIR/game-$(date +%Y%m%d).db"
rm -f "$OUT"
sqlite3 "$DB" ".backup '$OUT'"
find "$DIR" -name 'game-*.db' -mtime +14 -delete
echo "$(date -Is) 백업 완료: $OUT"
