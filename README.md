# KANT_POKEMON

macOS·Windows에서 실행하는 포켓몬 데스크톱 팬게임이다. 입력 활동으로 포켓몬을 수집·육성하고, 필드에서 만난 친구에게 대전을 신청해 서로 기술을 고르는 수동 대전을 한다.

## 시작 문서

- [최신 요구사항과 개발 순서](pokemon-game-requirements.md)
- [검색과 목차가 있는 열람용 HTML](pokemon-game-requirements.html)

게임 규칙과 기술 선택은 최신 요구사항 문서를 기준으로 구현한다. 작업 규칙과 진행 상황은 [CLAUDE.md](CLAUDE.md)에 있다.

## 현재 버전

- **배포 기록에서 확인된 앱: 1.9.0**. 12월 10일 서버를 별도로 갱신한 기록까지 있으며, 이때 앱은 1.9.0, DB 스키마는 40이었다.
- **`main`에 합쳐진 앱 코드: 1.10.0** ([PR #53](https://github.com/tuski0/kant-pokemon/pull/53)). 암벽오르기와 비전머신 호환표 수정이 들어 있다. 코드가 합쳐졌다고 설치 앱이나 운영 서버가 자동으로 바뀌지는 않는다. 1.10.0 기능에는 DB 스키마 41과 새 비전머신 데이터가 있는 서버가 필요하다.
- 변경 목록은 [업데이트 내역](docs/changelog.md), 배포 기록은 [CLAUDE.md](CLAUDE.md)에서 확인한다.

## 개발 시작

기존 작업 폴더에 수정 사항이나 옛 브랜치가 남아 있으면 그대로 둔다. 최신 코드로 시작할 때는 저장소에서 아래처럼 별도 작업 폴더를 만든다.

```bash
git fetch origin
git worktree add -b feat/playtest ../KANT_POKEMON-playtest origin/main
cd ../KANT_POKEMON-playtest
pnpm install
pnpm data:fetch
pnpm field:walk
pnpm dev:server    # 서버 (http://127.0.0.1:3001/health)
pnpm dev:admin     # 운영자 웹
pnpm dev:desktop   # 데스크톱 앱 (Tauri)
```

앱·서버·운영자 웹은 각각 별도 터미널에서 실행한다. 도구 버전, 환경 변수, 포트, DB 위치, 검증 방법은 [docs/setup.md](docs/setup.md)에 있다.

## 폴더 구성

| 경로 | 용도 |
|---|---|
| apps/desktop | Tauri 2 + Rust 데스크톱 앱과 React·TypeScript·Vite 화면 |
| apps/server | Node.js·TypeScript·Fastify 게임 서버와 SQLite 저장 처리 |
| apps/admin | React·TypeScript 운영자 웹 |
| packages/shared | 앱·서버가 공유하는 타입과 계약 |
| data | 로컬 개발 데이터와 생성 데이터. 계정 DB는 Git 제외 |
| docs | 구현 과정에서 필요한 설계·실행·검증 기록 |

## 참고 자료

- [필드 지도와 타일 형식](docs/field-assets.md)
- [동굴 3곳 검토와 챔피언로드 입구 시안](docs/map-review/2026-12-12-map-review.html)
- [지도 디자인 변경 원칙과 합의한 개발 순서](pokemon-game-requirements.md)
- [2026-11 태초 지역 작업 인계](docs/handoff/codex-tc-region.md)는 역사 기록이다. `feat/tc-region-maps`는 현재 시작점이 아니며 PR #11에서 `main`에 병합됐다.
- 지도 배치를 바꾸기 전에는 원작과 변경 시안을 대조한다. 앱 설치 파일 공개나 운영 서버 갱신은 개발 작업과 별개다.
