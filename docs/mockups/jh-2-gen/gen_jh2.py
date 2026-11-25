#!/usr/bin/env python3
"""원작 HGSS 32번도로 칸 분류 격자(r32-classes.txt) -> packages/field/maps/jh-2.map 변환.
분류 글자: . 잔디  , 풀숲  s 모래  B 갈색(언덕·벽)  W 물  P 갈색(부두·바위)  R 회색(그림자·레일)  T 나무
원작 칸 좌표(x,y)는 X(x) 로 확장 좌표(왼쪽 여백 LX 열 추가)로 바꿔 쓴다.
"""
import sys, os, collections

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "r32-classes.txt")
OUT = sys.argv[1]
OW, H = 30, 125
LX, RX = 3, 1            # 왼쪽·오른쪽에 덧붙이는 열 수(나무 짝이 맞게 홀·짝을 고른 값)
W = OW + LX + RX
raw = [list(l.rstrip("\n")) for l in open(SRC)]
assert len(raw) == H and all(len(r) == OW for r in raw)

def ext(c):
    return c if c in "TBW" else "T"

def ext_l(y, r):
    return "T" if 3 <= y <= 12 else ext(r[0])
cls = [[ext_l(y, r)] * LX + r + [ext(r[-1])] * RX for y, r in enumerate(raw)]
g = [r[:] for r in cls]

def X(x):
    return x + LX

def inb(x, y):
    return 0 <= x < W and 0 <= y < H

def fill(x0, x1, y0, y1, ch):          # 원작 x 좌표
    for y in range(y0, y1 + 1):
        for x in range(X(x0), X(x1) + 1):
            g[y][x] = ch

# 0) 꽃밭이 풀숲으로 읽힌 곳(표지판 옆 꽃)은 잔디로
for y in range(5, 8):
    for x in range(4, 15):
        if g[y][X(x)] == ",":
            g[y][X(x)] = "."
for x in range(13, 19):
    if g[15][X(x)] == ",":
        g[15][X(x)] = "."

# 1) 마그넷 레일(y65~68)은 위·아래 행의 땅·물로 채운다
for y in (65, 66):
    g[y] = g[64][:]
for y in (67, 68):
    g[y] = g[69][:]

# 2) 건물 구역은 건물이 그리므로 바닥을 잔디로: 유적 건물(왼쪽 위), 센터(아래)
fill(0, 6, 3, 11, ".")
fill(16, 22, 102, 107, ".")
for (x, y) in [(21, 2), (21, 3), (24, 2), (24, 3)]:   # 가로등 자리
    g[y][X(x)] = "."

# 3) 특수 R 규칙
for x in range(19, 30):
    if g[59][X(x)] == "R":
        g[59][X(x)] = "u"        # 절벽 아래 물가 모래 띠
for x in range(10, 16):
    if g[62][X(x)] == "R":
        g[62][X(x)] = ","        # 풀숲 아래 가장자리

def vote(x, y):
    cnt = collections.Counter()
    near4 = [g[y + dy][x + dx] for dx, dy in [(1, 0), (-1, 0), (0, 1), (0, -1)] if inb(x + dx, y + dy)]
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            if (dx or dy) and inb(x + dx, y + dy):
                c = g[y + dy][x + dx]
                if c not in "RP":
                    cnt[c] += 1
    if "s" in near4:
        return "R"               # 모래 옆 R = 모래 테두리(아래 폭 규칙)
    return cnt.most_common(1)[0][0] if cnt else "."

sand_edge = set()
snap = [r[:] for r in g]
for y in range(H):
    for x in range(W):
        if snap[y][x] in "RP":
            v = vote(x, y)
            if v == "R":
                sand_edge.add((x, y))
                g[y][x] = "."
            else:
                g[y][x] = v

# 3.5) 홀로 떨어진 풀숲 한 칸은 잔디로
snap2 = [r[:] for r in g]
for y in range(H):
    for x in range(W):
        if snap2[y][x] == ",":
            n = sum(1 for dx in (-1, 0, 1) for dy in (-1, 0, 1) if (dx or dy) and inb(x + dx, y + dy) and snap2[y + dy][x + dx] == ",")
            if n <= 1:
                g[y][x] = "."

# 4) 세로 모래길 폭: 'R s R' 로 가운데 한 칸만 모래로 읽힌 곳은 2칸으로
for y in range(H):
    x = 0
    while x < W:
        if g[y][x] == "s":
            x0 = x
            while x < W and g[y][x] == "s":
                x += 1
            if x - x0 == 1:
                vertical = (inb(x0, y - 1) and g[y - 1][x0] == "s") or (inb(x0, y + 1) and g[y + 1][x0] == "s")
                if vertical:
                    if (x0 + 1, y) in sand_edge:
                        g[y][x0 + 1] = "s"
                    elif (x0 - 1, y) in sand_edge:
                        g[y][x0 - 1] = "s"
        else:
            x += 1

for y in range(H):
    for x in range(W):
        if g[y][x] == "s" and not any((dx or dy) and inb(x + dx, y + dy) and g[y + dy][x + dx] == "s" for dx in (-1, 0, 1) for dy in (-1, 0, 1)):
            g[y][x] = "."

# 5) 부두(손으로 지정). 'b' 세로 판자, 'h' 가로 판자
fill(16, 18, 62, 71, "b")
fill(12, 18, 72, 74, "h")
fill(16, 18, 75, 77, "b")
fill(16, 21, 78, 80, "h")
fill(19, 21, 81, 87, "b")

# 6) 나무 막힘 칸: 그림은 막힘 2x2 에서 위 2칸·왼쪽 1칸 튀어나온다 -> 보이는 영역(V)에서 위 2줄·왼쪽 1열을 뺀 곳이 막힘 칸
V = [[g[y][x] == "T" for x in range(W)] for y in range(H)]
def vget(x, y):
    if x < 0 or y < 0:
        return True
    if x >= W or y >= H:
        return False
    return V[y][x]
F = [[V[y][x] and vget(x - 1, y) and vget(x, y - 1) and vget(x, y - 2) for x in range(W)] for y in range(H)]
# 북쪽 출구 오른쪽 벽(원작 x25, y0~5)은 왼쪽 가장자리 크라운 규칙 없이 막힘 칸에 넣는다(출구 폭 4칸을 지킨다)
for y in range(0, 6):
    if V[y][X(25)]:
        F[y][X(25)] = True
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
            comp = []
            stack = [(x, y)]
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

# 예약 칸(나무로 막으면 안 되는 곳): 북쪽 출구·유적 건물과 문 앞 길·센터·동굴·표지판
reserved = set()
def reserve(x0, x1, y0, y1):
    for yy in range(y0, y1 + 1):
        for xx in range(X(x0), X(x1) + 1):
            reserved.add((xx, yy))
reserve(21, 24, 0, 5)
reserve(0, 6, 7, 10)
reserve(0, 7, 11, 11)
reserve(18, 21, 103, 108)
reserve(12, 13, 115, 117)
for (sx, sy) in [(14, 6), (20, 13), (18, 120)]:
    reserve(sx, sx, sy, sy)

def near_v(x, y):
    return any(vget(x + dx, y + dy) and inb(x + dx, y + dy) and V[y + dy][x + dx] for dx in (-1, 0, 1) for dy in (-1, 0, 1))

# 남는 막힘 칸: 숲 경계 한 칸 안쪽에서 2x2 블록으로 확장해 채운다
left = [(x, y) for y in range(H - 1, -1, -1) for x in range(W - 1, -1, -1) if F[y][x] and not tree_block[y][x]]
for (x, y) in left:
    if tree_block[y][x]:
        continue
    best_c, best_n = None, -1
    for x0 in (x - 1, x):
        for y0 in (y - 1, y):
            cells = [(x0, y0), (x0 + 1, y0), (x0, y0 + 1), (x0 + 1, y0 + 1)]
            ok = True
            nF = 0
            for a, b in cells:
                if not inb(a, b) or tree_block[b][a] or (a, b) in reserved:
                    ok = False
                    break
                if F[b][a]:
                    nF += 1
                elif not (g[b][a] in ".T" and near_v(a, b)):
                    ok = False
                    break
            if ok and nF > best_n:
                best_c, best_n = cells, nF
    if best_c:
        for a, b in best_c:
            tree_block[b][a] = True
for y in range(H):
    for x in range(W):
        if g[y][x] == "T" and not tree_block[y][x]:
            g[y][x] = "."
        if tree_block[y][x]:
            g[y][x] = "T"

# 7) 글자로 변환
out = [[" "] * W for _ in range(H)]
height = [[0] * W for _ in range(H)]
for y in range(H):
    for x in range(W):
        c = g[y][x]
        if tree_block[y][x]:
            out[y][x] = "T"
        elif c == "W":
            out[y][x] = "N"
        elif c == "B":
            out[y][x] = ":"
            height[y][x] = 1
        elif c == "s":
            out[y][x] = "="
        elif c in ".,ubh":
            out[y][x] = c
        else:
            out[y][x] = "."

def put(x, y, ch):                       # 원작 좌표
    out[y][X(x)] = ch
    height[y][X(x)] = 0

def clear_rect(x0, y0, w, h, ch="."):    # 원작 좌표
    for y in range(y0, y0 + h):
        for x in range(X(x0), X(x0) + w):
            out[y][x] = ch
            height[y][x] = 0

# 8) 손으로 놓는 것들
for (x, y) in [(21, 2), (21, 3), (24, 2), (24, 3)]:
    put(x, y, "L")
for (x, y) in [(14, 6), (20, 13), (18, 120)]:
    put(x, y, "S")
put(13, 30, ".")
for y in range(86, 89):                  # 절벽 띠를 뚫은 돌계단 자리: 3칸 폭 통로(높이 0)
    for x in range(5, 8):
        put(x, y, ".")
put(20, 117, "o")
put(12, 122, "o")
for (x, y, ch) in [(13, 5, "*"), (15, 5, "*"), (14, 5, "+"), (13, 6, "+"), (16, 6, "*"),
                   (13, 12, "+"), (15, 12, "+"), (16, 12, "+"), (14, 12, "*"),
                   (19, 14, "*"), (20, 15, "*"), (21, 15, "+")]:
    if out[y][X(x)] == ".":
        out[y][X(x)] = ch
ROCKS = [(25, 69), (25, 71), (25, 73), (23, 71), (24, 76), (26, 77), (25, 82), (24, 84), (26, 84)]
rock_lines = []
for (rx, ry) in ROCKS:
    cells = [(X(rx), ry), (X(rx) + 1, ry), (X(rx), ry + 1), (X(rx) + 1, ry + 1)]
    if all(out[b][a] == "N" for a, b in cells):
        rock_lines.append(f"building: oceanRock {X(rx)},{ry}")
        for a, b in cells:
            height[b][a] = 0
clear_rect(0, 7, 7, 4)                   # 유적 건물(routeGateDoor) 막힘 영역 x0~6, y7~10
clear_rect(18, 103, 4, 5)                # 센터 막힘 영역 x18~21, y103~107
for x in range(0, 8):                    # 유적 건물 문 앞(y11) 길
    put(x, 11, ".")
put(16, 117, "=")
for x in (11, 12, 13, 15, 16):           # 유니온동굴 앞 주머니의 낮은 턱
    put(x, 118, "V")
for x in (19, 20):                       # 길을 가로지르는 작은 턱
    put(x, 44, "V")

# 9) 가장자리: 걸을 수 있는 가장자리 칸은 막아야 한다. 갈색은 막히는 바위 R, 그 밖은 2x2 나무로 시도하고 안 되면 울타리.
def walkable_char(c):
    return c in ".,=ubhV:^S"

allowed_edge = set()
for x in range(X(21), X(24) + 1):
    allowed_edge.add((x, 0))
# 가장자리의 갈색 높이 칸 -> 막히는 바위(R)
for y in range(H):
    for x in range(W):
        if (x in (0, W - 1) or y in (0, H - 1)) and out[y][x] == ":":
            out[y][x] = "R"
            height[y][x] = 0
unsealed = []
for y in range(H):
    for x in range(W):
        if (x in (0, W - 1) or y in (0, H - 1)) and (x, y) not in allowed_edge and walkable_char(out[y][x]):
            unsealed.append((x, y))
for (x, y) in unsealed:
    if not walkable_char(out[y][x]):
        continue
    done = False
    for x0 in (x - 1, x):
        for y0 in (y - 1, y):
            cells = [(x0, y0), (x0 + 1, y0), (x0, y0 + 1), (x0 + 1, y0 + 1)]
            if not all(inb(a, b) and out[b][a] in ".,T" and (out[b][a] != "T" or False) for a, b in cells):
                continue
            if any(out[b][a] == "T" for a, b in cells):
                continue
            if any((a, b) in allowed_edge or (a, b) in reserved for a, b in cells):
                continue
            for a, b in cells:
                out[b][a] = "T"
            done = True
            break
        if done:
            break
    if not done:
        out[y][x] = "R"
        height[y][x] = 0

rows = ["".join(r) for r in out]
hrows = ["".join(str(v) for v in r) for r in height]

header = f"""# HGSS 32번도로(연두 ②)를 원작 그림에서 칸마다 읽어 본뜬 지도({W}x{H}칸). 원작 칸 격자: 16px 칸, 가로 시작 6px, 30x125칸. 좌우의 나무·물 열(왼쪽 {LX}열·오른쪽 {RX}열)은 가장자리를 닫으려고 덧붙였다.
# 원작과 다른 곳: 필드 트레이너·부두 낚시꾼·NPC 선물·마그넷 레일(위를 덮는 층)은 없고, 바위깨기 바위는 장식, 유적 건물과 유니온동굴은 문만 닫아 둔다(준비 중).
# 나무는 2x2 막힘 칸이라 원작 그림에서 위 2줄·왼쪽 1열을 뺀 곳에 놓았다. 갈색 언덕·절벽은 높이층으로 근사한다.
# 북쪽 출구는 도라지시티 남쪽 출구에 끊김 없이 이어 걷는다. section 8 = 서버 wild.ts ENCOUNTERS[8]·SEA_ENCOUNTERS[8]·낚시 표.
id: jh-2
name: 연두 ② 32번도로
region: jh
section: 8
surf: yes
start: {X(22)},6
legend: T = treeHgss
legend: . = grassHgss
legend: R = route3Rock
legend: N = ocean
legend: u = beachHgss
legend: b = bridgeBoardsV
legend: h = bridgeBoardsH
building: routeGateDoor {X(0)},7
building: center {X(18)},103
building: caveBrown {X(12)},115
{chr(10).join(rock_lines)}
door: {X(3)},10 -> jh-2-ruins 고대 유적(준비 중)
door: {X(19)},107 -> jh-2-center 32번도로 센터
door: {X(13)},116 -> jh-2-cave 유니온동굴(준비 중)
connect: up {X(21)}-{X(24)} -> jh-town +{43 - X(21)}
tree: {X(13)},30
sign: {X(14)},6 ← 고대 유적. ↓ 32번도로, 남쪽 끝에 유니온동굴.
sign: {X(20)},13 ↑ 도라지시티. ↓ 32번도로.
sign: {X(18)},120 유니온동굴. 아직 들어갈 수 없다.
ground:
"""
with open(OUT, "w") as f:
    f.write(header)
    f.write("\n".join(rows) + "\n")
    f.write("end\nheight:\n")
    f.write("\n".join(hrows) + "\n")
    f.write("end\n")
print("wrote", OUT, f"{W}x{H}", "trees:", sum(sum(1 for v in r if v) for r in tree_block) // 4, "rocks_on_edge:", sum(r.count("R") for r in rows), "unsealed:", len(unsealed))
