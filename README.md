# KANT_POKEMON

macOS·Windows에서 실행하는 포켓몬 데스크톱 팬게임이다. 입력 활동으로 수집·육성하고 친구와 서버 자동 대전을 진행한다.

## 시작 문서

- [최신 요구사항과 개발 순서](pokemon-game-requirements.md)
- [검색과 목차가 있는 열람용 HTML](pokemon-game-requirements.html)

게임 규칙과 기술 선택은 최신 요구사항 문서를 기준으로 구현한다. 작업 규칙과 진행 상황은 [CLAUDE.md](CLAUDE.md)에 있다.

## 실행 방법

```bash
pnpm install
pnpm dev:server    # 서버 (http://127.0.0.1:3001/health)
pnpm dev:admin     # 운영자 웹
pnpm dev:desktop   # 데스크톱 앱 (Tauri)
```

도구 버전, 환경 변수, 포트, DB 위치, 검증 결과는 [docs/setup.md](docs/setup.md)에 있다.

## 폴더 구성

| 경로 | 용도 |
|---|---|
| apps/desktop | Tauri 2 + Rust 데스크톱 앱과 React·TypeScript·Vite 화면 |
| apps/server | Node.js·TypeScript·Fastify 게임 서버와 SQLite 저장 처리 |
| apps/admin | React·TypeScript 운영자 웹 |
| packages/shared | 앱·서버가 공유하는 타입과 계약 |
| data | 로컬 개발 데이터와 생성 데이터. 계정 DB는 Git 제외 |
| docs | 구현 과정에서 필요한 설계·실행·검증 기록 |

## 개발 순서

요구사항 문서의 ‘앞으로 할 일’ 1~8단계 순서로 진행한다. 현재 어느 단계인지는 [CLAUDE.md](CLAUDE.md)의 ‘진행 상황’을 본다. 이미지·애니메이션 출처와 AWS 크레딧 만료 이후 운영 방식은 추후 결정한다.
