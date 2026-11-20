//! 개발용 창 배치: `KANT_DEV_DISPLAY=builtin` 이면 macOS 내장 디스플레이를 기준 모니터로 쓴다.
//! 값이 없거나 내장 디스플레이가 없거나 macOS 가 아니면 아무것도 하지 않는다(기존 동작).

use std::sync::OnceLock;

use tauri::{AppHandle, LogicalPosition, Monitor, WebviewWindow};

/// 모니터 영역(논리 좌표 = 포인트)과 배율. 모든 창 위치는 논리 좌표로 계산·저장한다.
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
        .map(monitor_target)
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
/// 모니터 값은 이미 논리 좌표이다(오차 2 이내로 비교).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn match_monitor(bounds: (f64, f64, f64, f64), monitors: &[Target]) -> Option<usize> {
    const TOL: f64 = 2.0;
    monitors.iter().position(|m| {
        (m.x as f64 - bounds.0).abs() <= TOL
            && (m.y as f64 - bounds.1).abs() <= TOL
            && (m.w as f64 - bounds.2).abs() <= TOL
            && (m.h as f64 - bounds.3).abs() <= TOL
    })
}

/// 물리 영역(위치·크기·배율)을 논리 영역으로 바꾼다. 모니터마다 자기 배율을 쓴다.
pub fn logical_rect(pos: (i32, i32), size: (u32, u32), scale: f64) -> Target {
    let s = if scale > 0.0 { scale } else { 1.0 };
    Target {
        x: (pos.0 as f64 / s).round() as i32,
        y: (pos.1 as f64 / s).round() as i32,
        w: (size.0 as f64 / s).round() as i32,
        h: (size.1 as f64 / s).round() as i32,
        scale: s,
    }
}

pub fn monitor_target(m: &Monitor) -> Target {
    logical_rect(
        (m.position().x, m.position().y),
        (m.size().width, m.size().height),
        m.scale_factor(),
    )
}

/// 연결된 모든 모니터의 논리 영역.
pub fn all_targets(window: &WebviewWindow) -> Vec<Target> {
    window
        .available_monitors()
        .map(|v| v.iter().map(monitor_target).collect())
        .unwrap_or_default()
}

/// 물리 좌표를 논리 좌표로.
pub fn to_logical(p: (i32, i32), scale: f64) -> (i32, i32) {
    let s = if scale > 0.0 { scale } else { 1.0 };
    ((p.0 as f64 / s).round() as i32, (p.1 as f64 / s).round() as i32)
}

/// 창의 현재 위치(논리 좌표). 창의 현재 배율로 바꾼다.
pub fn window_logical_position(window: &WebviewWindow) -> Option<(i32, i32)> {
    let p = window.outer_position().ok()?;
    Some(to_logical((p.x, p.y), window.scale_factor().ok()?))
}

/// 창을 논리 좌표로 옮긴다. 창이 다른 배율 모니터에 있어 어긋나면(Windows) 한 번 더 설정한다.
pub fn set_logical(window: &WebviewWindow, x: i32, y: i32) {
    let _ = window.set_position(LogicalPosition::new(x as f64, y as f64));
    if let Some((cx, cy)) = window_logical_position(window) {
        if (cx - x).abs() > 1 || (cy - y).abs() > 1 {
            let _ = window.set_position(LogicalPosition::new(x as f64, y as f64));
        }
    }
}

/// 점이 대상 영역 안(오른쪽·아래 `margin` 안쪽까지)인가. 모두 논리 좌표.
pub fn contains(t: &Target, x: i32, y: i32, margin: i32) -> bool {
    x >= t.x && y >= t.y && x < t.x + t.w - margin && y < t.y + t.h - margin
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
        let monitors = [t(0, 0, 1920, 1080, 1.0), t(-1512, 0, 1512, 982, 2.0)];
        assert_eq!(match_monitor((-1512.0, 0.0, 1512.0, 982.0), &monitors), Some(1));
        assert_eq!(match_monitor((0.0, 0.0, 1920.0, 1080.0), &monitors), Some(0));
        assert_eq!(match_monitor((5000.0, 0.0, 1512.0, 982.0), &monitors), None);
    }

    #[test]
    fn mixed_scale_monitors_become_logical() {
        // A: 원점 (0,0) 1920x1080 배율 1. B: 물리 원점 (3840,0) 물리 3024x1964 배율 2.
        let a = logical_rect((0, 0), (1920, 1080), 1.0);
        let b = logical_rect((3840, 0), (3024, 1964), 2.0);
        assert_eq!((a.x, a.y, a.w, a.h), (0, 0, 1920, 1080));
        assert_eq!((b.x, b.y, b.w, b.h), (1920, 0, 1512, 982));
        assert_eq!(to_logical((6272, 1596), 2.0), (3136, 798));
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
}
