//! 작은 채팅 창: 플로팅 포켓몬 창을 클릭하면 그 옆에 뜨는 내역 + 한 줄 입력칸. 한 번에 하나만 열린다.
//! 내 대표 창을 누르면 전체 채팅, 친구 창을 누르면 그 친구와의 귓속말이다(어느 대화인지만 여기서 정하고,
//! 내역·보내기·읽음 기록은 chatwin.html 이 기존 `chat_call` 로 처리한다). 게임 창이 숨겨져 있어도 동작한다.
//! 창 만들기는 명령(메인 스레드)에서만 한다 — macOS 는 NSWindow 를 다른 스레드에서 만지면 앱이 죽는다.

use std::sync::{Mutex, OnceLock};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const LABEL: &str = "chatwin";
/// 창 크기(논리 픽셀).
const W: f64 = 280.0;
const H: f64 = 360.0;
/// 포켓몬 창과 채팅 창 사이 간격.
const GAP: i32 = 4;

/// 어느 대화를 보이는지. 친구는 서버가 창에 알려 주는 트레이너 이름(서버에서 유일)으로 가리킨다.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ChatTarget {
    Global,
    Dm { name: String },
}

fn current() -> &'static Mutex<Option<ChatTarget>> {
    static S: OnceLock<Mutex<Option<ChatTarget>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

/// 클릭한 플로팅 창에서 대화를 정한다: 내 대표 창 → 전체, 친구 창 → 그 친구.
fn target_for_label(label: &str) -> Option<ChatTarget> {
    if label == "pet" {
        Some(ChatTarget::Global)
    } else {
        crate::pals::pal_name_of_label(label).map(|name| ChatTarget::Dm { name })
    }
}

/// 채팅 창의 왼쪽 위 좌표(논리). 포켓몬 창 오른쪽에 바닥을 맞춰 놓고, 들어갈 자리가 없으면 왼쪽, 그리고 모니터 안으로 맞춘다.
/// `anchor` 는 (x, y, 너비, 높이).
fn place(anchor: (i32, i32, i32, i32), size: (i32, i32), ts: &[crate::display::Target]) -> (i32, i32) {
    let (ax, ay, aw, ah) = anchor;
    let (w, h) = size;
    let y = ay + ah - h;
    let right = ax + aw + GAP;
    let Some(t) = crate::display::pick_monitor(ax, ay, aw, ah, ts) else { return (right, y) };
    let x = if right + w <= t.x + t.w {
        right
    } else if ax - GAP - w >= t.x {
        ax - GAP - w
    } else {
        right
    };
    crate::display::clamp_into(&t, x, y, w, h)
}

fn create(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("chatwin.html".into()))
        .title("채팅")
        .inner_size(W, H)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .visible_on_all_workspaces(true)
        .focused(false)
        .visible(false)
        .build()?;
    #[cfg(target_os = "macos")]
    crate::pet::macos_overlay(&window);
    Ok(window)
}

/// 채팅 창을 닫는다(숨김). 열려 있던 대화는 잊고, 창에는 대화 없음(null)을 알린다.
pub fn hide(app: &AppHandle) {
    *current().lock().unwrap() = None;
    if let Some(w) = app.get_webview_window(LABEL) {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
        }
        let _ = app.emit_to(LABEL, "chat-target", None::<ChatTarget>);
    }
}

/// 플로팅 창을 클릭했다: 그 창의 대화로 작은 채팅 창을 그 옆에 연다. 이미 그 대화가 열려 있으면 닫는다.
/// (동기 명령 = 메인 스레드에서 실행되므로 창을 안전하게 만들 수 있다.)
#[tauri::command]
pub fn toggle_chat_window(app: AppHandle, window: WebviewWindow) {
    let Some(target) = target_for_label(window.label()) else { return };
    let existing = app.get_webview_window(LABEL);
    let shown = existing.as_ref().is_some_and(|w| w.is_visible().unwrap_or(false));
    if shown && current().lock().unwrap().as_ref() == Some(&target) {
        hide(&app);
        return;
    }
    let Some(chat) = existing.or_else(|| create(&app).ok()) else { return };
    if let (Some((x, y)), Some((w, h))) =
        (crate::display::window_logical_position(&window), crate::display::window_logical_size(&window))
    {
        let (px, py) = place((x, y, w, h), (W as i32, H as i32), &crate::display::screens(&window));
        crate::display::set_logical(&chat, px, py);
    }
    *current().lock().unwrap() = Some(target.clone());
    let _ = app.emit_to(LABEL, "chat-target", Some(&target));
    if !shown {
        let _ = chat.show();
    }
    let _ = chat.set_focus();
}

/// 채팅 창이 시작할 때(또는 이벤트를 놓쳤을 때) 지금 대화를 읽는다.
#[tauri::command]
pub fn get_chat_target() -> Option<ChatTarget> {
    current().lock().unwrap().clone()
}

/// ✕ 버튼·Esc.
#[tauri::command]
pub fn close_chat_window(app: AppHandle) {
    hide(&app);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::display::logical_rect;

    fn screen() -> crate::display::Target {
        logical_rect((0, 0), (1920, 1080), 1.0)
    }

    #[test]
    fn opens_to_the_right_with_bottoms_aligned() {
        let p = place((100, 500, 192, 192), (280, 360), &[screen()]);
        assert_eq!(p, (100 + 192 + GAP, 500 + 192 - 360));
    }

    #[test]
    fn flips_to_the_left_when_right_is_full() {
        let p = place((1700, 600, 192, 192), (280, 360), &[screen()]);
        assert_eq!(p.0, 1700 - GAP - 280);
    }

    #[test]
    fn is_clamped_into_the_monitor_vertically() {
        // 위쪽에 붙은 포켓몬이면 바닥 맞춤이 화면 위로 나가므로 위쪽 끝으로 맞춘다
        let p = place((100, 20, 192, 192), (280, 360), &[screen()]);
        assert_eq!(p.1, 0);
    }

    #[test]
    fn target_serializes_with_kind() {
        assert_eq!(serde_json::to_string(&ChatTarget::Global).unwrap(), r#"{"kind":"global"}"#);
        assert_eq!(
            serde_json::to_string(&ChatTarget::Dm { name: "철수".into() }).unwrap(),
            r#"{"kind":"dm","name":"철수"}"#
        );
    }

    #[test]
    fn pet_label_is_global_chat() {
        assert_eq!(target_for_label("pet"), Some(ChatTarget::Global));
        assert_eq!(target_for_label("pal-9"), None); // 창이 없는 라벨
    }
}
