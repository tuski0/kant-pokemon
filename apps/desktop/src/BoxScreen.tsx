import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BOX_SIZE, PARTY_SIZE } from "@kant/shared";
import { PartyIcon, type Creature, type CreaturesState, useServerUrl } from "./hooks";
import { partyErrorText, wrapPage } from "./party";
import { sfx } from "./sound";
import { useUi } from "./ui";

const COLS = 6;
const ROWS = BOX_SIZE / COLS;
const isAccept = (e: KeyboardEvent) => e.key === "Enter" || e.key === "z" || e.key === "Z";
type Cursor = { area: "box" | "party"; i: number };

/**
 * 박스(PC): 30칸 박스를 넘겨 보고 파티와 포켓몬을 옮긴다. 위 화면은 고른 포켓몬의 강점 보기.
 * Enter 로 집고, 옮길 칸에서 Enter 로 놓는다(차 있으면 서로 바꾼다). x 로 집기 취소.
 */
export function BoxScreen({ version, onBack }: { version: number; onBack: () => void }) {
  const url = useServerUrl();
  const { setSummary, summaryPage, setSummaryPage } = useUi();
  const [data, setData] = useState<CreaturesState | null>(null);
  const [boxNo, setBoxNo] = useState(1);
  const [cur, setCur] = useState<Cursor>({ area: "box", i: 0 });
  const [holding, setHolding] = useState<Creature | null>(null);
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    invoke<CreaturesState>("get_creatures").then(setData).catch((e) => setMsg({ text: partyErrorText(e), err: true }));
  }, [version]);

  const boxes = data?.boxes ?? [];
  const byId = (id: string | null | undefined) => (id ? data?.creatures.find((c) => c.id === id) ?? null : null);
  const box = boxes.find((b) => b.box === boxNo) ?? boxes[0];
  const boxSlot = (i: number) => byId(box?.slots[i]);
  const partySlot = (i: number) => byId(data?.party?.[i]);
  const at = (c: Cursor) => (c.area === "box" ? boxSlot(c.i) : partySlot(c.i));
  const under = at(cur);

  // 위 화면: 커서 밑 포켓몬(없으면 집은 것)의 강점 보기. 나갈 때 필드로 돌아간다.
  useEffect(() => {
    setSummary(under ?? null);
  }, [under?.id, setSummary]);
  useEffect(
    () => () => {
      setSummary(null);
      setSummaryPage(0);
    },
    [setSummary, setSummaryPage],
  );

  const drop = async () => {
    if (!holding || busy) return;
    const to = cur.area === "party" ? { kind: "party", slot: cur.i } : { kind: "box", box: box?.box ?? 1, slot: cur.i };
    if (under?.id === holding.id) {
      setHolding(null);
      return;
    }
    setBusy(true);
    try {
      const d = await invoke<CreaturesState>("move_creature", { creatureId: holding.id, to });
      setData(d);
      sfx("select");
      setMsg({ text: under ? `${holding.nameKo}와(과) ${under.nameKo}의 자리를 바꿨습니다` : `${holding.nameKo}을(를) 옮겼습니다`, err: false });
      setHolding(null);
    } catch (e) {
      sfx("deny");
      setMsg({ text: String(e) === "invalid_slot" ? "파티 안에서는 빈 칸으로 옮길 수 없습니다" : partyErrorText(e), err: true });
    } finally {
      setBusy(false);
    }
  };
  const act = useRef({ drop });
  act.current = { drop };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || busy) return;
      const k = e.key;
      const total = boxes.length || 1;
      if (k.startsWith("Arrow")) {
        e.preventDefault();
        sfx("select");
        setCur((c) => {
          if (c.area === "party") {
            if (k === "ArrowLeft") return { area: "party", i: Math.max(0, c.i - 1) };
            if (k === "ArrowRight") return { area: "party", i: Math.min(PARTY_SIZE - 1, c.i + 1) };
            if (k === "ArrowUp") return { area: "box", i: (ROWS - 1) * COLS + Math.min(c.i, COLS - 1) };
            return c;
          }
          const col = c.i % COLS;
          const row = Math.floor(c.i / COLS);
          if (k === "ArrowLeft") {
            if (col > 0) return { ...c, i: c.i - 1 };
            setBoxNo((b) => ((b - 2 + total) % total) + 1);
            return { ...c, i: row * COLS + COLS - 1 };
          }
          if (k === "ArrowRight") {
            if (col < COLS - 1) return { ...c, i: c.i + 1 };
            setBoxNo((b) => (b % total) + 1);
            return { ...c, i: row * COLS };
          }
          if (k === "ArrowUp") return { ...c, i: Math.max(0, c.i - COLS) };
          return row === ROWS - 1 ? { area: "party", i: Math.min(col, PARTY_SIZE - 1) } : { ...c, i: c.i + COLS };
        });
      } else if (isAccept(e) && !e.repeat) {
        e.preventDefault();
        if (holding) void act.current.drop();
        else if (under) {
          setHolding(under);
          setMsg({ text: `${under.nameKo}을(를) 집었습니다. 옮길 칸에서 Enter · x 취소`, err: false });
        }
      } else if (k === "Tab") {
        e.preventDefault();
        setSummaryPage(wrapPage(summaryPage, 1));
      } else if (k === "Escape" || k === "x" || k === "X" || k === "Backspace") {
        e.preventDefault();
        e.stopPropagation();
        if (holding) {
          setHolding(null);
          setMsg(null);
        } else onBack();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  const cell = (c: Creature | null, active: boolean, key: string, onClick: () => void) => (
    <button key={key} className={["pcbox-cell", c ? "" : "empty", active ? "on" : "", holding && c && c.id === holding.id ? "held" : ""].filter(Boolean).join(" ")} onClick={onClick} aria-label={c ? c.nameKo : "빈 칸"}>
      {c && <PartyIcon url={url} speciesId={c.speciesId} box={34} />}
    </button>
  );
  const total = boxes.length || 1;
  return (
    <div className="pcbox">
      <div className="pcbox-head">
        <button className="btn small" onClick={() => setBoxNo((b) => ((b - 2 + total) % total) + 1)} aria-label="이전 박스">◀</button>
        <strong>박스 {box?.box ?? 1} / {total}</strong>
        <button className="btn small" onClick={() => setBoxNo((b) => (b % total) + 1)} aria-label="다음 박스">▶</button>
        <button className="btn back" onClick={onBack} aria-label="돌아가기">✕ 돌아가기</button>
      </div>
      <div className="pcbox-grid">
        {Array.from({ length: BOX_SIZE }, (_, i) => cell(boxSlot(i), cur.area === "box" && cur.i === i, `b${i}`, () => setCur({ area: "box", i })))}
      </div>
      <div className="pcbox-party-label">파티</div>
      <div className="pcbox-party">
        {Array.from({ length: PARTY_SIZE }, (_, i) => cell(partySlot(i), cur.area === "party" && cur.i === i, `p${i}`, () => setCur({ area: "party", i })))}
      </div>
      <p className={msg?.err ? "party-msg err" : "party-msg"}>{msg?.text ?? (under ? `${under.nameKo} Lv.${under.level}` : holding ? "놓을 칸을 고르세요" : "Enter 로 집기 · Tab 쪽 넘기기")}</p>
    </div>
  );
}
