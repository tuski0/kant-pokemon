---
name: deploy
description: KANT 서버(EC2)에 origin/main 을 배포하고, GitHub Actions release 빌드를 앱 업데이트로 올린다. 사용자가 "배포해", "서버 갱신", "업데이트 올려", "/deploy" 라고 할 때 사용. 사용자의 Mac·Windows 개발 PC(로컬)에서만 돈다(클라우드 세션에는 서버 키가 없다).
---

# 배포·업데이트 올리기

사용자가 **직접 배포를 시켰을 때만** 쓴다(CLAUDE.md "배포는 사용자가 시킬 때만"). 인자로 단계를 고를 수 있다: `server`(서버 갱신만), `update <버전> "<설명>"`(업데이트 올리기만), 없으면 둘 다 순서대로.

## 지킬 것
- **백업 먼저**, 백업이 실패하면 멈춘다.
- Mac 기본 셸(zsh)은 `K="-i ~/키.pem"` 같은 변수를 공백으로 나누지 않아 `ssh $K` 가 키를 못 찾는다. 아래 `$SSH`·`<키 옵션>` 은 명령에 직접 풀어 쓴다.
- `/etc/kant/server.env` 등 서버 비밀 값은 **읽지 않는다**.
- 서버 명령이 실패하면 그 자리에서 멈추고, 출력 마지막 20줄과 원인 짐작·확인할 곳(아래 "자주 나는 문제")을 사용자에게 보여 준다. 임의로 고쳐 다시 돌리지 않는다.
- 각 단계 시작 전에 한 줄로 무엇을 하는지 알린다.

## 0. 준비 확인
1. 운영체제를 본다(`uname`). 접속 명령 `SSH` 를 정한다.
   - Mac: `ssh -i ~/Downloads/kant_pokemon.pem ubuntu@kant-pokemon.duckdns.org` (pem 이 없으면 사용자에게 위치를 묻는다)
   - Windows(Git Bash): `ssh ubuntu@kant-pokemon.duckdns.org` (`~/.ssh/id_ed25519` 등록됨)
2. `$SSH -o ConnectTimeout=10 true` 로 접속을 확인한다. 시간 초과면 **AWS 보안 그룹에 지금 PC 의 IP 가 없는 것**이니 사용자에게 추가를 부탁하고 멈춘다.
3. `git fetch origin` 후 `git log -1 --oneline origin/main` 을 보여 주고, 이것을 배포한다고 알린다.

## 1. 서버 갱신 (`server`)
```bash
# Windows 는 반드시 줄바꿈 옵션을 붙인다(CRLF 면 update.sh 가 멈춘다). Mac 은 없어도 된다.
git -c core.autocrlf=false -c core.eol=lf archive --format=tar.gz -o /tmp/k.tar.gz origin/main
scp <키 옵션> /tmp/k.tar.gz ubuntu@kant-pokemon.duckdns.org:/tmp/k.tar.gz
# 기존 설치본이 아니라 배포할 아카이브의 백업 스크립트를 먼저 실행한다(소스 덮어쓰기 전).
# cd /tmp: kant 사용자가 /home/ubuntu 를 못 읽어 backup.sh 의 find 가 실패한다.
$SSH 'cd /tmp && bash -e -o pipefail -c "tar -xOzf /tmp/k.tar.gz deploy/backup.sh | sudo -u kant bash -s && tar -xzf /tmp/k.tar.gz -C /opt/kant && sudo bash /opt/kant/deploy/update.sh"'
```
- `update.sh` 는 의존성 설치·`data:fetch`·`field:walk`·운영자 웹 빌드·서버 재시작까지 한다. 몇 분 걸리니 Bash timeout 을 넉넉히(600000) 준다.
- 확인: `curl -s -o /dev/null -w '%{http_code}' https://kant-pokemon.duckdns.org/admin/` 이 200, 그리고 `$SSH 'systemctl is-active kant-server'` 가 `active`.

## 2. 업데이트 올리기 (`update`)
1. 버전: 인자가 없으면 `apps/desktop/src-tauri/tauri.conf.json` 의 `version` 을 쓴다. 이 버전으로 빌드된 release 실행이 있어야 한다.
2. 빌드 찾기: `gh` 가 있으면 `gh run list -R tuski0/kant-pokemon -w release -L 5` 에서 그 커밋(버전을 올린 커밋 이후)의 성공한 실행을 고른다. 없거나 실패면 사용자에게 "Actions → release → Run workflow" 를 부탁하고 멈춘다.
3. 내려받기:
   ```bash
   rm -rf /tmp/kant-dl && mkdir -p /tmp/kant-dl
   gh run download <실행ID> -R tuski0/kant-pokemon -D /tmp/kant-dl   # kant-windows/, kant-mac-arm64/ 폴더가 생긴다
   ```
   `gh` 가 없으면 사용자에게 실행 페이지의 Artifacts 두 개를 받아 `/tmp/kant-dl/kant-windows`, `/tmp/kant-dl/kant-mac-arm64` 에 풀어 달라고 한다.
   각 폴더에 `*-setup.exe`+`.sig`, `*.app.tar.gz`+`.sig` 가 있는지 `find` 로 확인한다.
4. 서버로 보내고 올리기:
   ```bash
   $SSH 'rm -rf ~/kant-dl && mkdir -p ~/kant-dl'
   scp <키 옵션> -r /tmp/kant-dl/kant-windows /tmp/kant-dl/kant-mac-arm64 ubuntu@kant-pokemon.duckdns.org:kant-dl/
   $SSH 'cd /opt/kant && node deploy/publish-update.mjs <버전> "<설명>" ~/kant-dl/kant-windows ~/kant-dl/kant-mac-arm64'
   ```
   `publish-update.mjs` 는 서명 키가 필요 없다(`.sig` 는 빌드가 만든다). 기본 출력은 `/opt/kant/data/updates`.
5. 확인(이전 버전 0.2.0 기준으로 묻기, 200 과 새 버전이 나오면 정상):
   ```bash
   curl -s https://kant-pokemon.duckdns.org/updates/darwin/aarch64/0.2.0
   curl -s https://kant-pokemon.duckdns.org/updates/windows/x86_64/0.2.0
   ```
   204(빈 응답)면 서버가 다른 폴더를 읽는 것일 수 있다(`UPDATES_PATH`). 비밀 파일을 읽지 말고 사용자에게 그 값을 물어 `UPDATES_PATH=<값>` 을 앞에 붙여 다시 올린다.
6. 정리: `$SSH 'rm -rf ~/kant-dl /tmp/k.tar.gz'`, 로컬 `/tmp/kant-dl` 삭제.

## 3. 사용자에게 알릴 것
- 한 일, 확인한 것(위 확인 결과), 확인하지 못한 것.
- 앱에서 직접 볼 것: 설치된 이전 버전 앱 → 설정 → "업데이트 확인" → "업데이트 (v<버전>)" → 앱이 다시 열리면 성공. Mac 은 업데이트 뒤 **입력 모니터링 권한**을 다시 허용해야 하는지, 안 열리면 `xattr -cr <앱 경로>`.
- 끝나면 CLAUDE.md "배포·테스트 상태"의 배포된 커밋·스키마 번호와 "다음에 할 일"을 고치자고 제안한다.

## 자주 나는 문제
| 증상 | 원인·볼 곳 |
|---|---|
| ssh 가 멈춤/시간 초과 | 보안 그룹 IP 허용(AWS 콘솔 → EC2 → 보안 그룹 → 인바운드 22) |
| `Permissions 0644 ... too open` | `chmod 400 <pem>` (docs/deploy.md) |
| `set: pipefail: invalid option` | 압축 파일이 CRLF. Windows 에서 줄바꿈 옵션 없이 archive 함 |
| `update.sh` 가 "일반 사용자로 로그인한 뒤" | root 로 접속함. `ubuntu` 로 접속해 `sudo bash` |
| 서버가 `failed` | `$SSH 'journalctl -u kant-server -n 50 --no-pager'` 로 로그 확인(비밀 값은 찍히지 않는다) |
| `서명 파일이 없습니다` | 빌드에 `TAURI_SIGNING_PRIVATE_KEY` 시크릿이 없었음(docs/updates.md "서명 키") |
