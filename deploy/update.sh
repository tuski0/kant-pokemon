#!/usr/bin/env bash
# 새 코드 반영: sudo bash /opt/kant/deploy/update.sh
# 소스 갱신 방식: /opt/kant 가 git 저장소면 git pull, 아니면 이미 덮어쓴 소스를 그대로 쓴다.
set -euo pipefail
APP_DIR=/opt/kant
BUILD_USER="${SUDO_USER:-}"
if [ "$(id -u)" -ne 0 ] || [ -z "$BUILD_USER" ] || [ "$BUILD_USER" = root ]; then
  echo "일반 사용자로 로그인한 뒤 sudo bash $0 로 실행하세요." >&2
  exit 2
fi
as_build() { sudo -u "$BUILD_USER" -H bash -lc "cd $APP_DIR && $*"; }

echo "[1/5] 소스 갱신"
if [ -d "$APP_DIR/.git" ]; then
  as_build "git pull --ff-only"
else
  echo "  git 저장소가 아니므로 갱신을 건너뜁니다(압축본을 먼저 덮어쓰세요)."
fi
echo "[2/5] 의존성 설치"
as_build "pnpm install --frozen-lockfile"
echo "[3/5] 원작 게임 데이터 갱신(pnpm data:fetch, 이미 받은 파일은 건너뜀)"
# 1~5세대 데이터를 합칠 때 Node 기본 힙(약 450MB, RAM 903MB 서버)을 넘으므로 한도를 올린다(모자란 만큼은 2GB 스왑).
as_build "NODE_OPTIONS=--max-old-space-size=1536 pnpm data:fetch"
echo "[3.5/5] 필드 걷기 출력물 생성(pnpm field:walk)"
as_build "NODE_OPTIONS=--max-old-space-size=1536 pnpm field:walk"
echo "[4/5] 운영자 웹 빌드"
as_build "pnpm --filter @kant/admin build:deploy"
echo "[5/5] 서버 재시작(종료 시 상자 타이머가 저장된다)"
cp "$APP_DIR/deploy/kant-server.service" /etc/systemd/system/kant-server.service
# setup.sh 가 등록한 크론도 새 백업 스크립트를 쓰도록 실행 파일을 갱신한다.
install -m 755 "$APP_DIR/deploy/backup.sh" /usr/local/bin/kant-backup
systemctl daemon-reload
systemctl restart kant-server
sleep 2
systemctl --no-pager --lines=5 status kant-server || true
echo "완료."
