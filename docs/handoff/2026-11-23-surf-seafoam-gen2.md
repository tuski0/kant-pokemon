# 인계: 파도타기·쌍둥이섬 동굴·2세대 준비 (2026-11-23)

새 세션이 이어서 하기 위한 문서다. 규칙·취향은 루트 [CLAUDE.md](../../CLAUDE.md)와 [요구사항](../../pokemon-game-requirements.md)이 기준이고, 여기에는 **이번에 한 일의 위치·함정·다음 작업 순서**만 적는다. 서브에이전트는 쓰지 않고 리드가 직접 구현하는 방식으로 진행했다(`memory/no-parallel-subagents`).

## 0. 이어서 시작하기
브랜치 `feat/tc-region-maps`(main 미병합, 미배포). 푸시됨.
```bash
git pull
pnpm install
pnpm data:fetch      # 2세대 데이터(movedata 251종·뒷모습 그림)가 새로 생긴다. 이 PC 에서는 이미 돌렸다
pnpm field:walk      # world.json·바닥 그림·surf 시트 재생성(지도를 바꿀 때마다)
pnpm typecheck && pnpm test
cd apps/desktop/src-tauri && cargo test --lib
```
- 마지막 확인: typecheck 통과, 테스트 gamedata 19·shared 40·battle 19·field 168·desktop 295·server 360, cargo 100 통과.
- 서버 DB 스키마는 **26**(25 = 웅을 이긴 계정에 `hm-surf` 지급, 26 = `legendary_caught`). 서버를 다시 켜면 적용된다.
- 파도타기 시험: `pnpm dev:grant <로그인ID> hm-surf`, 뱃지가 있는 계정(웅 승리), 파티에 파도타기를 가르친다(가방 → 기술머신 주머니 → 비전머신).

## 1. 한 일과 위치

### 파도타기 (커밋 00efb8f, d74a1f0)
| 무엇 | 어디 |
|---|---|
| 비전머신 `hm-surf`(기술 57)와 호환표 | `packages/shared/src/index.ts`(`HM_ITEMS`), `packages/gamedata/src/moves.ts`(`HM_MOVE_IDS`), 웅 보상 `apps/server/src/trainers.ts`, 마이그레이션 25 |
| 올라타기·내리기·바다 야생 판정(서버) | `apps/server/src/surf.ts`(`SurfState`, `SurfWorld`), `app.ts` 의 `POST /field-move`(`move:"surf"`+바라보는 물 칸 x,y)·`POST /wild/start`(`sea:true`) |
| 바다 출현표 | `apps/server/src/wild.ts` `SEA_ENCOUNTERS`(④ Lv.28~38, ⑤ Lv.35~45, 6 = 동굴 물웅덩이), 풀숲은 `ENCOUNTERS`(⑤ 섬 풀숲 = 5, 동굴 바닥 = 6) |
| 물 칸 걷기 규칙 | `packages/field/src/gridmap.ts`(`stepOnGrid(..., surf)`, 지도 `surf: yes` 지시어, 검증이 물을 걷는 칸으로 봄), `walk.ts`(`WalkWorld.surf`, 걸음 방식 `surf`) |
| 앱 | `apps/desktop/src/FieldView.tsx`(`surfFront`·`surfing` ref), `surfWater.ts`, Rust `town.rs`(`field_move`에 x,y, `wild_start`에 `sea`) |
| 전용 그림 | `packages/field/src/surf-sheet.ts`(앉은 주인공 `_surf` + 라프라스를 6px 내려 깔아 합성), `walk-export.ts` 가 `hero-<id>-surf.png` 생성 |
| 다른 플레이어에게 보임 | 위치 알림 방식에 `surf` 추가(`PresenceMode`, 서버 `presence.ts`) |

핵심 설계: 서버가 `surf` 상태를 메모리에 두고(재접속하면 잊음), 올라탈 때 뱃지·파티 기술·물 칸·거리(맨해튼 2)를 확인하며, **칸 보고가 물이 아니면 내린 것으로 본다.** 바다 야생은 "파도타기 중 + 현재 위치가 물 칸"일 때만 시작된다(아니면 400 `not_surfing`). 바다 위에서 앱을 끄면 다음에 그 칸에서 이어 시작하고 서버에 다시 올라탐을 알린다.

### 태초 ⑤ 먼 바다 섬과 쌍둥이섬 동굴
- `packages/field/maps/tc-5.map`(64×64, `section: 5`, `surf: yes`), ④(`tc-4.map`)와 `connect: down 24-39`로 바다가 끊김 없이 이어진다. 돔 두 개는 팔레트에 둥근 돔 그림이 없어 계단식 갈색 언덕으로 대신했고, 남쪽 벽에 `cavePassage` 동굴 입구가 있다.
- 동굴: `tc-5-cave-1w`·`1e`(1층 방, 22×15) → `tc-5-cave-b1`(52×26 기반) → `b2`(52×28) → `b3`(54×28) → `b4`(54×28). 모두 `section: 6`. 사다리 `L` 은 코드로 그린 임시 그림(`GroundDef.overlay: "ladder"`, `render.ts` `drawOverlay`), `l` 은 막힌 사다리(B2F 에 1개).
- 타일: 회색 바위산 그림을 푸르게 어둡게 쓴 `seaCave*`(`palette.ts`), 야생 바닥 `seaCaveDust`(collision grass), 얼음 자리 `seaCaveIce`(보기만, 미끄러지지 않음).
- **원작 정밀도**: 1층·B1F 는 원작 이미지를 보며 본떴고, **B2F~B4F 는 원작 이미지의 밝기 분석(바깥 둘레만 쓸 만함) + 눈으로 읽은 사다리·얼음·다리 위치의 근사**다. 능선·얼음 결정·트레이너·아이템볼·바위 밀기·물살이 없다. 더 다듬으려면 층 하나씩 시안을 보여 주고 고친다.
- **지도를 만들던 생성 스크립트는 저장소에 없다**(세션 임시 폴더에서 썼다). 지도 파일(`*.map`)이 결과물이므로 앞으로는 지도 텍스트를 직접 고친다(형식은 `packages/field/src/gridmap.ts` 머리 주석, [docs/field-assets.md](../field-assets.md)). 사다리 워프는 **양쪽 짝이 맞아야** 하고 `packages/field/test/surf.test.ts` 가 왕복 27쌍을 검사한다.
- 동굴 야생: 땅(야생 바닥 칸)은 `ENCOUNTERS[6]`(골뱃·쥬레곤·야도란·루주라 등 Lv.35~45), 동굴 안 물웅덩이는 파도타기 중 `SEA_ENCOUNTERS[6]`.
- **아르티노**: 지도 `legendary: 29,23 articuno 144 50` → `world.json` 의 `legendaries`. 앱이 서버 포켓몬 그림(`/sprites/144.png`)으로 그리고 그 칸을 막으며, 바라보고 A → `POST /legendary/start`(서버 `apps/server/src/legendary.ts`, 위치·이미 잡았는지·전투 중인지 확인). Lv.50 고정·포획 가능(원작 포획률 3), 도망치거나 져도 재도전, **잡으면 `legendary_caught` 에 기록되어 그 계정에는 다시 안 나온다**(`wild.ts` 포획 성공 처리와 같은 트랜잭션). 필드용 걷기 그림은 자료에 없다.

### 월드 크기 함정 (5695e00)
- 쌍둥이섬을 더하다 `world-base.png` 가 **가로 16512px, 68MB** 가 됐다(웹뷰 이미지 한도 16384px 초과 위험). `layoutAll` 이 한 줄이 320칸을 넘으면 다음 줄로 내려 놓게 고쳤다(현재 338×319칸, 8112×7656px, 49MB). **지역을 더하면 다시 커진다 → 바닥 그림을 조각으로 나누는 작업이 필요**(2세대 작업 ④).
- `PRESENCE_MAX_COORD` 를 511 → 1023 으로 올렸다(`packages/shared`). 월드가 더 커지면 다시 점검한다(`packages/field/test/warp.test.ts` 가 상한을 검사).

### 2세대 데이터 준비 (94e4ece)
- `packages/gamedata/src/build.ts`: `DATA_GENERATION = 2`(전투·육성 데이터를 만드는 세대), `MAX_GENERATION = 1`(**플레이어에게 열린 세대: 스타팅·마을·상자·야생**). 연두 지역과 함께 `MAX_GENERATION` 을 2 로 올린다.
- `packages/gamedata/src/moves.ts`: 종마다 **자기 세대**가 처음 나온 작품의 레벨업 목록(1세대 종 = 레드·블루·옐로, 2세대 종 = 골드·실버·크리스탈, `FIRST_VERSION_GROUPS`·`generationOfSpecies`). 기술 220개·학습 목록 251종.

## 2. 결정 사항 (요구사항 문서에도 있음)
- 쌍둥이섬: 원작 B4F 까지, 1:1 크기, 단계별(A→D) 확인. 동굴 안 야생은 땅 = 동굴 표, 물 = 바다 표. 아르티노는 재도전 가능·잡으면 끝.
- 파도타기 뱃지는 **임시로 1개**(체육관이 태초 하나뿐인 동안). 체육관이 늘면 요구사항대로 3개로 올린다.
- 2세대: 광장에서 걸어 들어가는 새 게이트(관장 승리 순간이동 아님). 열 때 신규 가입자 스타팅 = 두 세대 6마리 중 서로 다른 3마리 무작위(리롤 없음). **기존 가입자 = 2세대 스타팅 3마리 중 1마리를 계정당 한 번 고르는 선물**(서버 기록, 재전송해도 한 번). 스타팅은 야생에 안 나온다(상자 후보에는 들어감). 타운맵: 필드 축소 지도는 광장이 이어 주므로 한 장으로 나오고, "지역" 보기에는 이미 5개 지역 칸이 있다.

## 3. 다음 작업 (제안 순서)
1. **직접 확인** — 파도타기 → ⑤ 섬 → 동굴(1층·B1F~B4F) → 아르티노를 한 번 쭉 해 보고 피드백(모양·그림 위치 `SURF_MOUNT_DY`·사다리 모양). 확인이 안 된 이전 기능(체육관·비전머신·공중날기·풀베기 나무·말 안 듣기·대전·교환)도 같이.
2. **배포 묶음** — main 병합 → `/deploy server`(마이그레이션 25·26, 서버 `data:fetch`·`field:walk`) → 설치 파일 빌드·업데이트 올리기. 앱 코드가 바뀌었으니 설치 파일이 필요하다. 사용자가 시킬 때만.
3. **연두 지역(2세대)** — 시안 단계부터(CLAUDE.md "지도 작업 전에 원작 그림 + 시안"):
   - 원작 HGSS 연두 지역(연두마을·29~31번도로 등)의 구간 구성은 요구사항 "지역 구성(A안)"의 "연두(2세대): 들판 풀숲 → 마을 → 강과 연못 → 고대 유적 → 폭포 계곡 → 높은 산 정상"을 참고하고, 광장에 새 게이트를 어디에 둘지 먼저 시안으로 보인다.
   - 지도는 구간마다 시안 → 승인 → 구현(태초 때와 같은 방식). 건물 배치는 원작과 같게, 원작에 없는 센터·상점·체육관만 더한다.
   - 야생 표(구간별 레벨: 요구사항의 레벨 구간 참고)·관장 팀(비행 타입 제안, 뱃지 수별 팀 표)·보상 비전머신·길막기.
   - 바닥 그림 조각 나누기, `FLY_TOWNS` 에 연두마을, 타운맵 "지역" 칸 열기.
   - 마지막에 `MAX_GENERATION` 1→2 와 스타팅(신규 6마리 중 3마리)·기존 가입자 선물(위 결정)·서버 상자/야생 후보 갱신. `packages/gamedata` 의 `STARTERS`·`TOWN_IDENTIFIERS`·`load.ts` 검증이 세대 수로 길이를 검사하므로 함께 고친다.
4. 그 밖: 괴력·폭포오르기 길막기, 대전 경험치·보상, 알 부화·합성·기술머신·이로치, 챔피언로드·사천왕, 3~5세대 지역.

## 4. 주의 (실수하기 쉬운 것)
- 개발 서버는 `pnpm dev:server`·`pnpm dev:desktop` 을 **사용자가 직접** 켠다(리드는 켜지 않는다). 시험이 필요하면 다른 포트(3002)와 임시 `HOME` 으로 분리한다.
- 지도(`*.map`)를 바꾸면 `pnpm field:maps`(검증·미리보기 PNG, `data/generated/maps-preview/`)와 `pnpm field:walk`(게임이 읽는 world.json 등)를 돌린다. 서버 갱신(`deploy/update.sh`)이 `field:walk` 도 돌린다.
- `pnpm field:walk` 가 `data/generated/walk/` 에 만드는 파일은 Git 제외 폴더다. 새 PC 에서는 `data:fetch` → `field:walk` 순서로 만든다.
- 저장소는 **반드시 비공개(PRIVATE)** 다(원작 자료 포함).
- 다른 세션이 같은 체크아웃에서 작업할 수 있다. 공유 파일(`wild.ts`·`trainers.ts`·`pokemon-game-requirements.md`)은 커밋 전에 `git status` 로 남의 변경이 섞이지 않았는지 본다.
