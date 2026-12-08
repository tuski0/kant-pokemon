//! 대표 캐릭터 창: 투명 배경, 테두리 없음, 항상 위, 드래그 이동, 위치 기억.

use std::{
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering},
        Arc,
    },
    thread,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};

const LABEL: &str = "pet";
/// 창 크기(논리 픽셀)
pub(crate) const SIZE: f64 = 192.0;
/// 위치 저장 디바운스. 드래그 중에는 쓰지 않고 멈춘 뒤 한 번만 쓴다.
const SAVE_DELAY: Duration = Duration::from_millis(500);
/// 움직임이 멈춘 뒤 화면 안으로 되돌리기까지의 지연. 드래그 중에는 막지 않고 멈춘 직후 맞춘다.
pub(crate) const FIT_DELAY: Duration = Duration::from_millis(250);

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

/// 대상 모니터 오른쪽 아래(논리 좌표). `size` 는 창 한 변(배율 적용한 대표 칸 크기).
fn default_in(t: &crate::display::Target, size: f64) -> SavedPosition {
    SavedPosition::new(
        t.x + t.w - (size + 40.0) as i32,
        t.y + t.h - (size + 90.0) as i32,
    )
}

/// 지금 배율·상자 칸 상태에서의 창 크기(논리 픽셀).
fn dims() -> (f64, f64) {
    let (w, h) = window_size(
        CONTENT_W.load(Ordering::Relaxed) as f64,
        CONTENT_H.load(Ordering::Relaxed) as f64,
        SLOT_ON.load(Ordering::Relaxed),
    );
    (crate::floatscale::scaled(w), crate::floatscale::scaled(h))
}

/// 저장된 위치가 없을 때: 개발용 지정 모니터, 없으면 주 모니터 오른쪽 아래.
fn default_position(window: &WebviewWindow) -> Option<SavedPosition> {
    if let Some(t) = crate::display::target() {
        return Some(default_in(&t, dims().1));
    }
    let monitor = window.primary_monitor().ok().flatten()?;
    Some(default_in(&crate::display::monitor_target(&monitor), dims().1))
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("pet.html".into()))
        .title("대표 캐릭터")
        .inner_size(dims().0, dims().1)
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
    // 복원한 위치·크기가 화면 밖으로 걸치면 모니터 안으로 맞춘다.
    crate::display::fit_window(&window);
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
        if let WindowEvent::Moved(p) = event {
            // Moved 의 물리 좌표를 그 시점 창의 배율로 논리 좌표로 바꿔 저장한다.
            let scale = handle
                .get_webview_window(LABEL)
                .and_then(|w| w.scale_factor().ok())
                .unwrap_or(1.0);
            let (lx, ly) = crate::display::to_logical((p.x, p.y), scale);
            crate::bubbles::follow(&handle, LABEL);
            let id = generation.fetch_add(1, Ordering::SeqCst) + 1;
            let (generation, handle, pos) = (
                Arc::clone(&generation),
                handle.clone(),
                SavedPosition::new(lx, ly),
            );
            thread::spawn(move || {
                // 움직임이 멈춘 직후 모니터 안으로 되돌린다. 되돌리면 새 Moved 가 저장까지 맡는다.
                thread::sleep(FIT_DELAY);
                if generation.load(Ordering::SeqCst) != id {
                    return;
                }
                if let Some(w) = handle.get_webview_window(LABEL) {
                    if crate::display::fit_window(&w) {
                        return;
                    }
                }
                thread::sleep(SAVE_DELAY - FIT_DELAY);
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
    // 친구 창(`pals.rs`)은 연결 스레드에서 만들어지는데, macOS 27 부터 NSWindow 를 메인 스레드 밖에서 건드리면
    // "Must only be used from the main thread" 로 앱이 죽는다. 항상 메인 스레드에서 실행한다.
    let w = window.clone();
    let _ = window.run_on_main_thread(move || overlay_on_main(&w));
}

#[cfg(target_os = "macos")]
fn overlay_on_main(window: &WebviewWindow) {
    use objc2_app_kit::{NSWindow, NSWindowCollectionBehavior};

    let Ok(ptr) = window.ns_window() else { return };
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

/// 상자 칸이 켜졌을 때 필요한 최소 높이(볼 + 문구 + 튀는 동작 여유, 배율 100%).
const SLOT_MIN_H: f64 = 84.0;
/// 대표 그림 칸(투명 여백을 뺀 그림 + 여유)의 크기, 배율 100% 기준. 화면이 재서 알려 주기 전에는 SIZE.
static CONTENT_W: AtomicU32 = AtomicU32::new(SIZE as u32);
static CONTENT_H: AtomicU32 = AtomicU32::new(SIZE as u32);

/// 배율 100% 창 크기: 그림 칸 + (상자 칸이 켜져 있으면 오른쪽에 상자 칸). 높이는 상자 칸이 들어갈 만큼 확보한다.
fn window_size(content_w: f64, content_h: f64, slot_on: bool) -> (f64, f64) {
    if slot_on {
        (content_w + BOX_SLOT, content_h.max(SLOT_MIN_H))
    } else {
        (content_w, content_h)
    }
}

/// 상자 칸을 켜거나 끈다. 왼쪽 끝과 바닥선을 유지해 대표 그림이 움직이지 않게 한다.
#[tauri::command]
pub fn set_pet_box_slot(app: AppHandle, on: bool) {
    if SLOT_ON.swap(on, Ordering::Relaxed) == on {
        return;
    }
    apply_scale(&app);
}

/// 화면이 잰 대표 그림 칸 크기(배율 100% 기준 논리 픽셀). 같은 값이면 아무것도 하지 않는다.
#[tauri::command]
pub fn set_pet_content_size(app: AppHandle, w: f64, h: f64) {
    if !(w.is_finite() && h.is_finite()) {
        return;
    }
    let (w, h) = (w.round().clamp(16.0, 512.0) as u32, h.round().clamp(16.0, 512.0) as u32);
    // 두 값을 모두 저장한 뒤 비교한다(&& 로 묶으면 폭이 바뀔 때 높이가 저장되지 않는다).
    let old_w = CONTENT_W.swap(w, Ordering::Relaxed);
    let old_h = CONTENT_H.swap(h, Ordering::Relaxed);
    let same = old_w == w && old_h == h;
    if !same {
        apply_scale(&app);
    }
}

/// 크기 배율·그림 크기·상자 칸이 바뀌었을 때: 왼쪽과 바닥선을 유지한 채 창 크기를 바꾸고 화면 안으로 맞춘다.
pub fn apply_scale(app: &AppHandle) {
    let Some(w) = app.get_webview_window(LABEL) else { return };
    let (cw, ch) = dims();
    crate::display::resize_keep_bottom(&w, cw, ch);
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
        let d = default_in(&b, SIZE);
        assert_eq!((d.x, d.y), (1920 + 1512 - 232, 982 - 282));
        assert!(crate::display::contains(&b, d.x, d.y, 20));
        assert!(d.x + SIZE as i32 <= b.x + b.w && d.y + SIZE as i32 <= b.y + b.h);
        // 50% 배율이면 창이 작아 그만큼 더 가까이 붙는다
        let d = default_in(&b, SIZE / 2.0);
        assert!(d.x + (SIZE / 2.0) as i32 <= b.x + b.w);
    }

    #[test]
    fn slot_width_grows_only_to_the_right_by_slot() {
        assert_eq!(window_size(SIZE, SIZE, false), (SIZE, SIZE));
        assert_eq!(window_size(SIZE, SIZE, true), (SIZE + BOX_SLOT, SIZE));
    }

    #[test]
    fn small_content_still_leaves_room_for_the_slot() {
        // 그림 칸이 76x84 로 작아도 상자 칸이 켜지면 높이는 상자 칸 최소 높이 이상
        assert_eq!(window_size(76.0, 60.0, false), (76.0, 60.0));
        assert_eq!(window_size(76.0, 60.0, true), (76.0 + BOX_SLOT, SLOT_MIN_H));
        assert_eq!(window_size(76.0, 120.0, true), (76.0 + BOX_SLOT, 120.0));
    }
}

/// 대표 캐릭터 창을 보이거나 숨긴다(로그인 상태에 따라).
pub fn set_visible(app: &AppHandle, visible: bool) {
    if let Some(w) = app.get_webview_window(LABEL) {
        // 이미 보이는 창에 show()를 다시 부르면 macOS 가 그 창을 키 창으로 만들어
        // 게임 창이 키보드를 잃는다(파티 화면이 목록을 받을 때마다 생기던 문제). 보일 때만 바꾼다.
        let shown = w.is_visible().unwrap_or(false);
        crate::pals::set_visible(app, visible);
        if !visible {
            crate::chatwin::hide(app);
            crate::bubbles::clear_all(app);
            crate::unread::clear(app);
        }
        let _ = if visible && !shown { w.show() } else if !visible && shown { w.hide() } else { Ok(()) };
    }
}
