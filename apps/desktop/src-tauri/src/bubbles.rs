//! 말풍선: 작은 채팅 창에 열려 있지 않은 대화의 새 글이 오면, 보낸 사람의 플로팅 창 위에 말풍선을 띄운다.
//! 보낸 사람 창이 화면에 없으면 내 대표 창 위에 "이름: 내용" 으로 띄운다. 내가 보낸 글·게임 창이 앞에 있을 때는 띄우지 않는다.
//! 말풍선은 플로팅 창마다 따로 있는 투명 창(`bub-<라벨>`, 클릭 통과)이 그리고, 쌓기·사라지기는 bubble.ts 가 맡는다.
//! 포켓몬 창을 끌면 말풍선 창도 따라간다. 글 내용은 화면에 보이는 몇 초 동안만 메모리에 둔다(저장·로그 없음).

use std::{
    collections::{HashMap, HashSet},
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU32, Ordering},
        Mutex, OnceLock,
    },
    thread,
    time::Duration,
};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

/// 말풍선 창 크기(논리 픽셀). 5개가 들어갈 높이.
const W: f64 = 260.0;
const H: f64 = 230.0;
/// 말풍선 창 바닥이 포켓몬 창 위쪽 가장자리보다 이만큼 안쪽(아래)에 오게 한다(꼬리가 그림 머리에 닿도록).
const OVERLAP: i32 = 24;

// ── 말풍선 크기 배율 ──────────────────────────────────────────────────────────
// 설정에서 50~150%(10% 단위)를 고른다. 이 기기에만 앱 설정 폴더의 `bubble-scale.json` 에 저장한다.
// 말풍선 글자·여백·테두리는 화면(bubble.ts)이 같은 비율로 키우고, 말풍선 창 크기는 여기서 맞춘다.
const SCALE_DEFAULT: u32 = 100;
static SCALE: AtomicU32 = AtomicU32::new(SCALE_DEFAULT);

fn valid_scale(p: u32) -> bool {
    (50..=150).contains(&p) && p % 10 == 0
}

fn parse_scale(text: &str) -> Option<u32> {
    let v: serde_json::Value = serde_json::from_str(text).ok()?;
    let p = v["percent"].as_u64()? as u32;
    valid_scale(p).then_some(p)
}

fn scale_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("bubble-scale.json"))
}

/// 시작할 때 저장된 배율을 읽는다.
pub fn init(app: &AppHandle) {
    let p = scale_file(app).and_then(|f| fs::read_to_string(f).ok()).and_then(|t| parse_scale(&t)).unwrap_or(SCALE_DEFAULT);
    SCALE.store(p, Ordering::Relaxed);
}

/// 지금 배율에서의 말풍선 창 크기(논리 픽셀).
fn size() -> (f64, f64) {
    let f = SCALE.load(Ordering::Relaxed) as f64 / 100.0;
    ((W * f).round(), (H * f).round())
}

#[tauri::command]
pub fn get_bubble_scale() -> u32 {
    SCALE.load(Ordering::Relaxed)
}

#[tauri::command]
pub fn set_bubble_scale(app: AppHandle, percent: u32) -> Result<(), String> {
    if !valid_scale(percent) {
        return Err("invalid_scale".into());
    }
    if SCALE.swap(percent, Ordering::Relaxed) == percent {
        return Ok(());
    }
    if let Some(path) = scale_file(&app) {
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let _ = fs::write(path, format!(r#"{{"percent":{percent}}}"#));
    }
    // 떠 있는 말풍선에도 바로 적용: 창 크기를 바꾸고 포켓몬 창 위치에 다시 맞춘다. 화면 확대는 이벤트로 알린다.
    let (w, h) = size();
    for (label, win) in app.webview_windows() {
        if let Some(float) = label.strip_prefix("bub-") {
            let _ = win.set_size(tauri::LogicalSize::new(w, h));
            follow(&app, float);
        }
    }
    let _ = app.emit("bubble-scale-changed", percent);
    Ok(())
}

#[derive(Clone, Serialize, Debug, PartialEq)]
pub struct Bubble {
    pub id: i64,
    pub text: String,
    /// 전체 채팅 말풍선은 테두리를 점선으로 그린다.
    pub dashed: bool,
    /// 말풍선을 누르면 열 대화(귓속말이면 보낸 친구, 전체면 전체).
    pub target: crate::chatwin::ChatTarget,
}

/// 어느 창 위에 어떤 말풍선을 띄울지.
#[derive(Debug, PartialEq)]
pub struct Decision {
    pub label: String,
    pub bubble: Bubble,
}

/// 지금 작은 채팅 창에 열려 있는 대화.
#[derive(Clone, Debug, PartialEq)]
pub enum Open {
    None,
    Global,
    Dm(String),
}

/// 새 채팅 글에 말풍선을 띄울지와 어느 창 위인지 정한다.
/// `pal_label(계정 id)` 는 그 친구의 플로팅 창 라벨(창이 없으면 None).
pub fn decide(
    ev: &Value,
    me: Option<&str>,
    open: &Open,
    main_front: bool,
    pal_label: impl Fn(&str) -> Option<String>,
) -> Option<Decision> {
    let global = match ev["type"].as_str()? {
        "chat_global" => true,
        "chat_dm" => false,
        _ => return None,
    };
    let m = &ev["message"];
    let login = m["senderLoginId"].as_str().unwrap_or("");
    if main_front || me.is_some_and(|x| x == login) {
        return None;
    }
    let name = m["senderName"].as_str().filter(|s| !s.is_empty()).unwrap_or(login);
    match open {
        Open::Global if global => return None,
        Open::Dm(n) if !global && n == name => return None,
        _ => {}
    }
    let body = m["body"].as_str()?;
    let id = m["id"].as_i64()?;
    let (label, text) = match m["senderId"].as_str().and_then(&pal_label) {
        Some(label) => (label, body.to_string()),
        None => ("pet".to_string(), format!("{name}: {body}")),
    };
    let target = if global { crate::chatwin::ChatTarget::Global } else { crate::chatwin::ChatTarget::Dm { name: name.to_string() } };
    Some(Decision { label, bubble: Bubble { id, text, dashed: global, target } })
}

fn bubble_label(float_label: &str) -> String {
    format!("bub-{float_label}")
}

/// 말풍선 창의 왼쪽 위 좌표: 포켓몬 창 가로 가운데, 바닥을 포켓몬 창 위쪽 가장자리 근처에. 모니터 안으로 맞춘다.
fn place(anchor: (i32, i32, i32, i32), size: (f64, f64), ts: &[crate::display::Target]) -> (i32, i32) {
    let (ax, ay, aw, _) = anchor;
    let (w, h) = (size.0 as i32, size.1 as i32);
    crate::display::fit_rect(ax + aw / 2 - w / 2, ay + OVERLAP - h, w, h, ts)
}

#[derive(Default)]
struct State {
    /// 화면(JS)이 준비돼 이벤트를 받을 수 있는 말풍선 창.
    ready: HashSet<String>,
    /// 준비 전에 온 말풍선.
    pending: HashMap<String, Vec<Bubble>>,
}

fn state() -> &'static Mutex<State> {
    static S: OnceLock<Mutex<State>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(State::default()))
}

fn create(app: &AppHandle, label: &str) -> tauri::Result<WebviewWindow> {
    let window = WebviewWindowBuilder::new(app, label, WebviewUrl::App("bubble.html".into()))
        .title("말풍선")
        .inner_size(size().0, size().1)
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
    let _ = window.set_ignore_cursor_events(true);
    #[cfg(target_os = "macos")]
    crate::pet::macos_overlay(&window);
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        crate::win::make_no_activate(hwnd.0 as isize);
    }
    Ok(window)
}

/// 포켓몬 창 위치에 맞춰 그 말풍선 창을 옮긴다(창이 없거나 숨겨져 있으면 아무것도 안 한다).
pub fn follow(app: &AppHandle, float_label: &str) {
    let (Some(bub), Some(float)) = (app.get_webview_window(&bubble_label(float_label)), app.get_webview_window(float_label)) else {
        return;
    };
    if !bub.is_visible().unwrap_or(false) {
        return;
    }
    if let (Some((x, y)), Some((w, h))) = (crate::display::window_logical_position(&float), crate::display::window_logical_size(&float)) {
        let (px, py) = place((x, y, w, h), size(), &crate::display::screens(&float));
        crate::display::set_logical(&bub, px, py);
    }
}

fn show(app: &AppHandle, d: Decision) {
    let d_label = d.label.clone();
    let label = bubble_label(&d.label);
    let Some(float) = app.get_webview_window(&d.label) else { return };
    let win = match app.get_webview_window(&label) {
        Some(w) => w,
        None => match create(app, &label) {
            Ok(w) => w,
            Err(_) => return,
        },
    };
    let _ = win.set_size(tauri::LogicalSize::new(size().0, size().1));
    if let (Some((x, y)), Some((w, h))) = (crate::display::window_logical_position(&float), crate::display::window_logical_size(&float)) {
        let (px, py) = place((x, y, w, h), size(), &crate::display::screens(&float));
        crate::display::set_logical(&win, px, py);
    }
    {
        let mut st = state().lock().unwrap();
        if st.ready.contains(&label) {
            drop(st);
            let _ = app.emit_to(label.as_str(), "bubble-add", &d.bubble);
        } else {
            st.pending.entry(label.clone()).or_default().push(d.bubble);
        }
    }
    if !win.is_visible().unwrap_or(false) {
        // 평소엔 클릭이 포켓몬 창으로 통과한다. 마우스가 말풍선 위에 올라갈 때만 poll_cursor 가 받게 바꾼다.
        over().lock().unwrap().remove(&label);
        let _ = win.set_ignore_cursor_events(true);
        let _ = win.show();
    }
    ensure_poller(app);
    // 말풍선이 뜨는 순간 보낸 사람 포켓몬(내 대표 위에 뜨면 내 대표)이 한 번 흔들린다. 그 창 앞으로만 보낸다.
    let _ = app.emit_to(d_label.as_str(), "bubble-shake", ());
}

/// 연결 스레드가 채팅 이벤트를 받을 때마다 부른다. 창 만들기는 연결 스레드를 막지 않게 따로 돌린다.
pub fn on_chat_event(app: &AppHandle, me: Option<&str>, ev: &Value) {
    let open = crate::chatwin::open_conversation(app);
    let main_front = crate::notify::window_active(app);
    let Some(d) = decide(ev, me, &open, main_front, crate::pals::label_of_account) else { return };
    let app = app.clone();
    thread::spawn(move || show(&app, d));
}

/// 화면이 다 로드돼 이벤트를 받을 수 있다. 그 전에 온 말풍선을 넘긴다.
#[tauri::command]
pub fn bubble_ready(app: AppHandle, window: WebviewWindow) {
    let label = window.label().to_string();
    let pending = {
        let mut st = state().lock().unwrap();
        st.ready.insert(label.clone());
        st.pending.remove(&label).unwrap_or_default()
    };
    for b in pending {
        let _ = app.emit_to(label.as_str(), "bubble-add", &b);
    }
}

/// 말풍선이 모두 사라졌다: 창을 숨긴다.
#[tauri::command]
pub fn bubble_empty(window: WebviewWindow) {
    over().lock().unwrap().remove(window.label());
    let _ = window.set_ignore_cursor_events(true);
    let _ = window.hide();
}

// ── 말풍선 클릭 ───────────────────────────────────────────────────────────────
// 말풍선 창은 평소 클릭이 통과해 포켓몬 창을 가리지 않는다. 통과 중인 창은 마우스 이벤트를 아예 못 받으므로,
// 말풍선이 떠 있는 동안만 Rust 가 마우스 위치를 짧은 간격(POLL)으로 보고 창 안에 있을 때 그 좌표를 화면(bubble.ts)에 알린다.
// 화면은 그 좌표에 말풍선이 있는지 `elementFromPoint` 로 확인해 `bubble_hover` 로 답하고(확대·여백 계산을 브라우저에 맡긴다),
// 말풍선 위에 있으면 Rust 가 통과를 끄고 클릭을 받게 한다. 마우스가 창을 벗어나면 다시 통과.

const POLL: Duration = Duration::from_millis(60);

/// 지금 클릭을 받는 중(통과를 끈) 말풍선 창들.
fn over() -> &'static Mutex<HashSet<String>> {
    static S: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(HashSet::new()))
}

static POLLING: AtomicBool = AtomicBool::new(false);

fn visible_bubble_windows(app: &AppHandle) -> Vec<(String, WebviewWindow)> {
    app.webview_windows()
        .into_iter()
        .filter(|(l, w)| l.starts_with("bub-") && w.is_visible().unwrap_or(false))
        .collect()
}

/// 마우스 위치 확인 스레드를 켠다(이미 있으면 그대로). 보이는 말풍선 창이 없어지면 스스로 끝난다.
fn ensure_poller(app: &AppHandle) {
    if POLLING.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    thread::spawn(move || {
        let mut last: HashMap<String, (i32, i32)> = HashMap::new();
        loop {
            thread::sleep(POLL);
            let wins = visible_bubble_windows(&app);
            if wins.is_empty() {
                POLLING.store(false, Ordering::SeqCst);
                // 끄는 사이에 새 말풍선이 떴다면 다시 켠다.
                if visible_bubble_windows(&app).is_empty() || POLLING.swap(true, Ordering::SeqCst) {
                    break;
                }
                continue;
            }
            let Ok(cur) = app.cursor_position() else { continue };
            last.retain(|l, _| wins.iter().any(|(w, _)| w == l));
            for (label, win) in wins {
                let (Ok(p), Ok(sz), Ok(scale)) = (win.outer_position(), win.outer_size(), win.scale_factor()) else { continue };
                let inside = cur.x >= p.x as f64 && cur.y >= p.y as f64 && cur.x < (p.x + sz.width as i32) as f64 && cur.y < (p.y + sz.height as i32) as f64;
                if inside {
                    let s = if scale > 0.0 { scale } else { 1.0 };
                    let pos = (((cur.x - p.x as f64) / s).round() as i32, ((cur.y - p.y as f64) / s).round() as i32);
                    if last.get(&label) != Some(&pos) {
                        last.insert(label.clone(), pos);
                        let _ = app.emit_to(label.as_str(), "bubble-cursor", serde_json::json!({"x": pos.0, "y": pos.1}));
                    }
                } else {
                    last.remove(&label);
                    if over().lock().unwrap().remove(&label) {
                        let _ = win.set_ignore_cursor_events(true);
                    }
                }
            }
        }
    });
}

/// 화면이 알린다: 마우스가 말풍선 위에 있다(true)/없다(false). 위에 있을 때만 클릭을 받는다.
#[tauri::command]
pub fn bubble_hover(window: WebviewWindow, over_bubble: bool) {
    let label = window.label().to_string();
    if !label.starts_with("bub-") {
        return;
    }
    let changed = {
        let mut o = over().lock().unwrap();
        if over_bubble { o.insert(label) } else { o.remove(&label) }
    };
    if changed {
        let _ = window.set_ignore_cursor_events(!over_bubble);
    }
}

/// 그 플로팅 창의 말풍선 창을 없앤다(친구 창이 닫힐 때).
pub fn destroy_for(app: &AppHandle, float_label: &str) {
    let label = bubble_label(float_label);
    over().lock().unwrap().remove(&label);
    {
        let mut st = state().lock().unwrap();
        st.ready.remove(&label);
        st.pending.remove(&label);
    }
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.destroy();
    }
}

/// 모든 말풍선을 지운다(로그아웃 등).
pub fn clear_all(app: &AppHandle) {
    let labels: Vec<String> = app.webview_windows().keys().filter(|l| l.starts_with("bub-")).cloned().collect();
    for l in labels {
        state().lock().unwrap().pending.remove(&l);
        let _ = app.emit_to(l.as_str(), "bubble-clear", ());
        if let Some(w) = app.get_webview_window(&l) {
            let _ = w.hide();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::display::logical_rect;
    use serde_json::json;

    fn ev(kind: &str, sender_id: &str, login: &str, name: &str, body: &str) -> Value {
        json!({"type": kind, "message": {"id": 7, "senderId": sender_id, "senderLoginId": login, "senderName": name, "body": body}})
    }
    fn labels(id: &str) -> Option<String> {
        (id == "acc1").then(|| "pal-1".to_string())
    }

    #[test]
    fn dm_from_a_friend_with_a_window_goes_above_that_window() {
        let d = decide(&ev("chat_dm", "acc1", "kim", "철수", "안녕"), Some("me"), &Open::None, false, labels).unwrap();
        assert_eq!(d.label, "pal-1");
        assert_eq!(
            d.bubble,
            Bubble { id: 7, text: "안녕".into(), dashed: false, target: crate::chatwin::ChatTarget::Dm { name: "철수".into() } }
        );
    }

    #[test]
    fn sender_without_a_window_falls_back_to_my_pet_with_name() {
        let d = decide(&ev("chat_global", "zzz", "lee", "영희", "hi"), Some("me"), &Open::None, false, labels).unwrap();
        assert_eq!(d.label, "pet");
        assert_eq!(d.bubble.text, "영희: hi");
        assert!(d.bubble.dashed); // 전체 채팅은 점선
        assert_eq!(d.bubble.target, crate::chatwin::ChatTarget::Global);
    }

    #[test]
    fn nothing_for_my_own_messages_or_when_game_window_is_in_front() {
        assert!(decide(&ev("chat_global", "me-id", "me", "나", "x"), Some("me"), &Open::None, false, labels).is_none());
        assert!(decide(&ev("chat_dm", "acc1", "kim", "철수", "x"), Some("me"), &Open::None, true, labels).is_none());
    }

    #[test]
    fn nothing_for_the_conversation_open_in_the_small_window() {
        let dm = ev("chat_dm", "acc1", "kim", "철수", "x");
        assert!(decide(&dm, Some("me"), &Open::Dm("철수".into()), false, labels).is_none());
        assert!(decide(&dm, Some("me"), &Open::Dm("영희".into()), false, labels).is_some());
        assert!(decide(&dm, Some("me"), &Open::Global, false, labels).is_some()); // 전체가 열려 있어도 귓속말은 띄운다
        let g = ev("chat_global", "acc1", "kim", "철수", "x");
        assert!(decide(&g, Some("me"), &Open::Global, false, labels).is_none());
        assert!(decide(&g, Some("me"), &Open::Dm("철수".into()), false, labels).is_some());
    }

    #[test]
    fn bubble_window_sits_centered_above_the_pet() {
        let screen = logical_rect((0, 0), (1920, 1080), 1.0);
        let (x, y) = place((600, 700, 192, 192), (W, H), &[screen]);
        assert_eq!(x, 600 + 96 - 130);
        assert_eq!(y, 700 + OVERLAP - 230);
    }

    #[test]
    fn scale_accepts_only_ten_percent_steps_in_range() {
        assert_eq!(parse_scale(r#"{"percent":120}"#), Some(120));
        assert_eq!(parse_scale(r#"{"percent":50}"#), Some(50));
        assert_eq!(parse_scale(r#"{"percent":155}"#), None);
        assert_eq!(parse_scale(r#"{"percent":40}"#), None);
        assert_eq!(parse_scale(r#"{"percent":160}"#), None);
        assert_eq!(parse_scale("x"), None);
    }
}
