import { useEffect, useState } from "react";
import { DEFAULT_API_BASE_URL, HEALTH_PATH, type HealthResponse } from "@kant/shared";

const API_BASE = import.meta.env.VITE_API_BASE_URL || DEFAULT_API_BASE_URL;

type State = { kind: "checking" } | { kind: "connected"; health: HealthResponse } | { kind: "disconnected"; reason: string };

export function App() {
  const [state, setState] = useState<State>({ kind: "checking" });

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
      {state.kind === "connected" && <pre>{JSON.stringify(state.health, null, 2)}</pre>}
      {state.kind === "disconnected" && <pre>{state.reason}</pre>}
    </main>
  );
}
