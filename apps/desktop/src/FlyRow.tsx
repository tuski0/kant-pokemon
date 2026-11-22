import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { FlyResponse, Pick } from "@kant/shared";
import { aLabel, isA } from "./keymap";
import { FLY_HERE_TEXT, FLY_INDOOR_TEXT, flyErrorText, flyTownOf } from "./flyTown";

/** 타운맵 소개 카드 아래의 공중날기 "이동" 버튼과 안내 줄. 조건 확인과 위치 변경은 서버(POST /fly)가 한다. */
export function FlyRow({ pick, here, locked, blocked, onFlown }: { pick: Pick; here: Pick | undefined; locked: boolean; blocked: boolean; onFlown: (r: FlyResponse) => void }) {
  const town = flyTownOf(pick);
  const [msg, setMsg] = useState<string | null>(null);
  const busy = useRef(false);
  const act = useRef<() => void>(() => {});
  useEffect(() => setMsg(null), [pick]);

  act.current = () => {
    if (!town || locked || busy.current) return;
    if (blocked) return setMsg(FLY_INDOOR_TEXT);
    if (here === pick) return setMsg(FLY_HERE_TEXT);
    busy.current = true;
    invoke<FlyResponse>("fly_to", { town })
      .then((r) => {
        setMsg(null);
        onFlown(r);
      })
      .catch((e: unknown) => setMsg(flyErrorText(e)))
      .finally(() => {
        busy.current = false;
      });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.defaultPrevented || !isA(e)) return;
      e.preventDefault();
      act.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!town || locked) return null;
  return (
    <>
      <p className="tm-row">
        <button className="btn" onClick={() => act.current()}>이동 ({aLabel()})</button>
      </p>
      {msg && <p className="tm-row" role="status">{msg}</p>}
    </>
  );
}
