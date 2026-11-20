# 작업 지시서 (Codex용): 태초 지도 준비 — 타일 팔레트 연결 + ① 시안

이 문서는 다른 AI 작업자(Codex)에게 그대로 주는 지시서다. 같은 시간에 Claude 쪽이 `apps/desktop`에서 F-3 걷기 엔진을 만들고 있으므로 **아래 "건드려도 되는 파일"만 고친다.**

## 작업 공간 (반드시 지킨다)
- Claude 쪽과 같은 폴더를 쓰지 않는다. 별도 worktree와 브랜치에서 한다.
  ```bash
  cd /Users/sbc/Desktop/DEV/KANT_POKEMON
  git fetch && git worktree add ../KANT_POKEMON-palette -b feat/tc-palette origin/feat/tc-region-maps
  cd ../KANT_POKEMON-palette
  pnpm install && pnpm data:fetch
  ```
- 커밋은 `feat/tc-palette` 브랜치에만 한다. 푸시는 사용자가 확인한 뒤 요청할 때만 한다. main과 `feat/tc-region-maps`에는 커밋·푸시하지 않는다.
- **한도 절약 규칙**: 검사가 통과하면 그림은 한 번만 열어 확인하고 끝낸다. 같은 그림을 여러 번 열어 가며 다듬지 않는다.

## 먼저 읽을 것
1. `CLAUDE.md`: 프로젝트 규칙과 "사용자 취향"(원작 그대로, 지도 작업 전에 원작 그림과 시안 확인)
2. `README.md`의 "맥에서 이어서 작업하기": 정해진 방향, 구간별 원작 표, 원작 그림 받는 법
3. `docs/field-assets.md`: 지도 형식, 타일 자료 출처
4. `packages/field/src/palette.ts`(팔레트, `TILE_FIXES`), `packages/field/src/gridmap.ts`(지도 글자, `DEFAULT_LEGEND`), `packages/field/scripts/`(미리보기 그리기)

## 할 일

### 1차: 타일 연결 (README "다음 할 일" 1번)
- `data/assets/tiles/hgss/UrbanRMXP.png`에서 아래 그림의 칸 위치를 찾아 `palette.ts`에 항목으로 넣는다.
  - 분수
  - 가로등
  - 아스팔트 바닥
  - 벤치
  - 나무 계단
  - 폭포
- 바다·해안선 타일도 넣는다. 직사각형이 아닌 물가가 자연스럽게 이어지도록 한다. 기존 오토타일 방식(`autotile.ts`)이 맞으면 그것을 쓴다.
- 새 항목마다 충돌 종류(`walk`/`block`/`water` 등)를 정한다. 지도에 쓸 글자가 필요하면 `DEFAULT_LEGEND`에 넣고, `docs/field-assets.md`의 글자 표에도 적는다.
- 투명 보정이 필요한 그림은 `TILE_FIXES`에 넣는다.
- 시험용 작은 지도(`packages/field/maps/_palette-test.map`)에 새 타일을 모두 깔아 `pnpm field:maps` 미리보기로 확인한다. 이 지도는 다른 지도와 연결하지 않는다. 검증이 이 지도를 따로 다뤄야 하면 그렇게 한다.

### 2차: ① 시안 만들기 (지도는 아직 고치지 않는다)
- README의 방법으로 원작 그림 `Kanto_Route_1_HGSS.png`를 **저장소 바깥 임시 폴더**에 받는다.
- `docs/mockups/tc-region-mockup.cjs`를 참고해 ①(HGSS 1번도로) 한 장짜리 시안 HTML을 만든다. 저장 위치는 임시 폴더이고, 저장소에 넣지 않는다.
- 시안 내용: 원작 그림과, 그것을 우리 타일로 옮겼을 때 바꿀 곳(위 게이트 → 광장 순간 이동 출입구, 아래 → 태초마을과 끊김 없이)을 나란히 보여 준다.
- 여기서 멈추고 사용자에게 시안 경로를 알린다. **`tc-1.map`은 사용자가 시안을 보고 결정한 뒤에** 고친다(다음 요청).

## 건드려도 되는 파일
- `packages/field/src/palette.ts`, `packages/field/src/autotile.ts`(바다 오토타일이 필요할 때만), `packages/field/src/gridmap.ts`의 `DEFAULT_LEGEND`
- `packages/field/scripts/`(미리보기에 새 타일을 그리는 데 필요할 때만)
- `packages/field/maps/_palette-test.map`(새로 만들기), `packages/field/test/`(새 테스트)
- `docs/field-assets.md`(글자 표)
- **그 밖의 파일(특히 `apps/`, `packages/shared/`, 기존 `.map` 지도)은 고치지 않는다.** 형식을 바꿔야 하면 고치지 말고 보고한다.

## 검증 (직접 실행)
- `pnpm typecheck`, `pnpm test` 통과
- `pnpm field:maps` 통과. `data/generated/maps-preview/`의 시험 지도 그림을 한 번 열어 새 타일이 바르게 보이는지 확인한다.
- `git status`로 원작 그림·생성물이 Git 추적 대상에 없음을 확인한다.

## 하지 말 것
- main·`feat/tc-region-maps`에 커밋·푸시, 강제 푸시, 전역 설치
- 원작 지도 그림을 저장소에 넣기, `data/generated/` 생성물을 Git에 넣기
- 기존 지도(`plaza`, `tc-1`~`tc-4`, `tc-town`) 수정
- 위 목록 밖 파일 수정

## 보고 형식
- 한 일(파일별 한 줄)
- 넣은 타일 목록(이름, 글자, 충돌 종류, UrbanRMXP 칸 위치)
- 실행한 검증과 결과
- 시안 HTML 경로
- 확인하지 못한 것, 부족한 타일, 검토가 필요한 결정
