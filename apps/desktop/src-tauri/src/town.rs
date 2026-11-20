//! 마을 선택. 서버 호출·토큰은 Rust 에서만 다룬다.

use serde_json::Value;
use tauri::AppHandle;

#[tauri::command]
pub async fn get_towns(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/towns", None).await
}

#[tauri::command]
pub async fn set_town(app: AppHandle, generation: u64) -> Result<Value, String> {
    crate::creature::call(app, "PUT", "/town", Some(serde_json::json!({ "generation": generation }))).await
}

#[tauri::command]
pub async fn get_trainer(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/trainer", None).await
}

#[tauri::command]
pub async fn set_trainer(app: AppHandle, trainer: String) -> Result<Value, String> {
    crate::creature::call(app, "PUT", "/trainer", Some(serde_json::json!({ "trainer": trainer }))).await
}

#[tauri::command]
pub async fn get_trainer_name(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/trainer/name", None).await
}

#[tauri::command]
pub async fn set_trainer_name(app: AppHandle, name: String) -> Result<Value, String> {
    crate::creature::call(app, "PUT", "/trainer/name", Some(serde_json::json!({ "name": name }))).await
}
