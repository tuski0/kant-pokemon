#!/usr/bin/env bash
# DB 백업(하루 1회 크론, kant 사용자로 실행). 14일 지난 백업은 지운다.
# 수동 실행: sudo -u kant /usr/local/bin/kant-backup
set -euo pipefail
DB=/var/lib/kant/game.db
DIR=/var/lib/kant/backups
[ -f "$DB" ] || { echo "DB 가 없습니다: $DB" >&2; exit 1; }
# 임시 파일에서 백업을 끝낸 뒤 완성본만 공개한다. 같은 초에 실행해도 별도 파일이다.
umask 077
TMP=$(mktemp "$DIR/.game-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
trap 'rm -f -- "$TMP"' EXIT
NAME=${TMP##*/}
OUT="$DIR/${NAME#.}.db"
sqlite3 "$DB" ".backup '$TMP'"
# 기존 파일은 덮어쓰지 않는다. 임시 파일과 백업은 같은 디렉터리에 있다.
ln -T -- "$TMP" "$OUT"
find "$DIR" -maxdepth 1 -type f -name 'game-*.db' -mtime +14 -delete
echo "$(date -Is) 백업 완료: $OUT"
