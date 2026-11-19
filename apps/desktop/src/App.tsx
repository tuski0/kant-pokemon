import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

type ConnectionSnapshot = { state: "checking" | "connected"; secondsLeft: number | null };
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

/** 서버 연결 상태는 Rust 가 감시해서 바뀔 때만 보내 준다. */
function useConnection(): ConnectionSnapshot | null {
  const [conn, setConn] = useState<ConnectionSnapshot | null>(null);
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    invoke<ConnectionSnapshot>("get_connection_state").then(setConn).catch(() => {});
    listen<ConnectionSnapshot>("connection-state", (e) => setConn(e.payload)).then((fn) => (unlisten = fn));
    return () => unlisten?.();
  }, []);
  return conn;
}

export function App() {
  const conn = useConnection();
  const input = useInputSnapshot();
  const [syncing, setSyncing] = useState(false);
  const syncNow = () => {
    setSyncing(true);
    invoke("sync_input_now")
      .catch(() => {}) // 결과·실패 사유는 lastStatus 로 표시된다
      .finally(() => setSyncing(false));
  };


  return (
    <main style={{ fontFamily: "sans-serif", padding: 24 }}>
      <h1>데스크톱 앱</h1>
      <p>
        서버:{" "}
        {!conn
          ? "확인 중..."
          : conn.state === "connected"
            ? "연결됨"
            : `연결 확인 중 (${conn.secondsLeft ?? 0}초 안에 복구되지 않으면 종료)`}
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
      {conn && conn.state !== "connected" && (
        <p style={{ color: "#b3261e" }}>연결을 확인하는 동안에는 입력 적립이 보류됩니다.</p>
      )}
    </main>
  );
}
