import { useCallback, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import type { FlyResponse } from "@kant/shared";
import { FLY_INDOOR_TEXT, type FlyTownId, flyErrorText } from "./flyTown";

/**
 * 타운맵의 "공중날기로 이동": fly(마을)을 부르면 서버(POST /fly)에 묻고 성공하면 onFlown 을 부른다.
 * 조건 확인(뱃지·기술·가 본 마을·이미 그 마을 안인지)과 위치 변경은 서버가 한다. 실패 이유는 msg 로 보인다.
 */
export function useFly(onFlown: (r: FlyResponse) => void): { fly: (town: FlyTownId, blocked: boolean) => void; msg: string | null; clear: () => void; show: (m: string) => void } {
  const [msg, setMsg] = useState<string | null>(null);
  const busy = useRef(false);
  const done = useRef(onFlown);
  done.current = onFlown;
  const fly = useCallback((town: FlyTownId, blocked: boolean) => {
    if (busy.current) return;
    if (blocked) return setMsg(FLY_INDOOR_TEXT);
    busy.current = true;
    invoke<FlyResponse>("fly_to", { town })
      .then((r) => {
        setMsg(null);
        done.current(r);
      })
      .catch((e: unknown) => setMsg(flyErrorText(e)))
      .finally(() => {
        busy.current = false;
      });
  }, []);
  return { fly, msg, clear: useCallback(() => setMsg(null), []), show: setMsg };
}
