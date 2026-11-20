//! 대표 캐릭터 창: 투명 배경, 테두리 없음, 항상 위, 드래그 이동, 위치 기억.

use std::{
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc,
    },
    thread,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{
    AppHandle, LogicalSize, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};

const LABEL: &str = "pet";
/// 창 크기(논리 픽셀)
pub(crate) const SIZE: f64 = 192.0;
/// 위치 저장 디바운스. 드래그 중에는 쓰지 않고 멈춘 뒤 한 번만 쓴다.
const SAVE_DELAY: Duration = Duration::from_millis(500);

/// 저장 위치(논리 좌표 = 포인트). `unit` 이 "logical" 이 아닌 예전 파일(물리값)은 버린다.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
struct SavedPosition {
    x: i32,
    y: i32,
    #[serde(default)]
    unit: String,
}

const UNIT: &str = "logical";

impl SavedPosition {
    fn new(x: i32, y: i32) -> Self {
        Self { x, y, unit: UNIT.into() }
    }
}

fn parse_position(text: &str) -> Option<SavedPosition> {
    serde_json::from_str::<SavedPosition>(text).ok().filter(|p| p.unit == UNIT)
}

fn position_file(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|d| d.join("pet-position.json"))
}

fn load_position(app: &AppHandle) -> Option<SavedPosition> {
    let text = fs::read_to_string(position_file(app)?).ok()?;
    parse_position(&text)
}

fn save_position(app: &AppHandle, pos: SavedPosition) {
    let Some(path) = position_file(app) else { return };
    if let Some(dir) = path.parent() {
        let _ = fs::create_dir_all(dir);
    }
    if let Ok(text) = serde_json::to_string(&pos) {
        let _ = fs::write(path, text);
    }
}

/// 저장된 위치가 어느 모니터 안(논리 좌표)에 있는지 확인한다(모니터를 뽑았을 때 화면 밖에 뜨는 것을 방지).
fn is_visible(window: &WebviewWindow, pos: &SavedPosition) -> bool {
    // 개발용 디스플레이 지정 시에는 그 모니터 안일 때만 인정한다.
    if let Some(t) = crate::display::target() {
        return crate::display::contains(&t, pos.x, pos.y, 20);
    }
    crate::display::all_targets(window)
        .iter()
        .any(|t| crate::display::contains(t, pos.x, pos.y, 20))
}

/// 대상 모니터 오른쪽 아래(논리 좌표).
fn default_in(t: &crate::display::Target) -> SavedPosition {
    SavedPosition::new(
        t.x + t.w - (SIZE + 40.0) as i32,
        t.y + t.h - (SIZE + 90.0) as i32,
    )
}

/// 저장된 위치가 없을 때: 개발용 지정 모니터, 없으면 주 모니터 오른쪽 아래.
fn default_position(window: &WebviewWindow) -> Option<SavedPosition> {
    if let Some(t) = crate::display::target() {
        return Some(default_in(&t));
    }
    let monitor = window.primary_monitor().ok().flatten()?;
    Some(default_in(&crate::display::monitor_target(&monitor)))
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("pet.html".into()))
        .title("대표 캐릭터")
        .inner_size(SIZE, SIZE)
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

    let start = load_position(app)
        .filter(|p| is_visible(&window, p))
        .or_else(|| default_position(&window));
    if let Some(p) = start {
        crate::display::set_logical(&window, p.x, p.y);
    }
    // 안전장치: 최종 위치가 어떤 모니터에도 안 걸치면 기본 위치로 되돌린다.
    if let Some((x, y)) = crate::display::window_logical_position(&window) {
        let on_screen = crate::display::all_targets(&window)
            .iter()
            .any(|t| crate::display::contains(t, x, y, 20));
        if !on_screen {
            if let Some(d) = default_position(&window) {
                crate::display::set_logical(&window, d.x, d.y);
            }
        }
    }

    #[cfg(target_os = "macos")]
    macos_overlay(&window);
    // Windows: 클릭해도 포커스를 가져가지 않게 한다(항상 위·투명·작업 표시줄 제외는 빌더 옵션).
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        crate::win::make_no_activate(hwnd.0 as isize);
    }

    // 로그인되기 전에는 숨겨 둔다. 로그인하면 auth 가 set_visible 로 보인다.

    // 이동이 멈춘 뒤 마지막 위치만 저장한다.
    let generation = Arc::new(AtomicU64::new(0));
    let handle = app.clone();
    window.on_window_event(move |event| {
        match event {
            WindowEvent::Focused(f) => crate::input::set_game_focus(crate::input::FOCUS_PET, *f),
            WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed => crate::input::set_game_focus(crate::input::FOCUS_PET, false),
            _ => {}
        }
        if let WindowEvent::Moved(p) = event {
            // Moved 의 물리 좌표를 그 시점 창의 배율로 논리 좌표로 바꿔 저장한다.
            let scale = handle
                .get_webview_window(LABEL)
                .and_then(|w| w.scale_factor().ok())
                .unwrap_or(1.0);
            let (lx, ly) = crate::display::to_logical((p.x, p.y), scale);
            crate::pals::follow(&handle);
            let id = generation.fetch_add(1, Ordering::SeqCst) + 1;
            let (generation, handle, pos) = (
                Arc::clone(&generation),
                handle.clone(),
                SavedPosition::new(lx, ly),
            );
            thread::spawn(move || {
                thread::sleep(SAVE_DELAY);
                if generation.load(Ordering::SeqCst) == id {
                    save_position(&handle, pos);
                }
            });
        }
    });

    Ok(())
}

/// macOS: 모든 데스크톱(Spaces)과 다른 앱의 전체화면 위에도 표시한다.
#[cfg(target_os = "macos")]
pub(crate) fn macos_overlay(window: &WebviewWindow) {
    use objc2_app_kit::{NSWindow, NSWindowCollectionBehavior};

    let Ok(ptr) = window.ns_window() else { return };
    // setup 은 메인 스레드에서 실행되므로 NSWindow 를 직접 다뤄도 안전하다.
    let ns_window: &NSWindow = unsafe { &*(ptr as *const NSWindow) };
    ns_window.setCollectionBehavior(
        NSWindowCollectionBehavior::CanJoinAllSpaces
            | NSWindowCollectionBehavior::FullScreenAuxiliary
            | NSWindowCollectionBehavior::Stationary
            | NSWindowCollectionBehavior::IgnoresCycle,
    );
    // NSStatusWindowLevel(25): 일반 항상-위(3)보다 높아 전체화면 앱 위에도 올라온다.
    ns_window.setLevel(25);
}

/// 상자 칸 너비(논리 픽셀). 상자가 있을 때만 창 오른쪽으로 이만큼 늘린다.
const BOX_SLOT: f64 = 64.0;
/// 상자 칸이 켜져 있는지. 켜져 있을 때만 입력 수를 대표 창으로 보낸다.
static SLOT_ON: AtomicBool = AtomicBool::new(false);

/// 대표 창이 입력 수 이벤트를 받아야 하는지(상자 칸이 열려 있을 때).
pub fn wants_count() -> bool {
    SLOT_ON.load(Ordering::Relaxed)
}

/// 창 너비: 상자 칸이 켜져 있으면 대표 칸 + 상자 칸.
fn slot_width(on: bool) -> f64 {
    if on {
        SIZE + BOX_SLOT
    } else {
        SIZE
    }
}

/// 상자 칸을 켜거나 끈다. 왼쪽 위 좌표를 그대로 두고 너비만 바꿔 대표 그림이 움직이지 않게 한다.
#[tauri::command]
pub fn set_pet_box_slot(app: AppHandle, on: bool) {
    if SLOT_ON.swap(on, Ordering::Relaxed) == on {
        return;
    }
    let Some(w) = app.get_webview_window(LABEL) else { return };
    let pos = crate::display::window_logical_position(&w);
    let _ = w.set_size(LogicalSize::new(slot_width(on), SIZE));
    // 플랫폼에 따라 크기를 바꿀 때 원점이 달라질 수 있어 위치를 다시 맞춘다.
    if let Some((x, y)) = pos {
        crate::display::set_logical(&w, x, y);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_format_is_ignored() {
        assert!(parse_position(r#"{"x":12544,"y":3192}"#).is_none());
        assert!(parse_position(r#"{"x":1,"y":2,"unit":"physical"}"#).is_none());
    }

    #[test]
    fn save_restore_roundtrip_is_same_logical() {
        let p = SavedPosition::new(3136, 798);
        let text = serde_json::to_string(&p).unwrap();
        assert_eq!(parse_position(&text), Some(p));
    }

    #[test]
    fn default_is_inside_retina_monitor() {
        let b = crate::display::logical_rect((3840, 0), (3024, 1964), 2.0);
        let d = default_in(&b);
        assert_eq!((d.x, d.y), (1920 + 1512 - 232, 982 - 282));
        assert!(crate::display::contains(&b, d.x, d.y, 20));
        assert!(d.x + SIZE as i32 <= b.x + b.w && d.y + SIZE as i32 <= b.y + b.h);
    }

    #[test]
    fn slot_width_grows_only_to_the_right_by_slot() {
        assert_eq!(slot_width(false), SIZE);
        assert_eq!(slot_width(true), SIZE + BOX_SLOT);
    }
}

/// 대표 캐릭터 창을 보이거나 숨긴다(로그인 상태에 따라).
pub fn set_visible(app: &AppHandle, visible: bool) {
    if let Some(w) = app.get_webview_window(LABEL) {
        // 이미 보이는 창에 show()를 다시 부르면 macOS 가 그 창을 키 창으로 만들어
        // 게임 창이 키보드를 잃는다(파티 화면이 목록을 받을 때마다 생기던 문제). 보일 때만 바꾼다.
        let shown = w.is_visible().unwrap_or(false);
        crate::pals::set_visible(app, visible);
        let _ = if visible && !shown { w.show() } else if !visible && shown { crate::input::set_game_focus(crate::input::FOCUS_PET, false); w.hide() } else { Ok(()) };
    }
}
