//! 친구 대표 포켓몬 창: 투명·테두리 없음·항상 위·클릭 통과. 내 대표 창 왼쪽(같은 바닥선)에
//! 접속 중인 다른 플레이어의 대표 포켓몬과 닉네임을 한 줄로 보여 준다. 그림은 pals.html 이 그린다.

use tauri::{AppHandle, LogicalSize, Manager, WebviewUrl, WebviewWindowBuilder};

const LABEL: &str = "pals";
/// 창 크기(논리 픽셀): 포켓몬 칸 88px × 최대 7칸.
const WIDTH: f64 = 88.0 * 7.0;
const HEIGHT: f64 = 124.0;

/// 내 대표 창 왼쪽, 바닥을 맞춘 위치(논리 좌표).
fn anchor(pet_x: i32, pet_y: i32) -> (i32, i32) {
    (pet_x - WIDTH as i32, pet_y + crate::pet::SIZE as i32 - HEIGHT as i32)
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let window = WebviewWindowBuilder::new(app, LABEL, WebviewUrl::App("pals.html".into()))
        .title("친구 포켓몬")
        .inner_size(WIDTH, HEIGHT)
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
    // 클릭이 그대로 아래 창·바탕화면으로 통과한다(드래그·포커스 모두 가져가지 않는다).
    let _ = window.set_ignore_cursor_events(true);
    #[cfg(target_os = "macos")]
    crate::pet::macos_overlay(&window);
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        crate::win::make_no_activate(hwnd.0 as isize);
    }
    follow(app);
    Ok(())
}

/// 내 대표 창이 움직이면 같이 따라간다.
pub fn follow(app: &AppHandle) {
    let (Some(pet), Some(w)) = (app.get_webview_window("pet"), app.get_webview_window(LABEL)) else { return };
    if let Some((x, y)) = crate::display::window_logical_position(&pet) {
        let (ax, ay) = anchor(x, y);
        crate::display::set_logical(&w, ax, ay);
        let _ = w.set_size(LogicalSize::new(WIDTH, HEIGHT));
    }
}

/// 대표 창과 같이 보이거나 숨긴다(로그인 상태에 따라).
pub fn set_visible(app: &AppHandle, visible: bool) {
    let Some(w) = app.get_webview_window(LABEL) else { return };
    let shown = w.is_visible().unwrap_or(false);
    if visible && !shown {
        follow(app);
        let _ = w.show();
    } else if !visible && shown {
        let _ = w.hide();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn anchor_is_left_of_pet_and_bottom_aligned() {
        let (x, y) = anchor(1000, 700);
        assert_eq!(x, 1000 - WIDTH as i32);
        assert_eq!(y + HEIGHT as i32, 700 + crate::pet::SIZE as i32);
    }
}
