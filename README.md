# KANT_POKEMON

macOS·Windows에서 실행하는 포켓몬 데스크톱 팬게임이다. 입력 활동으로 수집·육성하고 친구와 서버 자동 대전을 진행한다.

## 시작 문서

- [최신 요구사항과 개발 순서](pokemon-game-requirements.md)
- [검색과 목차가 있는 열람용 HTML](pokemon-game-requirements.html)

게임 규칙과 기술 선택은 최신 요구사항 문서를 기준으로 구현한다. 로컬 개발 환경(1단계)은 구성되어 있다.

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

## 클로드에게 맡길 첫 작업

1. 요구사항 문서를 읽고 로컬 개발 환경과 pnpm 워크스페이스를 구성한다.
2. 임시 이미지로 대표 포켓몬 창, 트레이·메뉴 막대, 입력 횟수 집계를 구현한다.
3. 다른 앱에서 입력할 때 집계 정확도와 포커스 유지를 검증한다.
4. 상시 실행을 기준으로 CPU·메모리·전력 사용량을 측정한다. 입력마다 화면 갱신이나 서버 요청을 하지 않고 집계한다.
5. 요구사항의 단계별 완료 기준에 따라 계정·스타팅·상자·동기화를 연결한다.

실제로 검증한 내용과 Windows 실기기에서 확인할 내용을 기록한다. 이미지·애니메이션 출처와 AWS 크레딧 만료 이후 운영 방식은 추후 결정한다.
