# 필드 그림 자료 내려받기

게임 창 위 화면(필드)에 쓰는 4세대풍 팬 자료다. 원작 그림에서 나온 자료지만 받기가 번거로워 **비공개 저장소에 커밋해 둔다**(2026-11-19 결정). 저장소를 공개로 바꾸면 안 된다. 아래 안내는 자료를 새로 받거나 바꿀 때 쓴다. 결정 배경은 요구사항 "게임 창 디자인" 절.

## 받을 자료

Eevee Expo는 내려받기에 로그인이 필요할 수 있다. 각 페이지의 **Download** 버튼으로 받는다. 압축 파일은 풀어서 아래 폴더에 **폴더째** 넣는다(안의 구조는 바꾸지 않는다).

| # | 자료 | 페이지 | 넣을 폴더 | 쓰는 곳 |
|---|---|---|---|---|
| 1 | HGSS for RMXP | https://eeveeexpo.com/resources/462/ | `data/assets/tiles/hgss/` | 실외·실내 타일 (기본) |
| 2 | Public Gen 4 Tileset (moca) | https://eeveeexpo.com/threads/1551/ | `data/assets/tiles/public-gen4/` | 실외 타일 (빈 곳 채움) |
| 3 | ULTIMATE Gen 4 Overworlds Pack (PurpleZaffre) | https://eeveeexpo.com/resources/609/ | `data/assets/overworld/ultimate-gen4/` | 레드, 히비키·코토네, 4세대 주인공, NPC |
| 4 | Gen 5 characters in Gen 4 OW style | https://eeveeexpo.com/resources/370/ | `data/assets/overworld/gen5-in-gen4/` | 블랙·화이트, 블랙2·화이트2 주인공, NPC |

다 넣으면 이런 모양이 된다.

```
data/assets/
  tiles/
    hgss/            ← 1번 압축 푼 내용
    public-gen4/     ← 2번
  overworld/
    ultimate-gen4/   ← 3번
    gen5-in-gen4/    ← 4번
```

## 받을 때 확인할 것
- 각 페이지의 **이용 조건과 크레딧**(압축 안 `CREDITS.txt`·`readme` 포함)을 그대로 둔다. 게임 안 크레딧 화면에 작가와 Nintendo·Game Freak를 표기한다.
- 페이지에 삭제 공지가 있거나 받을 수 없으면 그 자료는 건너뛰고 알려 준다.
- 압축 파일 자체(`.zip`, `.rar`)는 넣지 않아도 된다. 푼 내용만 있으면 된다.

## 받은 상태 (2026-11-19)
| # | 실제 출처 | 내용 |
|---|---|---|
| 1 | Google Drive(HGSS for RMXP) | `hgss/` 타일 3장(Buildings 2592×1280, Nature 1472×1008, Urban 896×1280) + `hgss/characters/` 문·효과 39장. PSD 원본은 받지 않음 |
| 2 | MEGA `Gen 4 Pack.zip` | `public-gen4/Gen 4 Pack/` 실외 타일 1장, 오토타일 6장, CREDITS.txt |
| 3 | MediaFire | `ultimate-gen4/` 495장. 레드(`NPC_180_Champion_Red`), 히비키·코토네(`NPC_203_Ethan`, `NPC_206_Lyra`), 4세대 주인공(`NPC_198_Lucas`, `NPC_201_Dawn`), NPC. 조건: PurpleZaffre 표기, **자료 자체 재배포 금지** |
| 4 | MediaFire `OW PACK v2` | `gen5-in-gen4/OW PACK/` 226장. `BW Protagonists`, `B2W2 Protagonists`, NPC. 크레딧 파일 없음(페이지 작성자 표기) |

- 걷기 그림은 256×256 한 장에 4방향×4프레임(한 칸 64×64, 원래 크기의 2배)이다. 타일도 2배(32px)다. 게임에서는 절반으로 줄여 1배로 쓴다.

## 아직 비어 있는 것
- 1세대 리프, 3세대(루비·사파이어) 주인공 남/여, 크리스: 4세대풍 걷기 그림을 아직 못 찾았다.
- 건물 실내 타일: 받은 타일셋은 실외 위주라 실내용을 따로 찾아야 한다.

## 크레딧 (게임 안 표기용, 받은 뒤 자료의 CREDITS 파일로 보완)
- Tiles: HGSS for RMXP 작성자, moca 외 Public Gen 4 Tileset 참여 작가
- Overworlds: PurpleZaffre, Gen 5 in Gen 4 OW 팩 작성자
- Pokémon © Nintendo, Creatures Inc., GAME FREAK inc.

## 필드 타일 팔레트와 샘플 장면 (`packages/field`)
- `packages/field/src/palette.ts`: 의미 이름(풀·길·풀숲·나무·집·포켓몬센터·상점·체육관·연못 등) -> 타일셋 칸 좌표, 충돌 종류(walk/block/grass/water), 건물의 막힘 범위와 문 칸. 좌표는 32px 칸 기준(번호 = 줄×8+열).
- `packages/field/src/autotile.ts`: RMXP 오토타일(길·풀숲) 모서리 조각 선택 함수(테스트 있음).
- 확인: `corepack pnpm field:preview` -> `data/generated/tiles-preview/sample-town-16.png`(칸 16px, 원본의 정확히 절반)와 `sample-town-24.png`(칸 24px, 16px 그림을 1.5배)가 생긴다. 타일 번호 목록 이미지는 `corepack pnpm field:preview -- --sheets`로 같은 폴더에 `main-NN.png`.
- 개발용 도구: `packages/field/scripts/{sheet,crop,bbox,comps,occ}.ts`(타일 탐색용).
- 막힌 것: 연구소 건물은 그림이 타일셋 폭(8칸)을 넘어 두 곳에 나뉘어 있어 쓰지 않았다. 눈·동굴 바닥·절벽·실내는 팔레트에 일부만 있거나 없다.

## 글자 격자 지도 (`packages/field/maps/*.map`)
- 사람이 텍스트로 쓰는 지도. 형식 전체 설명은 `packages/field/src/gridmap.ts` 머리 주석. 한 글자 = 한 칸(16px 원본 기준).
- 지금 있는 지도: `plaza`(광장 40x30), `tc-1`(태초 ① 입구 풀숲 20x40), `tc-town`(태초마을 30x28). id 는 world.ts 의 지역(`tc`)·구간 번호와 `region:`·`section:` 으로 잇는다.
- 건물 위치는 막히는 영역(footprint) 왼쪽 위 칸이고 지붕 그림은 그 위로 그려진다. 문 칸은 팔레트에서 계산하며 `door:` 줄에 실내 지도 id(아직 없음)와 이름을 적는다.
- 검증: `validateMap`(줄 길이, 모르는 글자, 건물 겹침·지도 밖, 문 목록, 문 앞 칸, 연결·출구 위치, **걸을 수 있는 가장자리 칸은 연결·출구여야 함**, 턱의 들어가는 칸·내려설 칸, 시작 칸·연결 입구에서 모든 출구·문·연결 칸까지 BFS(턱은 한 방향만 통과)), `validateWorld`(출구 짝, 연결 짝·경계 칸·월드 배치 겹침).
- 확인: `corepack pnpm field:maps` -> `data/generated/maps-preview/` 에 지도별 PNG와, 연결로 이어진 덩어리를 한 장으로 붙인 `world-tc-24.png`(`--debug` 는 연결 칸 청록·출구·문 표시).

### 끊김 없는 연결 `connect` (원작처럼 이어 걷기)
```
connect: down 7-12 -> tc-1 +0     내 지도의 아래 면, x 7~12 칸이 tc-1 의 위 면에 그대로 붙는다
connect: up 7-12 -> plaza +0      (tc-1 쪽 짝)
```
- 방향은 `up/down/left/right`(내 지도의 어느 면인지). 칸 범위는 면을 따라 가는 좌표(위·아래 면은 x, 왼쪽·오른쪽 면은 y). 마지막 수는 오프셋: **상대 지도의 같은 축 좌표 = 내 좌표 + 오프셋**. 예) tc-1 `down 8-13 -> tc-town +4` 와 tc-town `up 12-17 -> tc-1 -4`.
- **양쪽에 짝을 적는다**: 반대 방향, 오프셋 부호 반대, 칸 범위는 `내 범위 + 오프셋`. 어긋나면 `validateWorld` 가 오류.
- 연결 범위의 가장자리 칸은 양쪽 모두 걸을 수 있어야 하고, 양쪽 모양을 맞춘다(길은 길로, 풀은 풀로 — 예: 광장 아래 `..==..` 와 태초 ① 위 `..==..`).
- **연결 밖 가장자리 칸은 막아야 한다**(나무·절벽·물·울타리·바위). 걸을 수 있는 가장자리 칸이 연결도 출구도 아니면 오류.
- 한쪽에서 연결이 지도 위·아래·옆으로 어떻게 놓이는지는 `layoutWorld(maps)`(월드 좌표 배치, 겹침·모순 검사), 걷기용으로 `localToWorld`, `worldToLocal`, `stepAcross(maps, 지도, 칸, 방향)`(연결 따라 이웃 칸), `stepOnGrid(충돌 지도, x, y, 방향)`(막힘·턱 판정), `mergeScenes`(여러 장면을 한 장으로)를 쓴다.
- `exit:`(순간 이동)은 건물 문·동굴처럼 이동이 필요한 곳에만 남긴다. 아직 없는 지역으로 가는 면은 `exit: pending` 대신 **그 면을 울타리(`f`)+표지판으로 막아 둔다**. 새 지역(예: 태초 ②)을 만들 때는 그 울타리 칸을 길로 바꾸고 양쪽에 `connect` 줄을 적는다. 태초마을 서쪽(`left`, y 12~13, 울타리 `f` 칸 x=0)이 태초 ② 자리다(숲 입구 모양, 양옆 나무).
- 나무 그림은 막히는 칸에서 위로 2칸·왼쪽으로 1칸 튀어나와 윗칸의 울타리·길을 가린다. 열린 길 아래에는 나무를 바로 두지 말고 2줄 띄운다.

### 새 글자(기본 글자에 추가, `legend:` 로 바꿀 수 없음)
| 글자 | 뜻 | 규칙 |
|---|---|---|
| `C` | 절벽(막힘, 갈색 테두리 언덕) | 직사각형 덩어리 2x2 이상, 서로 붙지 않게(붙으면 직사각형 아님 오류) |
| `v` | 턱, 아래로만 | 가로 한 줄 2칸 이상. 위 칸에서 아래로 들어가면 턱 칸을 건너 아래 칸에 내려선다(턱 칸에는 서지 못함). 위 칸·내려설 칸은 걸을 수 있어야 한다 |
| `<` | 턱, 왼쪽으로만 | 세로 한 줄 **3칸 이상** |
| `>` | 턱, 오른쪽으로만 | 세로 한 줄 3칸 이상(그림은 `<` 를 좌우 반전) |
- 충돌 지도 문자도 늘었다: `v`, `<`, `>` = 턱(그 방향으로만 통과, 도착 칸 = 턱 칸 + 방향), 기존 `. # g ~ D`. 걷기는 `stepOnGrid` 로 판정.
- 바위 무리는 `o` 를 여러 칸 모아서, 물가는 `~`(연못)와 모래 `s` 를 이어 쓴다.
- 턱 그림: `Custom Outside tileset.png`(public-gen4)의 가로 턱 줄 31 열 3~5(왼쪽 끝·가운데·오른쪽 끝), 세로 턱 열 4 줄 20~22(위·가운데·아래). 절벽: 같은 시트 줄 15~17 열 0~2(갈색 언덕 3x3, 연못처럼 늘려 씀).
