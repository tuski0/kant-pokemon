mod active_time;
mod auth;
mod connection;
mod display;
mod input;
mod pet;
mod tray;
mod ws;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            input::get_input_state,
            input::sync_input_now,
            connection::get_connection_state,
            active_time::get_active_time,
            auth::get_auth_state,
            auth::login,
            auth::signup,
            auth::reset_password,
            auth::logout
        ])
        .setup(|app| {
            display::init(app.handle());
            pet::create(app.handle())?;
            tray::create(app.handle())?;
            display::show_main_at_start(app.handle());
            input::start(app.handle());
            connection::start(app.handle());
            auth::start(app.handle());
            active_time::start(app.handle());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app, event| {
            // 어떤 경로로 종료하든(게임 종료 메뉴, Cmd+Q) 남은 입력을 서버로 보낸다.
            if let tauri::RunEvent::Exit = event {
                input::flush_on_exit(app);
            }
        });
}
