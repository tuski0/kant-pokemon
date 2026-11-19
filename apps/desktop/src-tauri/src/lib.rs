mod input;
mod pet;
mod tray;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![input::get_input_state])
        .setup(|app| {
            pet::create(app.handle())?;
            tray::create(app.handle())?;
            input::start(app.handle());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
