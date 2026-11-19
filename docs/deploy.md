# 서버 배포 안내서 (AWS EC2 한 대 + DuckDNS)

목표: `https://<이름>.duckdns.org`에서 게임 서버(HTTPS·WSS)와 운영자 웹(`/admin`)이 돌아가게 한다. 아래 순서대로 따라 한다. 각 단계 끝의 "정상"은 그 단계가 잘 됐을 때 보이는 모습이다.

구조: 인터넷 → Caddy(80·443, 인증서 자동) → 서버(내부 127.0.0.1:3001). Caddy가 `/admin`은 운영자 웹 파일로, `/api/*`는 접두어를 떼고 서버로, 나머지(`/ws`, `/auth/*`, `/input/*` 등)는 그대로 서버로 보낸다. 준비 파일은 모두 `deploy/` 폴더에 있다.

## 1. AWS 크레딧 확인
- AWS 콘솔 → 오른쪽 위 계정 이름 → **Billing and Cost Management** → **Credits**에서 남은 크레딧과 만료일을 본다.
- 정상: 크레딧 금액과 만료일이 보인다. 이 금액이 서버 비용으로 차감된다.

## 2. EC2 인스턴스 만들기
1. 콘솔 오른쪽 위 리전을 **아시아 태평양(서울) ap-northeast-2**로 바꾼다.
2. EC2 → **인스턴스 시작**.
3. 이름: `kant-server`. 이미지: **Ubuntu Server 24.04 LTS**.
4. 인스턴스 유형 추천: **t3.small**(2 vCPU, 2GB) 또는 Arm 계열 **t4g.small**. 이유: `pnpm install`과 빌드 때 메모리를 많이 써서 1GB(micro)는 중간에 멈출 수 있다. 계정이 프리 티어 대상이면 안내에 따라 `t3.micro`도 가능하지만, 그러면 스왑을 추가하거나 빌드를 느린 속도로 감수해야 한다. 참가자 수십 명 규모면 small로 충분하다. (t4g는 Arm이라 Ubuntu 이미지도 Arm 버전으로 고른다. 어려우면 t3.small.)
5. **키 페어** → 새로 만들기: 이름 `kant-key`, 형식 `.pem`. 파일이 자동으로 내려받아진다. **한 번만 받을 수 있으니** 잃어버리지 않게 보관하고, 저장소나 메신저에 올리지 않는다.
6. 스토리지: **20GB** gp3.
7. 네트워크 설정의 보안 그룹은 다음 단계에서 정한다(여기서는 새로 만들기 그대로 둬도 된다). **인스턴스 시작**.
- 정상: 인스턴스 목록에서 상태가 "실행 중"이 된다.

## 3. 보안 그룹(방화벽)
EC2 → 인스턴스 선택 → **보안** 탭 → 보안 그룹 링크 → **인바운드 규칙 편집**.
| 유형 | 포트 | 소스 |
|---|---|---|
| SSH | 22 | **내 IP** (드롭다운에서 "내 IP") |
| HTTP | 80 | 0.0.0.0/0 (인증서 발급에 필요) |
| HTTPS | 443 | 0.0.0.0/0 |

3001 포트는 **열지 않는다**(서버는 내부 전용). 집 IP가 바뀌면 22번 규칙의 IP를 다시 "내 IP"로 갱신해야 접속된다.
- 정상: 규칙 세 개가 보인다.

## 4. Elastic IP 연결(고정 IP)
1. EC2 → **탄력적 IP** → **탄력적 IP 주소 할당** → 할당.
2. 만든 IP 선택 → **작업 → 탄력적 IP 주소 연결** → 인스턴스 `kant-server` 선택.
- 비용 메모: 2024년부터 공인 IPv4 주소는 사용 중이어도 시간당 요금(월 약 4~5달러)이 붙는다. 크레딧에서 차감된다. 인스턴스를 지우면 Elastic IP도 **반드시 릴리스**한다(연결 안 된 IP도 요금이 나온다).
- 정상: 인스턴스 상세에 퍼블릭 IPv4 주소가 Elastic IP로 보인다. 이 숫자를 메모한다.

## 5. DuckDNS에 IP 넣기
1. https://www.duckdns.org 에 로그인하고 도메인(예: `myname`)을 만든다.
2. **current ip** 칸에 4단계 IP를 넣고 **update ip**.
- 정상: Mac 터미널에서 `dig +short myname.duckdns.org`(또는 `ping myname.duckdns.org`)가 그 IP를 보여 준다.

## 6. SSH 접속(Mac 터미널)
```bash
chmod 400 ~/Downloads/kant-key.pem
ssh -i ~/Downloads/kant-key.pem ubuntu@myname.duckdns.org
```
처음 접속하면 "continue connecting?"에 `yes`.
- 정상: 프롬프트가 `ubuntu@ip-…:~$`로 바뀐다. 나갈 때는 `exit`.

## 7. 소스 올리기 (비공개 저장소)
서버의 `/opt/kant`에 소스가 있어야 한다. 둘 중 하나를 고른다. 먼저 폴더를 만든다(서버에서):
```bash
sudo mkdir -p /opt/kant && sudo chown ubuntu:ubuntu /opt/kant
```

### 방법 A (권장): 배포 키로 git clone
서버에서:
```bash
ssh-keygen -t ed25519 -f ~/.ssh/kant_deploy -N "" -C kant-deploy
cat ~/.ssh/kant_deploy.pub
```
출력된 한 줄을 복사해 GitHub 저장소 → Settings → **Deploy keys** → Add deploy key(제목 `ec2`, "Allow write access"는 끈다)에 붙여 넣는다. 그다음 서버에서(저장소 주소는 본인 것으로):
```bash
GIT_SSH_COMMAND="ssh -i ~/.ssh/kant_deploy -o IdentitiesOnly=yes" git clone git@github.com:<계정>/<저장소>.git /opt/kant
cd /opt/kant && git config core.sshCommand "ssh -i ~/.ssh/kant_deploy -o IdentitiesOnly=yes"
```
이후 업데이트는 `git pull`이 된다.

### 방법 B: 압축본을 scp로 올리기
**Mac**의 저장소 루트에서:
```bash
git archive --format=tar.gz -o /tmp/kant.tar.gz HEAD
scp -i ~/Downloads/kant-key.pem /tmp/kant.tar.gz ubuntu@myname.duckdns.org:/tmp/
```
서버에서:
```bash
tar -xzf /tmp/kant.tar.gz -C /opt/kant
```
(커밋된 내용만 올라간다. 업데이트 때도 같은 방법으로 덮어쓴다. 서버에서 생성한 `data/generated`는 저장소에 없어서 지워지지 않는다.)

- 정상: 서버에서 `ls /opt/kant`에 `package.json`, `apps`, `deploy`가 보인다.

## 8. setup.sh 실행
서버에서(도메인은 본인 것):
```bash
sudo bash /opt/kant/deploy/setup.sh myname.duckdns.org
```
10단계가 한국어 메시지와 함께 진행된다. 원작 데이터 생성 단계는 몇 분 걸린다. 같은 명령을 다시 실행해도 된다(실패하면 원인을 고치고 다시).
- 정상: 마지막에 `완료. 확인: curl -s https://…/health`가 나온다.
- 설정 파일: 서버 환경 변수는 `/etc/kant/server.env`(예시는 `deploy/server.env.example`). 바꾼 뒤 `sudo systemctl restart kant-server`.

## 9. 운영자 계정 만들기
```bash
sudo bash /opt/kant/deploy/create-admin.sh 내아이디
```
비밀번호(8~72자)를 두 번 입력한다(화면에 표시되지 않는다). 아이디는 영문 소문자·숫자·`_` 3~20자.
- 정상: `운영자 계정을 만들었습니다: 내아이디 (id …)`.

## 10. 동작 확인
1. 브라우저(또는 `curl -s https://myname.duckdns.org/health`)에서 `https://myname.duckdns.org/health` → `{"status":"ok", ...}`. 주소창에 자물쇠가 보인다. (인증서 발급에 1분쯤 걸릴 수 있다.)
2. `https://myname.duckdns.org/admin` → 운영자 로그인 화면. 9단계 계정으로 로그인한다. 화면 상단 연결 표시가 "연결됨".
- 안 되면: `sudo journalctl -u kant-server -n 50`, `sudo journalctl -u caddy -n 50`, 보안 그룹 80·443과 DuckDNS IP를 다시 본다.

## 11. 데스크톱 앱이 이 서버를 쓰게 만들기
1. GitHub 저장소 → Settings → Secrets and variables → Actions → **Variables** 탭 → New repository variable: 이름 `KANT_DEFAULT_SERVER_URL`, 값 `https://myname.duckdns.org`.
2. 저장소 **Actions** 탭 → ci → **Run workflow**(`build_installer` 켜 둠) → 끝나면 실행 화면 아래 Artifacts의 `kant-windows-installer`를 받는다(14일 보관).
3. Mac은 로컬에서 빌드한다(저장소 루트):
```bash
KANT_DEFAULT_SERVER_URL=https://myname.duckdns.org pnpm --filter @kant/desktop tauri build
```
- 정상: 설치한 앱이 서버 주소를 따로 설정하지 않아도 "연결됨"이 된다. (서버 주소를 임시로 바꿔 보려면 실행할 때 `KANT_SERVER_URL`을 지정한다.)

## 12. 업데이트·백업·로그
- **업데이트**: 방법 A는 `sudo bash /opt/kant/deploy/update.sh`(git pull 후 설치·빌드·재시작). 방법 B는 새 압축본을 7단계처럼 덮어쓴 뒤 같은 명령. 서버를 재시작해도 상자 타이머는 종료 시 저장된다.
- **로그**: `sudo journalctl -u kant-server -f`(실시간, 나가려면 Ctrl+C). 상태는 `systemctl status kant-server`.
- **백업**: 매일 새벽 4시 17분에 `/var/lib/kant/backups/game-YYYYMMDD.db`로 자동 저장하고 14일 지난 것은 지운다. 지금 바로 하려면 `sudo -u kant /usr/local/bin/kant-backup`. 서버가 고장나면 같은 EC2 디스크의 백업도 함께 잃을 수 있으니, 가끔 Mac으로 내려받아 보관한다:
  `scp -i ~/Downloads/kant-key.pem ubuntu@myname.duckdns.org:/var/lib/kant/backups/game-날짜.db .` (권한 때문에 안 되면 서버에서 `sudo cp`로 `/tmp`에 복사하고 `chmod a+r` 후 받는다.)
- **복구**: `sudo systemctl stop kant-server` → 백업 파일을 `/var/lib/kant/game.db`로 복사하고 `sudo chown kant:kant /var/lib/kant/game.db`, 같은 폴더의 `game.db-wal`·`game.db-shm`은 삭제 → `sudo systemctl start kant-server`.

## 13. 비용 줄이기
- 시험하지 않는 기간에는 EC2 콘솔에서 인스턴스를 **중지**한다(컴퓨팅 요금이 멈춘다). 단 디스크 요금과 Elastic IP 요금은 계속 나온다. 다시 시작해도 Elastic IP가 연결돼 있어 주소는 그대로이고, 서버·Caddy는 부팅 시 자동으로 켜진다.
- 완전히 끝낼 때는 인스턴스 종료, Elastic IP 릴리스, 볼륨 삭제까지 해야 요금이 0이 된다(DB 백업은 먼저 내려받는다).
- 1단계의 Credits와 Billing 대시보드를 **일주일에 한 번** 본다. Billing → Budgets에서 월 예산(예: 10달러) 알림을 만들어 두면 안전하다.
