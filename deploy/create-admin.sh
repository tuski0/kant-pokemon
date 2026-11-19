#!/usr/bin/env bash
# 첫 운영자 계정 만들기: sudo bash /opt/kant/deploy/create-admin.sh <아이디>
# 비밀번호는 화면에 표시되지 않게 두 번 입력한다.
set -euo pipefail
LOGIN_ID="${1:-}"
[ -n "$LOGIN_ID" ] || { echo "사용법: sudo bash $0 <아이디>" >&2; exit 2; }
sudo -u kant bash -c 'set -a; . /etc/kant/server.env; set +a; cd /opt/kant/apps/server && exec ./node_modules/.bin/tsx src/create-admin.ts --login-id "$1"' _ "$LOGIN_ID"
