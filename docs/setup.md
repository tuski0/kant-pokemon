# 로컬 개발 환경 설정 (1단계)

## 도구 버전 (2026-11-19 확인, macOS)

| 도구 | 버전 | 비고 |
|---|---|---|
| Node.js | v24.21.0 | nvm 설치본 |
| pnpm | 12.21.0 | `corepack enable pnpm`으로 PATH에 연결. 루트 `package.json`의 `packageManager`가 버전을 고정 |
| git | 2.54.0 (Apple Git-157) | |
| Xcode CLT | `/Applications/Xcode.app/Contents/Developer`, Apple clang 21.0.0 | |
| rustc / cargo | 1.100.0 | 이번에 rustup(stable)으로 설치. `~/.cargo`, `~/.rustup` |

## 최초 1회 설정

```bash
# Rust가 없을 때만
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source ~/.cargo/env

# pnpm이 PATH에 없을 때만
corepack enable pnpm

pnpm install
```

- pnpm은 의존성의 빌드 스크립트를 기본 차단한다. 허용 목록(`better-sqlite3`, `esbuild`)은 `pnpm-workspace.yaml`의 `allowBuilds`에 있다.
- 서버 환경 변수가 필요하면 `cp apps/server/.env.example apps/server/.env` 후 수정한다. 없어도 기본값으로 실행된다. `.env`는 Git에서 제외된다.

## 실행 명령 (저장소 루트에서)

| 대상 | 명령 | 주소 |
|---|---|---|
| 서버 (Fastify, 파일 변경 시 재시작) | `pnpm dev:server` | http://127.0.0.1:3001 (`GET /health`) |
| 운영자 웹 (Vite) | `pnpm dev:admin` | http://localhost:5174 (`/api/*`는 서버로 프록시) |
| 데스크톱 앱 (Tauri) | `pnpm dev:desktop` | Vite 개발 서버 127.0.0.1:1420 + 네이티브 창 |

데스크톱 앱과 운영자 웹은 서버가 떠 있어야 "연결됨"으로 표시된다. 서버를 먼저 실행한다. 첫 Tauri 실행은 Rust 의존성 컴파일 때문에 수 분 걸린다.

기타: `pnpm typecheck`, `pnpm test`, `pnpm build`(운영자 웹·데스크톱 프런트 빌드, 서버는 타입 검사).

## 환경 변수

| 변수 | 위치 | 기본값 | 설명 |
|---|---|---|---|
| `PORT` | 서버 | 3001 | 서버 포트 |
| `HOST` | 서버 | 127.0.0.1 | 바인딩 주소 |
| `DB_PATH` | 서버 | `data/game.db` | SQLite 파일. 상대 경로는 저장소 루트 기준, `:memory:` 가능 |
| `BOX_INTERVAL_MS` | 서버 | 1200000 (20분) | 상자 지급 간격(ms, 1000 이상). 개발 중 `BOX_INTERVAL_MS=60000 pnpm dev:server`로 줄여 시험 |
| `TRUST_PROXY` | 서버 | 꺼짐 | `1`이면 `X-Forwarded-For`의 IP를 접속 IP로 쓴다(리버스 프록시 뒤에서만). 가입 시도 횟수 제한의 IP 기준에 쓰인다 |
| `NODE_ENV` | 서버 | 없음 | `production`이면 `CORS_ORIGIN`이 없을 때 CORS 헤더를 보내지 않는다(개발 기본은 `*`) |
| `CORS_ORIGIN` | 서버 | 없음 | 있으면 이 출처만 허용. 배포에서는 보통 필요 없다 |
| `VITE_API_BASE_URL` | 운영자 웹 | (비움 = `/api` 프록시) | 서버 주소를 직접 지정할 때 |
| `KANT_SERVER_URL` | 데스크톱(Rust) | 빌드 시 `KANT_DEFAULT_SERVER_URL`, 없으면 `http://127.0.0.1:3001` | 서버 주소(`https://` 가능, 웹소켓은 자동으로 `wss://`). `.env` 파일을 읽지 않으므로 실행할 때 셸에서 지정한다 |
| `UPDATES_PATH` | 서버 | `data/updates` | 앱 업데이트 파일 폴더. `UPDATES_BASE_URL`(선택)은 업데이트 파일 주소 기준 — [docs/updates.md](updates.md) |
| `KANT_DISCONNECT_LIMIT_SECS` | 데스크톱(Rust) | 30 | 연결이 끊긴 뒤 안내 후 종료하기까지의 시간(초) |
| `KANT_DEV_DISPLAY` | 데스크톱(Rust) | 없음 | `builtin`이면 macOS 내장 디스플레이에 창을 띄운다(`pnpm dev:desktop`이 설정). 내장 디스플레이가 없거나 다른 OS면 무시 |

데스크톱 환경 변수 예: `KANT_SERVER_URL=http://127.0.0.1:3002 pnpm dev:desktop`

게임 창은 테두리 없는 384x576(위·아래 두 화면) 창이다. 제목 줄을 끌어 옮기면 위치를 앱 설정 폴더의 `main-position.json`에 기억하고, 대표 캐릭터의 ≡ 버튼이나 트레이 "게임 창 열기"로 보이고 숨긴다.

배포 빌드(참가자는 환경 변수를 설정하지 않으므로 기본 서버 주소를 빌드에 넣는다): `KANT_DEFAULT_SERVER_URL=https://… pnpm --filter @kant/desktop tauri build`. 주소 우선순위는 실행 시 `KANT_SERVER_URL` → 빌드 시 값 → 로컬 개발 서버.

포트 정리: 서버 3001, 운영자 웹 5174, 데스크톱 Vite 1420(고정).

## DB 위치와 마이그레이션

- 파일: `data/game.db` (WAL 모드라 `-wal`, `-shm` 파일이 함께 생긴다). `*.db*` 패턴이 `.gitignore`에 있어 커밋되지 않는다.
- 마이그레이션: `apps/server/src/db/migrations.ts`에 버전 순서대로 추가한다. 서버 시작 시 `schema_migrations`에 없는 항목만 각각 한 트랜잭션으로 적용한다. 이미 적용한 항목은 수정하지 않는다. 현재 항목은 1번 `init_meta`(메타 테이블)와 2번 `players_input_balance`(임시 플레이어의 입력 잔액, 재전송 방지용 묶음 기록)다.
- DB를 초기화하려면 서버를 멈추고 `data/game.db*`를 지운다.

## 테스트

```bash
pnpm test    # 서버 Vitest (메모리 DB 사용): /health, 마이그레이션 재실행, 입력 동기화(중복 묶음, 60,000 상한 등)
cd apps/desktop/src-tauri && cargo test --lib   # 데스크톱 Rust 단위 테스트
```

## 구조 메모

- `packages/shared`: `HealthResponse` 등 공유 계약. 빌드 없이 TS 소스를 직접 export하며 서버·운영자 웹·데스크톱이 import한다.
- Tauri 번들 식별자: `dev.kant.desktop`. 서버 호출(연결 확인 `/health`, 입력 동기화 `/input/*`, 로그인 `/auth/*`)은 Rust 쪽에서 `ureq`로 한다. 웹뷰는 Tauri IPC(`invoke`·`listen`)만 쓴다. CSP `connect-src`에는 1단계에서 넣은 localhost:3001 항목이 남아 있다.
- 서버 CORS는 개발 기본 `*`. 배포(`NODE_ENV=production`)에서는 `CORS_ORIGIN`이 없으면 헤더를 보내지 않는다.
- 서버 배포(EC2, Caddy, systemd): [docs/deploy.md](deploy.md), 준비 파일은 `deploy/`. 운영자 웹 배포 빌드는 `pnpm --filter @kant/admin build:deploy`(자산 경로 `/admin/`).

## 1단계 검증 결과 (기록)

(아래 항목은 1단계 완료 시점에 실제로 실행해 확인한 결과다. 이후 단계의 변경은 반영하지 않는다.)

확인한 것 (macOS, 이 Mac에서 실행):

- `pnpm install`, `pnpm typecheck`, `pnpm test` 통과 (서버 Vitest 2건 통과).
- 서버 실행 후 `curl localhost:3001/health` 응답: `{"status":"ok",...,"db":{"ok":true,"schemaVersion":1}}`. `data/game.db`(+ `-wal`, `-shm`) 생성 확인. 이후 서버 종료.
- 운영자 웹: `pnpm --filter @kant/admin build` 성공. 개발 서버의 `/api/health` 프록시가 서버 응답을 그대로 전달하는 것 확인.
- 데스크톱: `cargo check`(src-tauri) 성공. `pnpm dev:desktop`으로 컴파일 후 `target/debug/kant-desktop` 프로세스가 실행되고, 서버 로그에 5초 주기의 `/health` 요청이 계속 찍혀 앱 화면이 서버를 호출함을 확인. 이후 모든 프로세스 종료.

사용자가 확인해야 하는 것:

- 데스크톱 창이 실제로 열리고 "서버: 연결됨"이 보이는지 육안 확인 (서버를 먼저 `pnpm dev:server`로 실행). 서버를 끄면 "연결 끊김"으로 바뀌는지도 확인.
- CSP·CORS로 웹뷰의 응답 수신이 막히지 않는지 (서버 쪽에서는 요청 도착만 확인했고 웹뷰 콘솔은 보지 못했다).
- Windows PC에서의 설치·실행 (Rust MSVC 툴체인, WebView2 필요). 이번에 검증하지 않았다.
- 릴리스 빌드(`tauri build`)와 번들 생성은 실행하지 않았다.

설치 중 참고: 이 환경은 npm 레지스트리 응답이 매우 느려 `pnpm install`에 여러 번 재시도가 필요했다. `pnpm install --network-concurrency=4 --fetch-timeout=60000`으로 완료했다.

## 게임 데이터 생성 (4단계)

원작 데이터와 이미지는 저장소에 없다(`data/generated/`, Git 제외). 처음 한 번, 이후 필요할 때 실행한다.

```bash
pnpm install
pnpm data:fetch              # PokéAPI CSV + 스프라이트 → data/generated/
pnpm data:fetch --no-sprites # 이미지는 건너뛰기
# 트레이너 정면 그림 10장(주인공 9 + 박사)도 data/generated/trainers/ 에 받는다
pnpm field:walk              # 필드 걷기용 지도·주인공 그림 → data/generated/walk/ (서버 /field 로 제공, 지도를 고치면 다시)
```

결과는 `data/generated/gamedata.json`과 `data/generated/sprites-bw/<id>.png`(정면 그림), `data/generated/icons/<id>.png`(파티 패널용 작은 아이콘, 1~5세대). 받은 CSV는 `data/generated/cache/<커밋 SHA>/`에 캐시된다. 끝에 종 수, 스타팅 검증, 세대별 마을 후보 수 요약이 출력된다.

## Windows 빌드 메모
- 개발·빌드 PC에 Rust MSVC 툴체인(Visual Studio Build Tools의 "C++를 사용한 데스크톱 개발")과 WebView2 런타임이 필요하다. 개발(`dev:desktop`)은 Mac 기준이며 Windows에서는 스크립트 호환을 보장하지 않는다.
- Windows 전용 코드는 `apps/desktop/src-tauri/src/win.rs`(입력 훅, 잠금·절전 감지, 대표 창 비활성)에 있고, 판정 규칙은 `wincore.rs`(Mac에서도 `cargo test --lib`로 시험)에 있다. 의존 crate는 `windows-sys`뿐이다.
- Mac에서 `cargo check --target x86_64-pc-windows-msvc`는 `ring`(C 코드) 빌드에서 실패한다. Windows 분기 검증은 Windows PC에서 한다.
- 참가자 시험 절차: [docs/windows-test.md](windows-test.md)

## CI (GitHub Actions)
워크플로: `.github/workflows/ci.yml`. 시크릿은 쓰지 않고, 원작 데이터(`pnpm data:fetch`)도 받지 않는다.
- `main` 푸시와 PR마다: `test-linux`(타입 검사·`pnpm test`), `desktop-windows`(Windows에서 `cargo test --lib`).
- 설치 파일: 저장소의 Actions 탭 → ci → Run workflow(`build_installer` 켜 둠) → 끝나면 실행 화면 아래 Artifacts의 `kant-windows-installer`(`.exe`, 14일 보관)를 받는다.
- 배포 서버 주소: 저장소 Settings → Secrets and variables → Actions → Variables 탭에 `KANT_DEFAULT_SERVER_URL`을 만든다. 없으면 앱 기본값이 쓰인다.
- 무료 한도: 비공개 저장소는 월 2,000분이며 Windows 러너는 2배로 차감된다. macOS 러너는 쓰지 않는다(Mac 빌드는 로컬).
- Windows 전체 빌드는 이 워크플로가 처음 돌릴 때 컴파일 오류가 드러날 수 있다. 로그는 실패한 job의 해당 단계에서 본다.

## 개발용 가상 플레이어(봇)
앱 하나만 켜고 플레이어끼리 길 막기 같은 다중 접속 기능을 시험할 때 쓴다. 로컬 서버에만 붙는다(localhost·127.0.0.1·[::1] 이외 주소는 `--allow-remote` 없이는 거부).
```bash
pnpm dev:server                                      # 서버를 먼저 켠다(같은 DB 를 쓰는 로컬 서버)
pnpm dev:bot                                         # 광장 시작 칸 옆(82,158)에 "봇"이 가만히 서 있음
pnpm dev:bot --x 90 --y 160                          # 지정한 월드 칸에 서 있음
pnpm dev:bot --walk                                  # 가로 6칸을 왕복
pnpm dev:bot --walk --tiles 4 --trainer lyra         # 4칸 왕복, 주인공 모습 지정
pnpm dev:bot --keys                                   # 대표 포켓몬(피카츄)이 있는 봇이 되어 0.5초마다 입력 신호를 보냄(3초 입력·2초 쉼) → 앱의 친구 창에 뜬 봇이 흔들린다
pnpm dev:bot --server http://127.0.0.1:3002          # 다른 포트의 로컬 서버(같은 DB_PATH 환경 변수 필요)
```
계정 `bot1`(트레이너 이름 `봇`)을 로컬 DB 에 없으면 직접 만든다. 비밀번호는 스크립트 안의 개발용 상수이며 운영 서버와 무관하다. Ctrl+C 로 종료한다.
