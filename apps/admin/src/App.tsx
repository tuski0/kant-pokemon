import { useEffect, useState } from "react";
import { HEALTH_PATH, type HealthResponse } from "@kant/shared";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api";

export function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_BASE}${HEALTH_PATH}`)
      .then((r) => r.json() as Promise<HealthResponse>)
      .then(setHealth)
      .catch((e: unknown) => setError(String(e)));
  }, []);

  return (
    <main style={{ fontFamily: "sans-serif", padding: 24 }}>
      <h1>운영자 웹</h1>
      <p>서버 상태: {error ? "연결 안 됨" : health ? health.status : "확인 중..."}</p>
      {health && <pre>{JSON.stringify(health, null, 2)}</pre>}
      {error && <pre>{error}</pre>}
    </main>
  );
}
