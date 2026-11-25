#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""원작 HGSS 42번도로(1534x395px, 칸 16px, 가로 시작 5px·세로 시작 8px → 95x24칸)를 본뜬 packages/field/maps/jh-4.map 생성기.
입력: r42-kmeans.txt (칸마다 14색 k-means 묶음 글자).
  A 나무  B·K 물  C 모래길  E·F·L·I 연한 풀  M 짙은 풀(오른쪽 풀숲 외에는 풀)  D·H 동굴 입구  G·J·N 갈색 산(G·J = 벽 줄무늬, N = 윗면)
사용: python3 docs/mockups/jh-4-gen/gen_jh4.py packages/field/maps/jh-4.map
원작 좌표 (x, y) -> 지도 좌표 (x + LX, y + TY). 가장자리를 닫으려고 사방에 나무 여백을 덧붙인다.
"""
import sys, os

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "jh-gen"))
from trees import place_trees  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1]
OW, OH = 95, 24
LX, RX, TY, BY = 2, 3, 2, 2
W, H = OW + LX + RX, OH + TY + BY
raw = [l.rstrip("\n") for l in open(os.path.join(HERE, "r42-kmeans.txt"), encoding="utf-8")]
assert len(raw) == OH and all(len(r) == OW for r in raw)
HMAX = 9


def X(x):
    return x + LX


def Y(y):
    return y + TY


def inb(x, y):
    return 0 <= x < W and 0 <= y < H


# ---- 1) 분류 격자(확장 좌표) ----
cls = [["A"] * W for _ in range(H)]
for y in range(OH):
    for x in range(OW):
        cls[Y(y)][X(x)] = raw[y][x]

# 원작 왼쪽 끝 게이트(청록 지붕)가 있던 자리와 여기저기 흩어진 짙은 풀 조각은 정리한다
for y in range(9, 12):
    for x in range(0, 3):
        cls[Y(y)][X(x)] = "A"
for y in range(OH):
    for x in range(OW):
        if raw[y][x] == "M" and not (70 <= x <= 83 and 14 <= y <= 16):
            cls[Y(y)][X(x)] = "L"
for y in range(OH):
    for x in range(OW):
        if raw[y][x] in "EFLI" or cls[Y(y)][X(x)] == "L":
            cls[Y(y)][X(x)] = "L"
        if raw[y][x] in "DH":
            cls[Y(y)][X(x)] = "G"          # 산 속 동굴 입구는 건물 그림이 덮는다. 높이는 벽 줄무늬로 계산한다

# ---- 2) 높이(갈색 산): 벽 줄무늬(G·J)가 가로로 4칸 이상 이어진 곳만 벽(face)으로 본다(세로 모서리 J 한 칸 폭은 윗면으로).
# 아래(남)에서 위(북)로 훑으며 벽 덩어리를 만날 때마다 한 단 올린다 ----
heights = [[0] * W for _ in range(H)]
BROWN = "GJN"
face = [[False] * W for _ in range(H)]
for y in range(H):
    x = 0
    while x < W:
        if cls[y][x] in "GJ":
            x0 = x
            while x < W and cls[y][x] in "GJ":
                x += 1
            if x - x0 >= 4:
                for xx in range(x0, x):
                    face[y][xx] = True
        else:
            x += 1
for x in range(W):
    cur = 0
    for y in range(H - 1, -1, -1):
        c = cls[y][x]
        if c in BROWN:
            south_face = y + 1 < H and face[y + 1][x]
            if face[y][x] and not south_face:
                cur = min(cur + 1, HMAX)
            heights[y][x] = max(cur, 1)
        else:
            cur = 0
# 가로 방향 들쭉날쭉 줄이기: 좌우 이웃이 모두 다른 높이로 같으면 그 값으로 맞춘다(원작 세로 줄무늬 벽 때문에 생기는 한 칸 폭 잡음)
for _ in range(2):
    snap = [r[:] for r in heights]
    for y in range(H):
        for x in range(1, W - 1):
            if cls[y][x] in BROWN and snap[y][x - 1] == snap[y][x + 1] != snap[y][x] and cls[y][x - 1] in BROWN and cls[y][x + 1] in BROWN:
                heights[y][x] = snap[y][x - 1]

# ---- 3) 건물 자리 ----
WEST_GATE = (X(3), Y(6))            # routeGate: 막힘 7x4, 통로 x+2~3, 세로로 4칸. 위 끝에서 워프
EAST_GATE = (X(88), Y(7))           # ruinGateSide: 막힘 8x7, 통로 가로로 위에서 둘째·셋째 줄
CAVES = [(16, 8, "w"), (44, 12, "m"), (73, 8, "e")]          # 원작 동굴 입구 (문 칸 = x+1, y+1), 야외 지도에서 cavePassage 로 놓는다
caves = [(X(cx), Y(cy), tag) for cx, cy, tag in CAVES]

g = [["."] * W for _ in range(H)]
V = [[False] * W for _ in range(H)]
for y in range(H):
    for x in range(W):
        c = cls[y][x]
        if c == "A":
            V[y][x] = True
        elif c in "BK":
            g[y][x] = "N"
        elif c == "C":
            g[y][x] = "="
        elif c == "M":
            g[y][x] = ","
        elif c in BROWN:
            g[y][x] = ":"

# 서쪽 게이트 앞 통로(나무를 뚫는다): 게이트 아래에서 모래길까지
for yy in range(WEST_GATE[1], WEST_GATE[1] + 4):
    for xx in range(WEST_GATE[0] - 1, WEST_GATE[0] + 8):
        V[yy][xx] = False
        g[yy][xx] = "."
        heights[yy][xx] = 0
for yy in range(Y(10), Y(12)):
    for xx in (X(5), X(6)):
        V[yy][xx] = False
        g[yy][xx] = "="
        heights[yy][xx] = 0
# 동쪽 게이트
for yy in range(EAST_GATE[1], EAST_GATE[1] + 7):
    for xx in range(EAST_GATE[0], EAST_GATE[0] + 8):
        V[yy][xx] = False
        g[yy][xx] = "."
        heights[yy][xx] = 0
# 동굴 입구 칸(원작 그림이 두 칸 폭): 입구는 산벽 안, 바로 아래(남쪽) 칸은 걸을 수 있는 땅이어야 한다
for (cx, cy, tag) in caves:
    for yy in (cy, cy + 1):
        for xx in (cx, cx + 1):
            V[yy][xx] = False
            g[yy][xx] = "."
    for xx in (cx, cx + 1):                      # 통로가 있는 건물 칸은 아래 땅과 같은 높이(0)여야 걸어 들어간다
        heights[cy][xx] = heights[cy + 1][xx] = 0
    # 문 아래 한 칸은 평지 풀
    below = cy + 2
    if g[below][cx + 1] not in ".=,":
        g[below][cx + 1] = "."
    heights[below][cx + 1] = 0

# 호수 동쪽 둑 세로 벽(원작 J 줄)에 원작처럼 나무 계단이 있던 틈(호수 가 ↔ 동쪽 모래길)을 연다
for yy in (Y(11), Y(12)):
    for xx in (X(66), X(67)):
        g[yy][xx] = "."
        heights[yy][xx] = 0
        V[yy][xx] = False

# 바닥을 높이에 맞춘다(높이가 있으면 ':' 바위 바닥)
for y in range(H):
    for x in range(W):
        if heights[y][x] > 0 and g[y][x] in ".=,":
            g[y][x] = ":"
        if heights[y][x] > 0 and V[y][x]:
            V[y][x] = False
            g[y][x] = ":"
        if heights[y][x] == 0 and g[y][x] == ":":
            g[y][x] = "."

# ---- 4) 나무 막힘 칸 ----
reserved = set()


def reserve(x0, x1, y0, y1):
    for yy in range(y0, y1 + 1):
        for xx in range(x0, x1 + 1):
            reserved.add((xx, yy))


reserve(WEST_GATE[0] - 1, WEST_GATE[0] + 8, WEST_GATE[1], WEST_GATE[1] + 6)
reserve(EAST_GATE[0], EAST_GATE[0] + 7, EAST_GATE[1], EAST_GATE[1] + 6)
for (cx, cy, tag) in caves:
    reserve(cx - 1, cx + 2, cy, cy + 3)


def can_fill(a, b):
    return g[b][a] == "." and not any((dx or dy) and inb(a + dx, b + dy) and g[b + dy][a + dx] in "=" for dx in (-1, 0, 1) for dy in (-1, 0, 1))


pre = set()                                      # 가장자리 여백은 2x2 로 미리 깐다(W·H 가 짝수)
for y in range(H):
    for x in range(W):
        if x < 2 or x >= W - 2 or y < 2 or y >= H - 2:
            pre.add((x, y))
            V[y][x] = True
tb = place_trees(W, H, V, can_fill, reserved, pre)
out = [r[:] for r in g]
for y in range(H):
    for x in range(W):
        if tb[y][x]:
            out[y][x] = "T"
            heights[y][x] = 0
        elif out[y][x] == "." and V[y][x]:
            out[y][x] = "."

edge_fix = []

# ---- 5) 건물·장식 ----
building_lines = [f"building: routeGate {WEST_GATE[0]},{WEST_GATE[1]}", f"building: ruinGateSide {EAST_GATE[0]},{EAST_GATE[1]}"]
warp_lines = [
    f"warp: {WEST_GATE[0] + 2},{WEST_GATE[1]} -> jh-3 17,8 down",
    f"warp: {WEST_GATE[0] + 3},{WEST_GATE[1]} -> jh-3 18,8 down",
]
warp_lines += [f"warp: {EAST_GATE[0] + 7},{EAST_GATE[1] + 2} -> jh-5 26,87 up", f"warp: {EAST_GATE[0] + 7},{EAST_GATE[1] + 3} -> jh-5 27,87 up"]
CAVE_DOOR = {"w": (29, 31), "m": (51, 31), "e": (76, 29)}       # gen_jh4_cave.py 의 DOORS 와 같다
for (cx, cy, tag) in caves:
    building_lines.append(f"building: cavePassage {cx},{cy}")
    warp_lines.append(f"warp: {cx + 1},{cy} -> jh-4-cave {CAVE_DOOR[tag][0]},{CAVE_DOOR[tag][1] + 1} down")
signs = [
    (X(8), Y(13), "42번도로. 서쪽 게이트는 알프의 유적 북쪽으로 이어진다. 산 속에는 폭포가 흐르는 큰 동굴이 있다."),
    (X(13), Y(9), "몰타르산. 왼쪽 입구에서 산 속 폭포 동굴로 들어간다."),
    (X(70), Y(9), "몰타르산. 오른쪽 입구도 같은 동굴로 이어진다."),
    (X(82), Y(9), "동쪽 ↔ 은빛산."),
]
for (sx, sy, _t) in signs:
    out[sy][sx] = "S"
    heights[sy][sx] = 0

rows = ["".join(r) for r in out]
hrows = ["".join(str(v) for v in r) for r in heights]
header = f"""# HGSS 42번도로(연두 ④)를 원작 그림(1534x395px, 16px 칸·시작 5,8px → 95x24칸)에서 칸마다 읽어 본뜬 지도({W}x{H}칸). 사방 나무 여백(왼쪽·오른쪽 {LX}·{RX}열, 위 {TY}·아래 {BY}줄)을 덧붙였다.
# 갈색 산은 벽 줄무늬 덩어리를 셀 때마다 한 단 올라가는 높이층으로 근사했다(오를 수 없는 풍경, 걸어서 닿는 곳은 아래 땅과 세 동굴 입구뿐). 호수 두 개는 파도타기로 건넌다(원작과 같음).
# 왼쪽·가운데·오른쪽 동굴 입구는 모두 같은 안쪽 지도(jh-4-cave)로 이어진다. 동쪽 게이트는 ⑤ 은빛산(jh-5)으로 이어진다.
id: jh-4
name: 연두 ④ 42번도로
region: yd
section: 10
surf: yes
start: {X(9)},{Y(12)}
legend: T = treeHgss
legend: . = grassHgss
legend: N = sea
legend: = = beachHgss
{chr(10).join(building_lines)}
{chr(10).join(warp_lines)}
{chr(10).join(f"sign: {sx},{sy} {t}" for (sx, sy, t) in signs)}
ground:
"""
with open(OUT, "w", encoding="utf-8") as f:
    f.write(header)
    f.write("\n".join(rows) + "\n")
    f.write("end\nheight:\n")
    f.write("\n".join(hrows) + "\n")
    f.write("end\n")
print("wrote", OUT, f"{W}x{H}", "trees:", sum(sum(1 for v in r if v) for r in tb) // 4, "edge_fix:", len(edge_fix), "hmax:", max(max(r) for r in heights))
