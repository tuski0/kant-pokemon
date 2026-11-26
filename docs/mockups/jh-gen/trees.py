# -*- coding: utf-8 -*-
"""지도 생성기 공용: '나무가 보이는 칸 V' 격자에서 2x2 막힘 나무 칸(T)을 놓는다(gen_jh3.py 와 같은 규칙).
나무 그림은 막힘 2x2 에서 위 2칸·왼쪽 반 칸 튀어나오므로, 보이는 영역에서 위 2줄을 뺀 곳이 막힘 칸이다."""


def place_trees(W, H, V, can_fill, reserved=frozenset(), pre=frozenset()):
    """V[y][x]=True 인 칸이 나무가 보이는 칸. can_fill(x,y)=True 인 빈 칸에는 나무 막힘을 더 넣을 수 있다(숲 가장자리 채우기).
    reserved 칸에는 새로 나무를 만들지 않는다. force: (x,y) 목록은 반드시 막힘 나무로(가장자리 줄)."""
    def inb(x, y):
        return 0 <= x < W and 0 <= y < H

    def vget(x, y):
        if x < 0 or y < 0:
            return True
        if x >= W or y >= H:
            return False
        return V[y][x]

    F = [[V[y][x] and (x, y) not in pre and vget(x, y - 1) and vget(x, y - 2) for x in range(W)] for y in range(H)]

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
    tb = [[(x, y) in pre for x in range(W)] for y in range(H)]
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
                        tb[b][a] = True
    left = [(x, y) for y in range(H - 1, -1, -1) for x in range(W - 1, -1, -1) if F[y][x] and not tb[y][x]]
    for (x, y) in left:
        if tb[y][x]:
            continue
        best_c, best_n = None, -1
        for x0 in (x - 1, x):
            for y0 in (y - 1, y):
                cells = [(x0, y0), (x0 + 1, y0), (x0, y0 + 1), (x0 + 1, y0 + 1)]
                ok, nF = True, 0
                for a, b in cells:
                    if not inb(a, b) or tb[b][a] or (a, b) in reserved:
                        ok = False
                        break
                    if F[b][a]:
                        nF += 1
                    elif not can_fill(a, b):
                        ok = False
                        break
                if ok and nF > best_n:
                    best_c, best_n = cells, nF
        if best_c:
            for a, b in best_c:
                tb[b][a] = True
    return tb
