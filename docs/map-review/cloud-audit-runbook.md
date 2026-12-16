# 클라우드 지도 검토와 이동 엔진 재검증

이 절차는 소스와 원본 지도 그림으로만 실행합니다. 맥 앱·플레이어 저장·전투·서버 계정은 사용하지 않습니다.

## 실행

Node.js 24와 pnpm이 필요합니다. 홈이 쓰기 제한된 클라우드에서도 프로젝트 아래의 저장소를 사용하면 의존성을 한 번 설치하고 반복 실행할 수 있습니다.

```bash
CI=true pnpm install --store-dir .tools/kant-pnpm-store --frozen-lockfile --filter @kant/field... --filter @kant/desktop...
CI=true pnpm test:map-engine
CI=true pnpm audit:maps
CI=true pnpm audit:maps --visual
CI=true pnpm audit:seafoam
CI=true pnpm audit:kanto
```

- `test:map-engine`: 필드 이동, 워프·사다리·턱·다리·파도타기와 앱 내 실내 이동의 자동 테스트. 실제 창 조작 테스트는 아닙니다.
- `audit:maps`: 필드 51개를 공동 검증한 뒤, 각 지도의 등록 입구에서 실제 이동 엔진으로 방향별 이동·점프·미끄럼·승선·다리 층을 확인합니다. 기본 결과는 `data/generated/map-audit/report.json`입니다.
- `--visual`: 왼쪽 원본·오른쪽 이동 규칙을 겹친 그림을 `data/generated/map-audit/panels/`에 저장합니다. 빨강은 고정 벽, 파랑은 수면, 연두는 턱·계단, 주황은 상호작용 물체 또는 떨어지는 구멍, 자홍은 지도 전환입니다.
- `audit:seafoam`: 쌍둥이섬 지하 1~4층을 한 출발점부터 실제 사다리만 사용해 엔진에서 연속 순회하고 원래 입구로 복귀합니다. 지상/수면, 위아래층 다리, 바위 위치를 각각 확인하며 저장 데이터는 쓰지 않습니다.
- `audit:kanto`: 관동 바깥 지도 14곳의 방향 판정과 세 지역의 움직임을 이어서 재실행합니다.
- 특정 지형만 확인: `CI=true pnpm audit:maps --visual tc-5-cave-b3 tc-5-cave-b4`.
- 다른 위치에 저장: `KANT_MAP_AUDIT_OUT=/tmp/kant-map-report.json CI=true pnpm audit:maps`.

## 결과 읽기

**원본 그림 대조, 엔진 이동 검증, 실제 앱 검증은 서로 다른 확인입니다.** 도달하지 못한 후보 칸은 조사 대상으로만 봅니다. 한 방향 턱, 미끄럼, NPC·돌, 별도 사다리로 들어가는 방이 정상적인 원인일 수 있습니다. 선택 기술로 바뀌는 지형은 ‘장애물을 치운 경우’로 따로 보고합니다. 성공했다고 해서 괴력을 직접 사용했거나 해당 칸을 실제 앱에서 걸었다는 의미는 아닙니다. 실내 지도는 필드 51개 수치에 포함시키지 않고 앱의 실내 테스트와 별도 시각 검토표로 확인합니다.
