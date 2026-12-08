#!/usr/bin/env bash
# 운영 서버에서 참가자의 다음 상자 포켓몬 정해 두기: sudo bash /opt/kant/deploy/box-pick.sh <트레이너 이름 또는 로그인ID> <도감번호[,..]>
# 예) sudo bash /opt/kant/deploy/box-pick.sh 고영희 509   |   ... 고영희 --clear   |   ... --list
set -euo pipefail
[ "$#" -ge 1 ] || { echo "사용법: sudo bash $0 <이름> <도감번호[,..]> | <이름> --clear | --list" >&2; exit 2; }
sudo -u kant bash -c 'set -a; . /etc/kant/server.env; set +a; cd /opt/kant/apps/server && exec ./node_modules/.bin/tsx src/box-pick.ts "$@"' _ "$@"
