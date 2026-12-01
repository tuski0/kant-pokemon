#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""원작 HGSS 알프의 유적 바깥(624x832px = 39x52칸)을 본뜬 packages/field/maps/jh-3.map 생성기.
입력: ruins-kmeans.txt (칸마다 16색 k-means 묶음 글자. G·T = 나무). 나머지(건물·길·물·산·표지판)는 이 파일에 원작 칸 좌표로 적었다.
사용: python3 docs/mockups/jh-3-gen/gen_jh3.py packages/field/maps/jh-3.map
원작 좌표 (x, y) -> 지도 좌표 (x + LX, y). 동쪽 게이트가 원작 그림 밖으로 이어지므로 오른쪽에 나무 칸을 더한다.
"""
import sys, os

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1]
OW, H = 39, 52
LX = 1
W = 50
raw = [l.rstrip("\n") for l in open(os.path.join(HERE, "ruins-kmeans.txt"), encoding="utf-8")]
assert len(raw) == H and all(len(r) == OW for r in raw)


def X(x):
    return x + LX


def inb(x, y):
    return 0 <= x < W and 0 <= y < H


# ---- 1) 나무가 보이는 칸 V ----
V = [[False] * W for _ in range(H)]
for y in range(H):
    for x in range(W):
        ox = x - LX
        if ox < 0 or ox >= OW:
            V[y][x] = True                   # 덧붙인 왼쪽·오른쪽 열은 숲
        else:
            V[y][x] = raw[y][ox] in "GT"


def clear_v(x0, x1, y0, y1):                 # 원작 좌표
    for y in range(y0, y1 + 1):
        for x in range(X(x0), X(x1) + 1):
            if inb(x, y):
                V[y][x] = False


# 건물·게이트·산 자리에는 나무를 두지 않는다
clear_v(14, 21, 0, 7)                         # 북쪽 게이트
clear_v(35, 42, 28, 34)                       # 동쪽 게이트
for yy in range(23, 28):                      # 게이트 지붕 위는 숲으로 메운다(원작은 지붕 바로 위까지 나무)
    for xx in range(X(35), X(42) + 1):
        V[yy][xx] = True
PLATEAUS = [(4, 9, 22, 27), (4, 9, 38, 43), (33, 40, 39, 47)]   # 갈색 산 자리: x0, x1, y0, y1 (원작 좌표, 둥근 산 건물이 덮는 곳)
for (x0, x1, y0, y1) in PLATEAUS:
    clear_v(x0, x1, y0, y1)

BOT0, BOT1 = 4, 36                             # 아래 두 줄에서 강제로 깔 열 범위(짝수 폭)
for yy in (H - 4, H - 3, H - 2, H - 1):
    for xx in range(BOT0, BOT1):
        V[yy][xx] = False

# ---- 2) 바닥 글자 ----
g = [["."] * W for _ in range(H)]


def put(x, y, ch):                           # 원작 좌표
    g[y][X(x)] = ch


def fill(x0, x1, y0, y1, ch):                # 원작 좌표
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            put(x, y, ch)


# 길(밝은 모래): 원작 그림에서 눈으로 읽은 사각형(원작 좌표 x0, x1, y0, y1)
PATHS = [
    (17, 19, 8, 17), (15, 20, 8, 8),                    # 게이트 아래에서 내려오는 가운데 길
    (22, 25, 19, 24), (23, 25, 25, 27),                 # 이끼 방 오른쪽 길
    (17, 19, 25, 30), (17, 30, 27, 28),                 # 가운데 아래 가로 길
    (28, 31, 24, 26), (27, 34, 29, 32),                 # 연구소 아래·동쪽 게이트로 가는 길
]
for (x0, x1, y0, y1) in PATHS:
    fill(x0, x1, y0, y1, "u")
# 물
fill(8, 9, 15, 16, "N")
fill(4, 9, 17, 21, "N")
fill(18, 30, 36, 37, "N")
# 풀숲(야생): 원작 그림에서 짙은 녹색 덤불로 보이는 곳 4군데(원작 좌표). 2026-11-25 색 분류로 읽음. 지도 글자 ',' = 야생(서버 ENCOUNTERS[9])
TALL_GRASS = [(21, 22, 10, 10), (21, 22, 21, 24), (4, 10, 36, 37), (9, 11, 45, 46)]
for (x0, x1, y0, y1) in TALL_GRASS:
    clear_v(x0, x1, y0, y1)
    fill(x0, x1, y0, y1, ",")
height = [[0] * W for _ in range(H)]
# 위쪽 게이트 자리(가려지는 칸은 막힌 바닥)
for y in range(0, 4):
    for x in range(X(14), X(21) + 1):
        g[y][x] = "B"
# 표지판(원작 석판 자리)
for (x, y) in [(16, 9), (16, 24), (28, 25), (30, 29)]:
    put(x, y, "S")

# ---- 3) 건물 ----
BUILDINGS = [
    # (id, 막힘 영역 왼쪽 위 원작 x, y, w, h)  문 칸 = 영역 안 상대 좌표 door
    ("routeGate", 14, 4, 7, 4, None, None, None),          # 북쪽 게이트: 42번도로 서쪽 게이트(jh-4)와 워프로 이어진다
    ("ruinGateSide", 35, 28, 8, 7, None, None, None),
    ("ruinDome", 21, 5, 5, 5, (2, 4), "안쪽 방(준비 중)", "jh-3-room-1"),
    ("ruinOpenA", 26, 9, 5, 5, (2, 4), "안쪽 방(준비 중)", "jh-3-room-2"),
    ("ruinPlainA", 5, 9, 5, 5, None, None, None),
    ("ruinDoor", 10, 13, 5, 5, (2, 4), "알프 퍼즐 방", "jh-3-puzzle-aerodactyl"),
    ("ruinOpenB", 21, 13, 5, 5, (2, 4), "안쪽 방(준비 중)", "jh-3-room-4"),
    ("ruinMoss", 15, 19, 6, 5, (3, 4), "안쪽 방(준비 중)", "jh-3-room-5"),
    ("ruinDome", 10, 23, 5, 5, (2, 4), "안쪽 방(준비 중)", "jh-3-room-6"),
    ("ruinPlainB", 3, 30, 5, 5, None, None, None),
    ("ruinOpenC", 10, 30, 5, 5, (2, 4), "안쪽 방(준비 중)", "jh-3-room-7"),
    ("ruinDoor", 21, 30, 5, 5, (2, 4), "알프 퍼즐 방", "jh-3-puzzle-kabuto"),
    ("ruinLab", 27, 20, 4, 4, (2, 3), "알프 연구소", "jh-3-lab"),
    ("ruinOpenD", 26, 42, 5, 5, (2, 4), "안쪽 방(준비 중)", "jh-3-room-9"),
    ("ruinPlainC", 21, 45, 5, 5, None, None, None),
    ("ruinDome", 21, 38, 5, 5, (2, 4), "안쪽 방(준비 중)", "jh-3-room-10"),
    ("ruinDome", 10, 38, 5, 5, (2, 4), "안쪽 방(준비 중)", "jh-3-room-11"),
    ("ruinMountainCave", 4, 22, 6, 6, (3, 5), "갈색 산 동굴(준비 중)", "jh-3-cave-w1"),
    ("ruinMountainCave", 4, 38, 6, 6, (3, 5), "갈색 산 동굴(준비 중)", "jh-3-cave-w2"),
    ("ruinMountainBig", 33, 39, 8, 9, None, None, None),
]
building_lines, door_lines = [], []
for (bid, bx, by, bw, bh, door, dname, dmap) in BUILDINGS:
    building_lines.append(f"building: {bid} {X(bx)},{by}")
    if bid != "caveBrown":
        for y in range(by, by + bh):
            for x in range(bx, bx + bw):
                if g[y][X(x)] in "TNu":
                    g[y][X(x)] = "."
        # 건물 막힘 칸 바닥은 풀(황토) 글자여야 한다
        for y in range(by, by + bh):
            for x in range(bx, bx + bw):
                if g[y][X(x)] not in ":S":
                    g[y][X(x)] = "."
    if door:
        door_lines.append(f"door: {X(bx + door[0])},{by + door[1]} -> {dmap} {dname}")

# 프테라 퍼즐 방(서쪽 연못 옆 보라 문 건물, 문 (13,17))은 원작처럼 파도타기로만 들어간다(2026-12-01):
# 문 앞 땅 (13,18) 한 칸만 남기고 둘레(서·남·동)를 서쪽 연못 (10,18) 과 이어진 물 'U' 자로 바꾼다. 연못에서 파도타기로 (12,18) 까지 와서 (13,18) 에 내려 문으로 들어가고, 나올 때도 그 칸이다.
# 걸어서는 (13,18) 의 사방(문·물 3칸)으로 닿을 수 없다. 이 칸 바로 옆 줍기 아이템(12,19)은 (11,20) 으로 옮겼다.
for (wx, wy) in [(11, 18), (12, 18), (12, 19), (13, 19), (14, 19), (14, 18)]:
    g[wy][wx] = "N"

# ---- 4) 나무 막힘 칸(2x2) ----
# 산 칸 옆에서는 나무 그림이 왼쪽·위로 튀어나와 산 가장자리에 붙는다(원작도 산과 숲 사이가 벌어지지 않는다)
MT = set()
for (x0, x1, y0, y1) in PLATEAUS:
    for yy in range(y0, y1 + 1):
        for xx in range(X(x0), X(x1) + 1):
            MT.add((xx, yy))


def vget(x, y):
    if (x, y) in MT:
        return True
    if x < 0 or y < 0:
        return True
    if x >= W or y >= H:
        return False
    return V[y][x]


# 나무 그림은 왼쪽으로 반 칸 튀어나오므로 왼쪽 이웃이 나무가 아니어도 숲 가장자리 칸에 놓는다(원작은 건물·길 바로 옆까지 숲이 붙는다)
F = [[V[y][x] and vget(x, y - 1) and vget(x, y - 2) for x in range(W)] for y in range(H)]


def tile(dx, dy):
    blocked = [[False] * W for _ in range(H)]
    ys = range(H) if dy > 0 else range(H - 1, -1, -1)
    xs = list(range(W)) if dx > 0 else list(range(W - 1, -1, -1))
    for y in ys:
        for x in xs:
            if F[y][x] and not blocked[y][x]:
                cells = [(x, y), (x + dx, y), (x, y + dy), (x + dx, y + dy)]
                if all(inb(a, b) and F[b][a] and not blocked[b][a] for a, b in cells):
                    for a, b in cells:
                        blocked[b][a] = True
    return blocked


tilings = [tile(1, 1), tile(-1, 1), tile(1, -1), tile(-1, -1)]
tree_block = [[False] * W for _ in range(H)]
seen = set()
for y in range(H):
    for x in range(W):
        if F[y][x] and (x, y) not in seen:
            comp, stack = [], [(x, y)]
            seen.add((x, y))
            while stack:
                cx, cy = stack.pop()
                comp.append((cx, cy))
                for ddx, ddy in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
                    n = (cx + ddx, cy + ddy)
                    if inb(*n) and F[n[1]][n[0]] and n not in seen:
                        seen.add(n)
                        stack.append(n)

            def score(t):
                covered = sum(1 for a, b in comp if t[b][a])
                edge_left = sum(1 for a, b in comp if not t[b][a] and (a in (0, W - 1) or b in (0, H - 1)))
                return covered - 1000 * edge_left
            best = max(tilings, key=score)
            for a, b in comp:
                if best[b][a]:
                    tree_block[b][a] = True

reserved = set()
for (bid, bx, by, bw, bh, door, dname, dmap) in BUILDINGS:
    for y in range(by, by + bh + 1):          # 막힘 영역과 문 앞 한 줄만 비운다(원작은 건물 바로 옆까지 숲이 붙는다)
        for x in range(X(bx), X(bx) + bw):
            reserved.add((x, y))

left = [(x, y) for y in range(H - 1, -1, -1) for x in range(W - 1, -1, -1) if F[y][x] and not tree_block[y][x]]
for (x, y) in left:
    if tree_block[y][x]:
        continue
    best_c, best_n = None, -1
    for x0 in (x - 1, x):
        for y0 in (y - 1, y):
            cells = [(x0, y0), (x0 + 1, y0), (x0, y0 + 1), (x0 + 1, y0 + 1)]
            ok, nF = True, 0
            for a, b in cells:
                if not inb(a, b) or tree_block[b][a] or (a, b) in reserved:
                    ok = False
                    break
                if F[b][a]:
                    nF += 1
                elif g[b][a] not in ".":
                    ok = False
                    break
            if ok and nF > best_n:
                best_c, best_n = cells, nF
    if best_c:
        for a, b in best_c:
            tree_block[b][a] = True

# 아래 가장자리 두 줄은 나무 그림 윗부분이 안 읽혀서(칸 분류가 H·M) 강제로 2x2 나무 줄을 놓는다
for x in range(BOT0, BOT1, 2):                  # 가운데 구간은 짝수 폭이라 빈틈 없이 2x2 로 깐다
    for a in (x, x + 1):
        tree_block[H - 2][a] = True
        tree_block[H - 1][a] = True

out = [r[:] for r in g]
for y in range(H):
    for x in range(W):
        if tree_block[y][x]:
            out[y][x] = "T"
            height[y][x] = 0

# 맨 아래 줄이 비고 그 위 두 줄이 나무 한 덩어리면, 덩어리를 한 줄 내려 가장자리를 닫는다(나무 그림이 위로 튀어나와 보이는 모양은 같다)
for x in range(W - 1):
    if all(out[H - 1][a] not in "T" for a in (x, x + 1)) and all(out[b][a] == "T" for a in (x, x + 1) for b in (H - 3, H - 2)):
        for a in (x, x + 1):
            out[H - 3][a] = "."
            out[H - 1][a] = "T"

# 가장자리: 걸을 수 있는 칸이 남으면 막힌 바닥으로
edge_fix = 0
for y in range(H):
    for x in range(W):
        if (x in (0, W - 1) or y in (0, H - 1)) and out[y][x] in ".u":
            out[y][x] = "B"
            edge_fix += 1

# 바위깨기 바위: 원작 그림의 작은 둥근 바위(갈색 4단계 색 덩어리, 13x14px)를 색으로 찾아 칸으로 옮긴 지도 좌표(2026-11-25). 걸을 수 있는 칸에 놓이도록 한 칸 안팎으로 맞췄다.
ROCKS = [(14, 10), (26, 18), (27, 22), (27, 25), (24, 26), (23, 26), (27, 26), (31, 32), (30, 34), (31, 34), (32, 34),
         (10, 35), (11, 35), (22, 43), (21, 43), (12, 44), (14, 44), (9, 46), (14, 46), (10, 47), (12, 47), (16, 47), (9, 14)]
# 줍기 아이템(고정 위치, 계정당 한 번): 원작 위치 설명(포션=북동 건물 남쪽 왼쪽 벽, 그레이트볼=남쪽 입구 근처 돌덩이, 알굵은버섯·이상한사탕·상급상처약)을 따랐다.
# 이 게임에 없는 알굵은버섯·이상한사탕 자리에는 만병통치제·좋은상처약을 둔다(입력 횟수 경제를 해치는 레벨업 사탕은 만들지 않는다).
PICKUPS = [
    (27, 14, "alph-potion", "potion", 1),
    (25, 44, "alph-great-ball", "great-ball", 1),
    (11, 20, "alph-full-heal", "full-heal", 1),
    (13, 8, "alph-super-potion", "super-potion", 1),
    (10, 14, "alph-hyper-potion", "hyper-potion", 1),
]
prop_lines = [f"rock: {x},{y}" for (x, y) in ROCKS] + [f"pickup: {x},{y} {i} {it} {q}" for (x, y, i, it, q) in PICKUPS]

rows = ["".join(r) for r in out]
hrows = ["".join(str(v) for v in r) for r in height]
header = f"""# HGSS 알프의 유적 바깥(연두 ③)을 원작 그림(624x832px = 39x52칸)에서 읽어 본뜬 지도({W}x{H}칸). 왼쪽 {LX}열·오른쪽 10열은 숲(동쪽 게이트가 원작 그림 밖으로 이어져서 더했다).
# 건물 그림은 HGSS 건물 시트의 유적 방 5종(문/무문/돔/기둥/이끼)·연구소·청록 게이트. 나무는 칸 분류로 읽어 2x2 막힘 칸으로 놓았다. 갈색 산은 높이 1 의 바위 바닥(오를 수 없음).
# 바위깨기 바위(rock:)와 고정 위치 줍기(pickup:)는 생성기의 ROCKS·PICKUPS 목록. 아직 없는 것: 지붕 위 이끼·금 간 무늬 덧그림, 돌 장식, 퍼즐 방 안쪽, 연구원, 북쪽 연결.
id: jh-3
name: 연두 ③ 알프의 유적
region: yd
section: 9
surf: yes
start: {X(18)},12
legend: T = treeHgss
legend: . = ruinGround
legend: B = ruinGroundBlock
legend: N = sea
legend: u = beachHgss
{chr(10).join(building_lines)}
{chr(10).join(door_lines)}
{chr(10).join(prop_lines)}
warp: {X(42)},30 -> jh-2 5,11 down
warp: {X(42)},31 -> jh-2 6,11 down
warp: {X(14) + 2},4 -> jh-4 4,13 right
warp: {X(14) + 3},4 -> jh-4 4,14 right
sign: {X(16)},9 알프의 유적. 오랜 세월 이 자리를 지켜 온 돌 방들이 모여 있다.
sign: {X(16)},24 알프의 유적 한가운데. 둘러싼 방마다 입구가 다르다.
sign: {X(28)},25 알프 연구소는 이 앞 파란 지붕 건물이다.
sign: {X(30)},29 동쪽 ↔ 32번도로. 북쪽 ↔ 42번도로.
ground:
"""
with open(OUT, "w", encoding="utf-8") as f:
    f.write(header)
    f.write("\n".join(rows) + "\n")
    f.write("end\nheight:\n")
    f.write("\n".join(hrows) + "\n")
    f.write("end\n")
print("wrote", OUT, f"{W}x{H}", "trees:", sum(sum(1 for v in r if v) for r in tree_block) // 4, "edge_fix:", edge_fix)
