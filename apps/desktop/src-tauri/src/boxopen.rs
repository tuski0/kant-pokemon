//! 상자 열기. 남은 입력을 `input.sync` 액션으로, 이어서 `box.open` 액션으로 큐에 넣고 순서대로 처리한다.
//! 응답을 못 받으면 큐에 남은 같은 번호의 액션을 다시 보내므로 두 번 소모되지 않는다.

use std::sync::Arc;

use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::input::InputState;

/// 응답에서 보상 종류("creature" | "egg").
fn reward_kind(v: &Value) -> Option<&str> {
    let r = v.get("reward")?;
    let kind = r.get("kind")?.as_str()?;
    match kind {
        "creature" if r.get("creature").is_some() => Some("creature"),
        "egg" => Some("egg"),
        _ => None,
    }
}

#[tauri::command]
pub async fn open_box(app: AppHandle, input: tauri::State<'_, Arc<InputState>>) -> Result<Value, String> {
    do_open(app, input.inner()).await
}

/// 대표 옆 몬스터볼 클릭: 같은 흐름으로 열고, 성공하면 게임 창을 보이며 결과를 게임 창으로 보낸다.
#[tauri::command]
pub async fn open_box_from_pet(app: AppHandle, input: tauri::State<'_, Arc<InputState>>) -> Result<(), String> {
    let resp = do_open(app.clone(), input.inner()).await?;
    if let Some(reward) = resp.get("reward") {
        crate::mainwin::show(&app);
        let _ = app.emit_to("main", "box-opened", reward.clone());
    }
    Ok(())
}

async fn do_open(app: AppHandle, input: &Arc<InputState>) -> Result<Value, String> {
    let state = Arc::clone(input);
    let app2 = app.clone();
    // 남은 입력(input.sync) → box.open 을 액션 큐로 순서대로 처리한다. 재전송 안전은 큐의 seq 가 맡는다.
    let result = tauri::async_runtime::spawn_blocking(move || crate::input::open_box_blocking(&app2, &state))
        .await
        .map_err(|e| e.to_string())?;
    let snap = input.snapshot();
    crate::input::emit_count(&app, &snap);
    let resp = result?;
    if reward_kind(&resp).is_none() {
        return Err("network".into());
    }
    // 서버 잔액으로 맞춘다.
    if let Some(b) = resp.get("inputBalance").and_then(Value::as_u64) {
        let snap = input.set_server_balance(b);
        crate::input::emit_count(&app, &snap);
    }
    Ok(resp)
}

/// 친구 창의 몬스터볼 클릭: 그 친구의 상자를 대신 연다(입력 1,000회는 내 입력에서, 보상은 친구가 받는다).
/// 성공하면 서버 result(`ownerName`·`reward`·`inputBalance`)를 돌려준다. 실패는 서버 오류 코드 또는 "network" / "session_invalid".
#[tauri::command]
pub async fn open_box_for_pal(
    window: tauri::WebviewWindow,
    app: AppHandle,
    input: tauri::State<'_, Arc<InputState>>,
) -> Result<Value, String> {
    let target = crate::pals::pal_id_of_label(window.label()).ok_or_else(|| "invalid_target".to_string())?;
    let state = Arc::clone(input.inner());
    let app2 = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || crate::input::gift_box_blocking(&app2, &state, &target))
        .await
        .map_err(|e| e.to_string())?;
    let snap = input.snapshot();
    crate::input::emit_count(&app, &snap);
    let resp = result?;
    // 서버 잔액으로 화면의 입력 횟수를 맞춘다.
    if let Some(b) = resp.get("inputBalance").and_then(Value::as_u64) {
        let snap = input.set_server_balance(b);
        crate::input::emit_count(&app, &snap);
    }
    Ok(resp)
}

/// 알 부화(입력 2,000회). 프런트가 먼저 `sync_input_now` 로 남은 입력을 서버에 맞춘 뒤 부른다.
/// 같은 `request_id` 를 다시 보내면 서버가 처음 결과를 그대로 돌려주므로 두 번 차감되지 않는다.
#[tauri::command]
pub async fn hatch_egg(app: AppHandle, request_id: String) -> Result<Value, String> {
    if request_id.is_empty() || request_id.len() > 64 {
        return Err("invalid_request".into());
    }
    let resp = crate::creature::call(app.clone(), "POST", "/egg/hatch", Some(serde_json::json!({ "requestId": request_id }))).await?;
    // 서버 잔액으로 화면의 입력 횟수를 맞춘다.
    if let Some(b) = resp.get("inputBalance").and_then(Value::as_u64) {
        let input = app.state::<Arc<InputState>>();
        let snap = input.set_server_balance(b);
        crate::input::emit_count(&app, &snap);
    }
    Ok(resp)
}

#[tauri::command]
pub async fn get_inventory(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/inventory", None).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::{to_code, CallError};

    #[test]
    fn parse_reward() {
        let c = serde_json::json!({"reward":{"kind":"creature","creature":{"id":"c1"}},"inputBalance":5,"eggs":0});
        let e = serde_json::json!({"reward":{"kind":"egg"},"inputBalance":5,"eggs":1});
        assert_eq!(reward_kind(&c), Some("creature"));
        assert_eq!(reward_kind(&e), Some("egg"));
        assert_eq!(reward_kind(&serde_json::json!({"reward":{"kind":"creature"}})), None);
        assert_eq!(reward_kind(&serde_json::json!({})), None);
    }

    #[test]
    fn error_codes() {
        assert_eq!(to_code(CallError::Server(400, "not_enough_input".into())), "not_enough_input");
        assert_eq!(to_code(CallError::Server(409, "no_box".into())), "no_box");
    }
}
