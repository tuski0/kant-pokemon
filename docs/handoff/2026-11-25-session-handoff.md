# 인계: 2026-11-25 세션 정리 (새 세션은 이 문서부터 읽는다)

규칙·취향은 루트 [CLAUDE.md](../../CLAUDE.md)와 [요구사항](../../pokemon-game-requirements.md)이 기준이다. 이 문서는 **지금 상태, 이번 세션에서 한 일, 함정, 다음에 할 일 순서**만 적는다. 이전 인계: [2026-11-24-evening-tui.md](2026-11-24-evening-tui.md)(7절에 연두 ② 구현 메모가 있다).

## 0. 작업 폴더와 브랜치 (헷갈리기 쉬움)
| 폴더 | 브랜치 | 쓰는 곳 |
|---|---|---|
| `/Users/sbc/Desktop/DEV/KANT_POKEMON` | `feat/tc-region-maps` | **배포용 줄기**. main 에는 PR 로 병합해 배포한다(PR #20·#21·#22 이 이 브랜치). 지금 main `11f0503`. |
| `/Users/sbc/Desktop/DEV/KANT_POKEMON/.claude/worktrees/johto-town-c79887` | `claude/johto-town-c79887` | **연두(2세대) 작업**. main 에 안 합친다(2세대는 ②~⑤ 다 만든 뒤 연다). `feat/tc-region-maps` 를 가끔 `git merge feat/tc-region-maps` 로 받아 온다(2026-11-25 마지막으로 합침). |
- 로컬 `main` 은 옛 맥 작업이 남아 갈라져 있으니 건드리지 않는다(`origin/main` 사용).
- 연두 worktree 가 한 번 "detached HEAD" 로 보인 적이 있다. `git branch --show-current` 가 비어 있으면 `git switch claude/johto-town-c79887`(커밋은 그대로 있다).
- 오래된 worktree 4개(`chat-notify`·`pokedex`·`pal-shake`·`dex-backfill`)는 main 에 들어갔다. 사용자 확인 후 정리 가능.

## 1. 배포 상태
- **서버·앱 모두 main `2721c85`(PR #23) = 앱 v0.9.0**(2026-11-25, DB 스키마 31, release 실행 45549668554). 이전: v0.8.2 = main `11f0503`(release 45522657440), v0.8.1 = `82acc97`, v0.8.0 = `5ec79d9`.
- **v0.9.0 에 들어간 것**: 친구 상자 대신 열어 주기, 야생·트레이너·관장 경험치 원작 1배, 기술머신 CD·비전머신 그림과 한국어 기술 설명, `ItemImage` 가 다음 물건 그림까지 지우던 버그 수정.
- **2026-11-25 결정: 2세대(연두) 오픈은 앱 1.0.0 으로 올리며 한꺼번에 배포한다.**
- **미배포(브랜치 `feat/trade-box`, 커밋 `15f2cd7`, 2026-11-25 사용자 결정으로 1.0.0 과 함께 배포)**: **교환을 박스 포켓몬끼리로 변경 + 교환 취소 버튼**(서버 `trade.ts`·앱 `TradeOverlay.tsx`·`tradeLogic.ts`). 서버·앱이 모두 바뀐다(옛 앱은 파티 목록을 보여 주므로 새 서버와 안 맞는다). **1.0.0 배포 전에 연두 브랜치에 합쳐야 한다**: `git merge origin/feat/trade-box`(충돌은 문서 정도).
- **미배포(브랜치 `claude/changelog-c5577c`, 커밋 `9636190`, 1.0.0 과 함께)**: 버전별 업데이트 내역 문서 `docs/changelog.md` 와 앱 설정 → "업데이트 내역" 화면(`ChangelogScreen.tsx`·`changelog.ts`). 새 배포 때마다 두 파일(문서·앱 데이터)에 그 버전 줄을 같이 더한다. 1.0.0 배포 전에 연두 브랜치에 합친다(`git merge claude/changelog-c5577c`).
- **미배포(연두 브랜치 `claude/johto-town-c79887` 에만)**: 연두 ①~③ 지역 전부(31번도로·도라지시티·도라지 도장·32번도로·알프의 유적 바깥), 알프 연구소 실내, 바닥 그림 조각 나누기(옛 앱 호환 때문에 1.0.0 과 함께), 괴력 그림. 연두 브랜치는 `git merge origin/main` 으로 main 을 받아 온다.
- 배포 절차 기억: `git archive` → scp → 서버에서 `backup.sh` → `tar -xzf`·`update.sh`(몇 분). 앱은 GitHub Actions `release`(`gh workflow run release --ref main`) → 성공하면 `gh run download` → scp → 서버 `node deploy/publish-update.mjs <버전> "<설명>" <win폴더> <mac폴더>`. 접속 `ssh -i ~/Downloads/kant_pokemon.pem ubuntu@kant-pokemon.duckdns.org`. 서버 비밀 파일(`/etc/kant/server.env`)은 읽지 않는다.

## 2. 이번 세션(2026-11-24 저녁 ~ 11-25)에서 한 일
**배포됨(v0.8.1·v0.8.2)**
- 관장 난이도 완화(관장은 도전자 최고 레벨까지, 15레벨 이상 차이면 한 마리 추가), 팔콘 `extra: 18`.
- 채팅: 귓속말은 모든 글에 `HH:MM`, 전체 채팅은 같은 사람이 같은 분에 이어 쓴 글 중 마지막에만 흐리게, 날짜 구분선, 어두운 채팅 배경·상대 글 밝은 말풍선(`chat.ts buildChatRows`, `frame.css`).
- **필드 무작위 아이템볼 폐지**(서버 스폰·줍기 제거, 앱·지도 내보내기·Tauri 명령 정리). `GET /itemballs` 는 설치된 앱(v0.8.0 이하)용으로 빈 목록만 돌려준다 → **모두 새 앱이 되면 그 길도 지운다**.
- **공중날기 오판정 수정**: 타운맵의 "이미 여기에 있다"가 고향 마을 세대로 계산돼 광장에서 태초로 못 날던 문제. 서버가 실제 위치로 `409 already_here` 판정(`fly.ts flyTo(…, pos)`), 앱의 사전 차단 제거. (태초마을을 한 번도 걸어서 가 본 적 없으면 `not_visited` 는 정상.)

**미배포(브랜치에만 있음)**
- **친구 상자 대신 열어 주기**: 친구가 열지 않은 상자를 가지고 있으면 친구 플로팅 창 오른쪽 아래에 몬스터볼. 누르면 **연 사람 입력 1,000회**로 대신 열고 **보상은 주인**, 연 사람 보상 없음, 항상 허용. 서버 `box.gift` 액션(`box-open.ts openBoxFor`, `actions.ts`), roster `hasBox`, WS `box_gift` 알림(주인에게 토스트 + 게임 창 안 보이면 OS 배너, 설정 "채팅 알림"을 따름), 앱 `pals.ts`·`pals.html`·`boxopen.rs open_box_for_pal`·`input.rs Plan::BoxGift`. 친구 창 볼은 내 입력이 모자라도 뜨고 눌렀을 때 "입력 부족"(대표 옆 볼과 다름).
- **연두 ② 32번도로(`jh-2`, 34×125칸)**: 원작 그림 `archives.bulbagarden.net/media/upload/8/86/Johto_Route_32_HGSS.png`(490×2000px)를 칸(16px, 가로 오프셋 6px, 30×125)마다 색으로 분류한 격자에서 생성. 도구: `docs/mockups/jh-2-gen/gen_jh2.py`·`r32-classes.txt`(`python3 docs/mockups/jh-2-gen/gen_jh2.py packages/field/maps/jh-2.map` 로 재생성). 도라지시티 남쪽 x43~46 을 열어 `connect`. 서버 `wild.ts` section 8(풀숲 Lv.8~14 원작 종, 바다 왕눈해·누오·독파리 Lv.12~24, 낚시 잉어킹·왕눈해·침바루). 풀베기 나무 (13,30) 한 그루. 유적 건물(서쪽)·유니온동굴(남쪽) 문은 닫아 둠(준비 중). 한계: 갈색 언덕·절벽은 높이층 근사, 나무 ±1칸, 돌계단은 3칸 통로(그림 없음). **앱에서 걸어 본 사람은 아직 없다.**
- 연두 ③ 알프의 유적: **읽기만 끝남**(아래 3절).

**결정·기록(요구사항 반영됨)**
- 3~5세대 마을은 원작 중심 도시로: 3세대 **루네시티**(Sootopolis, 물), 4세대 **장막시티**(Veilstone, 격투), 5세대 **쌍용시티**(Opelucid, 드래곤). 관장은 그 도시의 **원작 관장과 타입**을 쓴다("타입은 지역마다 다르게"·"원작 첫 체육관 관장" 규칙은 버림). 1·2세대는 만든 대로(태초=웅·바위, 연두=팔콘·비행).
- **Mac 입력 모니터링이 업데이트마다 풀리는 문제**: 원인은 ad-hoc 서명(`cdhash` 가 빌드마다 바뀜). 해결안 A(고정 자체 서명 인증서, 무료)·B(Developer ID $99/년)가 있었으나 사용자가 "어쩔 수 없지"로 **그대로 두기로 했다**. 다시 하려면 A: 인증서 만들어 맥 앱을 그 신원으로 서명(CI 비밀 값 또는 이 Mac 에서 직접 빌드), 첫 업데이트 때만 재허용.
- GitHub Actions 사용량: release 한 번 ≈ 30분(Windows ×2·mac ×10), 이번 달 release 20회 안팎·ci 55회 안팎. 정확한 남은 양은 `gh auth refresh -h github.com -s user` 로 권한을 더해야 조회된다(사용자가 해야 함).

## 3. 다음에 할 일 (이 순서)
**A. 연두 ③ 알프의 유적**(사용자 결정 2026-11-25: 퍼즐 방 입구·연구원 NPC·숨은 아이템·바위깨기 **모두 구현**, 동쪽·북쪽 게이트 열어 둠, 야생 원작 종·레벨 그대로, **없는 건물 그림은 찾아서 구현하고 바위 덩어리로 근사하지 않는다**). 읽기 메모: `docs/mockups/jh-3-alph-notes.md`(원작 그림 주소·구조·유적 건물 사각형).
1. **바깥 지도** `jh-3`(원작 624×832px = **39×52칸**, 오프셋 0 추정 — ② 처럼 색 분류로 확인): ① 원작 그림에서 칸 분류 격자 만들기(Claude in Chrome 으로 `https://archives.bulbagarden.net/media/upload/4/49/Ruins_of_Alph_Outside_HGSS.png` 를 열고 `fetch(location.href)`→canvas. k-means 16색으로 나무 A/H 교대·물 B·연한 모래 C·모래 P·갈색 바위 F·돌 E/I·풀숲 J·청록 지붕 L·파란 지붕 M 을 구분하는 것까지 해 봤다). ② **유적 건물 5종 팔레트 객체 추가**(`packages/field/src/palette.ts`, `compose`: 시트 `BuildingsRMXP.png` 1배 사각형 — 퍼즐 문 방 890,11,99,106(+가장자리 992,11,6,70), 문 없는 방 890,139,99,106, 둥근 지붕 동굴 방 890,270,99,103, 양옆 날개·기둥 방 872,392,120,124, 이끼 방 891,552,114,93. 노란색(255,245,104)·분홍(240,91,161)은 `transparentRange` 로 지움, scale 2, 폭 7칸 발치·문은 가운데 칸, 원작 위치에 맞춤). ③ 청록 게이트 2개(북 x13~20 y0~5, 동 x34~39 y27~34), 파란 지붕 연구소 x27~32 y20~25, 서쪽·아래 연못, 서쪽 갈색 산(동굴 입구), 석판·바위. ④ **동쪽 게이트 ↔ ② 서쪽 유적 건물**(`jh-2.map` 의 `routeGateDoor` 문 (6,10) 이 지금 `jh-2-ruins` 준비 중이므로 워프로 잇는다), 북쪽 게이트는 ④ 가 생길 때까지 표지판. ⑤ 서버 `wild.ts` section 9: 풀숲 네이티 Lv.18·20·22·24(90%)·스메그르 Lv.20·22(10%), 파도타기 우파 Lv.10~20·누오 Lv.10~25, 낚시 발챙이·잉어킹. 바위깨기 바위는 꼬마돌 Lv.3~14.
2. **퍼즐 방 4개**: 안쪽 방 지도·슬라이드 퍼즐(카부토·프테라·칠색조·암나이트)·지하 홀(안농 Lv.5, 퍼즐로 글자 해금)·숨은 방. 입구: 오른쪽 위 방은 바로 열림, 오른쪽 아래는 파도타기, 왼쪽 둘은 유니온동굴 지하에서만(유니온동굴 안은 아직 없음 → 그 입구는 우선 닫아 둔다).
3. **연구원 NPC·숨은 아이템**: 원작 아이템 목록은 메모(Bulbapedia Ruins of Alph) 참고(포션·그레이트볼·알굵은버섯·상급상처약·금구슬 등). 필드 아이템볼은 폐지했으니 고정 위치 줍기로.
4. **바위깨기 필드 기술**: 비전머신·파티 기술 판정·`rock:` 같은 지도 지시어(`tree:` 참고)·서버 `fieldMove.ts` 의 `FIELD_MOVE_IDS`·앱 길막기·보상(어느 체육관이 줄지 사용자와 결정).
(작업 하나는 10~15분 크기로 자르고, 끝나면 사용자 확인 → 커밋 → 다음. 지도 작업은 원작 그림과 우리 렌더를 나란히 비교해 보여 준다. `pnpm field:maps` 로 PNG 미리보기, 구간 자르기는 node `pngjs` 스크립트(`packages/field` 에서 `require("pngjs")`)를 쓴다 — macOS `sips --cropOffset` 은 위치 지정이 안 먹었다.)

**B. 연두 ④ 폭포 계곡·⑤ 높은 산 정상**: 구간마다 원작 HGSS 그림 + 시안을 먼저 보여 주고 승인받는다(연두 계획: 들판 풀숲 → 마을 → 강과 연못 → 고대 유적 → 폭포 계곡 → 높은 산 정상). 폭포오르기·괴력 길막기·나머지 뱃지도 같이.

**C. 월드 커짐 대응**: 지금 월드 바닥 그림이 308×450칸(7392×10800px)이다(웹뷰 한도 16384px 안이지만 큼). **연두 ③ 이후를 더하기 전에 "바닥 그림 조각 나누기"를 먼저** 한다(`walk-export.ts`·앱 바닥 그림 로딩).

**D. 2세대 열기 준비**: 타운맵을 광장 한 장 + 지역별 한 장으로 나누고(마을 점프·공중날기), `FLY_TOWNS` 에 도라지시티, `MAX_GENERATION` 1→2(도감 #251, 신규 가입자 스타팅 6마리 중 서로 다른 3마리 무작위·리롤 없음, **기존 가입자 2세대 스타팅 3마리 중 1마리 선물**, 계정당 한 번), 지역 칸 열기.

**E. 2세대 배포**(사용자 지시 후): 앱 버전 올림 → 연두 브랜치를 main 에 PR 병합(미배포 항목 전부 포함) → 서버 갱신 + 앱 업데이트. 배포 후 CLAUDE.md "배포·테스트 상태" 갱신.

**F. 그 뒤**: 3~5세대(루네시티·장막시티·쌍용시티, 원작 관장), 챔피언로드·사천왕, 알 부화·이로치 등 후속.

**G. 사용자 확인 대기(앱에서 직접)**: 0.8.0 새 기능(이로치·알 부화·기술머신 CD·낚시·대전 경험치·시간 경험치 1/8·체육관 카메라·Mac 알림), 0.8.1(채팅 시간·배경, 아이템볼 사라짐), 0.8.2(광장→태초 공중날기), 연두 ② 걷기. 이상하면 피드백으로 고친다.

## 4. 알아 둘 함정 (이번 세션에서 겪음)
- **원작 그림 읽기**: Bulbapedia 본문 페이지는 WebFetch·`agent-browser`·gstack 브라우저 모두 Cloudflare 403. **Claude in Chrome(사용자 실제 Chrome)** 은 열린다(`ToolSearch` 로 `mcp__claude-in-chrome__*` 불러오기). 이미지는 `archives.bulbagarden.net/media/upload/…` 를 직접 열면 같은 출처라 `fetch`→`createImageBitmap`→canvas 로 픽셀을 읽을 수 있다(그림은 저장하지 않는다). 사람 확인(Cloudflare)은 우회하지 않는다. 파일 페이지의 진짜 주소는 `fetch('/wiki/File:이름.png')` 의 `.fullMedia a`.
- 팔레트 객체는 `docs/field-assets.md` 의 "글자 격자 지도" 절과 `packages/field/src/gridmap.ts` 머리 주석이 기준. 나무는 2×2 막힘 칸(그림이 위 2칸·왼쪽 1칸 튀어나옴), `building:` 은 막힘 영역 왼쪽 위 칸, 높이가 다른 칸 사이는 걸을 수 없고 물도 같은 규칙을 받는다(바다 지도에서는 땅 전체를 높이 0, 언덕만 1).
- 도구 사용: `python3 - <<'E'` 로 한글 포함 코드를 흘려 보내면 가끔 "Non-UTF-8" 오류가 난다 → 파일로 저장해 `# -*- coding: utf-8 -*-` 를 붙여 실행하고 `open(p, encoding='utf-8')`. macOS `sed -i ''`. zsh 에서 `grep --include=*.ts` 는 글로브 오류 → `--include='*.ts'`. `set -- $var` 는 zsh 에서 분리되지 않는다.
- 테스트는 항상 파일로 받고(`> 파일 2>&1`) 끝나면 `pkill -f vitest; pgrep -fl vitest` 로 워커 0개 확인(Mac 이 멈춘 적 있음).
- `hasBox` 가 roster 에 들어가므로 roster 테스트의 기대값에도 `hasBox` 가 있다. `box-open.ts` 의 `drawBoxReward` 는 rng 호출 순서를 바꾸면 기존 테스트가 깨지니 주의.

## 5. 이어서 한 일 (2026-11-25 오후~저녁, 연두 브랜치, **미커밋**)
- **연두 ③ 알프의 유적 바깥 `jh-3`**(50×52칸): 원작 그림을 눈금으로 읽어 건물 15채(귀 없는 기둥 입구·이끼 덩어리)·연구소·청록 게이트·연못·갈색 산(둥근 언덕 그림을 늘림, 서쪽 2개는 2중+동굴 아치)·숲을 놓았다. 생성기 `docs/mockups/jh-3-gen/gen_jh3.py`(+`ruins-kmeans.txt`), 읽기 메모 `docs/mockups/jh-3-alph-notes.md`·`jh-3-alph-interiors-notes.md`. 동쪽 게이트는 앞모습 그림을 90도 돌린 `ruinGateSide`(통로 동서)로 32번도로 유적 입구(`routeGate`)와 워프로 이어진다. 팔레트에 `ruinHouse`·`roundMountain` 함수·`ComposeDef.blank/rotate90/transparentColors`·overlay `scale` 추가.
- **알프 연구소 실내**: 원작 HGSS 연구소 화면(`apps/desktop/public/interiors/alph-lab-hgss.png`, Bulbapedia Archives 에서 2026-11-25 사용자 허락 받아 내려받음)을 배경으로 쓴다(`InteriorDef.bg`). 그림 속 연구원 셋은 `hidden` NPC(말 걸기 칸만). 문 이름 "알프 연구소" → `alphLab`. 지하 홀·퍼즐 방·숨은 방은 안농(2세대)과 함께 나중에(결정 대기).
- **바닥 그림 조각 나누기**: `world-base.png` 한 장(8064×10800px, 서버 갱신 때 메모리 약 1.6GB) 대신 `world-base-<열>-<줄>.png`(한 조각 72칸, 35개)를 만든다(`walk-export.ts writeBaseTiles`, `world.json.baseTiles`). 타운맵 축소 지도도 조각별로 만든다. 앱 `FieldView` 는 보이는 조각만 그린다(옛 서버면 한 장). 서버 갱신 때 최대 메모리 약 0.85GB(같은 PC 측정). `field:walk` 는 `node --expose-gc` 로 돈다. **옛 앱(≤0.8.2)은 `world-base.png` 를 찾으므로 새 서버를 올릴 때 새 앱 업데이트가 같이 나가야 한다(2세대 배포 때 같이).**

## 6. 이어서 할 일 — 새 세션용 (2026-11-25 저녁, 컨텍스트가 길어져 여기서 끊음)
**상태**: 연두 브랜치 `claude/johto-town-c79887`(작업 폴더 `.claude/worktrees/johto-town-c79887`)에 main(v0.9.0)을 합쳤다(`1978f73`). 커밋 안 된 변경 없음. 서버·앱은 main `2721c85`(앱 v0.9.0)까지 배포됨. **2세대(연두) 오픈은 앱 1.0.0 으로 올리며 한꺼번에 배포**한다(사용자 결정).
**사용자 요청(2026-11-25)**: 아래 1~5를 전부 이어서 진행. 지도는 원작 그림을 눈금으로 읽어 생성기(`docs/mockups/jh-3-gen/gen_jh3.py` 방식)로 만들고, 구간마다 비교 페이지(아티팩트)로 원작과 나란히 보여 준다. 원작은 Claude in Chrome 으로 Bulbapedia 를 읽는다(Cloudflare 때문에 다른 도구는 막힘).
1. (끝) 연두 브랜치에 main 받아 오기.
2. **연두 ③ 마무리 — 끝남(2026-11-25 밤, 브랜치 커밋, 앱 화면 확인 전)**:
   - **야생 출현표 section 9**: `wild.ts` 의 `ENCOUNTERS[9]`(네이티 주력 9종 Lv.12~20)·`SEA_ENCOUNTERS[9]`(우파·누오 주력 8종)·`FISHING_ENCOUNTERS[9]`(잉어킹·발챙이 주력 6종). 풀숲 칸 `,` 4군데(원작 짙은 덤불 위치, 생성기 `TALL_GRASS`). 테스트 `wild.test.ts`.
   - **바위깨기**(사용자 결정: 보상 = 팔콘, 부술 때 약 30% 꼬마돌, 숨은 아이템은 계정당 한 번 줍기): 비전머신 `hm-rock-smash`(기술 249)를 팔콘 보상에 추가(마이그레이션 32 가 이미 이긴 계정에 1개). 지도 `rock:` 지시어(바위 24개, 원작 그림에서 작은 바위 색 덩어리를 찾아 옮김)·`rock-smash.png`(코드 그림), 서버 `fieldMove.ts` `rock`·`rockSmash.ts`(꼬마돌 표 60초 한 번)·`/wild/start {rock:true}`, 앱 `FieldView.tsx`(`smashFront`)·`rockSmash.ts`·Rust `wild_start rock`.
   - **고정 위치 줍기 5곳**(상처약·슈퍼볼·만병통치제·좋은상처약·고급상처약; 원작 알굵은버섯·이상한사탕은 이 게임에 없는 아이템이라 대신): 지도 `pickup:` 지시어, 서버 `pickups.ts`·`GET /pickups`·`POST /pickup/take`·표 `field_pickups`(마이그레이션 32), 앱 `pickupFront`·Rust `pickups_get`·`pickup_take`, `pickup.png`.
   - **장식·연결**: 지붕 이끼 덩어리는 이미 건물 그림에 들어 있다. 작은 풀 조각 시험은 그림이 어두운 줄무늬로 보여 뺐다. 금 간 지붕 무늬·돌 장식·석판 그림은 안 함(표지판 4개가 석판 자리). 북쪽 게이트 앞에 "아직 길이 이어지지 않았다" 표지판 추가(문은 `준비 중`). ④ 를 만들면 문·표지판을 바꾼다.
   - **알아둘 것**: 남동쪽 방(문 (29,46))의 문 앞 칸은 걸어서는 못 닿는다(파도타기로만, 바위와 상관없는 기존 모양). 연구소 쪽 좁은 길(27,17~18)에는 바위를 놓지 않았다. 앱 화면 확인 전: 바위 부수기·꼬마돌 튀어나옴·줍기·막힘.
3. **연두 ④ 폭포 계곡·⑤ 높은 산 정상 — 구현 끝남(2026-11-26, 원작 그림 그대로로 재작업, 브랜치 커밋, 앱 화면 확인 전)**:
   - 사용자 결정: ④ = 원작 42번도로 + 몰타르산 입구 방(원작에서 폭포가 있는 곳), ⑤ = 은빛산(아래·위 산허리·정상), 괴력·폭포오르기 뱃지 1개(임시)·폭포오르기는 팔콘 보상, 괴력은 바라보고 A 로 한 칸 밀기, **모양은 원작과 똑같이("토큰 얼마든 상관없다")**.
   - **새 지도 방식 `bg:`**: 원작 PNG(`data/assets/maps/hgss/*_HGSS.png`)를 칸당 2배로 그대로 바닥 그림으로 쓰고 걷는 칸만 따로 만든다. 도구 `packages/field/scripts/bg-tool.ts`(`classify`로 칸 색·질감 분류 → `patch` 덧씀 → `imgpatch` 구워진 NPC·바위·아이템볼 지우기 → `reach`·`carve` 연결 확인/열 칸 찾기, `overlay` 확인 그림), 생성기 `docs/mockups/jh-bg/gen_bgmap.py`, 지도별 `jh-*.json`·`-class.txt`·`-ov.txt`·`-img.txt`·`build_<id>.sh`. 격자 시작 픽셀은 그림마다 다르다(42번도로 5,8 · 입구 방 15,4 · 아래 산허리 8,5 · 위 산허리 0,1 · 정상 0,0). 엔진: `TownScene.bgs`(town.ts)·mergeScenes·render.ts(4-3 단계)·walk-export sliceScene/padScene·테스트 `bg-maps.test.ts`.
   - 지도: `jh-4`(95×24, section 10), `jh-4-cave`(88×51, section 11, `waterfall: 33,21-47,27`), `jh-5`(25×39)·`jh-5-up`(56×55)·`jh-5-top`(40×30)(section 12). 은빛산 3장은 사다리·동굴 입구(아래 산허리 ↔ 위 산허리, 위 산허리 오른쪽 아래 입구 ↔ 정상)로 이어진다. 알프 북쪽 게이트 ↔ 42번도로 서쪽 게이트, 42번도로 동쪽 끝 ↔ 아래 산허리 아래.
   - 새 코드: 눈 바위 `rockFloorSnow`(예전 지그재그 단 지도용, 지금은 쓰이지 않음), 높이층 0~9, 지도 지시어 `waterfall:`·`boulder:`·`bg:`(gridmap.ts 머리 주석), 필드 기술(서버 `FIELD_MOVE_IDS` strength 70·waterfall 127, 비전머신 `hm-waterfall` 팔콘 보상·마이그레이션 33, 앱 `fieldMoves.ts`·`FieldView` `pushFront`/`fallFront`).
   - **알아둘 것**: 몰타르산 입구 방의 위 문·아래 계단 출구 넷과 은빛산 동굴 입구 대부분은 닫혀 있다(준비 중). 은빛산 아래 산허리는 레드 바위오르기를 대신해 길 막은 나무 셋을 그림에서 치웠다. 원작 그림에 밀 수 있는 큰 바위가 있는 구간이 없어서 지금 지도에 괴력 바위는 없다(기능은 있다). 격자 분류는 색 기준이라 나무 윗부분 칸 등이 조금 막히거나 열려 있을 수 있다 — 앱에서 걸어 보고 `-ov.txt` 로 고친다. 앱을 못 돌려 봤으므로 렌더·바위 밀기·폭포 오르내리기는 실제 화면 확인이 필요하다.
4. **2세대 열기 — 구현 끝(2026-11-26, 브랜치 커밋 `4915ed5`·`f26880c`·`e17d866`, 앱 화면 확인 전)**: 지도 `region:` 값 `jh`→`yd`(월드 지역 id 와 통일). 타운맵: `walk-export` 가 `world-mini-<region>.png`(plaza·tc·yd)와 world.json `minis`(크기+지도별 자리)를 만들고 앱 `WorldMap.tsx` 위 화면이 고른 지역 한 장만 보인다(`worldAreas.ts miniPosIn·landmarksIn`, 열면 지금 있는 지역 먼저). `FLY_TOWNS` 에 `jh-town`(도라지시티). `MAX_GENERATION=2`(`pnpm data:fetch` 로 확인: 마을 후보 74+52, 알 후보 11, CD 86). 서버 `VisitTracker.syncTown` 이 상자 마을(`players.selected_town`)을 지금 있는 지역으로 맞춘다. 서버 시작 보정 `backfillDexPrevosGen2`. 스타팅 6마리 중 3마리 무작위·리롤 없음은 코드가 이미 그렇다(`MAX_STARTER_REROLLS=0`, `pickCandidates`). 기존 가입자 선물: 마이그레이션 34(`starter_gifts`, 고르던 중 후보 삭제), `gift.ts`, `GET·POST /gift/starter`, Rust `get_gift`·`choose_gift`, 앱 `StarterStep` gift 모드·홈 "선물" 버튼. **함정**: 이전 원본 설명(아래) 중 나머지는 참고용. 서버 갱신 때 `data:fetch` 가 돌아야 gamedata.json 이 2세대로 바뀐다(`update.sh` 가 이미 돌림). 앱 화면 확인 전: 지역 지도 보기·지역 칸 이름·공중날기 도라지시티·선물 화면. 원본 계획: 타운맵 광장 한 장+지역별 한 장(방향키로 마을 점프·공중날기), `FLY_TOWNS` 에 도라지시티, `MAX_GENERATION` 1→2(도감 #251), 신규 가입자 스타팅 6마리 중 서로 다른 3마리 무작위·리롤 없음, 기존 가입자 2세대 스타팅 3마리 중 1마리 선물(계정당 한 번), 2세대 기술머신 CD·진화 확인, 지역 칸 열기.
5. **안농·퍼즐 방·유니온동굴**: `jh-3-alph-interiors-notes.md` 참고. 퍼즐 방 4개(슬라이드 퍼즐, 바닥이 깨져 지하 홀로), 지하 홀·글씨방·숨은 방, 안농 출현(2세대 열린 뒤), 유니온동굴.
6. **1.0.0 배포**: 앱 버전 1.0.0, 연두 브랜치→main PR, 서버+앱 같이(`/deploy`). 바닥 그림 조각(`world-base-*.png`) 때문에 옛 앱은 업데이트 전까지 필드를 못 불러온다 → 공지.
**확인 대기(사용자가 앱에서)**: 친구 상자 몬스터볼(친구 상자가 "도착!"이고 안 열린 상태에서 최대 1분 뒤 친구 창에 뜸. 아직 확인 못 함), 0.8.0~0.9.0 기능, 연두 ③·연구소 실내.
