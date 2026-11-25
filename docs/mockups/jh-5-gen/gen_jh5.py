#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""연두 ⑤ 높은 산 정상(jh-5, HGSS 은빛산 겉 지도 셋을 위아래로 이은 근사)을 만드는 생성기.
원작: Mt. Silver Lower Mountainside(416x630px 풀숲·절벽 줄) → Upper Mountainside(896x883px, 눈 덮인 겹겹 단, 동굴 입구 3곳) → Summit(640x480px, 눈 덮인 계단 길).
원작 그림에서 단(terrace) 수·눈 경계·동굴 입구 수·풀숲 위치·정상 계단을 읽어, 우리 높이층(0~9)의 지그재그 단으로 옮겼다(원작을 칸 단위로 복제하지는 않았다).
사용: python3 docs/mockups/jh-5-gen/gen_jh5.py packages/field/maps/jh-5.map
"""
import sys, os

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "jh-gen"))
from trees import place_trees  # noqa: E402

OUT = sys.argv[1]
W, H = 56, 96


def inb(x, y):
    return 0 <= x < W and 0 <= y < H


# 단 표: (높이, 첫 줄, 마지막 줄, x0, x1, 아래 단으로 내려가는 계단 x 시작(3칸 폭), 눈 여부)
# 단의 마지막 두 줄이 벽면(위 줄 top, 발치 foot)이 되고, 그 아래 줄은 한 단 낮은 단의 바닥이다.
TERRACES = [
    (9, 2, 9, 18, 37, 26, True),
    (8, 10, 19, 12, 43, 14, True),
    (7, 20, 29, 8, 47, 38, True),
    (6, 30, 39, 6, 49, 10, True),
    (5, 40, 49, 4, 51, 42, True),
    (4, 50, 59, 2, 53, 8, True),
    (3, 60, 67, 2, 53, 44, False),
    (2, 68, 75, 2, 53, 8, False),
    (1, 76, 83, 2, 53, 44, False),
    (0, 84, 93, 2, 53, -1, False),
]

g = [["T"] * W for _ in range(H)]       # T = 나무(막힘)로 시작
height = [[0] * W for _ in range(H)]
snow = [[False] * W for _ in range(H)]
for (h, y0, y1, x0, x1, sx, sn) in TERRACES:
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            g[y][x] = "q" if sn else (":" if h > 0 else ".")
            height[y][x] = h
            snow[y][x] = sn
    if sx >= 0:                              # 계단: 벽면 두 줄을 계단으로 바꾼다
        for y in (y1 - 1, y1):
            for x in range(sx, sx + 3):
                g[y][x] = "^"

# 풀숲(야생): 아래 산허리 = 풀숲(,), 눈 쌓인 위 산허리 = 눈 풀숲(;). 원작 그림처럼 단의 한쪽 길을 따라 길게.
GRASS = [
    (3, 61, 65, 4, 22, ","), (2, 69, 73, 30, 50, ","), (1, 77, 81, 5, 25, ","), (0, 86, 91, 30, 50, ","),
    (4, 51, 56, 14, 40, ";"), (5, 41, 46, 8, 36, ";"), (6, 31, 36, 14, 44, ";"), (7, 21, 26, 12, 38, ";"),
]
for (_h, y0, y1, x0, x1, ch) in GRASS:
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if g[y][x] in "q:.":
                g[y][x] = ch

# 단 안에 서 있는 나무(2x2 막힘 + 위 두 줄 그림 자리): (x, y) = 나무 막힘 칸 왼쪽 위 칸
TREE_BLOCKS = [(6, 63), (48, 63), (24, 72), (7, 80), (47, 79), (28, 89), (9, 55), (46, 54), (20, 44), (32, 34), (42, 24), (14, 14), (21, 4)]
V = [[False] * W for _ in range(H)]
for y in range(H):
    for x in range(W):
        if g[y][x] == "T":
            V[y][x] = True
for (bx, by) in TREE_BLOCKS:
    for y in range(by - 2, by + 2):
        for x in range(bx, bx + 2):
            if inb(x, y):
                V[y][x] = True
    for y in (by, by + 1):
        for x in (bx, bx + 1):
            g[y][x] = "T"

# 동굴 입구 3곳(원작 위 산허리 입구 셋, 아직 안은 준비 중): (x, 벽 위 줄) — 그 단의 벽면 두 줄을 덮는다
CAVES = [(22, 38), (34, 38), (14, 48)]
for (cx, cy) in CAVES:
    for y in (cy, cy + 1):
        for x in (cx, cx + 1):
            g[y][x] = ":"                    # 건물 칸 바닥은 바위 바닥이어야 한다(그림이 덮는다)

# 남쪽 게이트(④ 동쪽 게이트에서 오는 길): routeGate 막힘 7x4, 통로 x+2~3(세로 4칸). 위 끝에서 워프
GATE = (24, 88)
for y in range(GATE[1], GATE[1] + 4):
    for x in range(GATE[0], GATE[0] + 7):
        g[y][x] = "."
        V[y][x] = False

pre = set()
for y in range(H):
    for x in range(W):
        if x < 2 or x >= W - 2 or y < 2 or y >= H - 2:
            pre.add((x, y))
            V[y][x] = True
            g[y][x] = "T" if (x < 2 or x >= W - 2 or y < 2 or y >= H - 2) else g[y][x]
# 게이트 아래 통로 3칸은 길
for y in range(GATE[1] + 4, H - 2):
    for x in (GATE[0] + 2, GATE[0] + 3):
        g[y][x] = "."
        V[y][x] = False

reserved = set()


def reserve(x0, x1, y0, y1):
    for yy in range(y0, y1 + 1):
        for xx in range(x0, x1 + 1):
            reserved.add((xx, yy))


reserve(GATE[0] - 1, GATE[0] + 8, GATE[1] - 1, GATE[1] + 6)
for (cx, cy) in CAVES:
    reserve(cx - 1, cx + 2, cy, cy + 3)


def can_fill(a, b):
    return False


tb = place_trees(W, H, V, can_fill, reserved, pre)
out = [r[:] for r in g]
for y in range(H):
    for x in range(W):
        if g[y][x] == "T" and not tb[y][x]:
            out[y][x] = "."                      # 나무가 못 된 칸은 걸을 수 있는 땅
            if height[y][x] == 0 and y < 84:
                out[y][x] = "T" if False else "."
        if tb[y][x]:
            out[y][x] = "T"
            if not any(y0 <= y <= y1 and x0 <= x <= x1 for (_h, y0, y1, x0, x1, _sx, _sn) in TERRACES):
                height[y][x] = 0
# 단 밖의 나무로 안 채워진 빈 칸이 걸을 수 있으면 안 된다: 단 밖이면서 나무가 아닌 칸은 막힌 바닥(다시 나무 후보)
for y in range(H):
    for x in range(W):
        inside = any(y0 <= y <= y1 and x0 <= x <= x1 for (_h, y0, y1, x0, x1, _sx, _sn) in TERRACES)
        if not inside and out[y][x] != "T" and not (GATE[1] <= y <= H - 1 and GATE[0] + 2 <= x <= GATE[0] + 3):
            out[y][x] = "T"
            height[y][x] = 0

# 높이 있는 칸의 눈 글자 보정: 단이 눈이면 q, 아니면 :
for y in range(H):
    for x in range(W):
        if out[y][x] == "T":
            continue
        if height[y][x] > 0 and out[y][x] == ".":
            out[y][x] = "q" if snow[y][x] else ":"

# 표지판: 정상(원작 레드가 서 있던 자리) 안내, 게이트 앞 안내
signs = [
    (28, 4, "은빛산 정상. 이 눈 덮인 꼭대기에서 오랜 세월 한 트레이너가 기다렸다고 한다."),
    (GATE[0] + 5, 86, "은빛산. 오르막이 이어진다. 동굴 입구 셋은 아직 들어갈 수 없다."),
]
for (sx, sy, _t) in signs:
    out[sy][sx] = "S"
    height[sy][sx] = height[sy][sx]

building_lines = [f"building: routeGate {GATE[0]},{GATE[1]}"] + [f"building: caveBrown {cx},{cy}" for (cx, cy) in CAVES]
door_lines = [f"door: {cx + 1},{cy + 1} -> jh-5-cave-{i + 1} 은빛산 동굴(준비 중)" for i, (cx, cy) in enumerate(CAVES)]
warp_lines = [
    f"warp: {GATE[0] + 2},{GATE[1]} -> jh-4 96,11 left",
    f"warp: {GATE[0] + 3},{GATE[1]} -> jh-4 96,12 left",
]
PICKUPS = [
    (4, 53, "silver-max-potion", "max-potion", 1),
    (48, 43, "silver-revive", "revive", 1),
    (30, 4, "silver-ultra-ball", "ultra-ball", 2),
]
# 괴력 바위(밀어 길을 연다): 아래 산허리 계단(T2→T3, T0→T1) 위쪽 끝을 가로막는 세 칸. 뒤 칸(위)으로 밀어 지나간다.
BOULDERS = [(44, 65), (45, 65), (46, 65), (44, 81), (45, 81), (46, 81)]
rows = ["".join(r) for r in out]
hrows = ["".join(str(v) for v in r) for r in height]
header = f"""# HGSS 은빛산(연두 ⑤ 높은 산 정상) 근사 지도({W}x{H}칸): 아래 산허리(풀숲·갈색 단) → 위 산허리(눈 덮인 단·동굴 입구 셋) → 정상(눈 덮인 계단 길). 원작 그림 셋(Lower/Upper Mountainside·Summit)을 위아래로 이었다.
# 높이층 1~9 의 지그재그 단이고 계단 '^' 로 한 단씩 오른다. 눈 덮인 단은 바위 그림을 하얗게 칠한 rockFloorSnow(글자 q)다. 동굴 입구 셋은 문만 있다(안은 준비 중). 아래 산허리 계단 위에는 괴력 바위가 길을 막는다.
id: jh-5
name: 연두 ⑤ 은빛산
region: yd
section: 12
start: {GATE[0] + 2},87
legend: T = treeHgss
legend: . = grassHgss
legend: q = rockFloorSnow
legend: ; = snowTallGrass
{chr(10).join(building_lines)}
{chr(10).join(door_lines)}
{chr(10).join(warp_lines)}
{chr(10).join(f"sign: {sx},{sy} {t}" for (sx, sy, t) in signs)}
{chr(10).join(f"pickup: {x},{y} {i} {it} {q}" for (x, y, i, it, q) in PICKUPS)}
{chr(10).join(f"boulder: {x},{y}" for (x, y) in BOULDERS)}
ground:
"""
with open(OUT, "w", encoding="utf-8") as f:
    f.write(header)
    f.write("\n".join(rows) + "\n")
    f.write("end\nheight:\n")
    f.write("\n".join(hrows) + "\n")
    f.write("end\n")
print("wrote", OUT, f"{W}x{H}", "trees:", sum(sum(1 for v in r if v) for r in tb) // 4)
