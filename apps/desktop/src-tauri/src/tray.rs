//! 트레이·메뉴 막대: 게임 창 열기 / 게임 종료. 게임 창 닫기 요청은 종료 대신 `mainwin::close`(Mac 숨김, Windows 최소화).

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, WindowEvent,
};

const MAIN: &str = "main";

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "게임 창 열기", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "게임 종료", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &PredefinedMenuItem::separator(app)?, &quit])?;

    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("KANT")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => crate::mainwin::show(app),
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
                // 채팅 화면이 열린 채 게임 창이 앞으로 오면 읽은 것으로 본다.
                WindowEvent::Focused(true) => crate::notify::on_main_focused(&app_for_focus),
                _ => {}
            }
        });
    }
    Ok(())
}
