#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""금빛시티(jh-goldenrod) 지도 생성기. 원작 HGSS 그림(1330x885px, 격자 시작 7,12px → 82x54칸)을 바닥으로 쓰고,
걷는 칸은 아래 사각형 목록(눈으로 읽은 건물·울타리·가로등 자리)에서 만든다. 시작 칸에서 닿지 않는 걷는 칸은 막는다.
사용(프로젝트 루트에서): python3 packages/field/scripts/gen-goldenrod.py → packages/field/maps/jh-goldenrod.map 을 덮어쓴다.
  --out <파일>: 다른 경로에 쓴다(비교용은 임시 경로로). --class-out <파일>: 지도 헤더 없이 분류 격자(ground 줄들)만 쓴다.
범위(2026-12-12 전체 구현 승인): 남문 → 대로 → 백화점·방송탑·센터·체육관·철도역·지하통로 두 입구·북문. 게임코너·주택가 등 실내를 안 만든 건물은 문 없이 막혀 있다.
"""
import os, sys, collections

W, H = 82, 54
START = (58, 44)
# 걷는 칸 사각형 (x0,y0,x1,y1 포함)
WALK = [
    (23, 25, 54, 28), (23, 29, 38, 29), (54, 29, 54, 29),            # 서쪽 대로와 위 산책로(라디오타워 섬까지)
    (61, 25, 72, 26), (60, 27, 71, 27), (60, 28, 68, 29), (72, 27, 72, 27),   # 교차로 동쪽 길(동쪽 끝은 집 지붕 아래라 위 한 줄만)
    (55, 25, 60, 46), (56, 47, 59, 50), (55, 51, 60, 53),            # 남북 큰길, 남문 안, 문 밖 풀밭 길
    (61, 41, 66, 42), (61, 43, 62, 49), (62, 40, 66, 40),            # 백화점 앞 가지 길과 앞마당, 큰길 동쪽 띠
    (61, 31, 62, 32), (61, 33, 61, 39), (67, 30, 68, 35), (69, 33, 70, 35),
    (43, 34, 54, 34), (43, 35, 44, 38), (36, 36, 38, 39), (36, 39, 44, 39), (40, 40, 44, 44),   # 서쪽 큰길 옆 마당
    (49, 40, 54, 42), (53, 43, 54, 49),                                 # 센터 앞
    (8, 21, 22, 34),                                                    # 라디오타워 섬
    # ---- 전체 구현(2026-12-12): 북문·철도 다리 밑·체육관 앞마당·지하통로 입구 앞 ----
    (56, 7, 59, 8), (56, 9, 60, 17), (56, 18, 60, 24),                  # 북문 앞 모래, 북쪽 큰길, 철도 다리 밑(철로 y19~23 아래로 큰길이 지난다)
    (56, 16, 68, 17), (61, 14, 68, 15),                                 # 큰길 동쪽 아스팔트와 체육관 앞마당
    (40, 38, 41, 38), (71, 35, 73, 35),                                 # 지하통로 서·동 입구 앞
    # ---- 이스터에그 ③ 개발자 방(2026-12-14): 체육관 앞 갈색 광장을 동쪽으로 열어 오른쪽 주황 지붕 집 앞마당까지 ----
    (69, 15, 72, 17), (70, 14, 72, 14), (73, 14, 76, 15), (73, 16, 74, 17),
]
# 막는 사각형(걷는 칸 위에 덮어 막는다): 건물·가로등·표지판·분수·깃발
BLOCK = [
    (39, 29, 42, 37), (39, 38, 39, 38), (42, 38, 42, 38), (43, 29, 46, 33), (47, 29, 53, 33),               # 대로 아래 줄 건물
    (62, 33, 66, 39),                                                   # 백화점
    (10, 21, 19, 23),                                                   # 라디오타워
    (10, 25, 10, 25), (20, 25, 20, 25), (13, 25, 13, 25),               # 섬 깃발·안내판
    (12, 29, 12, 29), (18, 29, 18, 29), (8, 34, 8, 34), (22, 34, 22, 34),  # 섬 가로등
    (10, 31, 14, 34), (16, 31, 20, 34),                                 # 분수
    (25, 25, 25, 25), (29, 25, 29, 25), (33, 25, 33, 25),               # 산책로 깃발(위·아래 줄)
    (25, 29, 25, 29), (29, 29, 29, 29), (33, 29, 33, 29),
    (39, 25, 39, 25), (49, 25, 49, 25),                                 # 안내판
    (54, 26, 54, 26), (61, 26, 61, 26), (72, 26, 72, 26),               # 교차로 가로등
    (36, 39, 36, 39), (54, 40, 54, 40), (54, 45, 54, 45), (61, 40, 61, 40), (61, 45, 61, 45),
    (37, 42, 41, 47), (36, 40, 39, 44), (40, 45, 44, 50), (48, 44, 48, 44),
]
# 문 칸(걸을 수 있는 칸으로 두고 building: closedExit + door 줄을 붙인다)
DOORS = [
    (63, 39, "goldenrod-dept-1f", "금빛 백화점 1층"),
    (64, 39, "goldenrod-dept-1f", "금빛 백화점 1층"),
    (15, 23, "goldenrod-radio-tower", "금빛 라디오타워"),
    (51, 39, "goldenrod-center", "금빛 포켓몬센터"),
    (65, 13, "goldenrod-gym", "금빛 체육관"),
    (47, 24, "goldenrod-station", "금빛 자기부상열차 역"),
    (40, 37, "goldenrod-underground-w", "금빛 지하통로 서쪽 입구"),
    (72, 34, "goldenrod-underground-e", "금빛 지하통로 동쪽 입구"),
    (57, 6, "goldenrod-gate-north", "금빛 북문"),
    (58, 6, "goldenrod-gate-north", "금빛 북문"),
    (59, 6, "goldenrod-gate-north", "금빛 북문"),
    (75, 13, "goldenrod-devroom", "금빛 작은 집"),
]
# 워프: (내 칸, 도착 지도 칸+방향)
WARPS = [((57, 53), "plaza 34,1 down"), ((58, 53), "plaza 35,1 down")] + [
    ((57 + i, 6), f"jh-r35 {16+i},28 up via gateNorth") for i in range(3)
]

def build():
    g = [["B"] * W for _ in range(H)]
    for x0, y0, x1, y1 in WALK:
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                g[y][x] = "."
    for x0, y0, x1, y1 in BLOCK:
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                g[y][x] = "B"
    for x, y, _, _ in DOORS:
        g[y][x] = "."
    warp_cells = {c for c, _ in WARPS}
    for y in range(H):
        for x in range(W):
            if (x in (0, W - 1) or y in (0, H - 1)) and (x, y) not in warp_cells:
                g[y][x] = "B"
    seen = {START} | warp_cells
    q = collections.deque(seen)
    while q:
        a, b = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            u, v = a + dx, b + dy
            if 0 <= u < W and 0 <= v < H and (u, v) not in seen and g[v][u] != "B":
                seen.add((u, v)); q.append((u, v))
    return ["".join(c if (x, y) in seen or c == "B" else "B" for x, c in enumerate(r)) for y, r in enumerate(g)]

if __name__ == "__main__":
    rows = build()
    if "--class-out" in sys.argv:
        open(sys.argv[sys.argv.index("--class-out") + 1], "w").write("\n".join(rows) + "\n")
        sys.exit(0)
    root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
    L = [
        "# HGSS 금빛시티(Goldenrod City) 원작 그림(1330x885px, 격자 시작 7,12px → 82x54칸)을 바닥으로 쓴 지도. 첫 구간만 열었다(2026-12-12 승인 시안):",
        "# 남문(아래, 34번도로 쪽) → 남북 큰길 → 백화점·센터·체육관·철도역·지하통로·북문, 서쪽 대로 → 라디오타워 섬. 게임코너·주택가 등 실내가 없는 건물은 문 없이 막혀 있다.",
        "# 광장 북동쪽 길(광장 (34~35,0))과 이 지도 아래 끝 (57~58,53) 이 워프로 이어진다. 걷는 칸은 packages/field/scripts/gen-goldenrod.py 의 사각형 목록(눈으로 읽음).",
        "id: jh-goldenrod",
        "name: 금빛시티",
        "region: yd",
        "section: town",
        f"start: {START[0]},{START[1]}",
        "world: 130,70",
        "bg: maps/hgss/Goldenrod_City_HGSS.png 7,12",
        "legend: . = grassHgss",
        "legend: B = ruinGroundBlock",
    ]
    for (x, y), to in WARPS:
        L.append(f"warp: {x},{y} -> {to}")
    for x, y, _, _ in DOORS:
        L.append(f"building: closedExit {x},{y}")
    for x, y, interior, name in DOORS:
        L.append(f"door: {x},{y} -> {interior} {name}")
    L.append("ground:")
    L += rows
    L.append("end")
    path = os.path.join(root, "packages", "field", "maps", "jh-goldenrod.map")
    if "--out" in sys.argv:
        path = os.path.abspath(sys.argv[sys.argv.index("--out") + 1])
    open(path, "w", encoding="utf-8").write("\n".join(L) + "\n")
    print("wrote", path, f"{W}x{H}")
