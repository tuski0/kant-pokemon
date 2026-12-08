//! 작은 채팅 창: 플로팅 포켓몬 창을 클릭하면 그 옆에 뜨는 내역 + 한 줄 입력칸. 한 번에 하나만 열린다.
//! 내 대표 창을 누르면 전체 채팅, 친구 창을 누르면 그 친구와의 귓속말이다(어느 대화인지만 여기서 정하고,
//! 내역·보내기·읽음 기록은 chatwin.html 이 기존 `chat_call` 로 처리한다). 게임 창이 숨겨져 있어도 동작한다.
//! 창 만들기는 명령(메인 스레드)에서만 한다 — macOS 는 NSWindow 를 다른 스레드에서 만지면 앱이 죽는다.

use std::{
    fs,
    path::PathBuf,
    sync::{Mutex, OnceLock},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

const LABEL: &str = "chatwin";
/// 기본 창 크기(논리 픽셀). 손잡이로 조절하면 그 크기를 저장한다(`chatwin.json`).
const W: f64 = 320.0;
const H: f64 = 400.0;
/// 조절 가능한 크기 범위.
const MIN_SIZE: (f64, f64) = (240.0, 220.0);
const MAX_SIZE: (f64, f64) = (720.0, 900.0);
/// 포켓몬 창과 채팅 창 사이 간격.
const GAP: i32 = 4;
/// 제목 줄 높이(chatwin.css `.cw-head`). 저장한 자리가 화면 안인지 볼 때 이 줄이 보이는지로 판단한다.
const HEAD_H: i32 = 26;

// ── 저장한 자리·크기·핀 ───────────────────────────────────────────────────────
// 이 기기에만 앱 설정 폴더의 `chatwin.json` 에 저장한다. 위치·크기는 사용자가 옮기거나 조절했을 때만 생긴다.

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Prefs {
    #[serde(default)]
    x: Option<i32>,
    #[serde(default)]
    y: Option<i32>,
    #[serde(default)]
    w: Option<f64>,
    #[serde(default)]
    h: Option<f64>,
    /// 맨 위 고정(핀). 기본 켜짐 = 1.5.0 까지의 동작(늘 다른 앱 위).
    #[serde(default = "yes")]
    pinned: bool,
}

fn yes() -> bool {
    true
}

impl Default for Prefs {
    fn default() -> Self {
        Prefs { x: None, y: None, w: None, h: None, pinned: true }
    }
}

/// 저장 파일 내용을 읽는다. 깨졌으면 기본값, 위치는 x·y 가 둘 다 있을 때만, 크기는 범위 안으로 자른다.
fn parse_prefs(text: &str) -> Prefs {
    let Ok(mut p) = serde_json::from_str::<Prefs>(text) else { return Prefs::default() };
    if p.x.is_none() || p.y.is_none() {
        p.x = None;
        p.y = None;
    }
    match (p.w, p.h) {
        (Some(w), Some(h)) if w.is_finite() && h.is_finite() => {
            let (w, h) = clamp_size(w, h);
            p.w = Some(w);
            p.h = Some(h);
        }
        _ => {
            p.w = None;
            p.h = None;
        }
    }
    p
}

fn prefs() -> &'static Mutex<Prefs> {
    static S: OnceLock<Mutex<Prefs>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(Prefs::default()))
}

fn prefs_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("chatwin.json"))
}

fn save_prefs(app: &AppHandle) {
    let p = prefs().lock().unwrap().clone();
    if let (Some(path), Ok(text)) = (prefs_file(app), serde_json::to_string(&p)) {
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(path, text);
    }
}

/// 시작할 때 저장한 값을 읽는다(창을 만들기 전에 호출).
pub fn init(app: &AppHandle) {
    let p = prefs_file(app).and_then(|f| fs::read_to_string(f).ok()).map(|t| parse_prefs(&t)).unwrap_or_default();
    if let (Some(w), Some(h)) = (p.w, p.h) {
        *size().lock().unwrap() = (w, h);
    }
    *prefs().lock().unwrap() = p;
}

/// 저장한 왼쪽 위 좌표(논리). 없으면 None.
fn saved_pos() -> Option<(i32, i32)> {
    let p = prefs().lock().unwrap();
    Some((p.x?, p.y?))
}

/// 저장한 자리가 지금 화면들 안인가: 제목 줄이 어느 모니터에든 어느 정도(가로 60, 세로 HEAD_H/2 이상) 보여야 한다.
/// 모니터를 뺐을 때 창이 화면 밖에 남아 못 잡는 일을 막는다.
fn head_visible(pos: (i32, i32), w: i32, ts: &[crate::display::Target]) -> bool {
    let (x, y) = pos;
    ts.iter().any(|t| {
        let ox = (x + w).min(t.x + t.w) - x.max(t.x);
        let oy = (y + HEAD_H).min(t.y + t.h) - y.max(t.y);
        ox >= 60.min(w) && oy >= HEAD_H / 2
    })
}

/// 어느 대화를 보이는지. 친구는 서버가 창에 알려 주는 트레이너 이름(서버에서 유일)으로 가리킨다.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum ChatTarget {
    Global,
    Dm { name: String },
}

fn size() -> &'static Mutex<(f64, f64)> {
    static S: OnceLock<Mutex<(f64, f64)>> = OnceLock::new();
    S.get_or_init(|| Mutex::new((W, H)))
}

fn clamp_size(w: f64, h: f64) -> (f64, f64) {
    (w.clamp(MIN_SIZE.0, MAX_SIZE.0), h.clamp(MIN_SIZE.1, MAX_SIZE.1))
}

/// 플로팅 창을 클릭해서 연 대화(탭을 바꿔도 그대로). 같은 창을 다시 클릭하면 닫는 기준이다.
fn base() -> &'static Mutex<Option<ChatTarget>> {
    static S: OnceLock<Mutex<Option<ChatTarget>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

/// 지금 보이는 대화(탭을 바꾸면 달라진다). 말풍선·안 읽은 수가 이 대화를 "열려 있는 대화"로 본다.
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
    // 같은 뮤텍스를 한 식에서 두 번 잠그면 스스로 막힌다(메인 스레드가 멈춘다). 한 번만 읽는다.
    let (w0, h0) = *size().lock().unwrap();
    let pinned = prefs().lock().unwrap().pinned;
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("chatwin.html".into()))
        .title("채팅")
        .inner_size(w0, h0)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .always_on_top(pinned)
        .skip_taskbar(true)
        .visible_on_all_workspaces(true)
        .focused(false)
        .visible(false)
        .build()?;
    #[cfg(target_os = "macos")]
    {
        crate::pet::macos_overlay(&window);
        if !pinned {
            mac_level(&window, false);
        }
    }
    Ok(window)
}

/// 채팅 창을 닫는다(숨김). 열려 있던 대화는 잊고, 창에는 대화 없음(null)을 알린다.
pub fn hide(app: &AppHandle) {
    *current().lock().unwrap() = None;
    *base().lock().unwrap() = None;
    if let Some(w) = app.get_webview_window(LABEL) {
        if w.is_visible().unwrap_or(false) {
            let _ = w.hide();
        }
        let _ = app.emit_to(LABEL, "chat-target", None::<ChatTarget>);
    }
}

/// 플로팅 창을 클릭했다: 그 창의 대화로 작은 채팅 창을 연다. 이미 그 대화가 열려 있으면 닫는다.
/// 반드시 async 명령이어야 한다: Windows 에서 동기 명령(WebView2 메시지 처리 안) 속에서 새 창을 만들면 창 생성이 끝나지 않고
/// 그 플로팅 창의 명령이 모두 막힌다(1.5.0~1.6.0: 클릭해도 채팅 창이 안 뜨고 창이 안 움직임). Tauri 문서의 알려진 문제.
/// 창 조작은 Tauri 가 메인 스레드로 넘기고, macOS NSWindow 조작은 `macos_overlay`·`mac_level` 이 메인 스레드에서 한다.
#[tauri::command]
pub async fn toggle_chat_window(app: AppHandle, window: WebviewWindow) {
    let Some(target) = target_for_label(window.label()) else { return };
    let shown = app.get_webview_window(LABEL).is_some_and(|w| w.is_visible().unwrap_or(false));
    if shown && base().lock().unwrap().as_ref() == Some(&target) {
        hide(&app);
        return;
    }
    open_with(&app, target.clone(), target, &window);
}

/// 말풍선을 클릭했다: 그 대화로 작은 창을 열고(이미 열려 있으면 대화만 바꾸고) 입력칸에 커서를 둔다. 닫지는 않는다.
/// 보낸 사람 친구의 플로팅 창이 없는 귓속말은 내 대표 창을 눌러 연 것처럼 "전체" 탭 묶음 안에서 그 친구 탭을 보여 준다.
/// (창을 만들 수 있으므로 async — `toggle_chat_window` 설명 참고.)
#[tauri::command]
pub async fn open_chat_from_bubble(app: AppHandle, window: WebviewWindow, target: ChatTarget) {
    if !window.label().starts_with("bub-") {
        return;
    }
    let base_target = match &target {
        ChatTarget::Dm { name } if !crate::pals::window_list().iter().any(|(_, n)| n == name) => ChatTarget::Global,
        t => t.clone(),
    };
    // 자리를 못 정할 때(저장한 자리도 대표도 없을 때) 쓸 창: 말풍선이 붙은 플로팅 창, 없으면 말풍선 창 자신.
    let float = window.label().strip_prefix("bub-").and_then(|l| app.get_webview_window(l)).unwrap_or_else(|| window.clone());
    open_with(&app, base_target, target, &float);
}

/// 작은 창을 `base_target` 탭 묶음으로 열어 `cur` 대화를 보인다. 입력칸에 커서를 두라고 알린다.
fn open_with(app: &AppHandle, base_target: ChatTarget, cur: ChatTarget, fallback: &WebviewWindow) {
    let existing = app.get_webview_window(LABEL);
    let shown = existing.as_ref().is_some_and(|w| w.is_visible().unwrap_or(false));
    let Some(chat) = existing.or_else(|| create(app).ok()) else { return };
    // 열려 있는 창은 옮기지 않는다(대화만 바뀐다). 새로 열 때만 저장한 자리, 없거나 화면 밖이면 내 대표 옆.
    if !shown {
        position_on_open(app, &chat, fallback);
    }
    *base().lock().unwrap() = Some(base_target.clone());
    *current().lock().unwrap() = Some(cur.clone());
    let _ = app.emit_to(LABEL, "chat-target", Some(&base_target));
    if cur != base_target {
        let _ = app.emit_to(LABEL, "chat-select", Some(&cur));
    }
    if !shown {
        let _ = chat.show();
    }
    let _ = chat.set_focus();
    let _ = app.emit_to(LABEL, "chat-focus", ());
}

/// 새로 여는 창의 자리: 저장한 자리(화면 안일 때), 아니면 내 대표 창 옆. `fallback` 은 내 대표 창이 없을 때 쓸 클릭한 창.
fn position_on_open(app: &AppHandle, chat: &WebviewWindow, fallback: &WebviewWindow) {
    let (cw, ch) = *size().lock().unwrap();
    let ts = crate::display::screens(fallback);
    if let Some(pos) = saved_pos() {
        if head_visible(pos, cw as i32, &ts) {
            crate::display::set_logical(chat, pos.0, pos.1);
            return;
        }
    }
    place_beside_pet(app, chat, fallback, (cw as i32, ch as i32), &ts);
}

fn place_beside_pet(app: &AppHandle, chat: &WebviewWindow, fallback: &WebviewWindow, size: (i32, i32), ts: &[crate::display::Target]) {
    let anchor_win = app.get_webview_window("pet").unwrap_or_else(|| fallback.clone());
    if let (Some((x, y)), Some((w, h))) =
        (crate::display::window_logical_position(&anchor_win), crate::display::window_logical_size(&anchor_win))
    {
        let (px, py) = place((x, y, w, h), size, ts);
        crate::display::set_logical(chat, px, py);
    }
}

/// 지금 작은 채팅 창에 보이는 대화(말풍선을 띄울지 정할 때 쓴다). 숨겨져 있으면 None.
pub fn open_conversation(app: &AppHandle) -> crate::bubbles::Open {
    let shown = app.get_webview_window(LABEL).is_some_and(|w| w.is_visible().unwrap_or(false));
    match (shown, current().lock().unwrap().clone()) {
        (true, Some(ChatTarget::Global)) => crate::bubbles::Open::Global,
        (true, Some(ChatTarget::Dm { name })) => crate::bubbles::Open::Dm(name),
        _ => crate::bubbles::Open::None,
    }
}

/// 채팅 창이 시작할 때(또는 이벤트를 놓쳤을 때) 지금 대화를 읽는다.
#[tauri::command]
pub fn get_chat_target() -> Option<ChatTarget> {
    current().lock().unwrap().clone()
}

/// 작은 창 안에서 탭을 바꿨다: 지금 보이는 대화를 알린다(말풍선·안 읽은 수가 이 대화를 열려 있는 것으로 본다).
#[tauri::command]
pub fn set_chat_target(window: WebviewWindow, target: Option<ChatTarget>) {
    if window.label() == LABEL {
        *current().lock().unwrap() = target;
    }
}

/// 오른쪽 아래 손잡이로 크기를 바꾼다(왼쪽 위 모서리는 그대로). 범위를 넘으면 자른다.
#[tauri::command]
pub fn resize_chat_window(window: WebviewWindow, w: f64, h: f64) {
    if window.label() != LABEL || !(w.is_finite() && h.is_finite()) {
        return;
    }
    let (w, h) = clamp_size(w, h);
    *size().lock().unwrap() = (w, h);
    let _ = window.set_size(tauri::LogicalSize::new(w, h));
}

/// 제목 줄 끌기: 누른 순간의 창 위치를 기억한다(macOS 는 테두리 없는 창을 `startDragging` 으로 끌면 놓는 순간을 알 수 없어 직접 끈다).
#[tauri::command]
pub fn chat_drag_start(window: WebviewWindow) {
    if window.label() == LABEL {
        *drag_origin().lock().unwrap() = crate::display::window_logical_position(&window);
    }
}

/// 제목 줄 끌기: 누른 곳에서 (dx, dy)만큼 움직인 자리로 옮긴다(논리 픽셀). 화면 맞춤은 놓을 때 한 번 한다.
#[tauri::command]
pub fn chat_drag_move(window: WebviewWindow, dx: f64, dy: f64) {
    if window.label() != LABEL || !(dx.is_finite() && dy.is_finite()) {
        return;
    }
    let origin = *drag_origin().lock().unwrap();
    if let Some((x, y)) = origin {
        crate::display::set_logical(&window, x + dx.round() as i32, y + dy.round() as i32);
    }
}

/// 끌기·크기 조절을 마쳤다: 지금 크기를 저장하고, 옮겼으면(moved) 위치도 저장한다.
/// 옮겼을 때는 제목 줄이 화면 밖으로 나가지 않게 먼저 모니터 안으로 맞춘다.
#[tauri::command]
pub fn chat_geometry_commit(app: AppHandle, window: WebviewWindow, moved: bool) {
    if window.label() != LABEL {
        return;
    }
    *drag_origin().lock().unwrap() = None;
    if moved {
        crate::display::fit_window(&window);
    }
    let pos = crate::display::window_logical_position(&window);
    let (w, h) = *size().lock().unwrap();
    {
        let mut p = prefs().lock().unwrap();
        p.w = Some(w);
        p.h = Some(h);
        if moved {
            if let Some((x, y)) = pos {
                p.x = Some(x);
                p.y = Some(y);
            }
        }
    }
    save_prefs(&app);
}

/// 설정 "채팅 창 위치 초기화": 저장한 위치·크기를 지워 처음 상태로 되돌린다(핀은 그대로). 창이 떠 있으면 바로 내 대표 옆 기본 크기로 옮긴다.
#[tauri::command]
pub fn reset_chat_window(app: AppHandle) {
    {
        let mut p = prefs().lock().unwrap();
        p.x = None;
        p.y = None;
        p.w = None;
        p.h = None;
    }
    *size().lock().unwrap() = (W, H);
    save_prefs(&app);
    let Some(chat) = app.get_webview_window(LABEL) else { return };
    let _ = chat.set_size(tauri::LogicalSize::new(W, H));
    if chat.is_visible().unwrap_or(false) {
        let ts = crate::display::screens(&chat);
        place_beside_pet(&app, &chat, &chat, (W as i32, H as i32), &ts);
    }
}

fn drag_origin() -> &'static Mutex<Option<(i32, i32)>> {
    static S: OnceLock<Mutex<Option<(i32, i32)>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

// ── 맨 위 고정(핀) ────────────────────────────────────────────────────────────
#[cfg(target_os = "macos")]
fn mac_level(window: &WebviewWindow, pinned: bool) {
    // macOS: 핀 = 대표 창과 같은 높은 층(전체화면 앱 위까지), 끄면 일반 창 층. NSWindow 는 메인 스레드에서만 만진다.
    let w = window.clone();
    let _ = window.run_on_main_thread(move || {
        use objc2_app_kit::NSWindow;
        if let Ok(ptr) = w.ns_window() {
            let ns: &NSWindow = unsafe { &*(ptr as *const NSWindow) };
            ns.setLevel(if pinned { 25 } else { 0 });
        }
    });
}

fn apply_pin(window: &WebviewWindow, pinned: bool) {
    #[cfg(target_os = "macos")]
    mac_level(window, pinned);
    #[cfg(not(target_os = "macos"))]
    let _ = window.set_always_on_top(pinned);
}

#[tauri::command]
pub fn get_chat_pinned() -> bool {
    prefs().lock().unwrap().pinned
}

/// 제목 줄 핀 버튼. 상태를 저장하고 바로 적용한다.
#[tauri::command]
pub fn set_chat_pinned(app: AppHandle, window: WebviewWindow, pinned: bool) {
    if window.label() != LABEL {
        return;
    }
    prefs().lock().unwrap().pinned = pinned;
    save_prefs(&app);
    apply_pin(&window, pinned);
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
        let p = place((100, 500, 192, 192), (320, 400), &[screen()]);
        assert_eq!(p, (100 + 192 + GAP, 500 + 192 - 400));
    }

    #[test]
    fn flips_to_the_left_when_right_is_full() {
        let p = place((1700, 600, 192, 192), (320, 400), &[screen()]);
        assert_eq!(p.0, 1700 - GAP - 320);
    }

    #[test]
    fn is_clamped_into_the_monitor_vertically() {
        // 위쪽에 붙은 포켓몬이면 바닥 맞춤이 화면 위로 나가므로 위쪽 끝으로 맞춘다
        let p = place((100, 20, 192, 192), (320, 400), &[screen()]);
        assert_eq!(p.1, 0);
    }

    #[test]
    fn size_is_clamped() {
        assert_eq!(clamp_size(10.0, 10.0), MIN_SIZE);
        assert_eq!(clamp_size(5000.0, 5000.0), MAX_SIZE);
        assert_eq!(clamp_size(400.0, 500.0), (400.0, 500.0));
    }

    #[test]
    fn prefs_default_is_pinned_without_a_saved_spot() {
        let p = parse_prefs("{}");
        assert_eq!(p, Prefs::default());
        assert!(p.pinned);
        assert_eq!(parse_prefs("깨진 파일"), Prefs::default());
    }

    #[test]
    fn prefs_need_both_coordinates_and_clamp_size() {
        let p = parse_prefs(r#"{"x":10,"w":5000,"h":400}"#);
        assert_eq!((p.x, p.y), (None, None)); // y 가 없으면 위치 없음
        assert_eq!((p.w, p.h), (Some(MAX_SIZE.0), Some(400.0)));
        let p = parse_prefs(r#"{"x":-30,"y":40,"w":300,"h":350,"pinned":false}"#);
        assert_eq!((p.x, p.y, p.w, p.h, p.pinned), (Some(-30), Some(40), Some(300.0), Some(350.0), false));
        assert_eq!(parse_prefs(r#"{"w":300}"#).w, None); // 크기도 둘 다 있어야 한다
    }

    #[test]
    fn saved_spot_off_screen_is_not_visible() {
        let two = [logical_rect((0, 0), (1920, 1080), 1.0), logical_rect((1920, 0), (1280, 1024), 1.0)];
        assert!(head_visible((100, 100), 320, &two));
        assert!(head_visible((2000, 50), 320, &two)); // 두 번째 모니터
        // 두 번째 모니터를 뺐을 때 그 자리는 화면 밖
        assert!(!head_visible((2000, 50), 320, &two[..1]));
        assert!(!head_visible((100, 2000), 320, &two)); // 아래로 벗어남
        assert!(!head_visible((100, -200), 320, &two)); // 위로 벗어남
        // 제목 줄이 조금만 걸쳐도(가로 60 이상) 잡을 수 있으면 화면 안
        assert!(head_visible((1920 - 80, 50), 320, &two[..1]));
        assert!(!head_visible((1920 - 20, 50), 320, &two[..1]));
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
