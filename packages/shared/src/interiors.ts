// 건물 실내 지도(센터·상점). 글자 한 칸 = 한 칸.
//   # 벽   . 바닥   c 카운터   m 출입 매트(밟으면 밖으로)   P 화분   M 회복 기계   s 진열대
//   B 책장   T PC 단말기   S 계단(2층, 꾸밈)   o 방석   g 유리 탁자  (B·T·S·o·g 는 그림용으로 막힌 칸)
// NPC 는 카운터 뒤에 서 있고, 마주 보고 z/Enter 로 말을 걸면 센터·상점 화면이 열린다.

export type InteriorKind = "center" | "shop";
export type InteriorDir = "up" | "down" | "left" | "right";

export interface InteriorNpc {
  x: number;
  y: number;
  /** /field/npc-<sheet>.png */
  sheet: "nurse" | "clerk";
  facing: InteriorDir;
  /** 말을 걸면 여는 화면 */
  opens: InteriorKind;
  nameKo: string;
}

export interface InteriorDef {
  kind: InteriorKind;
  w: number;
  h: number;
  rows: string[];
  /** 들어왔을 때 서는 칸 */
  spawn: { x: number; y: number };
  npcs: InteriorNpc[];
}

export const INTERIORS: Record<InteriorKind, InteriorDef> = {
  center: {
    kind: "center",
    w: 10,
    h: 9,
    rows: [
      "##########",
      "##########",
      "#BP.MM.TP#",
      "#........#",
      "#..cccc..#",
      "#........#",
      "#S.....gg#",
      "#So....oP#",
      "####mm####",
    ],
    spawn: { x: 4, y: 7 },
    npcs: [{ x: 4, y: 3, sheet: "nurse", facing: "down", opens: "center", nameKo: "간호사" }],
  },
  shop: {
    kind: "shop",
    w: 10,
    h: 9,
    rows: [
      "##########",
      "##########",
      "#ss.ss.ss#",
      "#........#",
      "#..cccc..#",
      "#........#",
      "#ss....ss#",
      "#........#",
      "####mm####",
    ],
    spawn: { x: 4, y: 7 },
    npcs: [{ x: 5, y: 3, sheet: "clerk", facing: "down", opens: "shop", nameKo: "점원" }],
  },
};

/** 건물 이름(지도의 door 줄)으로 들어갈 수 있는 실내를 정한다. 아직 실내가 없는 건물은 null. */
export function interiorKindOfDoor(name: string): InteriorKind | null {
  if (name.includes("센터")) return "center";
  if (name.includes("상점")) return "shop";
  return null;
}

/** 걷기 판정용 충돌 격자: 벽·카운터·화분·기계·진열대·NPC 칸은 막힘('#'), 나머지는 걸을 수 있다('.'). */
export function interiorCollision(def: InteriorDef): string[] {
  return def.rows.map((row, y) =>
    row
      .split("")
      .map((c, x) => (".m".includes(c) && !def.npcs.some((n) => n.x === x && n.y === y) ? "." : "#"))
      .join(""),
  );
}

const STEP: Record<InteriorDir, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** (x, y)에서 dir 쪽을 보고 말을 걸 수 있는 NPC. 바로 앞 칸이 카운터면 그 너머 칸까지 본다. */
export function npcInFront(def: InteriorDef, x: number, y: number, dir: InteriorDir): InteriorNpc | null {
  const [dx, dy] = STEP[dir];
  const at = (tx: number, ty: number) => def.npcs.find((n) => n.x === tx && n.y === ty) ?? null;
  const first = at(x + dx, y + dy);
  if (first) return first;
  if (def.rows[y + dy]?.[x + dx] === "c") return at(x + dx * 2, y + dy * 2);
  return null;
}

export function opposite(d: InteriorDir): InteriorDir {
  return d === "up" ? "down" : d === "down" ? "up" : d === "left" ? "right" : "left";
}
