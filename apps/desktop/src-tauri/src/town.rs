//! 마을 선택. 서버 호출·토큰은 Rust 에서만 다룬다.

use serde_json::Value;
use tauri::{AppHandle, Manager};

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

#[tauri::command]
pub async fn get_shop(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/shop", None).await
}

#[tauri::command]
pub async fn buy_item(app: AppHandle, item: String, qty: Option<u32>, request_id: Option<String>) -> Result<Value, String> {
    let body = serde_json::json!({ "item": item, "qty": qty, "requestId": request_id });
    let resp = crate::creature::call(app.clone(), "POST", "/shop/buy", Some(body)).await?;
    // 서버가 알려 준 잔액으로 화면의 입력 횟수를 맞춘다(상자 개봉과 같은 방식).
    if let Some(b) = resp.get("balance").and_then(Value::as_u64) {
        let input = app.state::<std::sync::Arc<crate::input::InputState>>();
        let snap = input.set_server_balance(b);
        crate::input::emit_count(&app, &snap);
    }
    Ok(resp)
}

#[tauri::command]
pub async fn wild_get(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/wild", None).await
}

#[tauri::command]
pub async fn wild_start(app: AppHandle, section: u64) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/wild/start", Some(serde_json::json!({ "section": section }))).await
}

#[tauri::command]
pub async fn wild_action(app: AppHandle, action: Value) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/wild/action", Some(action)).await
}

#[tauri::command]
pub async fn center_heal(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/center/heal", Some(serde_json::json!({}))).await
}

#[tauri::command]
pub async fn use_bag_item(app: AppHandle, item: String, creature_id: String) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/bag/use", Some(serde_json::json!({ "item": item, "creatureId": creature_id }))).await
}
