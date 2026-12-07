#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""원작 지도 그림을 바닥으로 쓰는 지도(`bg:`) 생성기. 분류 격자(걷기 . / 막힘 B / 물 ~ / 풀숲 , / 계단 ^ / 입구 D)와 설정(JSON)에서 packages/field/maps/<id>.map 을 쓴다.
사용: python3 docs/mockups/jh-bg/gen_bgmap.py docs/mockups/jh-bg/<map>.json
분류 격자는 `pnpm --filter @kant/field exec tsx scripts/bg-tool.ts classify|patch ...` 로 만든다(docs/mockups/jh-bg/README.md).
"""
import json, os, sys

cfg_path = sys.argv[1]
cfg = json.load(open(cfg_path, encoding="utf-8"))
root = os.path.abspath(os.path.join(os.path.dirname(cfg_path), "..", "..", ".."))
cls = [l.rstrip("\n") for l in open(os.path.join(os.path.dirname(cfg_path), cfg["class"]), encoding="utf-8") if l.strip()]
H, W = len(cls), len(cls[0])
assert all(len(r) == W for r in cls), "분류 격자 줄 길이가 다르다"
assert (W, H) == (cfg["cols"], cfg["rows"]), f"격자 {W}x{H} 가 설정 {cfg['cols']}x{cfg['rows']} 와 다르다"

if cfg.get("stairfill"):
    # 돌계단('^')이 놓인 세로 줄에서, 위·아래 걷는 칸 사이 막힌 칸(계단 그림 틈)을 걷는 칸으로 메운다(최대 6칸)
    cls = [list(r) for r in cls]
    for y0 in range(H):
        for x0 in range(W):
            if cls[y0][x0] != "^":
                continue
            ys = []
            for d in (-1, 1):
                y = y0
                while 0 <= y < H and cls[y][x0] in "^B" and abs(y - y0) < 6:
                    y += d
                ys.append(y)
            top, bot = ys
            if 0 <= top < H and 0 <= bot < H and cls[top][x0] not in "^B" and cls[bot][x0] not in "^B":
                for y in range(top + 1, bot):
                    cls[y][x0] = "^"
    cls = ["".join(r) for r in cls]

warp_cells = {(w["at"][0], w["at"][1]) for w in cfg.get("warps", [])}
plain_cells = {tuple(c) for c in cfg.get("plain", [])}  # encounter 지도에서 야생 없는 맨땅으로 둘 칸(건물 문 칸 등)
out = []
for y in range(H):
    row = []
    for x in range(W):
        c = cls[y][x]
        ch = {".": ".", "^": ".", "D": ".", "B": "B", "p": ".", "~": "N", "F": "N", ",": ",", "v": "v", "<": "<", ">": ">", "S": "S"}[c]
        edge = x in (0, W - 1) or y in (0, H - 1)
        if edge and (x, y) not in warp_cells and ch != "N":
            ch = "B"
        if ch == "." and cfg.get("encounter"):
            ch = ","  # 동굴 바닥은 어디서나 야생 포켓몬이 나온다(원작 동굴 방식)
        if (x, y) in warp_cells or (x, y) in plain_cells:
            ch = "."
        row.append(ch)
    out.append("".join(row))

if cfg.get("prune"):
    # 시작 칸·워프 칸에서 걸어 닿지 않는 걷는 칸(그림 속 나무 사이 막다른 틈 등)은 막는다. 물('N')은 파도타기로 지난다.
    seen = {tuple(cfg["start"])} | {(w["at"][0], w["at"][1]) for w in cfg.get("warps", [])}  # 워프 칸에서도 시작한다(층 안 여러 구역이 문으로만 이어질 때)
    stack = list(seen)
    while stack:
        a, b = stack.pop()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            u, v = a + dx, b + dy
            if 0 <= u < W and 0 <= v < H and (u, v) not in seen and out[v][u] != "B":
                seen.add((u, v))
                stack.append((u, v))
    out = ["".join(c if (x, y) in seen or c == "B" else "B" for x, c in enumerate(r)) for y, r in enumerate(out)]

lines = []
lines.append(f"# {cfg['comment']}")
lines.append(f"id: {cfg['id']}")
lines.append(f"name: {cfg['name']}")
lines.append(f"region: {cfg.get('region', 'yd')}")
lines.append(f"section: {cfg['section']}")
if cfg.get("indoor"):
    lines.append("indoor: yes")
if cfg.get("surf"):
    lines.append("surf: yes")
lines.append(f"start: {cfg['start'][0]},{cfg['start'][1]}")
lines.append(f"bg: {cfg['bg']} {cfg['ox']},{cfg['oy']}")
lines.append("legend: . = grassHgss")
lines.append("legend: B = ruinGroundBlock")
lines.append("legend: N = sea")
for w in cfg.get("warps", []):
    lines.append(f"warp: {w['at'][0]},{w['at'][1]} -> {w['to']}")
lines += cfg.get("extra", [])
lines.append("ground:")
lines += out
lines.append("end")
path = os.path.join(root, "packages", "field", "maps", cfg["id"] + ".map")
open(path, "w", encoding="utf-8").write("\n".join(lines) + "\n")
print("wrote", path, f"{W}x{H}")
