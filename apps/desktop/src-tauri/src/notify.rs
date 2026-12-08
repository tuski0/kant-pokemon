//! 채팅 알림: 귓속말 OS 배너 + 읽지 않은 수 표시(Mac Dock 숫자 배지, Windows 작업표시줄 overlay 그림).
//!
//! 규칙(요구사항 "채팅 알림"): **안 읽은 수는 `unread.rs` 의 `Counts` 한 곳에서만 센다**(서버 읽음 기록이 기준).
//! 여기서는 그 합계를 Dock·작업표시줄에 *표시*하고(`update_dock`), 귓속말 배너를 띄운다.
//! - 설정에서 끄면 배너도 Dock·작업표시줄 숫자도 없다(기본 켜짐, 플로팅 배지는 계속). 게임 창이 보이고 포커스를 잡고 있으면 숫자도 배너도 보이지 않는다(세는 것은 같다).
//! - Dock 숫자 = 전체 채팅 + 모든 귓속말의 안 읽은 수. 배너는 귓속말만(보낸 사람 + 내용 앞부분).
//! - 어디서 읽든(플로팅 작은 창·게임 채팅 화면) 서버 읽음 기록이 바뀌면 같은 수에서 빠진다.
//! 글 내용은 배너로만 보내고 저장·로그하지 않는다. 서버 연결 스레드에서 처리한다(웹뷰가 멈춰 있어도 동작).

use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicBool, AtomicU32, Ordering},
};

/// 지금 Dock·작업표시줄에 보이는 수(같은 값을 다시 칠하지 않으려고).
static SHOWN: AtomicU32 = AtomicU32::new(0);

use serde_json::Value;
use tauri::{AppHandle, Manager};

const MAIN: &str = "main";
/// 배너에 보이는 내용 앞부분(글자 수).
const PREVIEW_CHARS: usize = 40;

/// 설정 "채팅 알림" 켜짐 여부(기본 켜짐). 이 기기에만 앱 설정 폴더 `chat-notify.json` 에 저장한다.
static ENABLED: AtomicBool = AtomicBool::new(true);

fn parse_enabled(text: &str) -> Option<bool> {
    serde_json::from_str::<Value>(text).ok()?.get("enabled")?.as_bool()
}

fn settings_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("chat-notify.json"))
}

/// 시작할 때 저장된 값을 읽는다.
pub fn init(app: &AppHandle) {
    let v = settings_file(app)
        .and_then(|f| fs::read_to_string(f).ok())
        .and_then(|t| parse_enabled(&t))
        .unwrap_or(true);
    ENABLED.store(v, Ordering::SeqCst);
}

fn enabled() -> bool {
    ENABLED.load(Ordering::SeqCst)
}

#[tauri::command]
pub fn get_chat_notify() -> bool {
    enabled()
}

/// 끄면 배너를 안 띄우고 Dock·작업표시줄 숫자도 바로 지운다.
#[tauri::command]
pub fn set_chat_notify(app: AppHandle, enabled: bool) {
    if ENABLED.swap(enabled, Ordering::SeqCst) == enabled {
        return;
    }
    if let Some(path) = settings_file(&app) {
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(path, serde_json::json!({ "enabled": enabled }).to_string());
    }
    // 끄면 Dock·작업표시줄 숫자가 지워지고, 켜면 지금 안 읽은 수가 다시 보인다(플로팅 배지는 어느 쪽이든 그대로).
    crate::unread::publish(&app);
}

/// "채팅 화면이 열려 있는가". 앱 전체에서 하나(`app.manage`). (안 읽은 수는 `unread.rs` 가 센다.)
#[derive(Default)]
pub struct Unread {
    chat_open: AtomicBool,
}

impl Unread {
    pub fn set_chat_open(&self, open: bool) {
        self.chat_open.store(open, Ordering::SeqCst);
    }

    pub fn chat_open(&self) -> bool {
        self.chat_open.load(Ordering::SeqCst)
    }
}

/// Dock·작업표시줄에 보일 수: 알림이 켜져 있고 게임 창을 보고 있지 않을 때만 합계, 아니면 0(숨김). 세는 것은 같고 표시만 다르다.
pub fn dock_number(total: u32, enabled: bool, window_active: bool) -> u32 {
    if enabled && !window_active { total } else { 0 }
}

/// 귓속말 배너를 띄울 때인가: 알림 켬 + 내가 보낸 글 아님 + 게임 창을 안 봄 + 작은 채팅 창에 그 대화가 열려 있지 않음.
pub fn banner_wanted(enabled: bool, mine: bool, window_active: bool, conversation_open: bool) -> bool {
    enabled && !mine && !window_active && !conversation_open
}

/// 숫자 표시 문구: 1~9 는 그대로, 9 초과는 "9+".
pub fn label(n: u32) -> String {
    if n > 9 { "9+".to_string() } else { n.to_string() }
}

/// 배너용 내용 앞부분(줄바꿈은 공백으로, 길면 …).
pub fn preview(body: &str) -> String {
    let flat: String = body.chars().map(|c| if c.is_control() { ' ' } else { c }).collect();
    let flat = flat.trim();
    if flat.chars().count() > PREVIEW_CHARS {
        let mut s: String = flat.chars().take(PREVIEW_CHARS).collect();
        s.push('…');
        s
    } else {
        flat.to_string()
    }
}

// ---- Windows overlay 그림(빨간 원 + 흰 숫자). 코드로 그려서 RGBA 로 만든다 ----

pub const OVERLAY_SIZE: u32 = 32;

/// 3×5 점 글꼴. 한 줄이 3비트(왼쪽이 높은 비트).
fn glyph(c: char) -> [u8; 5] {
    match c {
        '0' => [0b111, 0b101, 0b101, 0b101, 0b111],
        '1' => [0b010, 0b110, 0b010, 0b010, 0b111],
        '2' => [0b111, 0b001, 0b111, 0b100, 0b111],
        '3' => [0b111, 0b001, 0b111, 0b001, 0b111],
        '4' => [0b101, 0b101, 0b111, 0b001, 0b001],
        '5' => [0b111, 0b100, 0b111, 0b001, 0b111],
        '6' => [0b111, 0b100, 0b111, 0b101, 0b111],
        '7' => [0b111, 0b001, 0b010, 0b010, 0b010],
        '8' => [0b111, 0b101, 0b111, 0b101, 0b111],
        '9' => [0b111, 0b101, 0b111, 0b001, 0b111],
        '+' => [0b000, 0b010, 0b111, 0b010, 0b000],
        _ => [0; 5],
    }
}

/// 32×32 RGBA: 빨간 원(가장자리 부드럽게) 위에 `text`(숫자·"+")를 가운데에 흰색으로.
pub fn overlay_rgba(text: &str) -> Vec<u8> {
    let n = OVERLAY_SIZE as usize;
    let mut px = vec![0u8; n * n * 4];
    let c = n as f32 / 2.0;
    for y in 0..n {
        for x in 0..n {
            let d = (((x as f32 + 0.5 - c).powi(2) + (y as f32 + 0.5 - c).powi(2))).sqrt();
            let a = (c - d).clamp(0.0, 1.0); // 반지름 c 안쪽은 1, 가장자리 1픽셀은 흐리게
            if a > 0.0 {
                let i = (y * n + x) * 4;
                px[i..i + 4].copy_from_slice(&[0xE5, 0x2D, 0x2D, (a * 255.0) as u8]);
            }
        }
    }
    // 글자: 한 글자가 3×5 칸, 칸 하나 = scale 픽셀. 글자 사이 1칸 띄운다.
    let chars: Vec<char> = text.chars().collect();
    let scale = if chars.len() <= 1 { 5 } else { 3 };
    let w = (chars.len() * 3 + chars.len().saturating_sub(1)) * scale;
    let h = 5 * scale;
    let (ox, oy) = ((n - w) / 2, (n - h) / 2);
    for (ci, ch) in chars.iter().enumerate() {
        let g = glyph(*ch);
        for (row, bits) in g.iter().enumerate() {
            for col in 0..3 {
                if bits & (0b100 >> col) == 0 {
                    continue;
                }
                let gx = ox + (ci * 4 + col) * scale;
                let gy = oy + row * scale;
                for dy in 0..scale {
                    for dx in 0..scale {
                        let i = ((gy + dy) * n + gx + dx) * 4;
                        px[i..i + 4].copy_from_slice(&[0xFF, 0xFF, 0xFF, 0xFF]);
                    }
                }
            }
        }
    }
    px
}

// ---- 창·OS 연결 ----

/// 게임 창이 보이고 포커스를 잡고 있는가(최소화·숨김이면 아님).
pub(crate) fn window_active(app: &AppHandle) -> bool {
    app.get_webview_window(MAIN).is_some_and(|w| {
        w.is_visible().unwrap_or(false)
            && !w.is_minimized().unwrap_or(false)
            && w.is_focused().unwrap_or(false)
    })
}

/// 안 읽은 합계 `total` 을 Dock·작업표시줄에 맞춰 보인다(`unread::publish` 가 값이 바뀔 때마다 부른다).
pub fn update_dock(app: &AppHandle, total: u32) {
    let n = dock_number(total, enabled(), window_active(app));
    if SHOWN.swap(n, Ordering::SeqCst) != n {
        show_count(app, n);
    }
}

/// Dock 배지(Mac)·overlay 그림(Windows)을 `n` 으로 맞춘다. 0 이면 지운다. 그 밖의 OS 는 아무것도 안 한다.
fn show_count(app: &AppHandle, n: u32) {
    let Some(w) = app.get_webview_window(MAIN) else { return };
    #[cfg(target_os = "macos")]
    {
        let _ = w.set_badge_count(if n == 0 { None } else { Some(n as i64) });
    }
    #[cfg(windows)]
    {
        if n == 0 {
            let _ = w.set_overlay_icon(None);
        } else {
            let img = tauri::image::Image::new_owned(overlay_rgba(&label(n)), OVERLAY_SIZE, OVERLAY_SIZE);
            let _ = w.set_overlay_icon(Some(img));
        }
    }
    let _ = (&w, n);
}

fn banner(app: &AppHandle, title: &str, body: &str) {
    use tauri_plugin_notification::{NotificationExt, PermissionState};
    let n = app.notification();
    // 처음 알림 때 OS 허용을 묻는다. 거부돼 있으면 배너만 생략한다(숫자 표시는 그대로).
    let state = n.permission_state().unwrap_or(PermissionState::Prompt);
    let granted = match state {
        PermissionState::Granted => true,
        PermissionState::Denied => false,
        _ => matches!(n.request_permission(), Ok(PermissionState::Granted)),
    };
    if granted {
        let _ = n.builder().title(title).body(body).show();
    }
}

/// 이 채팅 글을 내가 보냈는가. `me` 는 **계정 id**(`auth::current_session().0`)이므로 로그인 ID 가 아니라 `senderId` 와 비교한다.
pub fn sent_by_me(me: Option<&str>, ev: &Value) -> bool {
    match (me, ev["message"]["senderId"].as_str()) {
        (Some(m), Some(sender)) => m == sender,
        _ => false,
    }
}

/// 연결 스레드가 채팅 이벤트(`chat_global`·`chat_dm` JSON)를 받을 때마다 부른다. 귓속말 배너만 맡는다(수는 unread.rs).
pub fn on_chat_event(app: &AppHandle, me: Option<&str>, ev: &Value) {
    if ev["type"] != "chat_dm" {
        return;
    }
    let msg = &ev["message"];
    let sender = msg["senderLoginId"].as_str().unwrap_or("");
    let name = msg["senderName"].as_str().filter(|s| !s.is_empty()).unwrap_or(sender);
    let open = crate::chatwin::open_conversation(app) == crate::bubbles::Open::Dm(name.to_string());
    if !banner_wanted(enabled(), sent_by_me(me, ev), window_active(app), open) {
        return;
    }
    banner(app, name, &preview(msg["body"].as_str().unwrap_or("")));
}

/// 친구가 내 상자를 대신 열어 줬을 때(`box_gift`)의 배너 내용.
fn gift_body(ev: &Value) -> String {
    let by = ev["byName"].as_str().filter(|s| !s.is_empty()).unwrap_or("친구");
    let what = match ev["reward"]["kind"].as_str() {
        Some("egg") => "전설·환상 포켓몬의 알".to_string(),
        _ => ev["reward"]["creature"]["nameKo"].as_str().unwrap_or("포켓몬").to_string(),
    };
    format!("{by}님이 내 상자를 열어 줬다! 얻은 것: {what}")
}

/// 연결 스레드가 `box_gift` 를 받을 때마다 부른다. 게임 창이 보이고 포커스를 잡고 있으면 화면의 안내가 있으니 배너는 생략한다.
/// "채팅 알림" 설정을 따른다(끄면 배너 없음).
pub fn on_box_gift(app: &AppHandle, ev: &Value) {
    if !enabled() || window_active(app) {
        return;
    }
    banner(app, "상자 선물", &gift_body(ev));
}

/// 게임 창이 포커스를 얻거나 잃었을 때(창 이벤트에서 호출): 숨김/표시를 맞추고, 채팅 화면이 열려 있으면 서버 값으로 다시 맞춘다
/// (채팅 화면이 읽음 기록을 보내면 어차피 따라 바뀐다. 이것은 놓친 경우를 막는 보험).
pub fn on_main_focus_changed(app: &AppHandle, focused: bool) {
    if focused && app.try_state::<Unread>().is_some_and(|s| s.chat_open()) {
        crate::unread::refresh(app);
    }
    crate::unread::publish(app);
}

/// 채팅 화면이 열리고 닫힐 때 화면이 알린다. 읽음은 화면이 보는 탭의 읽음 기록(서버)으로 처리되므로 여기서 수를 지우지 않는다.
#[tauri::command]
pub fn set_chat_open(app: AppHandle, open: bool) {
    if let Some(state) = app.try_state::<Unread>() {
        state.set_chat_open(open);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dock_shows_the_total_only_when_enabled_and_game_window_not_active() {
        assert_eq!(dock_number(7, true, false), 7);
        assert_eq!(dock_number(7, true, true), 0, "게임 창을 보는 중이면 숨긴다(수는 그대로 센다)");
        assert_eq!(dock_number(7, false, false), 0, "알림을 끄면 숨긴다");
    }

    #[test]
    fn banner_only_for_others_dm_not_open_and_window_not_active() {
        assert!(banner_wanted(true, false, false, false));
        assert!(!banner_wanted(true, true, false, false), "내 글은 알리지 않는다");
        assert!(!banner_wanted(true, false, true, false), "게임 창을 보는 중이면 알리지 않는다");
        assert!(!banner_wanted(true, false, false, true), "작은 창에 열려 있는 대화는 알리지 않는다");
        assert!(!banner_wanted(false, false, false, false), "알림을 끄면 알리지 않는다");
    }

    #[test]
    fn gift_banner_names_friend_and_reward() {
        let creature: Value = serde_json::from_str(r#"{"byName":"민수","reward":{"kind":"creature","creature":{"nameKo":"피카츄"}}}"#).unwrap();
        assert_eq!(gift_body(&creature), "민수님이 내 상자를 열어 줬다! 얻은 것: 피카츄");
        let egg: Value = serde_json::from_str(r#"{"byName":"","reward":{"kind":"egg"}}"#).unwrap();
        assert_eq!(gift_body(&egg), "친구님이 내 상자를 열어 줬다! 얻은 것: 전설·환상 포켓몬의 알");
    }

    #[test]
    fn parse_enabled_reads_flag() {
        assert_eq!(parse_enabled(r#"{"enabled":false}"#), Some(false));
        assert_eq!(parse_enabled(r#"{"enabled":true}"#), Some(true));
        assert_eq!(parse_enabled("x"), None);
        assert_eq!(parse_enabled(r#"{"enabled":1}"#), None);
    }

    #[test]
    fn label_caps_at_nine_plus() {
        assert_eq!(label(1), "1");
        assert_eq!(label(9), "9");
        assert_eq!(label(10), "9+");
        assert_eq!(label(500), "9+");
    }

    #[test]
    fn preview_trims_and_flattens() {
        assert_eq!(preview("안녕"), "안녕");
        assert_eq!(preview("a\nb"), "a b");
        let long = "가".repeat(60);
        let p = preview(&long);
        assert_eq!(p.chars().count(), PREVIEW_CHARS + 1);
        assert!(p.ends_with('…'));
    }

    #[test]
    fn my_own_messages_are_recognised_by_account_id_not_login_id() {
        let ev = serde_json::json!({"type":"chat_global","message":{"id":1,"senderId":"acc-me","senderLoginId":"mylogin","body":"x"}});
        assert!(sent_by_me(Some("acc-me"), &ev));
        assert!(!sent_by_me(Some("mylogin"), &ev)); // 로그인 ID 와 같아도 내 글이 아니다(계정 id 가 기준)
        assert!(!sent_by_me(Some("acc-other"), &ev));
        assert!(!sent_by_me(None, &ev));
    }

    #[test]
    fn overlay_has_red_circle_and_white_digits() {
        let n = OVERLAY_SIZE as usize;
        for t in ["1", "9", "9+"] {
            let px = overlay_rgba(t);
            assert_eq!(px.len(), n * n * 4);
            // 모서리는 투명, 위쪽 가장자리 근처는 빨강
            assert_eq!(px[3], 0);
            let edge = (n + n / 2) * 4;
            assert_eq!(&px[edge..edge + 4], &[0xE5, 0x2D, 0x2D, 0xFF]);
            let white = px.chunks(4).filter(|p| p == &[0xFF, 0xFF, 0xFF, 0xFF]).count();
            assert!(white > 10, "{t}: 흰 글자가 그려져야 한다");
        }
    }
}
