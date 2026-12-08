// 플로팅 창 모서리의 안 읽은 수 배지. Rust(unread.rs)가 `unread-badge` 로 수를 알려 주고, 시작할 때는 `get_unread_badge` 로 읽는다.
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { badgeText } from "./chatWindow";

export function watchUnreadBadge(el: HTMLElement): void {
  const show = (n: number) => {
    const t = badgeText(n);
    el.textContent = t ?? "";
    el.classList.toggle("on", t !== null);
  };
  void getCurrentWebviewWindow().listen<number>("unread-badge", (e) => show(e.payload));
  invoke<number>("get_unread_badge").then(show).catch(() => {});
}
