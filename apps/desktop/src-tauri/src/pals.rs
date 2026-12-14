//! 친구 대표 포켓몬 창: 접속 중인 친구 한 마리마다 창 하나(투명·테두리 없음·항상 위·포커스 안 가져감).
//! 내 대표 창과 같은 크기(배율 적용)이고 마우스로 끌어 옮길 수 있다. 처음에는 내 대표 창이 있는 모니터 안의
//! 무작위 위치에 뜨고, 위치는 저장하지 않는다. 그림은 pals.html 이 그린다(창마다 친구 한 마리).
//!
//! 서버가 보내는 `roster`(presence-event)를 받아 창을 만든다. 같은 친구가 계속 접속해 있으면 창과 위치를 그대로 두고,
//! 목록에서 빠지면 창을 닫는다. 연결이 다시 맺어져도(`presence-connected`) 창을 닫지 않고 다음 roster 로 정리한다.

use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc, Mutex, OnceLock,
    },
    thread,
};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, Emitter, Listener, Manager, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

/// 표시하는 친구 수 상한.
const MAX_PALS: usize = 7;
/// 친구 칸(그림) 한 변(논리 픽셀, 배율 100%). 닉네임은 그림 위에 겹쳐 뜨므로 따로 줄을 두지 않는다.
const CELL: f64 = 192.0;

/// 화면이 재기 전 기본 창 크기(배율 100%): 그림 칸.
const DEFAULT_SIZE: (f64, f64) = (CELL, CELL);

/// 창 크기(배율 100% 기준)를 지금 배율에서의 논리 픽셀로.
fn dims(size: (f64, f64)) -> (f64, f64) {
    (crate::floatscale::scaled(size.0), crate::floatscale::scaled(size.1))
}

#[derive(Clone, Debug, PartialEq, Deserialize, Serialize)]
pub struct Pal {
    id: String,
    name: String,
    #[serde(rename = "speciesId")]
    species_id: i64,
    /// 이 친구가 열지 않은 상자를 가지고 있다(내가 대신 열어 줄 수 있다). 옛 서버 메시지에는 없어 기본 false.
    #[serde(rename = "hasBox", default)]
    has_box: bool,
    /// 대표 포켓몬 모양(안농 글자). 옛 서버 메시지에는 없다.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    form: Option<String>,
    /// 대표 포켓몬이 이로치(친구 창이 이로치 그림을 쓴다). 옛 서버 메시지에는 없어 기본 false.
    #[serde(default)]
    shiny: bool,
    /// 은빛산 정상의 레드를 이긴 적이 있다(친구 창 칭호). 옛 서버 메시지에는 없어 기본 false.
    #[serde(rename = "redBeaten", default)]
    red_beaten: bool,
}

/// 화면에 보낼 정보(id 는 보내지 않는다).
#[derive(Clone, Serialize)]
pub struct PalInfo {
    name: String,
    #[serde(rename = "speciesId")]
    species_id: i64,
    #[serde(rename = "hasBox")]
    has_box: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    form: Option<String>,
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    shiny: bool,
    #[serde(rename = "redBeaten", skip_serializing_if = "std::ops::Not::not")]
    red_beaten: bool,
}

impl From<&Pal> for PalInfo {
    fn from(p: &Pal) -> Self {
        Self { name: p.name.clone(), species_id: p.species_id, has_box: p.has_box, form: p.form.clone(), shiny: p.shiny, red_beaten: p.red_beaten }
    }
}

struct Win {
    label: String,
    pal: Pal,
    /// 화면이 잰 창 크기(배율 100% 기준, 닉네임 줄 포함).
    size: (f64, f64),
}

#[derive(Default)]
struct State {
    visible: bool,
    roster: Vec<Pal>,
    wins: HashMap<String, Win>, // 친구 id -> 창
    next: u64,
}

fn state() -> &'static Mutex<State> {
    static S: OnceLock<Mutex<State>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(State::default()))
}

/// 창 만들기·닫기를 한 번에 하나씩만 하게 하는 잠금(상태 잠금과 별개).
fn sync_lock() -> &'static Mutex<()> {
    static L: OnceLock<Mutex<()>> = OnceLock::new();
    L.get_or_init(|| Mutex::new(()))
}

/// roster 에서 표시할 친구: 같은 id 는 한 번만, 최대 7마리.
fn desired(roster: &[Pal]) -> Vec<Pal> {
    let mut out: Vec<Pal> = Vec::new();
    for p in roster {
        if out.len() >= MAX_PALS {
            break;
        }
        if !out.iter().any(|o| o.id == p.id) {
            out.push(p.clone());
        }
    }
    out
}

/// 지금 창이 있는 친구 id 와 원하는 목록을 비교해 (닫을 id, 새로 열 친구, 정보가 바뀐 친구)를 정한다.
fn plan(have: &HashMap<String, Pal>, want: &[Pal]) -> (Vec<String>, Vec<Pal>, Vec<Pal>) {
    let close = have
        .keys()
        .filter(|id| !want.iter().any(|p| &p.id == *id))
        .cloned()
        .collect();
    let mut open = Vec::new();
    let mut update = Vec::new();
    for p in want {
        match have.get(&p.id) {
            None => open.push(p.clone()),
            Some(old) if old != p => update.push(p.clone()),
            _ => {}
        }
    }
    (close, open, update)
}

/// presence-event 의 값에서 roster 목록을 꺼낸다. roster 가 아니면 None. 잘못된 항목은 건너뛴다.
fn parse_roster(v: &serde_json::Value) -> Option<Vec<Pal>> {
    if v.get("type")?.as_str()? != "roster" {
        return None;
    }
    let arr = v.get("players")?.as_array()?;
    Some(arr.iter().filter_map(|p| serde_json::from_value::<Pal>(p.clone()).ok()).collect())
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let handle = app.clone();
    app.listen("presence-event", move |ev| {
        let Ok(v) = serde_json::from_str::<serde_json::Value>(ev.payload()) else { return };
        let Some(roster) = parse_roster(&v) else { return };
        state().lock().unwrap().roster = roster;
        // 창 만들기는 연결 스레드를 막지 않게 따로 돌린다.
        let h = handle.clone();
        thread::spawn(move || sync(&h));
    });
    Ok(())
}

/// 창을 roster 에 맞춘다: 빠진 친구는 닫고, 새 친구는 열고, 바뀐 정보는 알린다.
fn sync(app: &AppHandle) {
    let _guard = sync_lock().lock().unwrap();
    let (close, open, update, visible) = {
        let mut st = state().lock().unwrap();
        let want = desired(&st.roster);
        let have: HashMap<String, Pal> = st.wins.iter().map(|(k, w)| (k.clone(), w.pal.clone())).collect();
        let (close, open, update) = plan(&have, &want);
        let mut close_labels = Vec::new();
        for id in close {
            if let Some(w) = st.wins.remove(&id) {
                close_labels.push(w.label);
            }
        }
        let mut open_labels = Vec::new();
        for p in open {
            st.next += 1;
            let label = format!("pal-{}", st.next);
            st.wins.insert(p.id.clone(), Win { label: label.clone(), pal: p.clone(), size: DEFAULT_SIZE });
            open_labels.push((label, p));
        }
        let mut update_labels = Vec::new();
        for p in update {
            if let Some(w) = st.wins.get_mut(&p.id) {
                w.pal = p.clone();
                update_labels.push((w.label.clone(), p));
            }
        }
        (close_labels, open_labels, update_labels, st.visible)
    };
    for label in close {
        if let Some(w) = app.get_webview_window(&label) {
            let _ = w.destroy();
        }
        crate::bubbles::destroy_for(app, &label);
    }
    for (label, pal) in open {
        if create_window(app, &label, visible).is_err() {
            state().lock().unwrap().wins.remove(&pal.id);
        }
    }
    for (label, pal) in update {
        let _ = app.emit_to(label.as_str(), "pal-info", PalInfo::from(&pal));
    }
    // 창이 늘거나 줄면 내 대표 창과 친구 창의 배지 몫이 달라진다.
    crate::unread::publish(app);
}

/// 친구 창 하나를 만든다. 내 대표 창이 있는 모니터 안의 무작위 위치에 놓는다.
fn create_window(app: &AppHandle, label: &str, visible: bool) -> tauri::Result<()> {
    let (w, h) = dims(DEFAULT_SIZE);
    let window = WebviewWindowBuilder::new(app, label, WebviewUrl::App("pals.html".into()))
        .title("친구 포켓몬")
        .inner_size(w, h)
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
    if let Some((x, y)) = random_spot(app, &window, w as i32, h as i32) {
        crate::display::set_logical(&window, x, y);
    }
    #[cfg(target_os = "macos")]
    crate::pet::macos_overlay(&window);
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        crate::win::make_no_activate(hwnd.0 as isize);
    }

    // 끌어서 옮긴 뒤 멈추면 모니터 안으로 되돌린다.
    let generation = Arc::new(AtomicU64::new(0));
    let handle = app.clone();
    let label = label.to_string();
    window.on_window_event(move |event| {
        if let WindowEvent::Moved(_) = event {
            crate::bubbles::follow(&handle, &label);
            let id = generation.fetch_add(1, Ordering::SeqCst) + 1;
            let (generation, handle, label) = (Arc::clone(&generation), handle.clone(), label.clone());
            thread::spawn(move || {
                thread::sleep(crate::pet::FIT_DELAY);
                if generation.load(Ordering::SeqCst) == id {
                    if let Some(w) = handle.get_webview_window(&label) {
                        crate::display::fit_window(&w);
                    }
                }
            });
        }
    });
    if visible {
        let _ = window.show();
    }
    Ok(())
}

/// 내 대표 창이 있는 모니터(없으면 주 모니터) 안의 무작위 위치. 창 전체가 모니터 안에 들어온다.
fn random_spot(app: &AppHandle, window: &WebviewWindow, w: i32, h: i32) -> Option<(i32, i32)> {
    let monitor = app
        .get_webview_window("pet")
        .and_then(|pet| {
            let (x, y) = crate::display::window_logical_position(&pet)?;
            let (pw, ph) = crate::display::window_logical_size(&pet)?;
            crate::display::pick_monitor(x, y, pw, ph, &crate::display::screens(&pet))
        })
        .or_else(|| match crate::display::target() {
            Some(t) => Some(t),
            None => window
                .primary_monitor()
                .ok()
                .flatten()
                .map(|m| crate::display::monitor_target(&m)),
        })?;
    Some(crate::display::random_in(
        &monitor,
        w,
        h,
        crate::display::rand_u32(),
        crate::display::rand_u32(),
    ))
}

/// 친구가 입력했다(횟수만): 그 친구의 창을 흔든다. 창이 없는 친구(8번째 이후 등)면 아무것도 하지 않는다.
pub fn shake(app: &AppHandle, pal_id: &str, n: u64) {
    let label = {
        let st = state().lock().unwrap();
        label_of(&st.wins, pal_id)
    };
    if let Some(label) = label {
        let _ = app.emit_to(label.as_str(), "pal-keys", n.min(MAX_SHAKE_COUNT));
    }
}

/// 지금 화면에 있는 친구 창들의 (라벨, 트레이너 이름).
pub fn window_list() -> Vec<(String, String)> {
    state().lock().unwrap().wins.values().map(|w| (w.label.clone(), w.pal.name.clone())).collect()
}

/// 계정 id 의 친구 창 라벨(창이 없으면 None). 말풍선이 보낸 사람 창을 찾을 때 쓴다.
pub fn label_of_account(pal_id: &str) -> Option<String> {
    label_of(&state().lock().unwrap().wins, pal_id)
}

/// 친구 id 의 창 라벨.
fn label_of(wins: &HashMap<String, Win>, pal_id: &str) -> Option<String> {
    wins.get(pal_id).map(|w| w.label.clone())
}

/// 친구 창으로 넘기는 횟수 상한(서버 상한과 같다).
const MAX_SHAKE_COUNT: u64 = 20;

/// 이 창이 그리는 친구의 서버 계정 id(창 라벨로 찾는다). 화면에는 id 를 보내지 않고, 대신 열기 명령이 이 값을 쓴다.
pub fn pal_id_of_label(label: &str) -> Option<String> {
    state().lock().unwrap().wins.iter().find(|(_, w)| w.label == label).map(|(id, _)| id.clone())
}

/// 이 창이 그리는 친구의 트레이너 이름(창 라벨로 찾는다). 작은 채팅 창이 귓속말 상대를 정할 때 쓴다.
pub fn pal_name_of_label(label: &str) -> Option<String> {
    state().lock().unwrap().wins.values().find(|w| w.label == label).map(|w| w.pal.name.clone())
}

/// 친구 창이 자기 친구의 정보를 읽는다(창 라벨로 찾는다).
#[tauri::command]
pub fn get_pal_info(window: WebviewWindow) -> Option<PalInfo> {
    let st = state().lock().unwrap();
    st.wins
        .values()
        .find(|w| w.label == window.label())
        .map(|w| PalInfo::from(&w.pal))
}

/// 크기 배율이 바뀌었을 때: 각 창의 왼쪽과 바닥선을 유지한 채 크기를 바꾸고 화면 안으로 맞춘다.
pub fn apply_scale(app: &AppHandle) {
    let wins: Vec<(String, (f64, f64))> =
        state().lock().unwrap().wins.values().map(|w| (w.label.clone(), w.size)).collect();
    for (label, size) in wins {
        let Some(w) = app.get_webview_window(&label) else { continue };
        let (cw, ch) = dims(size);
        crate::display::resize_keep_bottom(&w, cw, ch);
    }
}

/// 친구 창이 잰 자기 창 크기(배율 100% 기준). 같은 값이면 아무것도 하지 않는다.
#[tauri::command]
pub fn set_pal_content_size(window: WebviewWindow, w: f64, h: f64) {
    if !(w.is_finite() && h.is_finite()) {
        return;
    }
    let size = (w.round().clamp(16.0, 512.0), h.round().clamp(16.0, 512.0));
    {
        let mut st = state().lock().unwrap();
        let Some(win) = st.wins.values_mut().find(|x| x.label == window.label()) else { return };
        if win.size == size {
            return;
        }
        win.size = size;
    }
    let (cw, ch) = dims(size);
    crate::display::resize_keep_bottom(&window, cw, ch);
}

/// 대표 창과 같이 보이거나 숨긴다(로그인 상태에 따라). 숨겨도 창과 위치는 그대로 둔다.
pub fn set_visible(app: &AppHandle, visible: bool) {
    let labels: Vec<String> = {
        let mut st = state().lock().unwrap();
        st.visible = visible;
        st.wins.values().map(|w| w.label.clone()).collect()
    };
    for label in labels {
        let Some(w) = app.get_webview_window(&label) else { continue };
        let shown = w.is_visible().unwrap_or(false);
        if visible && !shown {
            let _ = w.show();
        } else if !visible && shown {
            let _ = w.hide();
        }
    }
    if visible {
        // 숨겨진 사이에 roster 가 바뀌었을 수 있다. 창 만들기는 메인 스레드를 막지 않게 따로 돌린다.
        let h = app.clone();
        thread::spawn(move || sync(&h));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pal(id: &str, name: &str, sp: i64) -> Pal {
        Pal { id: id.into(), name: name.into(), species_id: sp, has_box: false, form: None, shiny: false, red_beaten: false }
    }

    #[test]
    fn desired_dedupes_and_caps_at_seven() {
        let roster: Vec<Pal> = (0..10).map(|i| pal(&format!("p{i}"), "n", 1)).collect();
        assert_eq!(desired(&roster).len(), 7);
        let dup = vec![pal("a", "x", 1), pal("a", "y", 2), pal("b", "z", 3)];
        let d = desired(&dup);
        assert_eq!(d.len(), 2);
        assert_eq!(d[0].name, "x");
    }

    #[test]
    fn same_friend_keeps_window_and_missing_friend_closes() {
        let mut have = HashMap::new();
        have.insert("a".to_string(), pal("a", "A", 1));
        have.insert("b".to_string(), pal("b", "B", 2));
        // a 는 그대로, b 는 빠짐, c 는 새로 들어옴
        let want = vec![pal("a", "A", 1), pal("c", "C", 3)];
        let (close, open, update) = plan(&have, &want);
        assert_eq!(close, vec!["b".to_string()]);
        assert_eq!(open, vec![pal("c", "C", 3)]);
        assert!(update.is_empty());
    }

    #[test]
    fn changed_info_updates_without_reopening() {
        let mut have = HashMap::new();
        have.insert("a".to_string(), pal("a", "A", 1));
        let (close, open, update) = plan(&have, &[pal("a", "A2", 4)]);
        assert!(close.is_empty() && open.is_empty());
        assert_eq!(update, vec![pal("a", "A2", 4)]);
    }

    #[test]
    fn parse_roster_reads_only_roster_events() {
        let v: serde_json::Value = serde_json::from_str(
            r#"{"type":"roster","players":[{"id":"p1","name":"나","speciesId":25},{"bad":1}]}"#,
        )
        .unwrap();
        assert_eq!(parse_roster(&v), Some(vec![pal("p1", "나", 25)]));
        // hasBox 가 있으면 읽는다
        let v2: serde_json::Value = serde_json::from_str(
            r#"{"type":"roster","players":[{"id":"p1","name":"나","speciesId":25,"hasBox":true}]}"#,
        )
        .unwrap();
        assert_eq!(parse_roster(&v2), Some(vec![Pal { has_box: true, ..pal("p1", "나", 25) }]));
        // shiny 가 있으면 읽고, 옛 메시지(없음)는 false
        let v3: serde_json::Value = serde_json::from_str(
            r#"{"type":"roster","players":[{"id":"p1","name":"나","speciesId":25,"shiny":true}]}"#,
        )
        .unwrap();
        assert_eq!(parse_roster(&v3), Some(vec![Pal { shiny: true, ..pal("p1", "나", 25) }]));
        // 레드를 이긴 친구(이스터에그 ②)
        let v4 = serde_json::json!({"type":"roster","players":[{"id":"p1","name":"나","speciesId":25,"redBeaten":true}]});
        assert_eq!(parse_roster(&v4), Some(vec![Pal { red_beaten: true, ..pal("p1", "나", 25) }]));
        assert!(!pal("p1", "나", 25).shiny);
        let other: serde_json::Value = serde_json::from_str(r#"{"type":"presence"}"#).unwrap();
        assert_eq!(parse_roster(&other), None);
    }

    #[test]
    fn box_state_change_updates_without_reopening() {
        let mut have = HashMap::new();
        have.insert("a".to_string(), pal("a", "A", 1));
        let with_box = Pal { has_box: true, ..pal("a", "A", 1) };
        let (close, open, update) = plan(&have, &[with_box.clone()]);
        assert!(close.is_empty() && open.is_empty());
        assert_eq!(update, vec![with_box]);
    }

    #[test]
    fn shake_goes_to_that_friends_window_only() {
        let mut wins = HashMap::new();
        wins.insert("a".to_string(), Win { label: "pal-1".into(), pal: pal("a", "A", 1), size: DEFAULT_SIZE });
        wins.insert("b".to_string(), Win { label: "pal-2".into(), pal: pal("b", "B", 2), size: DEFAULT_SIZE });
        assert_eq!(label_of(&wins, "b").as_deref(), Some("pal-2"));
        assert_eq!(label_of(&wins, "zzz"), None); // 창이 없는 친구
    }

    #[test]
    fn window_size_is_pet_cell_with_name_row() {
        // 배율 100%: 대표 칸과 같은 192 폭
        assert_eq!(CELL, crate::pet::SIZE);
    }
}
