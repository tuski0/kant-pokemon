// 명예의 전당(챔피언로드 4단계). HallOfFamePlace = 우승 직후 전당 장면, HallBoardPlace = 로비 기록판(누구나 본 우승 기록 목록).
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { HallEntry, HallResponse } from "@kant/shared";
import { CropSprite, useServerUrl } from "./hooks";
import { aLabel, arrowOf, bLabel, isB, useControls } from "./keymap";
import { hallDate, hallDetail, hallSteps } from "./hall";
import { sfx } from "./sound";
import { isTyping } from "./typing";
import { useUi } from "./ui";

/** 챔피언 방 맨 위 문을 지난 뒤: 이번 파티를 한 마리씩 보여 주고 기록 완료·(첫 우승) 보상을 알린 다음, 도전을 끝내고 닫는다. */
export function HallOfFamePlace({ onClose }: { onClose: () => void }) {
  useControls();
  const { setScene } = useUi();
  const [entry, setEntry] = useState<HallEntry | null | undefined>(undefined);
  const [i, setI] = useState(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const finished = useRef(false);

  useEffect(() => {
    let alive = true;
    invoke<HallResponse>("get_hall")
      .then((r) => alive && setEntry(r.entries.find((e) => e.mine) ?? null))
      .catch(() => alive && setEntry(null));
    return () => {
      alive = false;
    };
  }, []);
  useEffect(() => () => setScene(null), [setScene]);

  const steps = entry ? hallSteps(entry) : [];
  useEffect(() => {
    if (entry === undefined) return;
    if (!entry) {
      setScene({ art: null, artKey: "hall-fail", anim: "fade", text: "전당 기록을 불러오지 못했다.", onAdvance: () => closeRef.current() });
      return;
    }
    const last = i >= steps.length - 1;
    const step = steps[Math.min(i, steps.length - 1)]!;
    if (i > 0) sfx("select");
    setScene({
      art: step.art,
      artKey: `hall-${i}`,
      anim: "fade",
      ...(step.caption ? { caption: step.caption } : {}),
      text: step.text,
      onAdvance: () => {
        if (!last) return setI((n) => n + 1);
        if (finished.current) return;
        finished.current = true;
        // 도전을 끝내고(다음 도전은 일목부터) 닫는다. 서버가 안 받아도 닫는다.
        invoke("hall_finish").catch(() => {}).finally(() => closeRef.current());
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry, i, setScene]);

  return <p className="onboard-hint">{aLabel()} 로 넘기기</p>;
}

/** 로비 기록판: 최근 우승 기록(우승자 이름·날짜·파티 그림). ▲▼ 고르기, B 닫기. 위 화면에는 고른 기록의 파티 이름과 레벨이 뜬다. */
export function HallBoardPlace({ onClose }: { onClose: () => void }) {
  useControls();
  const url = useServerUrl();
  const { setScene } = useUi();
  const [entries, setEntries] = useState<HallEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [sel, setSel] = useState(0);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    let alive = true;
    invoke<HallResponse>("get_hall")
      .then((r) => alive && setEntries(r.entries))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);
  const cur = Math.min(sel, Math.max(0, (entries?.length ?? 1) - 1));
  useEffect(() => {
    setScene({ art: null, artKey: "hall-board", anim: "fade", text: failed ? "기록을 불러오지 못했다." : entries === null ? "기록을 불러오는 중..." : entries.length === 0 ? "아직 명예의 전당에 오른 트레이너가 없다." : hallDetail(entries[cur]!) });
  }, [entries, cur, failed, setScene]);
  useEffect(() => () => setScene(null), [setScene]);

  const keys = useRef({ cur, count: entries?.length ?? 0 });
  keys.current = { cur, count: entries?.length ?? 0 };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      const ak = arrowOf(e);
      if (ak === "ArrowUp" || ak === "ArrowDown") {
        e.preventDefault();
        setSel(Math.min(keys.current.count - 1, Math.max(0, keys.current.cur + (ak === "ArrowDown" ? 1 : -1))));
      } else if (isB(e) && !e.repeat) {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const curRef = useRef<HTMLLIElement>(null);
  useEffect(() => {
    curRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [cur, entries]);

  return (
    <div className="dexbw hallbw">
      <div className="dexbw-head">
        <span>명예의 전당</span>
        <span className="dexbw-total">{entries ? `${entries.length}건` : ""}</span>
      </div>
      {failed && <p className="dexbw-empty">서버에 연결할 수 없습니다.</p>}
      <ul className="dexbw-list">
        {(entries ?? []).map((e, n) => (
          <li key={e.id} ref={n === cur ? curRef : undefined}>
            <button className={n === cur ? "dexbw-row hall-row on" : "dexbw-row hall-row"} onClick={() => setSel(n)}>
              <span className="dexbw-name">{e.mine ? "★ " : ""}{e.name}{e.redBeaten && <small className="hall-red" title="레드를 이긴 트레이너"> ✦레드</small>}</span>
              <span className="dexbw-no hall-date">{hallDate(e.clearedAtMs)}</span>
              <span className="hall-party">
                {e.party.map((m, k) => (
                  <CropSprite key={k} url={url} speciesId={m.speciesId} size={64} box={28} {...(m.shiny ? { shiny: true } : {})} {...(m.form ? { form: m.form } : {})} />
                ))}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="dexbw-foot">
        <span>▲▼ 고르기</span>
        <button className="dexbw-back" onClick={() => closeRef.current()}>✕ 돌아가기 ({bLabel()})</button>
      </div>
    </div>
  );
}
