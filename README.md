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

## 맥에서 이어서 작업하기 (2026-11-20 Windows에서 넘김)

작업 브랜치는 `feat/tc-region-maps`이다(GitHub에 올림, main에 아직 안 합침).

```bash
git fetch && git switch feat/tc-region-maps && git pull
pnpm install
pnpm data:fetch                 # 생성 데이터(그림·경험치표). Git에 없다
pnpm typecheck && pnpm test     # 모두 통과해야 정상
pnpm field:maps                 # 지도 검증 + 미리보기 PNG
open data/generated/maps-preview/world-tc-24.png
```

### 이 브랜치에서 한 것
- 필드 지도 형식에 **높이층**(`height:` 블록, 계단 `^`, 바위 바닥 `:`, 벽면 자동)과 갈색 바위산·갈색 동굴 입구, 연구소 건물 `lab`을 넣었다. 형식은 [docs/field-assets.md](docs/field-assets.md)에 있다.
- **태초마을(`tc-town`)은 원작 HGSS 태초마을 배치 그대로**다. 집 2채, 연구소, 꽃밭, 연못이 원작 자리에 있고, 원작에 없는 센터·상점·체육관은 동쪽으로 넓힌 구역에 있다.
- 광장·①·②·③ 지도는 원작을 "본떠" 새로 짠 것이고, ④(`tc-4`)는 첫 시안이다. **모두 아래 결정대로 원작 그대로 다시 만든다.**

### 정해진 방향 (요구사항 문서 "필드"에도 적혀 있다)
- 지도는 **최대한 원작과 같게** 만든다. 바꾸는 곳은 연결 출입구와 원작에 없는 시설뿐이다.
- 지도를 만들기 전에 **원작 그림 + 바꿀 곳 시안**을 사용자에게 보여 주고 결정을 받는다.
- 태초 지역에서 쓸 원작:

  | 구간 | 원작 | 바꿀 곳 |
  |---|---|---|
  | 광장 | DPPt 축복시티 | 남쪽 출구 → 1번도로 게이트, 나머지 출구 4개는 다른 지역 자리(지금은 막음), 바깥을 넓혀 챔피언로드 입구 |
  | ① | HGSS 1번도로 | 위 게이트 → 광장(순간 이동), 아래는 태초마을과 끊김 없이 |
  | 마을 | HGSS 태초마을 | 끝남 |
  | ② | HGSS 상록숲 | 아래 게이트 ↔ 마을 서쪽 출구, 위 게이트 ↔ ③ 서쪽 끝 |
  | ③ | HGSS 3번도로 | 동쪽 동굴(달맞이산 자리) → ④ (동굴 안 지도는 나중) |
  | ④ | HGSS 19번도로 | 위 게이트가 ③ 동굴에서 나오는 곳, 폭포는 넣지 않음 |
  | ⑤ | HGSS 홍련섬 | 북쪽 바다로 ④와 연결(파도타기) |

- 지역 사이는 원작 게이트 건물·동굴을 **순간 이동 출입구**(`exit:`)로 잇는다. 원작 지도끼리 크기·방향이 달라 끊김 없이 붙이면 겹치기 때문이다.

### 원작 그림 받기 (Git에 넣지 않는다)
시안을 만들거나 지도를 맞출 때만 저장소 바깥 임시 폴더에 받는다.

```bash
mkdir -p /tmp/kant-orig && cd /tmp/kant-orig
for u in 1/1b/Kanto_Route_1_HGSS.png 7/7b/Pallet_Town_HGSS.png b/bc/Viridian_Forest_HGSS.png \
  8/83/Kanto_Route_3_HGSS.png 1/1c/Kanto_Route_19_HGSS.png 1/15/Cinnabar_Island_HGSS.png 4/44/Jubilife_City_Pt.png; do
  curl -sSfLO "https://archives.bulbagarden.net/media/upload/$u"; done
cd - && node docs/mockups/tc-region-mockup.cjs /tmp/kant-orig /tmp/kant-orig   # 시안 HTML
```

### 다음 할 일 (순서대로)
1. **타일 연결**: `data/assets/tiles/hgss/UrbanRMXP.png`에 분수, 가로등, 아스팔트, 벤치, 나무 계단, 폭포 그림이 이미 있다. 바다·해안선 타일(직사각형이 아닌 물)과 함께 팔레트에 연결한다.
2. **원작 그대로 다시 만들기**: ① → ② → ③ → ④ → ⑤ → 광장. 지도마다 원작 그림을 열어 칸 위치를 맞추고, 출입구는 위 표대로 바꾼다.
3. 그다음은 [CLAUDE.md](CLAUDE.md) "다음에 할 일"(CH-2 채팅 화면, F-3 걷기 등)을 따른다.

## 개발 순서

요구사항 문서의 ‘앞으로 할 일’ 1~8단계 순서로 진행한다. 현재 어느 단계인지는 [CLAUDE.md](CLAUDE.md)의 ‘진행 상황’을 본다. 이미지·애니메이션 출처와 AWS 크레딧 만료 이후 운영 방식은 추후 결정한다.
