#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""석영고원 바깥(indigo-plateau) 지도 생성기. 원작 HGSS 그림(480x391px, 격자 시작 0,1px → 30x24칸)을 바닥으로 쓰고,
걷는 칸은 아래 사각형 목록(눈으로 읽은 나무 줄·아치 기둥·석상 자리)에서 만든다.
사용(프로젝트 루트에서): python3 packages/field/scripts/gen-indigo.py → packages/field/maps/indigo-plateau.map 을 덮어쓴다.
  --out <파일>: 다른 경로에 쓴다. --class-out <파일>: 분류 격자(ground 줄들)만 쓴다(점검 겹침 그림용).
읽은 그림 규칙(2026-12-14): 가로 칸 16px, 세로도 16px(꽃 무늬만 15px 주기). 가운데 길은 나무 줄(7~8열, 20~21열) 사이 9~19열(11칸, 가운데 14열).
"""
import os, sys, collections

W, H = 30, 24
START = (14, 20)
WALK = [(9, 6, 19, 20)]  # 건물 앞마당과 가운데 길
BLOCK = [
    (16, 7, 16, 7),                                   # 안내판
    (11, 10, 11, 12), (17, 10, 17, 12),              # 첫째 아치 기둥
    (10, 13, 11, 14), (17, 13, 18, 14),              # 첫째 석상
    (11, 16, 11, 18), (17, 16, 17, 18),              # 둘째 아치 기둥
    (10, 19, 11, 20), (17, 19, 18, 20),              # 둘째 석상
]
DOOR = (14, 5)           # 건물 문(포켓몬리그 로비)
EXITS = [(13, 21), (14, 21), (15, 21)]   # 아래 절벽 틈(모래) = 챔피언로드 3층 출구로 돌아가는 워프
EXIT_TO = "champion-road-3 38,7 down"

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
    g[DOOR[1]][DOOR[0]] = "."
    for x, y in EXITS:
        g[y][x] = "."
    seen = {START, DOOR} | set(EXITS)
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
        "# HGSS 석영고원(Indigo Plateau) 바깥 원작 그림(480x391px, 격자 시작 0,1px → 30x24칸)을 바닥으로 쓴 지도(챔피언로드 2단계, 2026-12-14).",
        "# 아래 절벽 틈(모래)은 챔피언로드 3층 출구와 이어지고, 맨 위 건물 문(14,5)은 포켓몬리그 로비(센터·상점)로 들어간다. 가운데 길은 아치 두 개 밑을 지난다(걷는 칸은 gen-indigo.py 의 사각형 목록, 눈으로 읽음).",
        "id: indigo-plateau",
        "name: 석영고원",
        "region: plaza",
        "section: town",
        f"start: {START[0]},{START[1]}",
        "world: 176,46",
        "bg: maps/hgss/Indigo_Plateau_HGSS.png 0,1",
        "legend: . = grassHgss",
        "legend: B = ruinGroundBlock",
    ]
    for x, y in EXITS:
        L.append(f"warp: {x},{y} -> {EXIT_TO}")
    L.append(f"building: closedExit {DOOR[0]},{DOOR[1]}")
    L.append(f"door: {DOOR[0]},{DOOR[1]} -> league-lobby 포켓몬리그 로비 (포켓몬센터)")
    L.append("ground:")
    L += rows
    L.append("end")
    path = os.path.join(root, "packages", "field", "maps", "indigo-plateau.map")
    if "--out" in sys.argv:
        path = os.path.abspath(sys.argv[sys.argv.index("--out") + 1])
    open(path, "w", encoding="utf-8").write("\n".join(L) + "\n")
    print("wrote", path, f"{W}x{H}")
