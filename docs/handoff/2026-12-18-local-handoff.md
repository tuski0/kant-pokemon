# 인계: 클라우드 세션 → 로컬 세션 (2026-12-18) — 새 세션은 이 문서부터 읽는다

클라우드 세션(Chrome·서버 키 없음)에서 한 일과, **로컬 Mac·Windows 세션에서 이어서 할 일**만 적는다. 규칙·취향은 루트 [CLAUDE.md](../../CLAUDE.md), 게임 규칙은 [요구사항](../../pokemon-game-requirements.md), 세션 운영 규칙(하위 세션·테스트 방법)은 [2026-11-26-orchestrator-handoff.md](2026-11-26-orchestrator-handoff.md) 5절이 기준이다.

## 1. 지금 상태
- **main `f656978`** = 앱 1.14.1, DB 스키마 48. 업데이트 내역은 `docs/changelog.md`(v0.1.0~v1.14.1). 1.13.0~1.14.1 의 **서버 배포·release 실행 번호는 저장소에 기록이 없다**. 배포했다면 CLAUDE.md "배포·테스트 상태"에 적는다.
- **열린 PR #67**: 브랜치 `claude/awesome-cannon-o3vye9` → main. 아직 병합하지 않았다(https://github.com/tuski0/kant-pokemon/pull/67). 커밋 8개.
  - **맵을 넘을 때 이어 걷기**(앱 코드가 바뀜): 방향키를 누른 채 워프를 넘으면 같은 방향으로 계속 걷는다. 다음 칸이 막힘·워프·문이거나 구멍으로 떨어질 때는 멈춘다. 코드는 `apps/desktop/src/warp.ts` 의 `warpContinuation`, `FieldView.tsx` 의 `startWarp(..., enteredBy)`·`directionEpoch`.
  - **몰타르산 입구 방 연결을 원작대로**(지도만 바뀜):
    - 42번도로의 서·가운데·동쪽 동굴 (17,9)·(45,13)·(74,9) ↔ 입구 방 아래 빛 (15,44)·(40,47)·(54,47)
    - 42번도로 북쪽 단상 동굴 (47,2) ↔ 입구 방 위쪽 출구 (65,44). 새로 이은 곳이고, 나무 계단 (51~53,4~5)도 열었다.
    - 입구 방 아치 셋 ↔ 아래층(`jh-4-low`) 빛 셋
  - 문서: 1.12.1~1.14.1 상태 반영, 태초마을 실내 결정, 보류 지도 시안과 결과(`docs/map-review/2026-12-18-pending-review.md`).
  - 확인한 것: `pnpm typecheck && pnpm test` 통과(필드 476·데스크톱 647·서버 637, 서버 140개는 data/generated 가 없어 건너뜀). 몰타르 새 연결은 BFS 로 걸어서 닿는지 확인했다. **앱 화면 확인은 아직이다.**
- 옛 브랜치 `fix/flat-map-connections` 등 3개는 병합하지 않는다. 쓸 내용은 이미 main 이나 PR #67 에 들어갔다.

## 2. 로컬 세션에서 할 일 (순서)
1. **PR #67 을 앱에서 확인한다(사용자)**: `pnpm dev:desktop`. 사용자가 서버·앱을 켜 두었으면 건드리지 않는다.
   - 이어 걷기: 방향키를 누른 채 다음 맵으로 넘어가 본다.
   - 몰타르산: 42번도로 동쪽 연못을 파도타기로 건너 북쪽 초록 단상 → 계단 → 동굴로 들어가면 입구 방 오른쪽 아래로 나와야 한다. 서·가운데·동쪽 동굴로 들어가면 입구 방 아래쪽 빛으로 나와야 한다.
   - 문제가 있으면 같은 브랜치에서 고친다.
2. **병합·배포(사용자가 시킬 때만)**: 앱 코드가 바뀌었으므로 설치 파일이 새로 필요하다(다음 버전 예: 1.14.2). `docs/changelog.md`·`changelog.ts`·요구사항에 버전 줄을 더한 뒤 `/deploy` 스킬로 한다. 배포 결과(release 실행 번호·백업 파일 이름)는 CLAUDE.md 에 적는다.
3. **원작 그림 받기(Claude in Chrome)**: CLAUDE.md "원작 그림 PNG 내려받기" 규칙대로 한다. 출처는 archives.bulbagarden.net 이고, 여러 장이면 zip 하나로 묶어 받는다. Chrome 은 두 번째 자동 다운로드부터 막으므로 사용자에게 허용을 부탁한다. 파일 이름·출처·크기는 보고에 적는다.
   - 태초마을용, HGSS 판: 주인공 집 1층·2층, 라이벌 집, 박사 연구소.
   - 은빛산용: **위 산허리(Mt. Silver Upper Mountainside) HGSS 전체 그림**. 북쪽 끝 출구까지 보여야 한다. 위키 문서 `Mt. Silver Cave` 의 표에 `File:Mt. Silver Upper Mountainside HGSS.png` 가 있다.
4. **태초마을 주민 집 2채·연구소 실내**(요구사항 "태초마을 주민 집 2채·연구소 실내" 절):
   - 지금은 `tc-town` 의 문 (7,8)·(18,8)·(20,16)(실내 id `tc-town-house-1/2`·`tc-town-lab`)에 들어가면 잠금 안내만 나온다.
   - 원작 그림을 `InteriorDef.bg` 배경으로 쓴다(알프 연구소 `alph-lab-hgss.png` 와 같은 방식).
   - **먼저 그림 위에 걷는 칸·NPC 자리를 겹친 시안을 보이고**, 연구소 기능을 사용자에게 정해 받는다. 제안안은 연구원이 도감 세대별 진행을 알려 주고, 받을 보상은 그 자리에서 `POST /pokedex/reward` 로 받게 하는 것이다.
   - NPC 는 이름 없이 둔다(원작 인물 이름은 쓰지 않음). 문장은 새로 쓴다.
5. **은빛산 연결을 원작 순서로**:
   - 받은 위 산허리 그림으로 `docs/map-review/2026-12-18-pending-review.md` 2절 짝 표의 "추정" 칸을 확정한다. 확정한 짝 표를 사용자에게 보인 뒤 구현한다.
   - 확인된 것: 아래 산허리 (12,9) ↔ 1층 북동 작은 방 (56,17), (16,23) ↔ 1층 빛 (53,32), (20,28) ↔ 1층 (52,37). 위 산허리에는 원작에 "북쪽 출구"가 있고 2층 북쪽 출구 (21,3)이 거기로 나간다.
   - 위 산허리 그림이 지금 쓰는 `data/assets/maps/hgss/jh-5-up-clean.png`(896x883px)보다 크면 지도 크기·`bg:`·걷는 칸 파일(`docs/mockups/jh-bg/jh-5-up-*.txt`, `build_jh-5-up.sh`)도 다시 만들어야 한다.
6. 챔피언로드 2층 턱 (48~51,19)은 양방향으로 그대로 두기로 했다(끝난 일).

## 3. 함정 (이번에 겪은 것)
- **워프 줄 순서가 월드 배치를 바꾼다**: `layoutAll` 은 워프 줄에서 대상 지도를 처음 만나는 순서대로 구간을 놓는다. 연결만 바꿔도 다른 지도 위치가 밀려 저장된 플레이어 위치가 어긋난다. `packages/field/test/jh-goldenrod.test.ts` 가 지도 45장의 위치를 고정해 두었으니 실패하면 워프 줄 순서를 예전 대상 순서로 맞춘다. 몰타르 입구 방에는 순서 경고 주석을 달아 두었다. `world:` 로 고정하면 다른 지도와 겹칠 수 있다.
- 파싱된 워프는 `w.to.x`/`w.to.y` 다(`toX` 없음).
- `pnpm audit:maps` 의 `unreachedWarps` 는 모든 입구에서 출발해 세므로, 두 칸이 서로 이어졌다는 증명은 못 된다. 연결 확인은 `packages/field/test/rockclimb-reach.test.ts` 의 BFS(암벽오르기 포함) 방식으로 따로 한다.
- Bulbapedia 웹 페이지는 Cloudflare 확인 화면이라 자동으로 못 연다(우회 금지). 문서 원문은 위키 API `https://bulbapedia.bulbagarden.net/w/api.php?action=parse&page=<문서>&prop=wikitext&format=json&formatversion=2` 로 읽을 수 있다. 그림 파일은 로컬 Chrome 으로 받는다.
- 테스트는 파일로 받고 `pkill -f vitest; pgrep -fl vitest` 로 정리한다(CLAUDE.md 규칙).
