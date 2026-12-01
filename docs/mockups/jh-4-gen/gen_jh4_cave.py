#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""원작 HGSS 몰타르산 입구 방(1424x820px, 칸 16px, 시작 (15,10)px → 88x50칸)을 본뜬 packages/field/maps/jh-4-cave.map 생성기.
입력: mortar-kmeans.txt (칸 분류: # 검정 바깥, e·j 갈색 벽, h 오른쪽 테두리, . 바닥, ~ 물, w 폭포 거품, b 밝은 계단 불빛).
사용: python3 docs/mockups/jh-4-gen/gen_jh4_cave.py packages/field/maps/jh-4-cave.map
"""
import sys, os
from collections import deque

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1]
raw = [l.rstrip("\n") for l in open(os.path.join(HERE, "mortar-kmeans.txt"), encoding="utf-8")]
H, W = len(raw), len(raw[0])
assert all(len(r) == W for r in raw)

# 종류: R 벽, . 바닥, ~ 물
t = [["R"] * W for _ in range(H)]
for y in range(H):
    for x in range(W):
        c = raw[y][x]
        if c in ".b":
            t[y][x] = "."
        elif c in "~w":
            t[y][x] = "~"
        else:
            t[y][x] = "R"

# 원작 문 자리('#' 로 읽힌 어두운 입구): 위 (40,3)=위층(준비 중), 가운데 아래 (51,31), 오른쪽 (76,29), 왼쪽 (29,31)
DOORS = {"w": (29, 31), "m": (51, 31), "e": (76, 29)}
TOPDOOR = (40, 3)


def carve(x0, x1, y0, y1, ch="."):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            t[y][x] = ch


# 물가 가장자리: 물과 바닥 사이에 낀 짧은 벽 줄(원작 모래 테두리, 1~3칸)은 바닥으로 이어 준다
snap = [r[:] for r in t]
for y in range(1, H - 1):
    x = 0
    while x < W:
        if snap[y][x] == "R" and raw[y][x] in "ej":
            x0 = x
            while x < W and snap[y][x] == "R" and raw[y][x] in "ej":
                x += 1
            n = x - x0
            if 1 <= n <= 3 and x0 > 0 and x < W:
                a, b = snap[y][x0 - 1], snap[y][x]
                if (a == "~" and b == ".") or (a == "." and b == "~"):
                    for xx in range(x0, x):
                        t[y][xx] = "."
        else:
            x += 1

# 문 앞 바닥을 확보한다(문 칸 + 아래 두 칸)
for tag, (dx, dy) in DOORS.items():
    carve(dx, dx, dy, dy + 2)
carve(TOPDOOR[0], TOPDOOR[0], TOPDOOR[1], TOPDOOR[1] + 1, "R")           # 위쪽 문은 막아 둔다

# 오른쪽 방과 아래 길을 잇는 계단(원작 오른쪽 방 아래 나무 계단): 세로 통로
carve(76, 77, 29, 46)
carve(53, 77, 45, 46)
carve(50, 52, 45, 46)

# 폭포: 가운데 통로 x33~47, 5줄(y21~25) + 거품 한 줄(y26)
FALL = (33, 47, 21, 25)
FOAM_Y = 26
for y in range(FALL[2], FALL[3] + 1):
    for x in range(FALL[0], FALL[1] + 1):
        t[y][x] = "W"
for x in range(FALL[0], FALL[1] + 1):
    t[FOAM_Y][x] = "w"
# 폭포 양옆은 벽(거품 줄도 양옆 벽)
for y in range(FALL[2], FOAM_Y + 1):
    for x in (FALL[0] - 1, FALL[1] + 1):
        t[y][x] = "R"
# 폭포 위·아래 물은 폭 15칸으로 이어진다
for y in list(range(15, FALL[2])) + list(range(FOAM_Y + 1, 36)):
    for x in range(FALL[0], FALL[1] + 1):
        t[y][x] = "~"

# 시작 칸(왼쪽 아래 방 입구 앞)
START = (DOORS["w"][0], DOORS["w"][1] + 2)

# 벽 장식: 남쪽이 바닥·물이면 발치 F, 그 위 같은 벽이면 윗줄 H
g = [r[:] for r in t]
for y in range(H - 1):
    for x in range(W):
        if t[y][x] == "R" and t[y + 1][x] in ".~":
            g[y][x] = "F"
for y in range(1, H):
    for x in range(W):
        if g[y][x] == "F" and g[y - 1][x] == "R":
            g[y - 1][x] = "H"

# 바깥 가장자리: 바닥·물이 닿으면 막는다
for y in range(H):
    for x in range(W):
        if (x in (0, W - 1) or y in (0, H - 1)) and g[y][x] in ".~":
            g[y][x] = "R"

# 줍기 아이템(원작 아이템 볼 자리를 옮겼다: 위 왼쪽 방 몬스터볼 ≒ (30,17), 오른쪽 가운데 ≒ (63,29), 위 오른쪽 방 사다리 근처)
PICKUPS = [
    (30, 17, "mortar-ultra-ball", "ultra-ball", 1),
    (62, 28, "mortar-max-potion", "max-potion", 1),
]

# 바닥에 겹치는 물체 자리 보정: 줍기 칸은 바닥
for (x, y, *_r) in PICKUPS:
    if g[y][x] not in ".":
        g[y][x] = "."

# 시작 칸·문 앞이 바닥인지 확인용 BFS(물도 걷는 칸)
def walk(x, y):
    return g[y][x] in ".~"


def reach(sx, sy):
    seen = {(sx, sy)}
    q = deque([(sx, sy)])
    while q:
        cx, cy = q.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = cx + dx, cy + dy
            if 0 <= nx < W and 0 <= ny < H and (nx, ny) not in seen and walk(nx, ny):
                seen.add((nx, ny))
                q.append((nx, ny))
    return seen


seen = reach(*START)
for tag, (dx, dy) in DOORS.items():
    print("door", tag, (dx, dy), "reachable" if (dx, dy) in seen else "NOT reachable")
for (x, y, i, *_r) in PICKUPS:
    print("pickup", i, (x, y), "reachable" if (x, y) in seen else "north/unreachable")

rows = ["".join(r) for r in g]
warps = []
arrive = {"w": "jh-4 19,12", "m": "jh-4 47,16", "e": "jh-4 76,12"}      # 야외 지도 동굴 문 앞(gen_jh4.py 의 cavePassage 위치와 맞춘다)
for tag, (dx, dy) in DOORS.items():
    warps.append(f"warp: {dx},{dy} -> {arrive[tag]} down")
header = f"""# HGSS 몰타르산 입구 방(연두 ④ 안쪽)을 원작 그림(1424x820px, 16px 칸·시작 15,10px → 88x50칸)에서 읽어 본뜬 지도({W}x{H}칸). 가운데 큰 폭포가 위·아래 호수를 가른다.
# 폭포 칸(W)·거품(w)은 막혀 있고, 파도타기로 폭포 아래 물에서 위(북)를 보고 A 를 누르면 폭포오르기 뱃지·기술로 올라간다(지도 waterfall 줄). 위쪽 호수에는 줍기 아이템이 있다.
# 원작 아래쪽 계단 불빛 출구(아래 동굴)와 위쪽 문은 아직 없다(준비 중).
id: jh-4-cave
name: 연두 ④ 몰타르산 입구
region: yd
section: 11
indoor: yes
surf: yes
start: {START[0]},{START[1]}
legend: . = caveFloor
legend: R = caveWall
legend: H = caveWallTop
legend: F = caveWallFoot
legend: N = sea
legend: W = fallBody
legend: w = fallFoam
{chr(10).join(warps)}
waterfall: {FALL[0]},{FALL[2]}-{FALL[1]},{FOAM_Y}
{chr(10).join(f"pickup: {x},{y} {i} {it} {q}" for (x, y, i, it, q) in PICKUPS)}
ground:
"""
with open(OUT, "w", encoding="utf-8") as f:
    f.write(header)
    f.write("\n".join(r.replace("~", "N") for r in rows) + "\n")
    f.write("end\n")
print("wrote", OUT, f"{W}x{H}")
