//! 스타팅 선택과 대표 개체. 서버 호출·토큰은 Rust 에서만 다룬다(웹뷰는 IPC 만).
//!
//! 대표 개체의 종 번호를 들고 있다가 바뀌면 `representative-changed` 로 알린다.
//! 대표 캐릭터 창은 로그인되어 있고 대표 개체가 있을 때만 보인다.

use std::{sync::{Arc, Mutex}, thread, time::Duration};

use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::auth::{classify, current_session, session_invalid, to_code, CallError};
use crate::input::server_url;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
const RETRY_INTERVAL: Duration = Duration::from_secs(2);
const RETRY_MAX: u32 = 5;

#[derive(Default)]
pub struct Representative {
    species_id: Mutex<Option<u64>>,
    /// 대표 개체의 모양(안농 글자). 없으면 기본 모양.
    form: Mutex<Option<String>>,
    /// 대표 개체가 이로치인지(대표 창이 이로치 그림을 쓴다).
    shiny: Mutex<bool>,
}

/// 대표 창을 보일지: 로그인 상태이고 대표 개체가 있을 때만.
fn should_show_pet(logged_in: bool, species: Option<u64>) -> bool {
    logged_in && species.is_some()
}

/// `/creatures` 응답에서 대표 개체의 종 번호.
fn representative_species(v: &Value) -> Option<u64> {
    let rep = v.get("representativeId")?.as_str()?;
    v.get("creatures")?
        .as_array()?
        .iter()
        .find(|c| c.get("id").and_then(Value::as_str) == Some(rep))?
        .get("speciesId")?
        .as_u64()
}

/// `/creatures` 응답에서 대표 개체의 모양(안농 글자). 없으면 None.
fn representative_form(v: &Value) -> Option<String> {
    let rep = v.get("representativeId")?.as_str()?;
    v.get("creatures")?
        .as_array()?
        .iter()
        .find(|c| c.get("id").and_then(Value::as_str) == Some(rep))?
        .get("form")?
        .as_str()
        .map(str::to_string)
}

/// `/creatures` 응답에서 대표 개체가 이로치인지. 없으면 false.
fn representative_shiny(v: &Value) -> bool {
    let Some(rep) = v.get("representativeId").and_then(Value::as_str) else { return false };
    v.get("creatures")
        .and_then(Value::as_array)
        .and_then(|a| a.iter().find(|c| c.get("id").and_then(Value::as_str) == Some(rep)))
        .and_then(|c| c.get("shiny"))
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

fn set_representative(app: &AppHandle, species: Option<u64>, form: Option<String>, shiny: bool) {
    let Some(state) = app.try_state::<Arc<Representative>>() else { return };
    *state.species_id.lock().unwrap() = species;
    *state.form.lock().unwrap() = form.clone();
    *state.shiny.lock().unwrap() = shiny;
    let _ = app.emit("representative-changed", serde_json::json!({ "speciesId": species, "form": form, "shiny": shiny }));
    let logged_in = current_session(app).is_some();
    crate::pet::set_visible(app, should_show_pet(logged_in, species));
}

/// 로그인 상태가 바뀌었다(auth 가 호출). 로그아웃이면 대표 정보를 지우고 창을 숨긴다.
pub fn on_auth_changed(app: &AppHandle, logged_in: bool) {
    if !logged_in {
        set_representative(app, None, None, false);
        crate::pet::set_visible(app, false);
        return;
    }
    refresh_representative(app);
}

/// 서버의 파티 0번(대표)을 다시 읽어 대표 창·데리고 걷기를 갱신한다(실패 시 몇 번 재시도).
/// 전투 종료·회복 뒤처럼 체력이 바뀌어 보이는 대표(파티에서 체력이 남은 첫 포켓몬)가 바뀔 수 있을 때도 부른다.
pub fn refresh_representative(app: &AppHandle) {
    let Some((_, token)) = current_session(app) else { return };
    let app = app.clone();
    thread::spawn(move || {
        for _ in 0..RETRY_MAX {
            // 그 사이 로그아웃·교체되었으면 그만둔다.
            if current_session(&app).map(|s| s.1) != Some(token.clone()) {
                return;
            }
            match request(&app, "GET", "/creatures", None) {
                Ok(v) => {
                    set_representative(&app, representative_species(&v), representative_form(&v), representative_shiny(&v));
                    return;
                }
                Err(e) if e == "network" => thread::sleep(RETRY_INTERVAL),
                Err(_) => return,
            }
        }
    });
}

/// 인증이 필요한 서버 호출. 응답 JSON 을 그대로 돌려준다. 실패는 서버 오류 코드 또는 "network".
pub(crate) fn request(app: &AppHandle, method: &str, path: &str, body: Option<Value>) -> Result<Value, String> {
    let (_, token) = current_session(app).ok_or_else(|| "session_invalid".to_string())?;
    let agent = ureq::AgentBuilder::new().timeout(REQUEST_TIMEOUT).build();
    let req = agent
        .request(method, &format!("{}{}", server_url(), path))
        .set("Authorization", &format!("Bearer {token}"));
    let result = match body {
        Some(b) => req.send_json(b),
        None => req.call(),
    };
    match result {
        Ok(resp) => resp.into_json::<Value>().map_err(|_| "network".to_string()),
        Err(e) => {
            let err = classify(e);
            if matches!(err, CallError::Server(401, _)) {
                session_invalid(app, &token);
            }
            Err(to_code(err))
        }
    }
}

pub(crate) async fn call(app: AppHandle, method: &'static str, path: &'static str, body: Option<Value>) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || request(&app, method, path, body))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn get_server_url() -> String {
    server_url()
}

#[tauri::command]
pub fn get_representative(state: tauri::State<'_, Arc<Representative>>) -> Option<u64> {
    *state.species_id.lock().unwrap()
}

/// 대표 개체의 모양(안농 글자). 대표 창이 처음 뜰 때 그림 이름을 정하려고 쓴다.
#[tauri::command]
pub fn get_representative_form(state: tauri::State<'_, Arc<Representative>>) -> Option<String> {
    state.form.lock().unwrap().clone()
}

/// 대표 개체가 이로치인지. 대표 창이 처음 뜰 때 그림 경로를 정하려고 쓴다.
#[tauri::command]
pub fn get_representative_shiny(state: tauri::State<'_, Arc<Representative>>) -> bool {
    *state.shiny.lock().unwrap()
}

#[tauri::command]
pub async fn get_starter(app: AppHandle) -> Result<Value, String> {
    call(app, "GET", "/starter", None).await
}

#[tauri::command]
pub async fn reroll_starter(app: AppHandle) -> Result<Value, String> {
    call(app, "POST", "/starter/reroll", Some(serde_json::json!({}))).await
}

/// 2세대 열기 선물 상태(받을 선물이 있는지, 후보 3마리).
#[tauri::command]
pub async fn get_gift(app: AppHandle) -> Result<Value, String> {
    call(app, "GET", "/gift/starter", None).await
}

/// 선물로 2세대 스타팅 한 마리를 받는다(대표는 바꾸지 않는다).
#[tauri::command]
pub async fn choose_gift(app: AppHandle, species_id: u64) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || request(&app, "POST", "/gift/starter/choose", Some(serde_json::json!({ "speciesId": species_id }))))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn choose_starter(app: AppHandle, species_id: u64) -> Result<Value, String> {
    let resp = tauri::async_runtime::spawn_blocking({
        let app = app.clone();
        move || request(&app, "POST", "/starter/choose", Some(serde_json::json!({ "speciesId": species_id })))
    })
    .await
    .map_err(|e| e.to_string())??;
    // 첫 개체는 자동으로 대표가 된다.
    if let Some(s) = resp.get("creature").and_then(|c| c.get("speciesId")).and_then(Value::as_u64) {
        let form = resp.get("creature").and_then(|c| c.get("form")).and_then(Value::as_str).map(str::to_string);
        let shiny = resp.get("creature").and_then(|c| c.get("shiny")).and_then(Value::as_bool).unwrap_or(false);
        set_representative(&app, Some(s), form, shiny);
    }
    Ok(resp)
}

#[tauri::command]
pub async fn get_creatures(app: AppHandle) -> Result<Value, String> {
    let v = call(app.clone(), "GET", "/creatures", None).await?;
    set_representative(&app, representative_species(&v), representative_form(&v), representative_shiny(&v));
    Ok(v)
}

/// 파티·박스 사이 이동(빈칸이면 이동, 차 있으면 교환). 응답은 `/creatures` 와 같은 전체 상태.
#[tauri::command]
pub async fn move_creature(app: AppHandle, creature_id: String, to: Value) -> Result<Value, String> {
    let body = serde_json::json!({ "creatureId": creature_id, "to": to });
    let v = tauri::async_runtime::spawn_blocking({
        let app = app.clone();
        move || request(&app, "PUT", "/creatures/move", Some(body))
    })
    .await
    .map_err(|e| e.to_string())??;
    // 1번 자리가 바뀌면 대표도 바뀐다.
    set_representative(&app, representative_species(&v), representative_form(&v), representative_shiny(&v));
    Ok(v)
}

/// 대표 지정(파티 1번으로 올린다). 대표 창이 새 그림으로 바뀐다.
#[tauri::command]
pub async fn set_representative_creature(app: AppHandle, creature_id: String) -> Result<Value, String> {
    let body = serde_json::json!({ "creatureId": creature_id });
    let v = tauri::async_runtime::spawn_blocking({
        let app = app.clone();
        move || request(&app, "PUT", "/creatures/representative", Some(body))
    })
    .await
    .map_err(|e| e.to_string())??;
    set_representative(&app, representative_species(&v), representative_form(&v), representative_shiny(&v));
    Ok(v)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pet_visibility() {
        assert!(should_show_pet(true, Some(3)));
        assert!(!should_show_pet(true, None));
        assert!(!should_show_pet(false, Some(3)));
    }

    #[test]
    fn representative_lookup() {
        let v = serde_json::json!({"representativeId":"c2","creatures":[{"id":"c1","speciesId":1},{"id":"c2","speciesId":7}]});
        assert_eq!(representative_species(&v), Some(7));
        assert_eq!(representative_form(&v), None);
        let u = serde_json::json!({"representativeId":"c1","creatures":[{"id":"c1","speciesId":201,"form":"k"}]});
        assert_eq!(representative_form(&u), Some("k".to_string()));
        assert!(!representative_shiny(&v));
        let sh = serde_json::json!({"representativeId":"c2","creatures":[{"id":"c1","speciesId":1,"shiny":false},{"id":"c2","speciesId":7,"shiny":true}]});
        assert!(representative_shiny(&sh));
        assert!(!representative_shiny(&serde_json::json!({"representativeId":null,"creatures":[]})));
        assert_eq!(representative_species(&serde_json::json!({"representativeId":null,"creatures":[]})), None);
        assert_eq!(representative_species(&serde_json::json!({"representativeId":"zz","creatures":[{"id":"c1","speciesId":1}]})), None);
    }

    #[test]
    fn error_code_reuse() {
        assert_eq!(to_code(CallError::Server(400, "no_rerolls_left".into())), "no_rerolls_left");
        assert_eq!(to_code(CallError::Network), "network");
    }
}
