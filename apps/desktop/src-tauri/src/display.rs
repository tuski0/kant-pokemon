//! 개발용 창 배치: `KANT_DEV_DISPLAY=builtin` 이면 macOS 내장 디스플레이에 창을 띄운다.
//! 값이 없거나 내장 디스플레이가 없거나 macOS 가 아니면 아무것도 하지 않는다(기존 동작).

use std::sync::OnceLock;

use tauri::{AppHandle, Manager, PhysicalPosition, WebviewWindow};

/// 대상 모니터 영역(물리 픽셀)과 배율.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Target {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
    pub scale: f64,
}

static TARGET: OnceLock<Option<Target>> = OnceLock::new();

/// 시작할 때 한 번 호출한다. 대상 모니터를 찾아 기억한다.
pub fn init(app: &AppHandle) {
    let _ = TARGET.set(find_target(app));
}

pub fn target() -> Option<Target> {
    TARGET.get().copied().flatten()
}

#[cfg(target_os = "macos")]
fn find_target(app: &AppHandle) -> Option<Target> {
    if std::env::var("KANT_DEV_DISPLAY").ok().as_deref() != Some("builtin") {
        return None;
    }
    use core_graphics::display::CGDisplay;
    let bounds = CGDisplay::active_displays()
        .ok()?
        .into_iter()
        .map(CGDisplay::new)
        .find(|d| d.is_builtin())?
        .bounds();
    let monitors: Vec<Target> = app
        .available_monitors()
        .ok()?
        .iter()
        .map(|m| Target {
            x: m.position().x,
            y: m.position().y,
            w: m.size().width as i32,
            h: m.size().height as i32,
            scale: m.scale_factor(),
        })
        .collect();
    let idx = match_monitor(
        (bounds.origin.x, bounds.origin.y, bounds.size.width, bounds.size.height),
        &monitors,
    )?;
    Some(monitors[idx])
}

#[cfg(not(target_os = "macos"))]
fn find_target(_app: &AppHandle) -> Option<Target> {
    None
}

/// 디스플레이 영역(논리 좌표: x, y, 너비, 높이)과 위치·크기가 맞는 모니터의 인덱스.
/// 모니터 값은 물리 픽셀이므로 각 모니터의 배율로 나눠 논리 좌표로 비교한다(오차 2 이내).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn match_monitor(bounds: (f64, f64, f64, f64), monitors: &[Target]) -> Option<usize> {
    const TOL: f64 = 2.0;
    monitors.iter().position(|m| {
        let s = if m.scale > 0.0 { m.scale } else { 1.0 };
        (m.x as f64 / s - bounds.0).abs() <= TOL
            && (m.y as f64 / s - bounds.1).abs() <= TOL
            && (m.w as f64 / s - bounds.2).abs() <= TOL
            && (m.h as f64 / s - bounds.3).abs() <= TOL
    })
}

/// 점이 대상 영역 안(오른쪽·아래 `margin` 안쪽까지)인가.
pub fn contains(t: &Target, x: i32, y: i32, margin: i32) -> bool {
    x >= t.x && y >= t.y && x < t.x + t.w - margin && y < t.y + t.h - margin
}

/// 창(물리 크기 w×h)을 영역 가운데에 두는 좌상단 좌표.
pub fn centered(t: &Target, w: i32, h: i32) -> (i32, i32) {
    (t.x + (t.w - w) / 2, t.y + (t.h - h) / 2)
}

/// 관리 창을 대상 모니터 가운데로 옮긴다. `only_if_outside` 이면 이미 안에 있을 땐 그대로 둔다.
pub fn place_main(window: &WebviewWindow, only_if_outside: bool) {
    let Some(t) = target() else { return };
    let (Ok(size), Ok(pos)) = (window.outer_size(), window.outer_position()) else { return };
    if only_if_outside && contains(&t, pos.x, pos.y, 0) {
        return;
    }
    let (x, y) = centered(&t, size.width as i32, size.height as i32);
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

/// 시작할 때 관리 창을 위치를 정한 뒤 보인다(설정 파일에서 숨김으로 만들어 두었다).
pub fn show_main_at_start(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        place_main(&w, false);
        let _ = w.show();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(x: i32, y: i32, w: i32, h: i32, scale: f64) -> Target {
        Target { x, y, w, h, scale }
    }

    #[test]
    fn matches_monitor_by_logical_bounds() {
        // 외장 1920x1080(배율 1) + 내장 논리 1512x982(배율 2, 물리 3024x1964)
        let monitors = [t(0, 0, 1920, 1080, 1.0), t(-3024, 0, 3024, 1964, 2.0)];
        assert_eq!(match_monitor((-1512.0, 0.0, 1512.0, 982.0), &monitors), Some(1));
        assert_eq!(match_monitor((0.0, 0.0, 1920.0, 1080.0), &monitors), Some(0));
        assert_eq!(match_monitor((5000.0, 0.0, 1512.0, 982.0), &monitors), None);
    }

    #[test]
    fn contains_respects_margin() {
        let m = t(100, 0, 1000, 800, 1.0);
        assert!(contains(&m, 100, 0, 20));
        assert!(!contains(&m, 99, 0, 20));
        assert!(contains(&m, 1079, 779, 20));
        assert!(!contains(&m, 1080, 100, 20));
        assert!(!contains(&m, 500, 780, 20));
    }

    #[test]
    fn centers_window() {
        let m = t(-3024, 0, 3024, 1964, 2.0);
        assert_eq!(centered(&m, 1600, 1200), (-3024 + 712, 382));
    }
}
