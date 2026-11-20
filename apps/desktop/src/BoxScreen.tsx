import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BOX_SIZE, PARTY_SIZE } from "@kant/shared";
import { PartyIcon, type Creature, type CreaturesState, useServerUrl } from "./hooks";
import { movePanel, partyErrorText, wrapPage } from "./party";
import { sfx } from "./sound";
import { useUi } from "./ui";

const COLS = 6;
const isAccept = (e: KeyboardEvent) => e.key === "Enter" || e.key === "z" || e.key === "Z";
type Mode = "browse" | "menu" | "pick";
type PickKind = "swap" | "deposit";

const expPct = (c: Creature) =>
  c.expToNext == null || c.levelBaseExp == null || c.exp == null ? undefined : Math.min(100, Math.max(0, ((c.exp - c.levelBaseExp) / Math.max(1, c.expToNext - c.levelBaseExp)) * 100));

/**
 * 박스(PC): 30칸 박스를 넘겨 보고 파티와 포켓몬을 옮긴다.
 * 포켓몬에서 Enter → 메뉴(파티와 교체 / 파티에 넣기), 빈 칸에서 Enter → 맡길 파티 포켓몬 고르기.
 * 고르는 파티 목록은 위 화면에 보인다.
 */
export function BoxScreen({ version, onBack }: { version: number; onBack: () => void }) {
  const url = useServerUrl();
  const { setSummary, summaryPage, setSummaryPage, setBoxView } = useUi();
  const [data, setData] = useState<CreaturesState | null>(null);
  const [boxNo, setBoxNo] = useState(1);
  const [cur, setCur] = useState(0);
  const [mode, setMode] = useState<Mode>("browse");
  const [menuIdx, setMenuIdx] = useState(0);
  const [pickKind, setPickKind] = useState<PickKind>("swap");
  const [pickSel, setPickSel] = useState(0);
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    invoke<CreaturesState>("get_creatures").then(setData).catch((e) => setMsg({ text: partyErrorText(e), err: true }));
  }, [version]);

  const boxes = data?.boxes ?? [];
  const total = boxes.length || 1;
  const byId = (id: string | null | undefined) => (id ? data?.creatures.find((c) => c.id === id) ?? null : null);
  const box = boxes.find((b) => b.box === boxNo) ?? boxes[0];
  const boxSlot = (i: number) => byId(box?.slots[i]);
  const party = (data?.party ?? []).map((id) => byId(id)).filter((c): c is Creature => !!c);
  const under = boxSlot(cur);
  const menuItems = under ? [{ id: "swap", label: "파티와 교체" }, ...(party.length < PARTY_SIZE ? [{ id: "add", label: "파티에 넣기" }] : []), { id: "cancel", label: "취소" }] : [];

  // 위 화면: 고르는 중이면 파티 목록, 아니면 커서 밑 포켓몬의 강점 보기. 나갈 때 필드로 돌아간다.
  useEffect(() => {
    if (mode === "pick") setSummary(null);
    else setSummary(under ?? null);
  }, [under?.id, mode, setSummary]);
  useEffect(() => {
    if (mode !== "pick") {
      setBoxView(null);
      return;
    }
    setBoxView({
      title: pickKind === "swap" ? `${under?.nameKo ?? ""}과(와) 바꿀 파티 포켓몬을 고르세요` : "박스에 맡길 파티 포켓몬을 고르세요",
      rows: party.map((c) => ({ speciesId: c.speciesId, nameKo: c.nameKo, level: c.level, hp: c.hp ?? c.stats?.hp, maxHp: c.stats?.hp, expPct: expPct(c) })),
      sel: pickSel,
      onSelect: (i) => {
        setPickSel(i);
        void act.current.confirm(i);
      },
    });
  }, [mode, pickKind, pickSel, data, cur, boxNo]);
  useEffect(
    () => () => {
      setSummary(null);
      setSummaryPage(0);
      setBoxView(null);
    },
    [setSummary, setSummaryPage, setBoxView],
  );

  const move = async (creatureId: string, to: unknown, ok: string) => {
    setBusy(true);
    try {
      setData(await invoke<CreaturesState>("move_creature", { creatureId, to }));
      sfx("select");
      setMsg({ text: ok, err: false });
      setMode("browse");
    } catch (e) {
      sfx("deny");
      setMsg({ text: partyErrorText(e), err: true });
    } finally {
      setBusy(false);
    }
  };
  const confirm = async (i: number) => {
    if (busy) return;
    const p = party[i];
    if (!p) return;
    if (pickKind === "swap" && under) await move(under.id, { kind: "party", slot: i }, `${p.nameKo}와(과) ${under.nameKo}을(를) 바꿨습니다`);
    else if (pickKind === "deposit") await move(p.id, { kind: "box", box: box?.box ?? 1, slot: cur }, `${p.nameKo}을(를) 박스에 맡겼습니다`);
  };
  const choose = async (id: string) => {
    if (!under) return;
    if (id === "swap") {
      setPickKind("swap");
      setPickSel(0);
      setMode("pick");
    } else if (id === "add") await move(under.id, { kind: "party", slot: party.length }, `${under.nameKo}을(를) 파티에 넣었습니다`);
    else setMode("browse");
  };
  const act = useRef({ confirm, choose });
  act.current = { confirm, choose };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || busy) return;
      const k = e.key;
      const back = k === "Escape" || k === "x" || k === "X" || k === "Backspace";
      if (mode === "pick") {
        e.preventDefault();
        e.stopPropagation();
        if (k.startsWith("Arrow")) {
          sfx("select");
          setPickSel((s) => {
            const t = movePanel(s, k as "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown");
            return t < party.length ? t : s;
          });
        } else if (isAccept(e) && !e.repeat) void act.current.confirm(pickSel);
        else if (back) setMode(pickKind === "swap" ? "menu" : "browse");
        return;
      }
      if (mode === "menu") {
        e.preventDefault();
        e.stopPropagation();
        if (k === "ArrowUp" || k === "ArrowDown") setMenuIdx((m) => (m + (k === "ArrowDown" ? 1 : -1) + menuItems.length) % menuItems.length);
        else if (isAccept(e) && !e.repeat) void act.current.choose(menuItems[menuIdx]!.id);
        else if (back) setMode("browse");
        return;
      }
      if (k.startsWith("Arrow")) {
        e.preventDefault();
        sfx("select");
        const col = cur % COLS;
        const row = Math.floor(cur / COLS);
        if (k === "ArrowLeft") {
          if (col > 0) setCur(cur - 1);
          else {
            setBoxNo((b) => ((b - 2 + total) % total) + 1);
            setCur(row * COLS + COLS - 1);
          }
        } else if (k === "ArrowRight") {
          if (col < COLS - 1) setCur(cur + 1);
          else {
            setBoxNo((b) => (b % total) + 1);
            setCur(row * COLS);
          }
        } else if (k === "ArrowUp") setCur(Math.max(0, cur - COLS));
        else setCur(Math.min(BOX_SIZE - 1, cur + COLS));
      } else if (isAccept(e) && !e.repeat) {
        e.preventDefault();
        if (under) {
          setMenuIdx(0);
          setMode("menu");
          setMsg(null);
        } else if (party.length > 1) {
          setPickKind("deposit");
          setPickSel(0);
          setMode("pick");
          setMsg(null);
        } else setMsg({ text: "파티에 한 마리는 남아야 합니다", err: true });
      } else if (k === "Tab") {
        e.preventDefault();
        setSummaryPage(wrapPage(summaryPage, 1));
      } else if (back) {
        e.preventDefault();
        e.stopPropagation();
        onBack();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });

  return (
    <div className="pcbox">
      <div className="pcbox-head">
        <button className="btn small" onClick={() => setBoxNo((b) => ((b - 2 + total) % total) + 1)} aria-label="이전 박스">◀</button>
        <strong>박스 {box?.box ?? 1} / {total}</strong>
        <button className="btn small" onClick={() => setBoxNo((b) => (b % total) + 1)} aria-label="다음 박스">▶</button>
        <button className="btn back" onClick={onBack} aria-label="돌아가기">✕ 돌아가기</button>
      </div>
      <div className="pcbox-grid">
        {Array.from({ length: BOX_SIZE }, (_, i) => {
          const c = boxSlot(i);
          return (
            <button key={i} className={["pcbox-cell", c ? "" : "empty", i === cur && mode !== "pick" ? "on" : ""].filter(Boolean).join(" ")} aria-label={c ? c.nameKo : "빈 칸"} onClick={() => setCur(i)}>
              {c && <PartyIcon url={url} speciesId={c.speciesId} box={34} />}
            </button>
          );
        })}
      </div>
      <p className={msg?.err ? "party-msg err" : "party-msg"}>
        {msg?.text ?? (under ? `${under.nameKo} Lv.${under.level} · Enter 로 메뉴` : "빈 칸 · Enter 로 파티 포켓몬 맡기기")}
      </p>
      {mode === "menu" && under && (
        <div className="party-menu" role="menu">
          {menuItems.map((m, i) => (
            <button key={m.id} role="menuitem" className={i === menuIdx ? "on" : ""} onClick={() => void act.current.choose(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
      )}
      {mode === "pick" && <p className="hint pcbox-pickhint">위 화면에서 고르기 · 방향키 · Enter 결정 · x 취소</p>}
    </div>
  );
}
