import { describe, expect, it } from "vitest";
import { ALPH_HIDDEN, ALPH_HIDDEN_ARRIVE, ALPH_PUZZLE_ARRIVE, ALPH_WALL_CELL } from "./alph";
import { INTERIORS, interiorCollision, interiorCollisionNow, interiorKindOfDoor, interiorPickups, interiorTriggerChars, itemInFront, npcInFront, signInFront, type InteriorDef } from "./interiors";

describe("실내 지도", () => {
  it("모양이 맞고 spawn·매트·NPC 위치가 올바르다", () => {
    for (const def of Object.values(INTERIORS)) {
      expect(def.rows).toHaveLength(def.h);
      for (const r of def.rows) expect(r).toHaveLength(def.w);
      const col = interiorCollision(def);
      expect(col[def.spawn.y]![def.spawn.x]).toBe(".");
      // 밟으면 이동하는 칸(m·U·D)에 spawn 이 있으면 들어오자마자 튕겨 나간다. 알프 지하 홀은 사다리가 m 이 아니라 U 라서 종류별 글자를 쓴다.
      const trig = interiorTriggerChars(def.kind);
      expect(trig.includes(def.rows[def.spawn.y]![def.spawn.x]!)).toBe(false);
      expect(def.rows.some((r) => [...trig].some((c) => r.includes(c)))).toBe(true);
      for (const n of def.npcs) expect(col[n.y]![n.x]).toBe("#");
    }
  });
  it("출입 매트에서 spawn 까지 걸어갈 수 있다", () => {
    for (const def of Object.values(INTERIORS)) {
      const col = interiorCollision(def);
      const seen = new Set<string>();
      const q: [number, number][] = [[def.spawn.x, def.spawn.y]];
      while (q.length) {
        const [x, y] = q.pop()!;
        if (seen.has(`${x},${y}`) || col[y]?.[x] !== ".") continue;
        seen.add(`${x},${y}`);
        q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      const trig = interiorTriggerChars(def.kind);
      const mats = def.rows.flatMap((r, y) => r.split("").flatMap((c, x) => (trig.includes(c) ? [`${x},${y}`] : [])));
      for (const m of mats) expect(seen.has(m)).toBe(true);
    }
  });
  it("카운터 너머 NPC 에게도 말을 걸 수 있다", () => {
    const c = INTERIORS.center;
    expect(npcInFront(c, 4, 5, "up")?.opens).toBe("center");
    expect(npcInFront(INTERIORS.shop, 5, 5, "up")?.opens).toBe("shop");
    expect(npcInFront(c, 3, 5, "up")).toBeNull(); // 카운터 옆 빈 곳
    expect(npcInFront(c, 4, 5, "down")).toBeNull();
  });
  it("문 이름으로 실내를 정한다", () => {
    expect(interiorKindOfDoor("센터")).toBe("center");
    expect(interiorKindOfDoor("상점")).toBe("shop");
    expect(interiorKindOfDoor("체육관(바위)")).toBe("gym");
    expect(interiorKindOfDoor("연구소")).toBeNull(); // 태초마을 연구소는 아직 실내가 없다
    expect(interiorKindOfDoor("알프 연구소")).toBe("alphLab");
  });
  it("알프 연구소: 원작 화면 배경을 쓰고, 그림 속 연구원 칸에 말을 걸 수 있다", () => {
    const def = INTERIORS.alphLab;
    expect(def.bg?.src).toBe("/interiors/alph-lab-hgss.png");
    expect(def.npcs.every((n) => n.hidden)).toBe(true);
    // 수석 연구원(0,3)은 아래 칸(0,4)에서 위를, 연구원(7,3)은 (7,4)에서 위를 보고 말을 건다
    expect(npcInFront(def, 0, 4, "up")?.nameKo).toBe("수석 연구원");
    expect(npcInFront(def, 7, 4, "up")?.nameKo).toBe("연구원");
    expect(npcInFront(def, 8, 6, "up")?.nameKo).toBe("전시 담당");
  });
  it("알프 퍼즐 방: 원작 화면(11x15칸) 배경, 벽 글씨와 퍼즐 돌판을 바라보고 읽는다", () => {
    const def = INTERIORS.alphPuzzle;
    expect(interiorKindOfDoor("알프 퍼즐 방")).toBe("alphPuzzle");
    expect(def.bg).toEqual({ src: "/interiors/alph-puzzle-hgss.png", x: 0, y: 0, w: def.w * 16, h: def.h * 16 });
    const col = interiorCollision(def);
    expect(col[3]![5]).toBe(".");
    expect(col[7]![5]).toBe(".");
    expect(signInFront(def, 5, 3, "up")?.text).toContain("문자");
    expect(signInFront(def, 5, 7, "up")?.text).toContain("돌판");
    expect(signInFront(def, 5, 7, "up")?.opens).toBe("alphPuzzle");
    expect(signInFront(def, 5, 3, "up")?.opens).toBeUndefined();
    // 벽 글씨는 프테라 방에서만 힌트(LIGHT)를 알려 준다
    const wall = signInFront(def, 5, 3, "up")!;
    expect(wall.text).not.toContain("LIGHT");
    expect(wall.byPuzzle?.aerodactyl).toContain("LIGHT");
    for (const s of def.signs ?? []) expect(col[s.y]![s.x]).toBe("#");
  });
  it("알프 지하 홀: 원작 화면(29x37칸) 배경, 걸을 수 있는 칸이 모두 이어지고 사다리 아래 칸으로 나간다", () => {
    const def = INTERIORS.alphHall;
    expect(def.bg).toEqual({ src: "/interiors/alph-hall-hgss.png", x: 0, y: 0, w: def.w * 16, h: def.h * 16 });
    const col = interiorCollision(def);
    const seen = new Set<string>();
    const q: [number, number][] = [[def.spawn.x, def.spawn.y]];
    while (q.length) {
      const [x, y] = q.pop()!;
      if (seen.has(`${x},${y}`) || col[y]?.[x] !== ".") continue;
      seen.add(`${x},${y}`);
      q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    col.forEach((r, y) => r.split("").forEach((c, x) => { if (c === ".") expect(seen.has(`${x},${y}`), `${x},${y}`).toBe(true); }));
    expect(def.rows[18]![17]).toBe("U"); // 가운데 단 사다리 아래(밟으면 지하 입구 방으로)
    expect(def.rows.join("").includes("m")).toBe(false); // 홀에서 바로 밖으로 나가는 매트는 없다
    expect(def.rows.join("").split("Q").length - 1).toBe(2 * (7 * 4 + 2)); // 석상 30개(각 2칸)
  });
  it("알프 지하 입구 방: 원작 화면(13x12칸) 배경, 사다리 구멍과 출구 매트에 spawn 에서 걸어갈 수 있다", () => {
    const def = INTERIORS.alphEntrance;
    expect(def.bg).toEqual({ src: "/interiors/alph-entrance-hgss.png", x: 0, y: 0, w: 208, h: 192 });
    expect(def.w * 16).toBe(208);
    expect(def.h * 16).toBe(192);
    const col = interiorCollision(def);
    const seen = new Set<string>();
    const q: [number, number][] = [[def.spawn.x, def.spawn.y]];
    while (q.length) {
      const [x, y] = q.pop()!;
      if (seen.has(`${x},${y}`) || col[y]?.[x] !== ".") continue;
      seen.add(`${x},${y}`);
      q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    col.forEach((r, y) => r.split("").forEach((c, x) => { if (c === ".") expect(seen.has(`${x},${y}`), `${x},${y}`).toBe(true); }));
    const at = (c: string) => def.rows.flatMap((r, y) => r.split("").flatMap((ch, x) => (ch === c ? [{ x, y }] : [])));
    expect(at("D")).toHaveLength(1); // 사다리 구멍(홀로 내려감)
    expect(at("m")).toHaveLength(1); // 출구 매트(밖으로)
    for (const t of [...at("D"), ...at("m")]) expect(seen.has(`${t.x},${t.y}`)).toBe(true);
    // 홀 쪽 도착 칸(사다리 아래 한 칸 밑)은 걸을 수 있고 U 가 아니다
    const hall = INTERIORS.alphHall;
    expect(interiorCollision(hall)[19]![17]).toBe(".");
    expect(hall.rows[19]![17]).toBe(".");
  });
  it("알프 퍼즐 방: 벽 글씨 판이 숨은 방 입구 칸(ALPH_WALL_CELL)이고, 열리면 걸을 수 있다", () => {
    const def = INTERIORS.alphPuzzle;
    const wall = def.signs!.find((s) => s.hidden)!;
    expect([wall.x, wall.y]).toEqual([ALPH_WALL_CELL.x, ALPH_WALL_CELL.y]);
    expect(interiorCollision(def)[wall.y]![wall.x]).toBe("#");
    expect(interiorCollisionNow(def, {})[wall.y]![wall.x]).toBe("#");
    expect(interiorCollisionNow(def, { wallOpen: true })[wall.y]![wall.x]).toBe(".");
    // 돌판(퍼즐)은 열려도 막혀 있다
    const plate = def.signs!.find((s) => s.opens === "alphPuzzle")!;
    expect(interiorCollisionNow(def, { wallOpen: true })[plate.y]![plate.x]).toBe("#");
    // 구멍에서 돌아올 칸은 걸을 수 있고 벽 구멍 칸 바로 아래다
    expect(interiorCollision(def)[ALPH_PUZZLE_ARRIVE.y]![ALPH_PUZZLE_ARRIVE.x]).toBe(".");
    expect([ALPH_PUZZLE_ARRIVE.x, ALPH_PUZZLE_ARRIVE.y]).toEqual([wall.x, wall.y + 1]);
  });
  it("알프 숨은 방: 원작 그림(173x240px → 11x15칸), 위 구멍·몬스터볼 4곳·아래 매트가 spawn 에서 이어지고 볼 앞 칸에서 줍는다", () => {
    const def = INTERIORS.alphHidden;
    expect(def.kind).toBe("alphHidden");
    expect([def.w, def.h]).toEqual([11, 15]);
    expect(def.bg).toEqual({ src: "/interiors/alph-item-hgss.png", x: 0, y: 0, w: 176, h: 240 });
    expect(interiorTriggerChars("alphHidden")).toBe("mH");
    const col = interiorCollision(def);
    const seen = new Set<string>();
    const q: [number, number][] = [[def.spawn.x, def.spawn.y]];
    while (q.length) {
      const [x, y] = q.pop()!;
      if (seen.has(`${x},${y}`) || col[y]?.[x] !== ".") continue;
      seen.add(`${x},${y}`);
      q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    col.forEach((r, y) => r.split("").forEach((c, x) => { if (c === ".") expect(seen.has(`${x},${y}`), `${x},${y}`).toBe(true); }));
    const at = (c: string) => def.rows.flatMap((r, y) => r.split("").flatMap((ch, x) => (ch === c ? [{ x, y }] : [])));
    expect(at("H")).toEqual([{ x: 5, y: 3 }]); // 위 구멍(퍼즐 방으로)
    expect(at("m")).toEqual([{ x: 5, y: 14 }]); // 아래 매트(밖으로)
    expect(seen.has("5,3")).toBe(true);
    expect(seen.has("5,14")).toBe(true);
    // 퍼즐 방에서 들어오는 칸은 구멍 바로 아래, 밟는 칸이 아니다
    expect([ALPH_HIDDEN_ARRIVE.x, ALPH_HIDDEN_ARRIVE.y]).toEqual([5, 4]);
    expect(col[4]![5]).toBe(".");
    // 몬스터볼 4곳: 그림 속 볼과 같은 칸, 막힌 칸이고 ALPH_HIDDEN 의 아이템 수와 같다. 주우면 걸을 수 있다.
    const balls = at("b");
    expect(def.items!.cells.map((c) => ({ x: c.x, y: c.y }))).toEqual([{ x: 3, y: 7 }, { x: 7, y: 7 }, { x: 3, y: 10 }, { x: 7, y: 10 }]);
    expect(balls).toEqual([{ x: 3, y: 7 }, { x: 7, y: 7 }, { x: 3, y: 10 }, { x: 7, y: 10 }]);
    for (const p of Object.values(ALPH_HIDDEN)) expect(p.pickups).toHaveLength(def.items!.cells.length);
    for (const c of def.items!.cells) {
      expect(col[c.y]![c.x]).toBe("#");
      // 볼 사각형은 그 칸(16px 칸)을 덮는다
      expect(c.rect!.x).toBeLessThanOrEqual(c.x * 16);
      expect(c.rect!.x + c.rect!.w).toBeGreaterThanOrEqual((c.x + 1) * 16);
      expect(c.rect!.y).toBeLessThanOrEqual(c.y * 16 + 8);
      expect(c.rect!.y + c.rect!.h).toBeGreaterThanOrEqual(c.y * 16 + 8);
    }
    expect(interiorCollisionNow(def, { pickedItems: [1] })[7]![7]).toBe(".");
    expect(interiorCollisionNow(def, { pickedItems: [1] })[7]![3]).toBe("#");
    expect(itemInFront(def, 3, 8, "up")).toBe(0); // 왼쪽 위 볼 아래에서 위를 봄
    expect(itemInFront(def, 3, 9, "down")).toBe(2); // 왼쪽 아래 볼 위에서 아래를 봄
    expect(itemInFront(def, 7, 9, "down", [3])).toBe(-1); // 주운 볼은 더 안 보인다
    expect(itemInFront(def, 5, 8, "up")).toBe(-1);
    // 숨은 방 문 이름 연결은 없다(퍼즐 방 구멍으로만 들어온다)
    expect(interiorKindOfDoor("알프 숨은 방")).toBeNull();
  });
  it("체육관: 걸을 수 있는 모든 칸이 입구에서 이어지고 관장 앞까지 간다", () => {
    const def = INTERIORS.gym;
    // 통로 끝을 막고 선 NPC·석상 뒤 구석 칸도 그 칸을 통해 이어지는지 본다(걷기 자체는 막힘)
    const col = interiorCollision(def).map((r, y) => r.split("").map((c, x) => ((def.npcs.some((n) => n.x === x && n.y === y) && def.rows[y]![x] !== "P") || def.rows[y]![x] === "Q" ? "." : c)).join(""));
    const seen = new Set<string>();
    const q: [number, number][] = [[def.spawn.x, def.spawn.y]];
    while (q.length) {
      const [x, y] = q.pop()!;
      if (seen.has(`${x},${y}`) || col[y]?.[x] !== ".") continue;
      seen.add(`${x},${y}`);
      q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    col.forEach((r, y) => r.split("").forEach((c, x) => { if (c === ".") expect(seen.has(`${x},${y}`), `${x},${y}`).toBe(true); }));
    const leader = def.npcs.find((n) => n.sheet === "leader")!;
    expect(seen.has(`${leader.x},${leader.y + 1}`)).toBe(true);
    expect(npcInFront(def, leader.x, leader.y + 1, "up")).toBe(leader);
    // 모든 NPC 는 마주 볼 수 있는 이웃 칸이 있고, 대사가 있다
    for (const n of def.npcs) {
      expect(n.opens).toBeNull();
      expect(n.line).toBeTruthy();
      const around = [[0, 1], [0, -1], [1, 0], [-1, 0]].filter(([dx, dy]) => seen.has(`${n.x + dx!},${n.y + dy!}`));
      expect(around.length).toBeGreaterThan(0);
    }
  });
  it("체육관: 석상은 막힌 칸이고 바라보면 안내가 나온다", () => {
    const def = INTERIORS.gym;
    const col = interiorCollision(def);
    expect(def.signs).toHaveLength(2);
    for (const sg of def.signs!) {
      expect(def.rows[sg.y]![sg.x]).toBe("Q");
      expect(col[sg.y]![sg.x]).toBe("#");
      // 석상 오른쪽 칸(안쪽 홀 쪽)에서 왼쪽을 보면 안내가 나온다
      expect(signInFront(def, sg.x + 1, sg.y, "left")?.text).toContain("관장: 웅");
    }
    expect(signInFront(def, 5, 5, "up")).toBeNull();
    // 자갈 정원 P 와 난간 F 는 막힌 칸, 계단 D 와 모래 길 s 는 걸을 수 있다
    for (const ch of ["P", "F"]) {
      expect(def.rows.some((r) => r.includes(ch))).toBe(true);
      def.rows.forEach((r, y) => r.split("").forEach((c, x) => { if (c === ch) expect(col[y]![x]).toBe("#"); }));
    }
    for (const ch of ["D", "s"]) def.rows.forEach((r, y) => r.split("").forEach((c, x) => { if (c === ch) expect(col[y]![x]).toBe("."); }));
  });
  it("체육관: 트레이너 2명과 관장 맞은편 칸(5,2)까지 걸어갈 수 있다", () => {
    const def = INTERIORS.gym;
    expect(def.npcs.filter((n) => n.sheet.startsWith("trainer"))).toHaveLength(2);
    const col = interiorCollision(def);
    const seen = new Set<string>();
    const q: [number, number][] = [[def.spawn.x, def.spawn.y]];
    while (q.length) {
      const [x, y] = q.pop()!;
      if (seen.has(`${x},${y}`) || col[y]?.[x] !== ".") continue;
      seen.add(`${x},${y}`);
      q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    expect(seen.has("5,2")).toBe(true);
    const a = def.npcs.find((n) => n.sheet === "trainer")!;
    const b = def.npcs.find((n) => n.sheet === "trainer2")!;
    expect([a.trainerId, a.x, a.y, a.facing]).toEqual(["tc-gym-1", 9, 12, "left"]); // 입구 쪽 1번
    expect([b.trainerId, b.x, b.y, b.facing, b.requires]).toEqual(["tc-gym-2", 2, 7, "right", "tc-gym-1"]); // 안쪽 2번
    expect(npcInFront(def, a.x - 1, a.y, "right")).toBe(a);
    expect(npcInFront(def, a.x + 1, a.y, "left")).toBe(a);
    expect(npcInFront(def, b.x - 1, b.y, "right")).toBe(b);
    expect(npcInFront(def, b.x + 1, b.y, "left")).toBe(b);
    const guide = def.npcs.find((n) => n.sheet === "guide")!;
    expect(seen.has(`${guide.x},${guide.y - 1}`)).toBe(false); // 정원 칸이라 막힘
    expect(npcInFront(def, guide.x - 1, guide.y, "right")).toBe(guide);
  });

  // ---- 도라지시티 실내(새싹탑·아카데미·주민 집) ----
  const reach = (def: InteriorDef, from: { x: number; y: number }, opts: { through?: string } = {}): Set<string> => {
    const col = interiorCollision(def);
    const seen = new Set<string>();
    const q: [number, number][] = [[from.x, from.y]];
    while (q.length) {
      const [x, y] = q.pop()!;
      if (seen.has(`${x},${y}`) || col[y]?.[x] !== ".") continue;
      seen.add(`${x},${y}`);
      if (opts.through && def.rows[y]![x] === opts.through) continue; // 사다리·매트 칸은 밟으면 옮겨 가므로 거기서 멈춘다
      q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    return seen;
  };
  it("태초 체육관 안내원이 입구 석상을 가로막지 않는다", () => {
    const d = INTERIORS.gym;
    const seen = reach(d, d.spawn, { through: "m" });
    for (const point of ["3,20", "8,20", "9,17"]) expect(seen.has(point), point).toBe(true);
    expect(signInFront(d, 3, 20, "left")?.text).toContain("관장: 웅");
    expect(npcInFront(d, 9, 17, "right")?.sheet).toBe("guide");
  });
  it("개발자 방 카펫은 연구소와 같고 여섯 명 모두 옆에 서서 대화할 수 있다", () => {
    const d = INTERIORS.devRoom;
    const col = interiorCollision(d);
    const seen = reach(d, d.spawn, { through: "m" });
    expect(d.bg).toEqual(INTERIORS.alphLab.bg);
    d.rows.forEach((row, y) => [...row].forEach((c, x) => {
      if (c === "r" && !d.npcs.some(n => n.x === x && n.y === y)) expect(col[y]![x]).toBe(".");
      if ("Fho".includes(c)) expect(col[y]![x]).toBe("#");
    }));
    for (const n of d.npcs) {
      expect([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has(`${n.x + dx!},${n.y + dy!}`))).toBe(true);
    }
  });
  it("차량을 통과하지 않고 승강장에서 행선지 표시판을 읽는다", () => {
    const d = INTERIORS.stationPlatform;
    expect(reach(d, d.spawn).has("8,4")).toBe(true);
    expect(signInFront(d, 8, 4, "up")?.text).toContain("행선지");
    expect(interiorCollision(d)[3]![8]).toBe("#");
  });
  it("알프 입구의 돌, 새싹탑 3층 난간과 리그 기둥은 막고 그 옆 바닥은 연다", () => {
    const entrance = interiorCollision(INTERIORS.alphEntrance);
    expect(entrance[6]!.slice(9, 11)).toBe("##");
    expect(entrance[7]![6]).toBe(".");
    const tower = interiorCollision(INTERIORS.sprout3);
    for (const y of [10, 11, 12, 13, 14, 15]) {
      expect(tower[y]![6]).toBe("#");
      expect(tower[y]![15]).toBe("#");
      expect(tower[y]![8]).toBe(".");
    }
    const will = interiorCollision(INTERIORS.leagueWill);
    expect(will[12]![3]).toBe(".");
    expect(will[18]!.slice(6, 9)).toBe("#.#");
    const champ = INTERIORS.leagueChampion;
    const path = reach(champ, champ.spawn, { through: "D" });
    for (const p of ["6,9", "16,9", "11,25", "11,10", "11,7", "11,27"]) expect(path.has(p), p).toBe(true);
    for (const p of ["17,16", "17,20", "10,24", "12,25", "11,9"]) expect(path.has(p), p).toBe(false);
  });
  it("도라지 문은 실내 id 나 이름으로 새싹탑·아카데미·주민 집이 된다", () => {
    expect(interiorKindOfDoor("새싹탑", "jh-town-tower")).toBe("sprout1");
    expect(interiorKindOfDoor("도라지 아카데미", "jh-town-academy")).toBe("academy");
    expect(interiorKindOfDoor("주민 집", "jh-town-house-1")).toBe("violetHouse1");
    expect(interiorKindOfDoor("주민 집", "jh-town-house-2")).toBe("violetHouse2");
    expect(interiorKindOfDoor("새싹탑")).toBe("sprout1");
    expect(interiorKindOfDoor("주민 집")).toBeNull();
  });
  it("새싹탑: 층 사이 사다리가 서로 짝이 되고 도착 칸은 밟는 칸이 아니다", () => {
    for (const k of ["sprout1", "sprout2", "sprout3"] as const) {
      const def = INTERIORS[k];
      expect(def.bg).toMatchObject({ x: 16, y: 16, w: 352, h: 320 });
      expect(def.w * 16).toBe(def.bg!.w);
      expect(def.h * 16).toBe(def.bg!.h);
      const col = interiorCollision(def);
      const ladderCells = def.rows.flatMap((r, y) => r.split("").flatMap((c, x) => (c === "U" ? [`${x},${y}`] : [])));
      expect(def.links?.map((l) => `${l.x},${l.y}`).sort()).toEqual(ladderCells.sort()); // U 칸 = 링크 칸
      for (const l of def.links ?? []) {
        const to = INTERIORS[l.to];
        expect(col[l.y]![l.x]).toBe(".");
        expect(interiorCollision(to)[l.arrive.y]![l.arrive.x]).toBe(".");
        expect(to.rows[l.arrive.y]![l.arrive.x]).toBe("."); // 도착 칸은 U·m 이 아니다
        expect(to.links?.some((b) => b.to === k)).toBe(true); // 돌아오는 길이 있다
      }
    }
  });
  it("새싹탑: 입구에서 1층 사다리 → 2층 → 3층 장로 앞까지 걸어갈 수 있다", () => {
    const f1 = INTERIORS.sprout1;
    const r1 = reach(f1, f1.spawn, { through: "U" });
    const toUpper = f1.links!.find((l) => l.to === "sprout2" && r1.has(`${l.x},${l.y}`) && l.x === 5)!; // 안쪽 사다리
    expect(toUpper).toBeTruthy();
    const f2 = INTERIORS.sprout2;
    const r2 = reach(f2, toUpper.arrive, { through: "U" });
    const toThird = f2.links!.find((l) => l.to === "sprout3" && r2.has(`${l.x},${l.y}`))!;
    expect(toThird).toBeTruthy();
    const f3 = INTERIORS.sprout3;
    const r3 = reach(f3, toThird.arrive, { through: "U" });
    const elder = f3.npcs.find((n) => n.trainerId === "tower-elder")!;
    expect(r3.has(`${elder.x},${elder.y + 1}`)).toBe(true); // 장로 아래 칸에서 위를 보고 말을 건다
    expect(npcInFront(f3, elder.x, elder.y + 1, "up")).toBe(elder);
    expect(f3.links!.some((l) => r3.has(`${l.x},${l.y}`))).toBe(true); // 3층에서 내려오는 길
    // 1층 바깥 구석 사다리(왼쪽·오른쪽)도 안쪽 난간 틈으로 걸어서 닿는다
    expect(f1.links!.filter((l) => r1.has(`${l.x},${l.y}`))).toHaveLength(f1.links!.length);
    // 2층에서 아래층으로 가는 구멍으로도 돌아올 수 있다
    expect(f2.links!.filter((l) => l.to === "sprout1" && r2.has(`${l.x},${l.y}`)).length).toBeGreaterThan(0);
  });
  it("새싹탑: 줍는 아이템 칸은 걸어서 옆에 설 수 있고, 트레이너는 시야 칸과 chain 이 서로 맞는다", () => {
    for (const k of ["sprout1", "sprout2", "sprout3"] as const) {
      const def = INTERIORS[k];
      const start = k === "sprout1" ? def.spawn : k === "sprout2" ? { x: 6, y: 9 } : { x: 10, y: 16 };
      const r = reach(def, start, { through: "U" });
      for (const c of def.items!.cells) {
        expect(interiorCollision(def)[c.y]![c.x]).toBe("#");
        expect([[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => r.has(`${c.x + dx!},${c.y + dy!}`))).toBe(true);
        expect(c.id).toMatch(/^sprout-/);
      }
      for (const n of def.npcs.filter((n) => n.trainerId)) {
        expect([[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => r.has(`${n.x + dx!},${n.y + dy!}`))).toBe(true); // 말을 걸 자리가 있다
        if (n.requires) expect(Object.values(INTERIORS).some((d) => d.npcs.some((m) => m.trainerId === n.requires))).toBe(true);
      }
    }
    expect(interiorPickups().filter((p) => p.id.startsWith("sprout-"))).toHaveLength(3);
    expect(new Set(interiorPickups().map((p) => p.id)).size).toBe(interiorPickups().length);
  });
  it("도라지 아카데미: 원작 교실 그림(15x10칸), 칠판 글씨와 그림 속 사람에게 말을 걸 수 있다", () => {
    const def = INTERIORS.academy;
    expect(def.bg).toEqual({ src: "/interiors/academy-hgss.png", x: 9, y: 0, w: 240, h: 160 });
    const r = reach(def, def.spawn);
    for (const n of def.npcs) expect([[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => r.has(`${n.x + dx!},${n.y + dy!}`))).toBe(true);
    const col = interiorCollision(def);
    for (const s of def.signs ?? []) {
      expect(col[s.y]![s.x]).toBe("#");
      expect([[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => r.has(`${s.x + dx!},${s.y + dy!}`))).toBe(true);
    }
    expect(signInFront(def, 4, 2, "up")?.text).toContain("상태이상");
    expect(signInFront(def, 5, 2, "up")?.text).toContain("도구");
  });
  it("도라지 주민 집 둘: 문 매트에서 걸어 들어가 NPC 에게 말을 건다", () => {
    for (const k of ["violetHouse1", "violetHouse2"] as const) {
      const def = INTERIORS[k];
      const r = reach(def, def.spawn);
      for (const n of def.npcs) expect([[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => r.has(`${n.x + dx!},${n.y + dy!}`))).toBe(true);
    }
  });
  it("석영고원 포켓몬리그 로비: 문 id 로 열리고(이름에 센터가 있어도 일반 센터가 아니다), 왼쪽 카운터 너머 간호사·오른쪽 카운터 너머 점원에게 말을 걸 수 있고, 아래 매트로 나가고, 위 문은 사천왕 일목의 방으로 이어진다", () => {
    expect(interiorKindOfDoor("포켓몬리그 로비 (포켓몬센터)", "league-lobby")).toBe("leagueLobby");
    const def = INTERIORS.leagueLobby;
    expect([def.w, def.h, def.rows.length, def.rows.every((r) => r.length === 21)]).toEqual([21, 21, 21, true]);
    expect(def.bg).toMatchObject({ src: "/interiors/league-lobby-hgss.png", w: 336, h: 336 });
    const col = interiorCollision(def);
    const r = reach(def, def.spawn);
    col.forEach((row, y) => row.split("").forEach((c, x) => { if (c === ".") expect(r.has(`${x},${y}`), `${x},${y}`).toBe(true); }));
    // 매트(10,20)는 걸어 닿고, 위 문 칸(10,2)은 걸어 닿는 링크 칸이다(사천왕 일목의 방, 도전은 서버가 기록)
    expect(def.rows[20]![10]).toBe("m");
    expect(r.has("10,20")).toBe(true);
    expect(def.signs!.every((s) => s.opens === "hallBoard")).toBe(true); // 문 양옆 전당 기록판 두 개만(4단계)
    expect(def.links).toEqual([{ x: 10, y: 2, to: "leagueWill", arrive: { x: 7, y: 19 }, name: "사천왕 일목의 방" }]);
    expect(r.has("10,2")).toBe(true);
    // 간호사는 센터, 점원은 상점을 연다. 각 카운터 앞(바라보고 위)에서 카운터 너머로 말을 건다.
    const nurse = def.npcs.find((n) => n.opens === "center")!;
    const clerk = def.npcs.find((n) => n.opens === "shop")!;
    expect(nurse.x).toBeLessThan(10);
    expect(clerk.x).toBeGreaterThan(10);
    expect(r.has(`${nurse.x},${nurse.y + 2}`) && npcInFront(def, nurse.x, nurse.y + 2, "up")).toBe(nurse);
    expect(r.has(`${clerk.x},${clerk.y + 2}`) && npcInFront(def, clerk.x, clerk.y + 2, "up")).toBe(clerk);
    expect(def.npcs.length).toBe(2);
  });
  it("포켓몬리그 연전 방 5개: 원작 그림 배경 크기·문 연결(앞으로 가는 U 는 이기기 전엔 막힘, 이기면 열림)·방 주인 트레이너 순서", () => {
    const order = [
      ["leagueWill", "will", 15, 21, "Will_Room_HGSS.png", "league-will", undefined],
      ["leagueKoga", "koga", 19, 24, "Koga_Room_HGSS.png", "league-koga", "league-will"],
      ["leagueBruno", "bruno", 22, 22, "Bruno_Room_HGSS.png", "league-bruno", "league-koga"],
      ["leagueKaren", "karen", 18, 21, "Karen_Room_HGSS.png", "league-karen", "league-bruno"],
      ["leagueChampion", "lance", 23, 28, "Champion_Room_HGSS.png", "league-lance", "league-karen"],
    ] as const;
    order.forEach(([kind, sheet, w, h, png, trainerId, requires], i) => {
      const def = INTERIORS[kind];
      expect([def.w, def.h]).toEqual([w, h]);
      expect(def.bg).toEqual({ src: `/interiors/${png}`, x: expect.any(Number), y: expect.any(Number), w: w * 16, h: h * 16 });
      const npc = def.npcs.find((n) => n.trainerId)!;
      expect([def.npcs.length, npc.trainerId, npc.requires, npc.sheet, npc.sight]).toEqual([1, trainerId, requires, sheet, undefined]);
      // 닫힌 문(requires)은 이기기 전엔 막혀 있고, 이기면 걸어 닿는다. 돌아가는 문(D)은 늘 걸어 닿는다.
      const ups = (def.links ?? []).filter((l) => l.requires);
      const reachable = (defeated: string[]) => {
        const col = interiorCollisionNow(def, { defeated });
        const seen = new Set<string>();
        const q: [number, number][] = [[def.spawn.x, def.spawn.y]];
        while (q.length) {
          const [x, y] = q.pop()!;
          if (seen.has(`${x},${y}`) || col[y]?.[x] !== ".") continue;
          seen.add(`${x},${y}`);
          q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
        }
        return seen;
      };
      const before = reachable([]);
      if (kind === "leagueChampion") {
        expect(ups).toHaveLength(0);
        expect(def.signs!.length).toBeGreaterThan(0); // 전당 문(챔피언 방)·안내판
      } else {
        expect(ups.length).toBeGreaterThan(0);
        const next = order[i + 1]![0];
        for (const l of ups) {
          expect([l.to, l.requires]).toEqual([next, trainerId]);
          expect(before.has(`${l.x},${l.y}`)).toBe(false);
          expect(reachable([trainerId]).has(`${l.x},${l.y}`)).toBe(true);
          expect(def.rows[l.y]![l.x]).toBe("U");
          // 도착 칸은 다음 방의 spawn 이고 밟는 칸이 아니다
          expect(l.arrive).toEqual(INTERIORS[next].spawn);
        }
      }
      // 돌아가는 문: 앞 방(첫 방은 로비)의 위 문 바로 아래 칸으로. 도착 칸은 걸을 수 있고 링크 칸이 아니다.
      const downs = (def.links ?? []).filter((l) => !l.requires);
      expect(downs.length).toBeGreaterThan(0);
      for (const l of downs) {
        expect(before.has(`${l.x},${l.y}`)).toBe(true);
        expect(l.to).toBe(i === 0 ? "leagueLobby" : order[i - 1]![0]);
        const target = INTERIORS[l.to];
        expect(interiorCollision(target)[l.arrive.y]![l.arrive.x]).toBe(".");
        expect(target.links?.some((t) => t.x === l.arrive.x && t.y === l.arrive.y)).toBe(false);
      }
      // 방 주인에게 말 걸 수 있는 칸에 걸어 닿는다
      expect([[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dx, dy]) => before.has(`${npc.x + dx!},${npc.y + dy!}`))).toBe(true);
      // 칸 막힘: 방 주인 칸은 막혀 있다
      expect(interiorCollision(def)[npc.y]![npc.x]).toBe("#");
    });
    // 로비 → 일목 방은 이긴 기록 없이 열려 있다
    expect(INTERIORS.leagueLobby.links![0]!.requires).toBeUndefined();
  });
  it("금빛 백화점 1층: 문 id 로 열리고, 매트에서 걸어 카운터 너머 점원에게 상점 화면을 연다", () => {
    expect(interiorKindOfDoor("금빛 백화점 1층", "goldenrod-dept-1f")).toBe("deptStore1");
    const def = INTERIORS.deptStore1;
    const r = reach(def, def.spawn);
    expect(r.has("5,5")).toBe(true);
    expect(npcInFront(def, 5, 5, "up")?.opens).toBe("shop");
    expect(npcInFront(def, 3, 5, "up")).toBeNull();
  });
  it("금빛시티 문은 실내 id 로 열린다(체육관은 태초 체육관이 아니다), 센터는 이름으로 기존 센터", () => {
    const ids: [string, string, string][] = [
      ["금빛 라디오타워", "goldenrod-radio-tower", "radioTower1"],
      ["금빛 자기부상열차 역", "goldenrod-station", "stationHall"],
      ["금빛 북문", "goldenrod-gate-north", "gateNorth"],
      ["금빛 지하통로 서쪽 입구", "goldenrod-underground-w", "undergroundW"],
      ["금빛 지하통로 동쪽 입구", "goldenrod-underground-e", "undergroundE"],
      ["금빛 체육관", "goldenrod-gym", "gymGoldenrod"],
      ["금빛 포켓몬센터", "goldenrod-center", "center"],
    ];
    for (const [name, id, kind] of ids) expect(interiorKindOfDoor(name, id), name).toBe(kind);
  });
  it("금빛시티 층 계단: 짝이 맞고 도착 칸은 밟는 칸이 아니며, 걸을 수 있는 모든 칸이 spawn 에서 이어진다", () => {
    const kinds = ["deptStore1", "deptStore2", "deptStore3", "radioTower1", "radioTower2", "stationHall", "stationPlatform", "undergroundW", "undergroundE"] as const;
    for (const k of kinds) {
      const def = INTERIORS[k];
      const col = interiorCollision(def);
      const r = reach(def, def.spawn);
      col.forEach((row, y) => row.split("").forEach((c, x) => { if (c === ".") expect(r.has(`${x},${y}`), `${k} ${x},${y}`).toBe(true); }));
      for (const l of def.links ?? []) {
        expect("UD".includes(def.rows[l.y]![l.x]!), `${k} 링크 칸 글자`).toBe(true);
        expect(r.has(`${l.x},${l.y}`), `${k} 링크 칸에 닿는다`).toBe(true);
        expect(col[l.arrive.y]![l.arrive.x], `${k} 도착 칸`).toBe(".");
        expect("UDm".includes(def.rows[l.arrive.y]![l.arrive.x]!), `${k} 도착 칸이 밟는 칸`).toBe(false);
        // 짝: 도착한 층에 이쪽으로 돌아오는 계단이 있고, 이쪽 도착 칸이 그 계단 바로 옆이다
        const back = (INTERIORS[l.to].links ?? []).filter((b) => b.to === k && Math.abs(b.x - l.arrive.x) + Math.abs(b.y - l.arrive.y) === 1);
        expect(back.length, `${k}→${l.to} 짝`).toBeGreaterThan(0);
        // 돌아가는 쪽 도착 칸도 이쪽 계단 바로 옆이다
        expect(back.some((b) => Math.abs(l.x - b.arrive.x) + Math.abs(l.y - b.arrive.y) === 1), `${k}→${l.to} 돌아올 칸`).toBe(true);
      }
      // U·D 글자 칸은 모두 링크가 있다
      def.rows.forEach((row, y) => row.split("").forEach((c, x) => { if (c === "U" || c === "D") expect(def.links?.some((l) => l.x === x && l.y === y), `${k} ${x},${y}`).toBe(true); }));
    }
  });
  it("금빛시티 실내: 모든 NPC 에게 말을 걸 수 있고(카운터 너머 포함), 점원은 상점을 연다", () => {
    const kinds = ["deptStore1", "deptStore2", "deptStore3", "radioTower1", "radioTower2", "stationHall", "stationPlatform", "gateNorth", "undergroundW", "undergroundE", "gymGoldenrod"] as const;
    const dirs = ["up", "down", "left", "right"] as const;
    for (const k of kinds) {
      const def = INTERIORS[k];
      const r = reach(def, def.spawn);
      for (const n of def.npcs) {
        const ok = [...r].some((c) => {
          const [x, y] = c.split(",").map(Number) as [number, number];
          return dirs.some((d) => npcInFront(def, x, y, d) === n);
        });
        expect(ok, `${k} ${n.nameKo}`).toBe(true);
      }
    }
    for (const k of ["deptStore1", "deptStore2", "deptStore3", "undergroundW", "undergroundE"] as const) expect(INTERIORS[k].npcs.some((n) => n.opens === "shop"), k).toBe(true);
    for (const k of ["radioTower1", "radioTower2", "stationHall", "stationPlatform", "gateNorth"] as const) expect(INTERIORS[k].npcs.every((n) => n.opens === null && !!n.line), k).toBe(true);
  });
  it("금빛 지하통로: 두 토막이 계단으로 이어지고, 어느 쪽 매트로 나가도 그 토막 쪽 입구 앞에 선다", () => {
    const w = INTERIORS.undergroundW;
    const e = INTERIORS.undergroundE;
    expect(w.exitTo).toBe("goldenrod-underground-w");
    expect(e.exitTo).toBe("goldenrod-underground-e");
    const mats = (d: InteriorDef) => d.rows.flatMap((row, y) => row.split("").flatMap((c, x) => (c === "m" ? [`${x},${y}`] : [])));
    // 서쪽 입구로 들어와 동쪽 토막으로 걸어가면 동쪽 매트에 닿고, 반대도 마찬가지다
    const toE = w.links!.find((l) => l.to === "undergroundE")!;
    const toW = e.links!.find((l) => l.to === "undergroundW")!;
    expect(reach(w, w.spawn).has(`${toE.x},${toE.y}`)).toBe(true);
    for (const m of mats(e)) expect(reach(e, toE.arrive).has(m)).toBe(true);
    expect(reach(e, e.spawn).has(`${toW.x},${toW.y}`)).toBe(true);
    for (const m of mats(w)) expect(reach(w, toW.arrive).has(m)).toBe(true);
    // 다른 실내에는 exitTo 가 없다
    for (const [k, d] of Object.entries(INTERIORS)) if (k !== "undergroundW" && k !== "undergroundE") expect(d.exitTo, k).toBeUndefined();
  });
  it("금빛 체육관: 소녀 → 미녀 → 관장 순서이고, 앞 단계의 시야를 지나지 않고는 위로 올라갈 수 없다", () => {
    const def = INTERIORS.gymGoldenrod;
    const col = interiorCollision(def);
    const npc = (id: string) => def.npcs.find((n) => n.trainerId === id)!;
    expect(npc("gold-gym-1").requires).toBeUndefined();
    expect(npc("gold-gym-2").requires).toBe("gold-gym-1");
    expect(npc("gold-gym-leader").requires).toBe("gold-gym-2");
    expect(npc("gold-gym-1").sight).toBe(true);
    expect(npc("gold-gym-2").sight).toBe(true);
    expect(npc("gold-gym-leader").sight).toBeUndefined();
    const STEP = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const;
    const sight = (n: { x: number; y: number; facing: "up" | "down" | "left" | "right" }): string[] => {
      const out: string[] = [];
      const [dx, dy] = STEP[n.facing];
      for (let k = 1; k <= 4; k++) {
        const x = n.x + dx * k;
        const y = n.y + dy * k;
        if (col[y]?.[x] !== ".") break;
        out.push(`${x},${y}`);
      }
      return out;
    };
    const walk = (blocked: Set<string>): Set<string> => {
      const seen = new Set<string>();
      const q: [number, number][] = [[def.spawn.x, def.spawn.y]];
      while (q.length) {
        const [x, y] = q.pop()!;
        const key = `${x},${y}`;
        if (seen.has(key) || blocked.has(key) || col[y]?.[x] !== ".") continue;
        seen.add(key);
        q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
      }
      return seen;
    };
    const all = walk(new Set());
    col.forEach((row, y) => row.split("").forEach((c, x) => { if (c === ".") expect(all.has(`${x},${y}`), `${x},${y}`).toBe(true); }));
    const lead = npc("gold-gym-leader");
    const front = `${lead.x},${lead.y + 1}`;
    expect(all.has(front)).toBe(true);
    expect(walk(new Set(sight(npc("gold-gym-1")))).has(front)).toBe(false);
    expect(walk(new Set(sight(npc("gold-gym-2")))).has(front)).toBe(false);
    // 관장 앞에서 위를 보면 관장에게 말이 걸린다
    expect(npcInFront(def, lead.x, lead.y + 1, "up")?.trainerId).toBe("gold-gym-leader");
    // 석상은 막힌 칸이고 바라보면 안내가 나온다
    for (const s of def.signs ?? []) expect(col[s.y]![s.x]).toBe("#");
    expect(signInFront(def, 1, 12, "down")?.text).toContain("휘트니");
  });
});

describe("명예의 전당 입구와 기록판", () => {
  it("챔피언 방 맨 위 문 세 칸은 챔피언을 이겨야 열리는 전당 장면이고, 로비 기록판은 막힌 벽 칸 위에 있어 바라볼 수 있다", () => {
    const champ = INTERIORS.leagueChampion;
    const door = champ.signs!.filter((s) => s.opens === "hallOfFame");
    expect(door.map((s) => [s.x, s.y, s.requires])).toEqual([[10, 6, "league-lance"], [11, 6, "league-lance"], [12, 6, "league-lance"]]);
    const lobby = INTERIORS.leagueLobby;
    const board = lobby.signs!.filter((s) => s.opens === "hallBoard");
    expect(board).toHaveLength(2);
    for (const s of board) {
      expect(lobby.rows[s.y]![s.x]).toBe("#");
      expect(signInFront(lobby, s.x, s.y + 1, "up")).toBe(s);
      expect(s.requires).toBeUndefined(); // 기록판은 누구나 본다
    }
  });
});
