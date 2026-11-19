import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { DEFAULT_API_BASE_URL, HEALTH_PATH, type HealthResponse } from "@kant/shared";

const API_BASE = import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL;

type State = { kind: "checking" } | { kind: "connected"; health: HealthResponse } | { kind: "disconnected"; reason: string };
type InputSnapshot = {
  count: number;
  serverBalance: number;
  pending: number;
  inFlight: number;
  listening: boolean;
  lastStatus: string;
};

/** 입력 횟수는 Rust 가 1초마다(값이 바뀔 때만) 보내 준다. 입력마다 갱신하지 않는다. */
function useInputSnapshot(): InputSnapshot | null {
  const [snap, setSnap] = useState<InputSnapshot | null>(null);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    invoke<InputSnapshot>("get_input_state").then(setSnap).catch(() => {});
    listen<InputSnapshot>("input-count", (e) => setSnap(e.payload)).then((fn) => (unlisten = fn));
    return () => unlisten?.();
  }, []);
  return snap;
}

export function App() {
  const [state, setState] = useState<State>({ kind: "checking" });
  const input = useInputSnapshot();
  const [syncing, setSyncing] = useState(false);
  const syncNow = () => {
    setSyncing(true);
    invoke("sync_input_now")
      .catch(() => {}) // 결과·실패 사유는 lastStatus 로 표시된다
      .finally(() => setSyncing(false));
  };

  useEffect(() => {
    let alive = true;
    const check = () =>
      fetch(`${API_BASE}${HEALTH_PATH}`)
        .then((r) => r.json() as Promise<HealthResponse>)
        .then((health) => alive && setState(health.status === "ok" ? { kind: "connected", health } : { kind: "disconnected", reason: "서버 오류" }))
        .catch((e: unknown) => alive && setState({ kind: "disconnected", reason: String(e) }));
    check();
    const id = setInterval(check, 5000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  return (
    <main style={{ fontFamily: "sans-serif", padding: 24 }}>
      <h1>데스크톱 앱</h1>
      <p>
        서버:{" "}
        {state.kind === "checking" ? "확인 중..." : state.kind === "connected" ? "연결됨" : "연결 끊김"}
      </p>
      <p>
        입력 횟수: <strong style={{ fontSize: 28 }}>{input ? input.count.toLocaleString() : "-"}</strong>
      </p>
      {input && (
        <p style={{ fontSize: 14, color: "#555" }}>
          서버 잔액 {input.serverBalance.toLocaleString()} + 전송 중 {input.inFlight.toLocaleString()} + 로컬 대기{" "}
          {input.pending.toLocaleString()}
          <br />
          상태: {input.lastStatus}{" "}
          <button onClick={syncNow} disabled={syncing}>
            {syncing ? "동기화 중..." : "지금 동기화"}
          </button>
        </p>
      )}
      {input && !input.listening && (
        <p style={{ color: "#b3261e" }}>
          입력 감시가 꺼져 있습니다. 시스템 설정 → 개인정보 보호 및 보안 → <b>입력 모니터링</b>에서 이 앱을
          실행한 프로그램(터미널 등)을 허용한 뒤 앱을 다시 실행하세요.
        </p>
      )}
      {state.kind === "connected" && <pre>{JSON.stringify(state.health, null, 2)}</pre>}
      {state.kind === "disconnected" && <pre>{state.reason}</pre>}
    </main>
  );
}
