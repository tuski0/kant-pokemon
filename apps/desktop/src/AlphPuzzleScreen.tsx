// 알프의 유적 슬라이드 퍼즐 화면(아래 화면). 규칙은 alphPuzzle.ts.
// 그림: 원작 퍼즐 그림 대신 퍼즐 방마다 정해진 포켓몬(투구 140·프테라 142) 5세대 그림을 돌판에 새긴 것처럼 갈색 돋을새김으로 칠해 4x4 로 자른다(2026-11-30 사용자 결정).
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ALPH_PUZZLE_ART, type AlphPuzzleId, type AlphPuzzlesResponse } from "@kant/shared";
import { SIZE, cancelHeld, homeOf, isCorner, isSolved, moveCursor, newPuzzle, pressA, type PuzzleState } from "./alphPuzzle";
import { useServerUrl } from "./hooks";
import { aLabel, bLabel, dirOf, isA, isB, useControls } from "./keymap";
import { sfx } from "./sound";
import { isTyping } from "./typing";
import { useUi } from "./ui";

const CELL = 30;
const BOARD = CELL * SIZE;
const ART = CELL * 4;
const STONE = "#b99d6e";
const STONE_DARK = "#8a6f45";
const CARVE = "#5b4124";
const CARVE_LIGHT = "#dcc597";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = fail;
    img.src = src;
  });
}

/** 단색으로 칠한 그림 실루엣 */
function silhouette(img: HTMLImageElement, color: string, size: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0, size, size);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = color;
  g.fillRect(0, 0, size, size);
  return c;
}

/** 4x4 그림 전체(ART x ART): 돌 바탕 + 포켓몬 돋을새김. 그림을 못 받으면 돌 바탕에 조각 번호 무늬만. */
function makeArt(img: HTMLImageElement | null): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = ART;
  c.height = ART;
  const g = c.getContext("2d")!;
  g.imageSmoothingEnabled = false;
  g.fillStyle = STONE;
  g.fillRect(0, 0, ART, ART);
  // 돌결
  g.fillStyle = STONE_DARK;
  for (let i = 0; i < 40; i++) g.fillRect((i * 37) % ART, (i * 53) % ART, 2, 1);
  if (img) {
    const size = ART + 24; // 5세대 그림은 여백이 커서 조금 크게
    const off = (ART - size) / 2;
    g.drawImage(silhouette(img, CARVE_LIGHT, size), off - 1, off - 1);
    g.drawImage(silhouette(img, CARVE, size), off + 1, off + 1);
    g.drawImage(silhouette(img, STONE_DARK, size), off, off);
  } else {
    g.fillStyle = CARVE;
    g.font = "bold 14px sans-serif";
    for (let p = 0; p < 16; p++) g.fillText(String(p + 1), (p % 4) * CELL + 9, Math.floor(p / 4) * CELL + 20);
  }
  return c;
}

export function AlphPuzzleScreen({ puzzle, onClose, onSolved }: { puzzle: AlphPuzzleId; onClose: () => void; onSolved: () => void }) {
  useControls();
  const url = useServerUrl();
  const { setScene } = useUi();
  const [st, setSt] = useState<PuzzleState>(() => newPuzzle());
  const [done, setDone] = useState(false);
  const art = useRef<HTMLCanvasElement | null>(null);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const [artReady, setArtReady] = useState(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const solvedRef = useRef(onSolved);
  solvedRef.current = onSolved;

  useEffect(() => {
    if (!url) return;
    let dead = false;
    loadImage(`${url}/sprites/${ALPH_PUZZLE_ART[puzzle].speciesId}.png`)
      .then((img) => makeArt(img))
      .catch(() => makeArt(null))
      .then((a) => {
        if (dead) return;
        art.current = a;
        setArtReady((n) => n + 1);
      });
    return () => {
      dead = true;
    };
  }, [url, puzzle]);

  // 위 화면 안내
  useEffect(() => {
    setScene({
      art: null,
      artKey: done ? "alph-puzzle-done" : "alph-puzzle",
      anim: "fade",
      text: done
        ? `그림이 맞춰졌다! 돌판에 ${ALPH_PUZZLE_ART[puzzle].nameKo}의 모습이 떠올랐다...`
        : `흩어진 조각을 가운데 4x4 칸에 맞춰 그림을 완성하자. 방향키로 움직이고 ${aLabel()} 로 집기·놓기, ${bLabel()} 로 되돌리기·그만두기.`,
      onAdvance: done ? () => solvedRef.current() : undefined,
    });
  }, [done, puzzle, setScene]);
  useEffect(() => () => setScene(null), [setScene]);

  // 키 처리: 상태는 ref 로 읽고 바꾼다(효과음·닫기를 상태 갱신 함수 밖에서 한 번만 하려고).
  const stRef = useRef(st);
  stRef.current = st;
  const doneRef = useRef(done);
  doneRef.current = done;
  useEffect(() => {
    const apply = (n: PuzzleState) => {
      stRef.current = n;
      setSt(n);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || doneRef.current) return;
      const s = stRef.current;
      const dir = dirOf(e);
      if (dir) {
        e.preventDefault();
        const [dx, dy] = dir === "up" ? [0, -1] : dir === "down" ? [0, 1] : dir === "left" ? [-1, 0] : [1, 0];
        apply(moveCursor(s, dx!, dy!));
      } else if (isA(e) && !e.repeat) {
        e.preventDefault();
        const n = pressA(s);
        if (n === s) {
          sfx("deny");
          return;
        }
        apply(n);
        if (isSolved(n)) {
          sfx("levelUp");
          doneRef.current = true;
          setDone(true);
        } else sfx("select");
      } else if (isB(e) && !e.repeat) {
        e.preventDefault();
        if (s.held) apply(cancelHeld(s));
        else closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const g = cv.getContext("2d")!;
    g.imageSmoothingEnabled = false;
    g.fillStyle = "#3a2a1a";
    g.fillRect(0, 0, BOARD, BOARD);
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        if (isCorner(x, y)) continue;
        const inner = x >= 1 && x <= 4 && y >= 1 && y <= 4;
        g.fillStyle = inner ? "#5a4430" : "#4a3624";
        g.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
        const p = st.board[y * SIZE + x];
        if (p !== null && p !== undefined) drawPiece(g, p, x * CELL, y * CELL);
      }
    // 커서와 들고 있는 조각
    const cx = st.cursor.x * CELL;
    const cy = st.cursor.y * CELL;
    if (st.held) drawPiece(g, st.held.piece, cx - 3, cy - 5, true);
    g.strokeStyle = st.held ? "#ffd75a" : "#ffffff";
    g.lineWidth = 2;
    g.strokeRect(cx + 1, cy + 1, CELL - 2, CELL - 2);

    function drawPiece(ctx: CanvasRenderingContext2D, piece: number, px: number, py: number, lifted = false) {
      const h = homeOf(piece);
      if (lifted) {
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(px + 5, py + 7, CELL, CELL);
      }
      if (art.current) ctx.drawImage(art.current, (h.x - 1) * CELL, (h.y - 1) * CELL, CELL, CELL, px, py, CELL, CELL);
      ctx.strokeStyle = "rgba(60,40,20,0.6)";
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, CELL - 1, CELL - 1);
    }
  }, [st, artReady]);

  return (
    <section className="alph-puzzle" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, paddingTop: 8 }}>
      <canvas ref={canvas} width={BOARD} height={BOARD} style={{ width: BOARD * 1.25, height: BOARD * 1.25, imageRendering: "pixelated" }} />
      {done && <p className="onboard-hint">{aLabel()} 로 닫기</p>}
    </section>
  );
}

const HALL_NAME = "알프의 유적 지하";

/**
 * 퍼즐 방 돌판(아래 화면). 이미 푼 계정은 퍼즐 없이 구멍으로 내려가고, 처음이면 퍼즐을 푼 뒤 서버에 기록하고 내려간다.
 * 내려가면 들어온 문 기록은 그대로 두고 실내만 지하 홀로 바꾼다(홀의 사다리로 나오면 그 문 앞).
 */
export function AlphPuzzlePlace({ puzzle, onClose }: { puzzle: AlphPuzzleId; onClose: () => void }) {
  useControls();
  const { interior, setInterior, setScene, setPlace } = useUi();
  const [phase, setPhase] = useState<"loading" | "puzzle" | "falling" | "error">("loading");
  const live = useRef({ interior });
  live.current = { interior };

  const goDown = () => {
    const it = live.current.interior;
    setScene(null);
    setPlace(null);
    if (it) setInterior({ ...it, kind: "alphHall", name: HALL_NAME, arrive: undefined });
  };
  const goDownRef = useRef(goDown);
  goDownRef.current = goDown;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let dead = false;
    invoke<AlphPuzzlesResponse>("alph_puzzles_get")
      .then((r) => {
        if (dead) return;
        if (r.solved.includes(puzzle)) {
          setPhase("falling");
          setScene({ art: null, artKey: "alph-hole", anim: "fade", text: "돌판의 그림은 이미 맞춰져 있다. 그 아래로 열린 구멍에 뛰어내렸다!", onAdvance: () => goDownRef.current() });
        } else setPhase("puzzle");
      })
      .catch(() => {
        if (dead) return;
        setPhase("error");
        setScene({ art: null, artKey: "alph-err", anim: "fade", text: "서버에 연결할 수 없습니다. 잠시 뒤 다시 해 보세요.", onAdvance: () => closeRef.current() });
      });
    return () => {
      dead = true;
    };
  }, [setScene, puzzle]);

  const solved = () => {
    setPhase("falling");
    invoke<AlphPuzzlesResponse>("alph_puzzle_solve", { puzzle })
      .then(() => {
        sfx("hit");
        setScene({ art: null, artKey: "alph-fall", anim: "fade", text: "그때 바닥이 크게 흔들리더니 무너져 내렸다! 아래로 떨어졌다...", onAdvance: () => goDownRef.current() });
      })
      .catch(() => {
        setPhase("error");
        setScene({ art: null, artKey: "alph-err", anim: "fade", text: "서버에 기록하지 못했습니다. 잠시 뒤 다시 맞춰 보세요.", onAdvance: () => closeRef.current() });
      });
  };

  if (phase === "puzzle") return <AlphPuzzleScreen puzzle={puzzle} onClose={onClose} onSolved={solved} />;
  return <p className="onboard-hint">{phase === "loading" ? "..." : `${aLabel()} 로 계속`}</p>;
}
