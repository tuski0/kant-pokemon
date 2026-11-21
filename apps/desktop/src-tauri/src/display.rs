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

/// 화면 맞춤에 쓰는 모니터 목록: 개발용 지정 모니터가 있으면 그것만, 아니면 연결된 모든 모니터.
pub fn screens(window: &WebviewWindow) -> Vec<Target> {
    match target() {
        Some(t) => vec![t],
        None => all_targets(window),
    }
}

/// 창의 현재 크기(논리 좌표). 창의 현재 배율로 바꾼다.
pub fn window_logical_size(window: &WebviewWindow) -> Option<(i32, i32)> {
    let s = window.outer_size().ok()?;
    let scale = window.scale_factor().ok()?;
    let sc = if scale > 0.0 { scale } else { 1.0 };
    Some(((s.width as f64 / sc).round() as i32, (s.height as f64 / sc).round() as i32))
}

/// 사각형과 모니터가 겹치는 면적.
fn overlap_area(t: &Target, x: i32, y: i32, w: i32, h: i32) -> i64 {
    let ox = (x + w).min(t.x + t.w) - x.max(t.x);
    let oy = (y + h).min(t.y + t.h) - y.max(t.y);
    if ox <= 0 || oy <= 0 {
        0
    } else {
        ox as i64 * oy as i64
    }
}

/// 사각형이 속한 모니터: 가장 많이 걸친 모니터, 어디에도 안 걸치면 중심이 가장 가까운 모니터.
pub fn pick_monitor(x: i32, y: i32, w: i32, h: i32, ts: &[Target]) -> Option<Target> {
    let best = ts
        .iter()
        .map(|t| (overlap_area(t, x, y, w, h), *t))
        .filter(|(a, _)| *a > 0)
        .max_by_key(|(a, _)| *a);
    if let Some((_, t)) = best {
        return Some(t);
    }
    let (cx, cy) = (x as i64 + w as i64 / 2, y as i64 + h as i64 / 2);
    ts.iter()
        .min_by_key(|t| {
            let dx = cx - (t.x as i64 + t.w as i64 / 2);
            let dy = cy - (t.y as i64 + t.h as i64 / 2);
            dx * dx + dy * dy
        })
        .copied()
}

/// 사각형 전체가 모니터 안에 들어오도록 왼쪽 위 좌표를 맞춘다. 창이 모니터보다 크면 왼쪽 위를 맞춘다.
pub fn clamp_into(t: &Target, x: i32, y: i32, w: i32, h: i32) -> (i32, i32) {
    let max_x = (t.x + t.w - w).max(t.x);
    let max_y = (t.y + t.h - h).max(t.y);
    (x.clamp(t.x, max_x), y.clamp(t.y, max_y))
}

/// 사각형이 속한 모니터 안으로 맞춘 왼쪽 위 좌표. 모니터가 없으면 그대로.
pub fn fit_rect(x: i32, y: i32, w: i32, h: i32, ts: &[Target]) -> (i32, i32) {
    match pick_monitor(x, y, w, h, ts) {
        Some(t) => clamp_into(&t, x, y, w, h),
        None => (x, y),
    }
}

/// 모니터 안의 무작위 위치(창 전체가 모니터 안). `r1`, `r2` 는 무작위 수.
pub fn random_in(t: &Target, w: i32, h: i32, r1: u32, r2: u32) -> (i32, i32) {
    let span_x = (t.w - w).max(0) as u64;
    let span_y = (t.h - h).max(0) as u64;
    (
        t.x + (r1 as u64 % (span_x + 1)) as i32,
        t.y + (r2 as u64 % (span_y + 1)) as i32,
    )
}

/// 창을 모니터 안으로 맞춘다. 움직였으면 true.
pub fn fit_window(window: &WebviewWindow) -> bool {
    let (Some((x, y)), Some((w, h))) = (window_logical_position(window), window_logical_size(window)) else {
        return false;
    };
    let ts = screens(window);
    if ts.is_empty() {
        return false;
    }
    let (nx, ny) = fit_rect(x, y, w, h, &ts);
    if nx == x && ny == y {
        return false;
    }
    set_logical(window, nx, ny);
    true
}

/// 크기를 바꿀 때 왼쪽 끝과 바닥선을 유지하는 새 왼쪽 위 좌표.
pub fn keep_bottom(pos: (i32, i32), old_h: i32, new_h: i32) -> (i32, i32) {
    (pos.0, pos.1 + old_h - new_h)
}

/// 창 크기를 바꾼다. 왼쪽 끝과 바닥선을 유지한 뒤 화면 안으로 맞춘다.
pub fn resize_keep_bottom(window: &WebviewWindow, w: f64, h: f64) {
    let pos = window_logical_position(window);
    let old = window_logical_size(window);
    let _ = window.set_size(tauri::LogicalSize::new(w, h));
    if let (Some(p), Some((_, oh))) = (pos, old) {
        let (x, y) = keep_bottom(p, oh, h as i32);
        set_logical(window, x, y);
    }
    fit_window(window);
}

/// 가벼운 무작위 수(위치 배치용): 시각과 호출 횟수를 섞은 xorshift.
pub fn rand_u32() -> u32 {
    use std::sync::atomic::{AtomicU64, Ordering};
    static N: AtomicU64 = AtomicU64::new(0);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(1);
    let mut x = nanos ^ N.fetch_add(0x9E37_79B9_7F4A_7C15, Ordering::Relaxed) ^ 0xD1B5_4A32_D192_ED03;
    x ^= x << 13;
    x ^= x >> 7;
    x ^= x << 17;
    (x >> 16) as u32
}

#[cfg(test)]
mod tests {
    use super::*;

    fn t(x: i32, y: i32, w: i32, h: i32, scale: f64) -> Target {
        Target { x, y, w, h, scale }
    }

    #[test]
    fn fit_pulls_window_back_from_each_edge() {
        let m = [t(0, 0, 1920, 1080, 1.0)];
        assert_eq!(fit_rect(1800, 500, 192, 192, &m), (1728, 500)); // 오른쪽
        assert_eq!(fit_rect(500, 1000, 192, 192, &m), (500, 888)); // 아래(작업 표시줄 위도 허용)
        assert_eq!(fit_rect(-50, -30, 192, 192, &m), (0, 0)); // 왼쪽 위
        assert_eq!(fit_rect(500, 400, 192, 192, &m), (500, 400)); // 이미 안
    }

    #[test]
    fn fit_uses_scaled_and_widened_size() {
        let m = [t(0, 0, 1000, 800, 1.0)];
        // 배율 150% + 상자 칸: (192+64)*1.5=384 폭, 288 높이
        assert_eq!(fit_rect(900, 700, 384, 288, &m), (616, 512));
        // 50%: 96x96
        assert_eq!(fit_rect(950, 780, 96, 96, &m), (904, 704));
    }

    #[test]
    fn fit_picks_monitor_by_overlap_and_allows_other_monitor() {
        let m = [t(0, 0, 1920, 1080, 1.0), t(1920, 0, 1512, 982, 2.0)];
        // 두 모니터에 걸침: 오른쪽 모니터에 더 많이 걸침 -> 오른쪽 모니터 안으로
        assert_eq!(fit_rect(1900, 100, 192, 192, &m), (1920, 100));
        // 왼쪽에 더 많이 걸침 -> 왼쪽 모니터 안으로
        assert_eq!(fit_rect(1800, 100, 192, 192, &m), (1728, 100));
        // 다른 모니터 안쪽은 그대로
        assert_eq!(fit_rect(2500, 300, 192, 192, &m), (2500, 300));
        // 아래 모니터는 더 짧다
        assert_eq!(fit_rect(2500, 900, 192, 192, &m), (2500, 790));
    }

    #[test]
    fn fit_when_off_all_monitors_uses_nearest() {
        let m = [t(0, 0, 1000, 800, 1.0)];
        assert_eq!(fit_rect(5000, 5000, 100, 100, &m), (900, 700));
        assert_eq!(fit_rect(5, 5, 100, 100, &[]), (5, 5));
    }

    #[test]
    fn resize_keeps_left_and_bottom_line() {
        // 높이 192 -> 84: 위쪽이 그만큼 내려오고 왼쪽은 그대로
        assert_eq!(keep_bottom((100, 300), 192, 84), (100, 408));
        // 커질 때는 위로 올라간다
        assert_eq!(keep_bottom((100, 408), 84, 192), (100, 300));
        // 줄어든 창은 화면 끝까지 붙을 수 있다(오른쪽 아래 모서리)
        let m = [t(0, 0, 1920, 1080, 1.0)];
        assert_eq!(fit_rect(1900, 1000, 76, 84, &m), (1844, 996));
        assert_eq!(fit_rect(1900, 1090, 76, 84, &m), (1844, 996));
    }

    #[test]
    fn clamp_larger_than_monitor_pins_top_left() {
        assert_eq!(clamp_into(&t(10, 20, 100, 100, 1.0), 50, 50, 300, 300), (10, 20));
    }

    #[test]
    fn random_position_is_always_inside_monitor() {
        let m = t(-1512, 40, 1512, 982, 2.0);
        for (w, h) in [(96, 107), (192, 214), (288, 321)] {
            for i in 0..2000u32 {
                let (x, y) = random_in(&m, w, h, i.wrapping_mul(2654435761), i.wrapping_mul(40503).wrapping_add(7));
                assert!(x >= m.x && x + w <= m.x + m.w, "x {x}");
                assert!(y >= m.y && y + h <= m.y + m.h, "y {y}");
            }
        }
        let (x, y) = random_in(&m, 5000, 5000, 9, 9);
        assert_eq!((x, y), (m.x, m.y));
        let r = rand_u32();
        let _ = r;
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
