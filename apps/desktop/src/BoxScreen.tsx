import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { BOX_SIZE, PARTY_SIZE } from "@kant/shared";
import { PartyIcon, type Creature, type CreaturesState, useServerUrl } from "./hooks";
import { movePanel, partyErrorText, wrapPage } from "./party";
import { preloadCreatureIcons } from "./iconPreload";
import { sfx } from "./sound";
import { aLabel, arrowOf, bLabel, dirLabel, isA, isB, useControls } from "./keymap";
import { useUi } from "./ui";
import { isTyping } from "./typing";
import { BOX_TAB_ALL, BOX_TABS, boxTabLabel, boxTabShort, cycleBoxTab, filterBoxCreatures, filterTitle, pageCount, pageSlots, wrapIndex } from "./boxFilter";

const COLS = 6;
type Mode = "browse" | "menu" | "pick" | "carry";
type PickKind = "swap" | "deposit";

const expPct = (c: Creature) =>
  c.expToNext == null || c.levelBaseExp == null || c.exp == null ? undefined : Math.min(100, Math.max(0, ((c.exp - c.levelBaseExp) / Math.max(1, c.expToNext - c.levelBaseExp)) * 100));

/**
 * 박스(PC): 30칸 박스를 넘겨 보고 파티와 포켓몬을 옮긴다.
 * 포켓몬에서 A → 메뉴(파티와 교체 / 파티에 넣기 / 옮기기), 빈 칸에서 A → 맡길 파티 포켓몬 고르기.
 * 옮기기(원작 방식): 포켓몬을 집어 커서로 칸(다른 박스 포함)을 골라 A 로 놓는다.
 * 빈 칸이면 놓이고 포켓몬이 있으면 둘만 자리를 바꾼다. B 는 취소. 자동 정렬은 없다.
 * 고르는 파티 목록은 위 화면에 보인다.
 */
export function BoxScreen({ version, onBack }: { version: number; onBack: () => void }) {
  const url = useServerUrl();
  useControls();
  const { setSummary, summaryPage, setSummaryPage, setBoxView, setBoxTabs } = useUi();
  const [data, setData] = useState<CreaturesState | null>(null);
  const [boxNo, setBoxNo] = useState(1);
  const [cur, setCur] = useState(0);
  const [mode, setMode] = useState<Mode>("browse");
  const [menuIdx, setMenuIdx] = useState(0);
  const [pickKind, setPickKind] = useState<PickKind>("swap");
  const [pickSel, setPickSel] = useState(0);
  const [msg, setMsg] = useState<{ text: string; err: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [heldId, setHeldId] = useState<string | null>(null);
  // 거르기 탭(보기만 거른다, 박스를 열 때는 항상 [전체]). 거른 탭에서는 30칸씩 쪽으로 모아 보인다.
  const [tab, setTab] = useState(BOX_TAB_ALL);
  const [page, setPage] = useState(0);

  useEffect(() => {
    invoke<CreaturesState>("get_creatures").then(setData).catch((e) => setMsg({ text: partyErrorText(e), err: true }));
  }, [version]);

  const boxes = data?.boxes ?? [];
  const total = boxes.length || 1;
  const byId = (id: string | null | undefined) => (id ? data?.creatures.find((c) => c.id === id) ?? null : null);
  const box = boxes.find((b) => b.box === boxNo) ?? boxes[0];
  const filtered = tab !== BOX_TAB_ALL;
  const fList = filtered ? filterBoxCreatures(boxes, (id) => byId(id) ?? undefined, tab) : [];
  const pages = pageCount(fList.length);
  const curPage = Math.min(page, pages - 1);
  const fSlots = filtered ? pageSlots(fList, curPage) : [];
  const boxSlot = (i: number) => (filtered ? fSlots[i] ?? null : byId(box?.slots[i]));
  const party = (data?.party ?? []).map((id) => byId(id)).filter((c): c is Creature => !!c);
  const under = boxSlot(cur);
  const held = byId(heldId);

  // 그림 미리 받기: 데이터가 오면 박스 안 모든 포켓몬(+파티)의 아이콘을 뒤에서 받아 두고, 지금 보이는 칸은 앞으로 당긴다.
  useEffect(() => {
    if (!url || !data) return;
    const all = [...data.party ?? [], ...boxes.flatMap((b) => b.slots)].map((id) => byId(id)).filter((c): c is Creature => !!c);
    preloadCreatureIcons(url, all);
  }, [url, data]);
  useEffect(() => {
    if (!url || !data) return;
    const visible = Array.from({ length: BOX_SIZE }, (_, i) => boxSlot(i)).filter((c): c is Creature => !!c);
    preloadCreatureIcons(url, [...visible, ...party], { front: true });
  }, [url, data, boxNo, tab, page]);
  const menuItems = under
    ? [{ id: "swap", label: "파티와 교체" }, ...(party.length < PARTY_SIZE ? [{ id: "add", label: "파티에 넣기" }] : []), ...(filtered ? [] : [{ id: "carry", label: "옮기기" }]), { id: "cancel", label: "취소" }]
    : [];

  const hint =
    mode === "carry" && held
      ? under && under.id !== held.id
        ? `${held.nameKo}와(과) ${under.nameKo}의 자리를 바꿉니다 · ${aLabel()} 놓기 · ${bLabel()} 취소`
        : `${held.nameKo}을(를) 들고 있습니다 · ${aLabel()} 놓기 · ${bLabel()} 취소`
      : under
        ? `${under.nameKo} Lv.${under.level} · ${aLabel()} 로 메뉴 · Tab 세대 · R 정보/능력치/기술`
        : filtered
          ? `Tab 세대 · 옮기기·맡기기는 [전체] 탭에서`
          : `빈 칸 · ${aLabel()} 로 파티 포켓몬 맡기기 · Tab 세대`;

  // 위 화면: 고르는 중이면 파티 목록, 아니면 커서 밑 포켓몬의 강점 보기. 나갈 때 필드로 돌아간다.
  useEffect(() => {
    if (mode === "pick") setSummary(null);
    else setSummary((mode === "carry" ? held : under) ?? null);
  }, [under?.id, held?.id, mode, setSummary]);
  useEffect(() => {
    if (mode !== "pick") {
      setBoxView(null);
      return;
    }
    setBoxView({
      title: pickKind === "swap" ? `${under?.nameKo ?? ""}과(와) 바꿀 파티 포켓몬을 고르세요` : "박스에 맡길 파티 포켓몬을 고르세요",
      rows: party.map((c) => ({ speciesId: c.speciesId, nameKo: c.nameKo, level: c.level, shiny: c.shiny, form: c.form, hp: c.hp ?? c.stats?.hp, maxHp: c.stats?.hp, expPct: expPct(c) })),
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
      setBoxTabs(null);
    },
    [setSummary, setSummaryPage, setBoxView, setBoxTabs],
  );

  const move = async (creatureId: string, to: unknown, ok: string) => {
    setBusy(true);
    try {
      setData(await invoke<CreaturesState>("move_creature", { creatureId, to }));
      sfx("select");
      setMsg({ text: ok, err: false });
      setHeldId(null);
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
    else if (id === "carry") {
      setHeldId(under.id);
      setMode("carry");
      setMsg(null);
    } else setMode("browse");
  };
  /** 집은 포켓몬을 커서 칸에 놓는다. 제자리면 그냥 내려놓고, 빈 칸이면 이동, 차 있으면 서버가 둘을 맞바꾼다. */
  const drop = async () => {
    if (busy || !held) return;
    if (under?.id === held.id) {
      setHeldId(null);
      setMode("browse");
      return;
    }
    const text = under ? `${held.nameKo}와(과) ${under.nameKo}의 자리를 바꿨습니다` : `${held.nameKo}을(를) 옮겼습니다`;
    await move(held.id, { kind: "box", box: box?.box ?? 1, slot: cur }, text);
  };
  const act = useRef({ confirm, choose, drop });
  act.current = { confirm, choose, drop };

  /** 커서 이동. 박스 좌우 끝에서 더 가면 이웃 박스로 넘어간다. */
  const changeTab = (t: number) => {
    sfx("select");
    setTab(t);
    setPage(0);
    setCur(0);
    setMsg(null);
  };
  // 위 화면 맨 아래 세대 탭 줄. 파티 고르는 중에는 숨기고, 클릭은 둘러보기 모드에서만 바꾼다.
  const tabPick = useRef((_t: number) => {});
  tabPick.current = (t: number) => {
    if (mode === "browse") changeTab(t);
  };
  useEffect(() => {
    if (mode === "pick") {
      setBoxTabs(null);
      return;
    }
    setBoxTabs({ tabs: BOX_TABS.map((t) => ({ id: t, label: boxTabLabel(t), short: boxTabShort(t) })), current: tab, onPick: (t) => tabPick.current(t) });
  }, [mode, tab, setBoxTabs]);
  const navigate = (k: string) => {
    sfx("select");
    const col = cur % COLS;
    const row = Math.floor(cur / COLS);
    const turnPage = (d: number) => setPage(wrapIndex(curPage, pages, d));
    if (k === "ArrowLeft") {
      if (col > 0) setCur(cur - 1);
      else if (filtered) {
        turnPage(-1);
        setCur(row * COLS + COLS - 1);
      } else {
        setBoxNo((b) => ((b - 2 + total) % total) + 1);
        setCur(row * COLS + COLS - 1);
      }
    } else if (k === "ArrowRight") {
      if (col < COLS - 1) setCur(cur + 1);
      else if (filtered) {
        turnPage(1);
        setCur(row * COLS);
      } else {
        setBoxNo((b) => (b % total) + 1);
        setCur(row * COLS);
      }
    } else if (k === "ArrowUp") setCur(Math.max(0, cur - COLS));
    else if (k === "ArrowDown") setCur(Math.min(BOX_SIZE - 1, cur + COLS));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || busy) return;
      const k = arrowOf(e);
      const back = isB(e);
      if (mode === "pick") {
        e.preventDefault();
        e.stopPropagation();
        if (k) {
          sfx("select");
          setPickSel((s) => {
            const t = movePanel(s, k);
            return t < party.length ? t : s;
          });
        } else if (isA(e) && !e.repeat) void act.current.confirm(pickSel);
        else if (back) setMode(pickKind === "swap" ? "menu" : "browse");
        return;
      }
      if (mode === "menu") {
        e.preventDefault();
        e.stopPropagation();
        if (k === "ArrowUp" || k === "ArrowDown") setMenuIdx((m) => (m + (k === "ArrowDown" ? 1 : -1) + menuItems.length) % menuItems.length);
        else if (isA(e) && !e.repeat) void act.current.choose(menuItems[menuIdx]!.id);
        else if (back) setMode("browse");
        return;
      }
      if (mode === "carry") {
        // Enter(전체 채팅) 같은 다른 키는 가로채지 않는다.
        if (!k && !isA(e) && !back) return;
        e.preventDefault();
        e.stopPropagation();
        if (k) navigate(k);
        else if (isA(e)) {
          if (!e.repeat) void act.current.drop();
        } else {
          sfx("deny");
          setHeldId(null);
          setMode("browse");
          setMsg(null);
        }
        return;
      }
      if (k) {
        e.preventDefault();
        navigate(k);
      } else if (isA(e) && !e.repeat) {
        e.preventDefault();
        if (under) {
          setMenuIdx(0);
          setMode("menu");
          setMsg(null);
        } else if (filtered) {
          setMsg({ text: "맡기기는 [전체] 탭에서 하세요", err: true });
        } else if (party.length > 1) {
          setPickKind("deposit");
          setPickSel(0);
          setMode("pick");
          setMsg(null);
        } else setMsg({ text: "파티에 한 마리는 남아야 합니다", err: true });
      } else if (e.key === "Tab") {
        e.preventDefault();
        e.stopPropagation();
        changeTab(cycleBoxTab(tab, e.shiftKey ? -1 : 1));
      } else if (e.code === "KeyR" && !e.repeat) {
        // 상세 쪽 넘기기(정보/능력치/기술): 2026-12-18 에 Tab 에서 R 로 옮김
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
        <button className="btn small" onClick={() => (filtered ? setPage(wrapIndex(curPage, pages, -1)) : setBoxNo((b) => ((b - 2 + total) % total) + 1))} aria-label={filtered ? "이전 쪽" : "이전 박스"}>◀</button>
        <strong>{filtered ? filterTitle(tab, fList.length, curPage, pages) : `박스 ${box?.box ?? 1}/${total}`}</strong>
        <button className="btn small" onClick={() => (filtered ? setPage(wrapIndex(curPage, pages, 1)) : setBoxNo((b) => (b % total) + 1))} aria-label={filtered ? "다음 쪽" : "다음 박스"}>▶</button>
        <button className="btn back" onClick={onBack} aria-label="돌아가기">✕</button>
      </div>
      <div className="pcbox-grid">
        {Array.from({ length: BOX_SIZE }, (_, i) => {
          const c = boxSlot(i);
          const origin = mode === "carry" && !!c && c.id === heldId;
          const hover = mode === "carry" && !!held && i === cur;
          return (
            <button key={c ? c.id : `empty-${i}`} className={["pcbox-cell", c ? "" : "empty", i === cur && mode !== "pick" ? "on" : "", origin ? "held" : ""].filter(Boolean).join(" ")} aria-label={c ? c.nameKo : "빈 칸"} onClick={() => setCur(i)}>
              {c && <PartyIcon url={url} speciesId={c.speciesId} box={34} form={c.form} shiny={c.shiny} />}
              {hover && held && (
                <span className="pcbox-hold" data-testid="pcbox-hold">
                  <PartyIcon url={url} speciesId={held.speciesId} box={34} form={held.form} shiny={held.shiny} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className={msg?.err ? "party-msg err" : "party-msg"}>
        {msg?.text ?? hint}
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
      {mode === "pick" && <p className="hint pcbox-pickhint">위 화면에서 고르기 · {dirLabel()} · {aLabel()} 결정 · {bLabel()} 취소</p>}
    </div>
  );
}
