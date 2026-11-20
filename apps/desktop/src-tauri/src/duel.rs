//! 플레이어 수동 대전용 서버 호출. 토큰은 Rust 에서만 붙인다.
//! 상대 이름·행동 내용은 로그에 남기지 않는다(이 파일은 아무것도 출력하지 않는다).

use serde_json::{json, Value};
use tauri::AppHandle;

#[tauri::command]
pub async fn duel_get(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/duel", None).await
}

#[tauri::command]
pub async fn duel_invite(app: AppHandle, target_id: String) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/duel/invite", Some(json!({ "targetId": target_id }))).await
}

#[tauri::command]
pub async fn duel_accept(app: AppHandle, invite_id: String) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/duel/accept", Some(json!({ "inviteId": invite_id }))).await
}

#[tauri::command]
pub async fn duel_decline(app: AppHandle, invite_id: String) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/duel/decline", Some(json!({ "inviteId": invite_id }))).await
}

#[tauri::command]
pub async fn duel_cancel(app: AppHandle, invite_id: String) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/duel/cancel", Some(json!({ "inviteId": invite_id }))).await
}

/// 턴 연출을 끝냈다는 신호(`turn` = DuelView.turn).
#[tauri::command]
pub async fn duel_ready(app: AppHandle, turn: u64) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/duel/ready", Some(json!({ "turn": turn }))).await
}

/// 기술·교체 선택. `action` = `{ kind, slot | to, turn }`.
#[tauri::command]
pub async fn duel_action(app: AppHandle, action: Value) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/duel/action", Some(action)).await
}

#[tauri::command]
pub async fn duel_forfeit(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/duel/forfeit", Some(json!({}))).await
}
