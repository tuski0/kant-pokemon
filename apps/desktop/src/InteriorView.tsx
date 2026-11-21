import { useEffect, useRef } from "react";
import { advance, currentDir, heroCell, initialWalk, pressDir, releaseDir, renderPos, type Dir, type WalkState } from "@kant/field";
import { INTERIORS, interiorCollision, npcInFront, opposite, signInFront, type InteriorDef, type InteriorNpc } from "@kant/shared";
import { useServerUrl } from "./hooks";
import { sfx } from "./sound";
import { dirOf, dirOfCode, isA } from "./keymap";
import { useUi } from "./ui";
import { drawInterior, TILE as T } from "./interiorArt";

const HERO = 48; // 걷기 그림 한 칸
const FEET = 45;
const DIR_ROW: Record<Dir, number> = { down: 0, left: 1, right: 2, up: 3 };

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(src));
    img.src = src;
  });
}

/** 센터·상점 실내를 걷는 위 화면. 마주 보고 A 키로 NPC 에게 말을 걸고, 아래 매트를 밟으면 밖으로 나간다. */
export function InteriorView({ visible }: { visible: boolean }) {
  const url = useServerUrl();
  const { interior, setInterior, setPlace, setScene, place, trainer } = useUi();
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
    drawInterior(ctx, d);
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
      if (npc.opens) setPlace({ kind: npc.opens, name: live.current.interior.name });
      else say(npc.line ?? "");
    };
    // 대사만 있는 말 걸기(체육관 사람·석상): 위 화면에 대화창이 뜨고 A 로 닫으면 실내로 돌아온다.
    const say = (text: string) => setScene({ art: null, artKey: `interior-${Date.now()}`, anim: "fade", text, onAdvance: () => setScene(null) });
    const onDown = (e: KeyboardEvent) => {
      const { visible: vis, interior: it, place: pl } = live.current;
      if (!vis || !it || pl || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      const dir = dirOf(e);
      if (dir) {
        e.preventDefault();
        if (!e.repeat) held.current = pressDir(held.current, dir);
        kick();
      } else if (isA(e) && !e.repeat && walk.current && !walk.current.move) {
        const d = INTERIORS[it.kind];
        const st = walk.current;
        const npc = npcInFront(d, st.x, st.y, st.facing);
        if (npc) {
          e.preventDefault();
          npcFacing.current[npc.sheet] = opposite(st.facing);
          draw();
          talk(npc);
        } else {
          const sign = signInFront(d, st.x, st.y, st.facing);
          if (sign) {
            e.preventDefault();
            held.current = [];
            sfx("select");
            say(sign.text);
          }
        }
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const dir = dirOfCode(e.code);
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
  }, [setPlace, setScene]);

  return (
    <div ref={wrapRef} className="field" style={{ display: visible ? "block" : "none" }}>
      <canvas ref={canvasRef} className="field-canvas" />
    </div>
  );
}
