import { useEffect, useRef } from "react";
import { advance, currentDir, heroCell, initialWalk, pressDir, releaseDir, renderPos, type Dir, type WalkState } from "@kant/field";
import { INTERIORS, interiorCollision, npcInFront, opposite, type InteriorDef, type InteriorNpc } from "@kant/shared";
import { useServerUrl } from "./hooks";
import { sfx } from "./sound";
import { useUi } from "./ui";

const T = 24; // 칸(px)
const HERO = 48; // 걷기 그림 한 칸
const FEET = 45;
const DIR_KEYS: Record<string, Dir> = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
const DIR_ROW: Record<Dir, number> = { down: 0, left: 1, right: 2, up: 3 };
const isAccept = (e: KeyboardEvent) => e.key === "Enter" || e.key === "z" || e.key === "Z";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(src));
    img.src = src;
  });
}

/** 바닥·벽·소품을 코드로 그린다(임시 그림, 나중에 원작풍 타일로 바꿀 수 있다). */
function drawRoom(ctx: CanvasRenderingContext2D, def: InteriorDef) {
  const center = def.kind === "center";
  const floorA = center ? "#f3dfe0" : "#e6d3b0";
  const floorB = center ? "#ead0d3" : "#dcc69e";
  const wall = center ? "#e8a3b0" : "#9b7a52";
  const wallDark = center ? "#c97d8e" : "#6f5233";
  for (let y = 0; y < def.h; y++) {
    for (let x = 0; x < def.w; x++) {
      const c = def.rows[y]![x]!;
      const px = x * T;
      const py = y * T;
      if (c === "#") {
        ctx.fillStyle = y < 2 ? wall : wallDark;
        ctx.fillRect(px, py, T, T);
        if (y === 1) {
          ctx.fillStyle = wallDark;
          ctx.fillRect(px, py + T - 5, T, 5);
        }
        continue;
      }
      ctx.fillStyle = (x + y) % 2 === 0 ? floorA : floorB;
      ctx.fillRect(px, py, T, T);
      if (c === "m") {
        ctx.fillStyle = "#c0392b";
        ctx.fillRect(px + 1, py + 3, T - 2, T - 6);
        ctx.fillStyle = "#e8a09a";
        ctx.fillRect(px + 3, py + 6, T - 6, 2);
      } else if (c === "c") {
        ctx.fillStyle = center ? "#b9566a" : "#8a5a2b";
        ctx.fillRect(px, py + 4, T, T - 4);
        ctx.fillStyle = center ? "#e8a3b0" : "#c58e55";
        ctx.fillRect(px, py + 4, T, 7);
        ctx.fillStyle = "rgba(0,0,0,0.18)";
        ctx.fillRect(px, py + T - 3, T, 3);
      } else if (c === "P") {
        ctx.fillStyle = "#7a4a2a";
        ctx.fillRect(px + 7, py + 14, 10, 8);
        ctx.fillStyle = "#3f8f4a";
        ctx.beginPath();
        ctx.arc(px + 12, py + 10, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#5fb86a";
        ctx.fillRect(px + 8, py + 6, 4, 4);
      } else if (c === "M") {
        ctx.fillStyle = "#e9eef5";
        ctx.fillRect(px + 1, py + 2, T - 2, T - 4);
        ctx.fillStyle = "#7f93ad";
        ctx.fillRect(px + 1, py + 2, T - 2, 3);
        ctx.fillStyle = "#e4504a";
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(px + 6 + i * 6, py + 13, 2.4, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (c === "s") {
        ctx.fillStyle = "#6f4b2a";
        ctx.fillRect(px, py + 2, T, T - 4);
        ctx.fillStyle = "#9a7040";
        ctx.fillRect(px + 1, py + 4, T - 2, 7);
        ctx.fillRect(px + 1, py + 14, T - 2, 7);
        const cols = ["#e4504a", "#3b82c4", "#e8c020", "#3fa36a"];
        for (let r = 0; r < 2; r++) for (let i = 0; i < 4; i++) {
          ctx.fillStyle = cols[(i + r) % 4]!;
          ctx.fillRect(px + 3 + i * 5, py + 5 + r * 10, 4, 5);
        }
      }
    }
  }
  // 앞 줄 벽 그림자
  ctx.fillStyle = "rgba(0,0,0,0.12)";
  ctx.fillRect(0, 2 * T, def.w * T, 3);
}

/** 센터·상점 실내를 걷는 위 화면. 마주 보고 z/Enter 로 NPC 에게 말을 걸고, 아래 매트를 밟으면 밖으로 나간다. */
export function InteriorView({ visible }: { visible: boolean }) {
  const url = useServerUrl();
  const { interior, setInterior, setPlace, place, trainer } = useUi();
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const walk = useRef<WalkState | null>(null);
  const held = useRef<Dir[]>([]);
  const npcFacing = useRef<Record<string, Dir>>({});
  const sheets = useRef<{ hero: HTMLImageElement | null; npc: Record<string, HTMLImageElement> }>({ hero: null, npc: {} });
  const raf = useRef(0);
  const last = useRef(0);
  const live = useRef({ visible, interior, place });
  live.current = { visible, interior, place };

  const def = interior ? INTERIORS[interior.kind] : null;

  // 들어올 때: 위치·그림 준비
  useEffect(() => {
    if (!interior || !def || !url || !trainer) return;
    walk.current = initialWalk(def.spawn.x, def.spawn.y, "up");
    held.current = [];
    npcFacing.current = Object.fromEntries(def.npcs.map((n) => [n.sheet, n.facing]));
    let dead = false;
    Promise.all([loadImage(`${url}/field/hero-${trainer}-walk.png`), ...def.npcs.map((n) => loadImage(`${url}/field/npc-${n.sheet}.png`))])
      .then(([hero, ...npcs]) => {
        if (dead) return;
        sheets.current = { hero: hero!, npc: Object.fromEntries(def.npcs.map((n, i) => [n.sheet, npcs[i]!])) };
        kick();
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, [interior?.kind, interior?.door.x, interior?.door.y, url, trainer]);

  const draw = () => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const st = walk.current;
    const d = live.current.interior ? INTERIORS[live.current.interior.kind] : null;
    if (!canvas || !wrap || !st || !d || !live.current.visible) return;
    const cw = wrap.clientWidth;
    const ch = wrap.clientHeight;
    if (cw === 0 || ch === 0) return;
    const dpr = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const k = Math.min(cw / (d.w * T), ch / (d.h * T));
    const ox = (cw - d.w * T * k) / 2;
    const oy = (ch - d.h * T * k) / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#1d2230";
    ctx.fillRect(0, 0, cw, ch);
    ctx.setTransform(dpr * k, 0, 0, dpr * k, ox * dpr, oy * dpr);
    drawRoom(ctx, d);
    const sprite = (sheet: HTMLImageElement, col: number, row: number, x: number, y: number) => {
      ctx.drawImage(sheet, col * HERO, row * HERO, HERO, HERO, (x + 0.5) * T - HERO / 2, (y + 1) * T - FEET, HERO, HERO);
    };
    const pos = renderPos(st);
    const actors: { y: number; paint: () => void }[] = d.npcs.flatMap((n) => {
      const sh = sheets.current.npc[n.sheet];
      return sh ? [{ y: n.y, paint: () => sprite(sh, 0, DIR_ROW[npcFacing.current[n.sheet] ?? n.facing], n.x, n.y) }] : [];
    });
    if (sheets.current.hero) {
      const hero = sheets.current.hero;
      const cell = heroCell(st);
      actors.push({ y: st.move ? (st.move.elapsed / st.move.duration >= 0.5 ? st.move.toY : st.move.fromY) : st.y, paint: () => sprite(hero, cell.col, cell.row, pos.x, pos.y) });
    }
    actors.sort((a, b) => a.y - b.y).forEach((a) => a.paint());
  };

  const kickRef = useRef<() => void>(() => {});
  const kick = () => kickRef.current();
  useEffect(() => {
    const tick = (now: number) => {
      raf.current = 0;
      const st = walk.current;
      const { visible: vis, interior: it } = live.current;
      if (!st || !vis || !it) return;
      const d = INTERIORS[it.kind];
      const dt = Math.min(now - last.current, 100);
      last.current = now;
      const n = advance(st, { collision: interiorCollision(d), heights: d.rows.map((r) => r.split("").map(() => 0)) }, { dir: live.current.place ? null : currentDir(held.current), run: false, bike: false }, dt);
      walk.current = n;
      draw();
      // 매트에 올라서면 밖으로
      if (!n.move && d.rows[n.y]?.[n.x] === "m") {
        held.current = [];
        sfx("select");
        window.dispatchEvent(new CustomEvent("kant:exit-interior", { detail: it.door }));
        setInterior(null);
        return;
      }
      if (n.move || held.current.length > 0 || n.turn > 0) raf.current = requestAnimationFrame(tick);
    };
    kickRef.current = () => {
      if (!raf.current) {
        last.current = performance.now();
        raf.current = requestAnimationFrame(tick);
      }
    };
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [setInterior]);

  // 보이게 되면 다시 그린다
  useEffect(() => {
    if (visible) {
      draw();
      kick();
    }
  }, [visible, interior]);

  useEffect(() => {
    const talk = (npc: InteriorNpc) => {
      if (!live.current.interior) return;
      held.current = [];
      sfx("select");
      setPlace({ kind: npc.opens, name: live.current.interior.name });
    };
    const onDown = (e: KeyboardEvent) => {
      const { visible: vis, interior: it, place: pl } = live.current;
      if (!vis || !it || pl || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const dir = DIR_KEYS[e.key];
      if (dir) {
        e.preventDefault();
        if (!e.repeat) held.current = pressDir(held.current, dir);
        kick();
      } else if (isAccept(e) && !e.repeat && walk.current && !walk.current.move) {
        const d = INTERIORS[it.kind];
        const st = walk.current;
        const npc = npcInFront(d, st.x, st.y, st.facing);
        if (npc) {
          e.preventDefault();
          npcFacing.current[npc.sheet] = opposite(st.facing);
          draw();
          talk(npc);
        }
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const dir = DIR_KEYS[e.key];
      if (dir) held.current = releaseDir(held.current, dir);
    };
    const onBlur = () => {
      held.current = [];
    };
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [setPlace]);

  return (
    <div ref={wrapRef} className="field" style={{ display: visible ? "block" : "none" }}>
      <canvas ref={canvasRef} className="field-canvas" />
    </div>
  );
}
