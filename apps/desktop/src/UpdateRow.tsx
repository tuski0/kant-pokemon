import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

interface UpdateCheck {
  currentVersion: string;
  newVersion: string | null;
  notes: string | null;
}
type State =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "latest" }
  | { kind: "available"; version: string }
  | { kind: "downloading"; pct: number | null }
  | { kind: "installing" }
  | { kind: "error"; msg: string };

/** Rust 쪽 실패 코드를 짧은 한국어 문장으로. */
export function updateErrorText(raw: unknown): string {
  const s = String(raw);
  if (s === "dev") return "개발 중에는 업데이트할 수 없습니다";
  if (s === "network") return "서버에 연결하지 못했습니다";
  if (s === "signature") return "서명을 확인하지 못했습니다";
  return "업데이트하지 못했습니다";
}

/** 설정 화면의 업데이트 한 줄. 확인은 버튼을 누를 때만 한다. */
export function UpdateRow() {
  const [version, setVersion] = useState("");
  const [st, setSt] = useState<State>({ kind: "idle" });
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const set = (s: State) => alive.current && setSt(s);

  const check = async () => {
    if (busy.current) return;
    busy.current = true;
    set({ kind: "checking" });
    try {
      const r = await invoke<UpdateCheck>("update_check");
      if (alive.current) setVersion(r.currentVersion);
      set(r.newVersion ? { kind: "available", version: r.newVersion } : { kind: "latest" });
    } catch (e) {
      set({ kind: "error", msg: updateErrorText(e) });
    } finally {
      busy.current = false;
    }
  };

  const install = async () => {
    if (busy.current) return;
    busy.current = true;
    set({ kind: "downloading", pct: null });
    const un = await listen<{ downloaded: number; total: number | null }>("update-progress", (e) => {
      const { downloaded, total } = e.payload;
      if (total) set({ kind: "downloading", pct: Math.min(100, Math.floor((downloaded / total) * 100)) });
    });
    try {
      await invoke("update_install"); // 성공하면 앱이 다시 시작된다
      set({ kind: "installing" });
    } catch (e) {
      set({ kind: "error", msg: updateErrorText(e) });
    } finally {
      un();
      busy.current = false;
    }
  };

  useEffect(() => {
    invoke<string>("get_app_version").then((v) => alive.current && setVersion(v)).catch(() => {});
  }, []);

  const label =
    st.kind === "checking"
      ? "확인 중..."
      : st.kind === "available"
        ? `업데이트 (v${st.version})`
        : st.kind === "downloading"
          ? `받는 중${st.pct === null ? "..." : ` ${st.pct}%`}`
          : st.kind === "installing"
            ? "다시 시작 중..."
            : "업데이트 확인";
  const disabled = st.kind === "checking" || st.kind === "downloading" || st.kind === "installing";
  return (
    <p className="row">
      버전: <strong>{version ? `v${version}` : "-"}</strong>{" "}
      <button className="btn small" onClick={st.kind === "available" ? install : check} disabled={disabled}>
        {label}
      </button>{" "}
      {st.kind === "latest" && <span className="small-text">최신 버전입니다</span>}
      {st.kind === "error" && <span className="small-text">{st.msg}</span>}
    </p>
  );
}
