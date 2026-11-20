//! 플레이어 교환용 서버 호출. 토큰은 Rust 에서만 붙인다.
//! 상대 이름·포켓몬 정보는 로그에 남기지 않는다(이 파일은 아무것도 출력하지 않는다).

use serde_json::{json, Value};
use tauri::AppHandle;

#[tauri::command]
pub async fn trade_get(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/trade", None).await
}

#[tauri::command]
pub async fn trade_invite(app: AppHandle, target_id: String) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/trade/invite", Some(json!({ "targetId": target_id }))).await
}

#[tauri::command]
pub async fn trade_accept(app: AppHandle, invite_id: String) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/trade/accept", Some(json!({ "inviteId": invite_id }))).await
}

#[tauri::command]
pub async fn trade_decline(app: AppHandle, invite_id: String) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/trade/decline", Some(json!({ "inviteId": invite_id }))).await
}

/// 취소. 수락 전 신청이면 `invite_id`, 진행 중인 교환이면 `trade_id`(둘 중 하나).
#[tauri::command]
pub async fn trade_cancel(app: AppHandle, invite_id: Option<String>, trade_id: Option<String>) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/trade/cancel", Some(cancel_body(invite_id, trade_id))).await
}

/// 내놓을 파티 포켓몬 고르기.
#[tauri::command]
pub async fn trade_offer(app: AppHandle, trade_id: String, creature_id: String) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/trade/offer", Some(json!({ "tradeId": trade_id, "creatureId": creature_id }))).await
}

/// "예". 재전송해도 서버가 두 번 처리하지 않는다.
#[tauri::command]
pub async fn trade_confirm(app: AppHandle, trade_id: String) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/trade/confirm", Some(json!({ "tradeId": trade_id }))).await
}

fn cancel_body(invite_id: Option<String>, trade_id: Option<String>) -> Value {
    match (invite_id, trade_id) {
        (Some(i), _) => json!({ "inviteId": i }),
        (None, Some(t)) => json!({ "tradeId": t }),
        (None, None) => json!({}),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cancel_body_prefers_invite_then_trade() {
        assert_eq!(cancel_body(Some("i".into()), Some("t".into())), json!({ "inviteId": "i" }));
        assert_eq!(cancel_body(None, Some("t".into())), json!({ "tradeId": "t" }));
        assert_eq!(cancel_body(None, None), json!({}));
    }
}
