// 새 버전 자동 확인과 알림 상태. 앱을 켜고 잠시 뒤 한 번, 그 뒤 30분마다 서버에 묻는다(요청에는 플랫폼·현재 버전만).
// 새 버전이 있으면 "지금 업데이트 / 나중에" 창을 띄운다. "나중에"를 고른 버전은 앱을 다시 켤 때까지 묻지 않는다.
// 확인 실패(개발 모드·연결 끊김)는 조용히 넘긴다. 설치는 사용자가 고를 때만 한다.
import { useSyncExternalStore } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { updateErrorText } from "./useUpdater";

export const FIRST_CHECK_MS = 5_000;
export const CHECK_EVERY_MS = 30 * 60_000;

export type UpdateNotice =
  | { kind: "none" }
  | { kind: "ask"; version: string }
  | { kind: "downloading"; pct: number | null }
  | { kind: "error"; msg: string };

const NONE: UpdateNotice = { kind: "none" };
let state: UpdateNotice = NONE;
const listeners = new Set<() => void>();
const set = (next: UpdateNotice) => {
  state = next;
  listeners.forEach((f) => f());
};
const later = new Set<string>();
let checking = false;

export const getUpdateNotice = (): UpdateNotice => state;
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
};
export const useUpdateNotice = (): UpdateNotice => useSyncExternalStore(subscribe, getUpdateNotice, getUpdateNotice);

/** 시험용: 처음 상태로. */
export function resetUpdateNotice(): void {
  later.clear();
  checking = false;
  set(NONE);
}

/** 서버에 새 버전을 묻는다. 새 버전이 있고, 다른 창이 떠 있지 않고, "나중에"를 고르지 않은 버전이면 묻는 창을 띄운다. */
export async function checkForUpdate(): Promise<void> {
  if (checking || state.kind !== "none") return;
  checking = true;
  try {
    const r = await invoke<{ newVersion: string | null }>("update_check");
    if (r.newVersion && !later.has(r.newVersion) && state.kind === "none") set({ kind: "ask", version: r.newVersion });
  } catch {
    // 개발 모드("dev")나 연결 실패: 다음 확인 때 다시 묻는다.
  } finally {
    checking = false;
  }
}

/** "나중에": 이 버전은 앱을 다시 켤 때까지 묻지 않는다. */
export function postponeUpdate(): void {
  if (state.kind === "ask") later.add(state.version);
  set(NONE);
}

/** 오류 안내를 닫는다. */
export function dismissUpdateError(): void {
  if (state.kind === "error") set(NONE);
}

/** "지금 업데이트": 내려받아 설치하고 앱이 다시 시작된다. 실패하면 안내를 띄운다. */
export async function installUpdate(): Promise<void> {
  if (state.kind !== "ask") return;
  set({ kind: "downloading", pct: null });
  const un = await listen<{ downloaded: number; total: number | null }>("update-progress", (e) => {
    const { downloaded, total } = e.payload;
    if (total && state.kind === "downloading") set({ kind: "downloading", pct: Math.min(100, Math.floor((downloaded / total) * 100)) });
  });
  try {
    await invoke("update_install"); // 성공하면 앱이 다시 시작된다
  } catch (e) {
    set({ kind: "error", msg: updateErrorText(e) });
  } finally {
    un();
  }
}

/** 자동 확인을 시작한다. 돌려주는 함수로 멈춘다. */
export function startUpdateChecks(): () => void {
  const first = setTimeout(() => void checkForUpdate(), FIRST_CHECK_MS);
  const every = setInterval(() => void checkForUpdate(), CHECK_EVERY_MS);
  return () => {
    clearTimeout(first);
    clearInterval(every);
  };
}
