//! 트레이·메뉴 막대: 게임 창 열기 / 게임 종료. 게임 창 닫기 요청은 종료 대신 `mainwin::close`(Mac 숨김, Windows 최소화).

use std::sync::OnceLock;

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, Wry, WindowEvent,
};

const MAIN: &str = "main";

/// "말풍선 1시간 끄기 / 말풍선 다시 켜기" 항목(상태가 바뀔 때 글자를 바꾼다).
static BUBBLE_MUTE_ITEM: OnceLock<MenuItem<Wry>> = OnceLock::new();

fn bubble_mute_text(muted: bool) -> &'static str {
    if muted { "말풍선 다시 켜기" } else { "말풍선 1시간 끄기" }
}

/// 말풍선 끄기 상태가 바뀌었을 때 메뉴 글자를 맞춘다(트레이가 아직 없으면 아무것도 안 한다).
pub fn set_bubble_mute_label(muted: bool) {
    if let Some(item) = BUBBLE_MUTE_ITEM.get() {
        let _ = item.set_text(bubble_mute_text(muted));
    }
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "게임 창 열기", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "게임 종료", true, None::<&str>)?;
    let mute = MenuItem::with_id(app, "bubble_mute", bubble_mute_text(crate::bubbles::is_muted()), true, None::<&str>)?;
    let _ = BUBBLE_MUTE_ITEM.set(mute.clone());
    let menu = Menu::with_items(app, &[&open, &mute, &PredefinedMenuItem::separator(app)?, &quit])?;

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("KANT")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => crate::mainwin::show(app),
            "bubble_mute" => {
                crate::bubbles::toggle_mute(app);
            }
            // 완전 종료: 대표 창·서버 연결·적립이 모두 끝난다.
            "quit" => app.exit(0),
            _ => {}
        });
    // 앱 기본 아이콘(icons/ 의 몬스터볼). 작업표시줄·Dock 과 같은 그림.
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;

    // 게임 창 닫기 요청(Alt+F4 등) = 종료가 아니라 닫기(Mac 숨김, Windows 최소화).
    if let Some(main) = app.get_webview_window(MAIN) {
        let window = main.clone();
        let app_for_focus = app.clone();
        main.on_window_event(move |event| {
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    api.prevent_close();
                    crate::mainwin::close(&window);
                }
                // 게임 창이 앞으로 오면 Dock 숫자를 숨기고(뒤로 가면 다시 보이고), 채팅 화면이 열려 있으면 서버 값으로 맞춘다.
                WindowEvent::Focused(f) => crate::notify::on_main_focus_changed(&app_for_focus, *f),
                _ => {}
            }
        });
    }
    Ok(())
}
