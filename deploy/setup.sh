#!/usr/bin/env bash
# EC2(Ubuntu 24.04)에서 한 번 실행한다: sudo bash /opt/kant/deploy/setup.sh <도메인>
# 전제: 소스가 /opt/kant 에 이미 있다(docs/deploy.md 7단계). 여러 번 실행해도 되게 만들었다.
set -euo pipefail

DOMAIN="${1:-}"
if [ -z "$DOMAIN" ]; then
  echo "사용법: sudo bash /opt/kant/deploy/setup.sh <도메인>   예: myname.duckdns.org" >&2
  exit 2
fi
if [ "$(id -u)" -ne 0 ]; then
  echo "sudo 로 실행하세요: sudo bash $0 $DOMAIN" >&2
  exit 2
fi
APP_DIR=/opt/kant
BUILD_USER="${SUDO_USER:-}"
if [ -z "$BUILD_USER" ] || [ "$BUILD_USER" = root ]; then
  echo "일반 사용자(ubuntu)로 로그인한 뒤 sudo 로 실행하세요(빌드는 그 사용자로 합니다)." >&2
  exit 2
fi
if [ ! -f "$APP_DIR/package.json" ]; then
  echo "$APP_DIR 에 소스가 없습니다. docs/deploy.md 7단계를 먼저 하세요." >&2
  exit 2
fi
as_build() { sudo -u "$BUILD_USER" -H bash -lc "cd $APP_DIR && $*"; }

echo "[0/10] 메모리가 2GB 미만이면 스왑 2GB 만들기(micro 인스턴스의 설치·빌드용)"
MEM_KB=$(awk '/MemTotal/ {print $2}' /proc/meminfo)
if [ "$MEM_KB" -lt 2000000 ] && ! swapon --show=NAME --noheadings | grep -q '^/swapfile$'; then
  if [ ! -f /swapfile ]; then
    fallocate -l 2G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "[1/10] 패키지 목록 갱신과 업그레이드"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get upgrade -y

echo "[2/10] 기본 도구와 빌드 도구 설치(better-sqlite3 빌드용 포함)"
apt-get install -y curl ca-certificates gnupg git build-essential python3 sqlite3 debian-keyring debian-archive-keyring apt-transport-https

echo "[3/10] Node.js 24 설치"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" != "24" ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
node -v
corepack enable pnpm

echo "[4/10] Caddy 설치(공식 apt 저장소)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

echo "[5/10] kant 사용자와 폴더 만들기"
id kant >/dev/null 2>&1 || useradd --system --home-dir /var/lib/kant --shell /usr/sbin/nologin kant
install -d -o kant -g kant -m 750 /var/lib/kant /var/lib/kant/backups
install -d -m 755 /etc/kant
if [ ! -f /etc/kant/server.env ]; then
  cp "$APP_DIR/deploy/server.env.example" /etc/kant/server.env
  echo "  /etc/kant/server.env 를 만들었습니다."
fi
chmod 640 /etc/kant/server.env
chown root:kant /etc/kant/server.env

echo "[6/10] 의존성 설치(pnpm install)"
as_build "pnpm install --frozen-lockfile"

echo "[7/10] 원작 게임 데이터 생성(pnpm data:fetch, 몇 분 걸릴 수 있음)"
as_build "pnpm data:fetch"

echo "[8/10] 운영자 웹 배포 빌드"
as_build "pnpm --filter @kant/admin build:deploy"

echo "[9/10] Caddy 설정 설치(도메인: $DOMAIN)"
sed "s/KANT_DOMAIN_PLACEHOLDER/$DOMAIN/g" "$APP_DIR/deploy/Caddyfile.template" > /etc/caddy/Caddyfile
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
systemctl enable caddy
systemctl reload-or-restart caddy

echo "[10/10] 서버 서비스와 백업 크론 등록"
cp "$APP_DIR/deploy/kant-server.service" /etc/systemd/system/kant-server.service
systemctl daemon-reload
systemctl enable kant-server
systemctl restart kant-server
install -m 755 "$APP_DIR/deploy/backup.sh" /usr/local/bin/kant-backup
echo "17 4 * * * kant /usr/local/bin/kant-backup >> /var/lib/kant/backups/backup.log 2>&1" > /etc/cron.d/kant-backup
chmod 644 /etc/cron.d/kant-backup

echo
echo "완료. 확인: curl -s https://$DOMAIN/health"
echo "다음: 운영자 계정 만들기  sudo bash $APP_DIR/deploy/create-admin.sh <아이디>"
