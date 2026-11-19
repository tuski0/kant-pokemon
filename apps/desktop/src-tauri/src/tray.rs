//! 트레이·메뉴 막대: 관리 창 열기 / 게임 종료. 관리 창 닫기 버튼은 숨김으로 처리한다.

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, WindowEvent,
};

const MAIN: &str = "main";

pub(crate) fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.unminimize();
        crate::display::place_main(&w, true);
        let _ = w.show();
        let _ = w.set_focus();
    }
}

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "관리 창 열기", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "게임 종료", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &PredefinedMenuItem::separator(app)?, &quit])?;

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("KANT")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            // 완전 종료: 대표 창·서버 연결·적립이 모두 끝난다.
            "quit" => app.exit(0),
            _ => {}
        });
    // 임시 아이콘(앱 기본 아이콘). 실제 아이콘은 나중에 교체한다.
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;

    // 관리 창 닫기 버튼 = 종료가 아니라 숨김.
    if let Some(main) = app.get_webview_window(MAIN) {
        let window = main.clone();
        main.on_window_event(move |event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        });
    }
    Ok(())
}
