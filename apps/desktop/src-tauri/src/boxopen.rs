//! 상자 열기. 입력을 먼저 서버에 동기화한 뒤 `POST /box/open` 을 호출한다.
//!
//! 응답을 못 받은 경우(네트워크 오류)에는 같은 requestId 로 다시 요청해야 두 번 소모되지 않는다.
//! 그래서 성공하거나 명확한 실패를 받을 때까지 requestId 를 메모리에 보관한다(계정별).

use std::sync::{Arc, Mutex};

use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::input::{new_batch_id, InputState};

#[derive(Default)]
pub struct BoxOpenState {
    /// (계정 id, requestId)
    pending: Mutex<Option<(String, String)>>,
}

/// 같은 계정의 보관된 requestId 가 있으면 재사용하고, 없으면 새로 만들어 보관한다.
fn take_or_create(slot: &mut Option<(String, String)>, account: &str, make: impl FnOnce() -> String) -> String {
    if let Some((acc, id)) = slot.as_ref() {
        if acc == account {
            return id.clone();
        }
    }
    let id = make();
    *slot = Some((account.to_string(), id.clone()));
    id
}

/// 요청 결과에 따라 보관한 requestId 를 비울지: 네트워크 오류만 유지(같은 id 로 재시도).
fn should_clear(result: &Result<Value, String>) -> bool {
    !matches!(result, Err(e) if e == "network")
}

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
pub async fn open_box(
    app: AppHandle,
    input: tauri::State<'_, Arc<InputState>>,
    state: tauri::State<'_, Arc<BoxOpenState>>,
) -> Result<Value, String> {
    do_open(app, input.inner(), state.inner()).await
}

/// 대표 옆 몬스터볼 클릭: 같은 흐름으로 열고, 성공하면 게임 창을 보이며 결과를 게임 창으로 보낸다.
#[tauri::command]
pub async fn open_box_from_pet(
    app: AppHandle,
    input: tauri::State<'_, Arc<InputState>>,
    state: tauri::State<'_, Arc<BoxOpenState>>,
) -> Result<(), String> {
    let resp = do_open(app.clone(), input.inner(), state.inner()).await?;
    if let Some(reward) = resp.get("reward") {
        crate::mainwin::show(&app);
        let _ = app.emit_to("main", "box-opened", reward.clone());
    }
    Ok(())
}

async fn do_open(
    app: AppHandle,
    input: &Arc<InputState>,
    state: &Arc<BoxOpenState>,
) -> Result<Value, String> {
    // 1) 남은 입력을 서버에 보낸다. 실패하면 개봉하지 않는다.
    crate::input::sync_input_now_inner(app.clone(), Arc::clone(input))
        .await
        .map_err(|_| "network".to_string())?;

    // 2) requestId 결정(응답을 못 받았던 이전 요청이 있으면 그대로).
    let account = crate::auth::current_session(&app).map(|s| s.0).ok_or_else(|| "session_invalid".to_string())?;
    let request_id = take_or_create(&mut state.pending.lock().unwrap(), &account, new_batch_id);

    let result = crate::creature::call(
        app.clone(),
        "POST",
        "/box/open",
        Some(serde_json::json!({ "requestId": request_id })),
    )
    .await;

    if should_clear(&result) {
        *state.pending.lock().unwrap() = None;
    }
    let resp = result?;
    if reward_kind(&resp).is_none() {
        return Err("network".into());
    }
    // 3) 서버 잔액으로 맞춘다.
    if let Some(b) = resp.get("inputBalance").and_then(Value::as_u64) {
        let snap = input.set_server_balance(b);
        crate::input::emit_count(&app, &snap);
    }
    Ok(resp)
}

#[tauri::command]
pub async fn get_inventory(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/inventory", None).await
}

pub fn manage(app: &AppHandle) {
    app.manage(Arc::new(BoxOpenState::default()));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::auth::{to_code, CallError};

    #[test]
    fn request_id_reused_until_cleared() {
        let mut slot = None;
        let a = take_or_create(&mut slot, "u1", || "r1".into());
        let b = take_or_create(&mut slot, "u1", || "r2".into());
        assert_eq!(a, "r1");
        assert_eq!(b, "r1");
        // 다른 계정이면 새로 만든다.
        assert_eq!(take_or_create(&mut slot, "u2", || "r3".into()), "r3");
        slot = None;
        assert_eq!(take_or_create(&mut slot, "u1", || "r4".into()), "r4");
    }

    #[test]
    fn clear_policy() {
        assert!(should_clear(&Ok(serde_json::json!({}))));
        assert!(should_clear(&Err("no_box".into())));
        assert!(should_clear(&Err("not_enough_input".into())));
        assert!(should_clear(&Err("invalid_request".into())));
        assert!(!should_clear(&Err("network".into())));
    }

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
