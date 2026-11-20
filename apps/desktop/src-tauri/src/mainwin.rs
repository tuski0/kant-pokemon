//! 게임 창(main): 위치 기억·복원, 보이기/숨기기. 크기(384×576)와 테두리 없음은 tauri.conf.json 에서 정한다.

use std::{
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicU64, Ordering},
        Arc,
    },
    thread,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, WebviewWindow, WindowEvent};

use crate::display::Target;

const LABEL: &str = "main";
/// 저장된 위치가 없을 때 모니터 왼쪽 위에서 띄우는 여백(논리 픽셀).
const MARGIN: f64 = 48.0;
/// 위치 저장 디바운스. 끌고 있는 동안에는 쓰지 않고 멈춘 뒤 한 번만 쓴다.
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

/// 저장된 위치가 없을 때: 모니터 왼쪽 위에서 여백만큼 안쪽(논리 좌표).
pub fn default_origin(t: &Target) -> (i32, i32) {
    let m = MARGIN as i32;
    (t.x + m, t.y + m)
}

fn position_file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("main-position.json"))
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

/// 저장된 위치가 현재 연결된 모니터 안인지(논리 좌표. 모니터를 뽑았을 때 화면 밖에 뜨는 것을 방지).
fn is_visible(window: &WebviewWindow, pos: &SavedPosition) -> bool {
    if let Some(t) = crate::display::target() {
        return crate::display::contains(&t, pos.x, pos.y, 20);
    }
    crate::display::all_targets(window)
        .iter()
        .any(|t| crate::display::contains(t, pos.x, pos.y, 20))
}

fn default_position(window: &WebviewWindow) -> Option<SavedPosition> {
    let t = match crate::display::target() {
        Some(t) => t,
        None => crate::display::monitor_target(&window.primary_monitor().ok().flatten()?),
    };
    let (x, y) = default_origin(&t);
    Some(SavedPosition::new(x, y))
}

/// 시작할 때 위치를 정한 뒤 보인다(설정 파일에서 숨김으로 만들어 두었다). 이동이 멈추면 위치를 저장한다.
pub fn show_at_start(app: &AppHandle) {
    let Some(window) = app.get_webview_window(LABEL) else { return };
    let start = load_position(app)
        .filter(|p| is_visible(&window, p))
        .or_else(|| default_position(&window));
    if let Some(p) = start {
        crate::display::set_logical(&window, p.x, p.y);
    }
    let _ = window.show();

    let generation = Arc::new(AtomicU64::new(0));
    let handle = app.clone();
    window.on_window_event(move |event| {
        match event {
            WindowEvent::Focused(f) => crate::input::set_game_focus(crate::input::FOCUS_MAIN, *f),
            WindowEvent::CloseRequested { .. } | WindowEvent::Destroyed => crate::input::set_game_focus(crate::input::FOCUS_MAIN, false),
            _ => {}
        }
        if let WindowEvent::Moved(p) = event {
            // Moved 의 물리 좌표를 그 시점 창의 배율로 논리 좌표로 바꿔 저장한다.
            let scale = handle
                .get_webview_window(LABEL)
                .and_then(|w| w.scale_factor().ok())
                .unwrap_or(1.0);
            let (lx, ly) = crate::display::to_logical((p.x, p.y), scale);
            let id = generation.fetch_add(1, Ordering::SeqCst) + 1;
            let (generation, handle, pos) =
                (Arc::clone(&generation), handle.clone(), SavedPosition::new(lx, ly));
            thread::spawn(move || {
                thread::sleep(SAVE_DELAY);
                if generation.load(Ordering::SeqCst) == id {
                    save_position(&handle, pos);
                }
            });
        }
    });
}

pub fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// 게임 창 숨기기 버튼. 종료가 아니라 숨김이다.
#[tauri::command]
pub fn hide_main(app: AppHandle) {
    if let Some(w) = app.get_webview_window(LABEL) {
        crate::input::set_game_focus(crate::input::FOCUS_MAIN, false);
        let _ = w.hide();
    }
}

/// 눈에 보이는 "게임 종료" 버튼. 트레이 메뉴와 같이 `exit(0)` 이라 `RunEvent::Exit` 에서 남은 입력을 보낸다.
#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// 대표 창의 ≡ 버튼: 숨어 있으면 보이고, 보이면 숨긴다.
#[tauri::command]
pub fn toggle_main(app: AppHandle) {
    let Some(w) = app.get_webview_window(LABEL) else { return };
    if w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false) {
        crate::input::set_game_focus(crate::input::FOCUS_MAIN, false);
        let _ = w.hide();
    } else {
        show(&app);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_origin_is_top_left_with_margin() {
        let t = Target { x: 0, y: 0, w: 1920, h: 1080, scale: 1.0 };
        assert_eq!(default_origin(&t), (48, 48));
        let t = Target { x: -1512, y: 10, w: 1512, h: 982, scale: 2.0 };
        assert_eq!(default_origin(&t), (-1512 + 48, 10 + 48));
    }

    #[test]
    fn old_format_is_ignored() {
        assert!(parse_position(r#"{"x":12544,"y":3192}"#).is_none());
        let p = SavedPosition::new(3136, 798);
        assert_eq!(parse_position(&serde_json::to_string(&p).unwrap()), Some(p));
    }

    #[test]
    fn default_is_inside_retina_monitor() {
        let b = crate::display::logical_rect((3840, 0), (3024, 1964), 2.0);
        let (x, y) = default_origin(&b);
        assert!(crate::display::contains(&b, x, y, 20));
    }
}
