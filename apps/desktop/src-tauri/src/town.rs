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
pub async fn wild_start(app: AppHandle, section: u64, sea: Option<bool>, rock: Option<bool>, alph: Option<bool>) -> Result<Value, String> {
    // sea: 파도타기 중 바다에서 만나는 야생(서버가 파도타기 상태와 물 칸 위치를 확인한다).
    // rock: 바위깨기로 튀어나온 꼬마돌(서버가 방금 부술 때 굴려 준 표를 확인한다).
    // alph: 알프의 유적 지하 홀의 안농(서버가 푼 퍼즐을 확인하고 글자를 고른다).
    let body = if alph == Some(true) {
        serde_json::json!({ "section": section, "alph": true })
    } else if rock == Some(true) {
        serde_json::json!({ "section": section, "rock": true })
    } else if sea == Some(true) {
        serde_json::json!({ "section": section, "sea": true })
    } else {
        serde_json::json!({ "section": section })
    };
    crate::creature::call(app, "POST", "/wild/start", Some(body)).await
}

/// 낚시(낚싯대 필요). `section` 은 지도 구간 이름("none"·"town"·"3"~"6"), `x`·`y` 는 바라보는 물 칸. 서버가 낚싯대·물 칸·위치를 확인한다.
#[tauri::command]
pub async fn wild_fish(app: AppHandle, section: String, x: i64, y: i64) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/wild/fish", Some(serde_json::json!({ "section": section, "x": x, "y": y }))).await
}

/// 이 계정이 잡은 전설 포켓몬 목록(잡은 전설은 필드에 다시 나타나지 않는다).
#[tauri::command]
pub async fn legendaries_get(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/legendaries", None).await
}

/// 전설 포켓몬 전투를 건다(`id` 예: articuno). 위치·이미 잡았는지는 서버가 확인하고 오류 코드를 그대로 전달한다.
#[tauri::command]
pub async fn legendary_start(app: AppHandle, id: String) -> Result<Value, String> {
    if id.is_empty() || id.len() > 32 || !id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') {
        return Err("not_found".to_string());
    }
    crate::creature::call(app, "POST", "/legendary/start", Some(serde_json::json!({ "id": id }))).await
}

/// 이 계정이 이미 주운 줍기 아이템 id 목록(알프의 유적 등, 계정당 한 번).
#[tauri::command]
pub async fn pickups_get(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/pickups", None).await
}

/// 고정 위치 줍기 아이템을 줍는다(`id` 예: alph-potion). 위치·이미 주웠는지는 서버가 확인하고 오류 코드를 그대로 전달한다.
#[tauri::command]
pub async fn pickup_take(app: AppHandle, id: String) -> Result<Value, String> {
    if !valid_pickup_id(&id) {
        return Err("not_found".to_string());
    }
    crate::creature::call(app, "POST", "/pickup/take", Some(serde_json::json!({ "id": id }))).await
}

/// 오늘(한국 시간) 이미 딴 열매나무 id 목록.
#[tauri::command]
pub async fn berries_get(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/berries", None).await
}

/// 열매나무에서 열매를 딴다(`id` 예: b-jh-4-41-18). 위치·오늘 이미 땄는지는 서버가 확인하고 오류 코드를 그대로 전달한다.
#[tauri::command]
pub async fn berry_pick(app: AppHandle, id: String) -> Result<Value, String> {
    if !valid_pickup_id(&id) {
        return Err("not_found".to_string());
    }
    crate::creature::call(app, "POST", "/berry/pick", Some(serde_json::json!({ "id": id }))).await
}

/// 이스터에그 ⑤ 희귀 아이템볼: 바깥·동굴 구간에 들어설 때 서버에 굴려 달라고 한다(3%·칸·내용은 서버가 판정, 지금 볼이 있으면 그대로 돌려준다).
#[tauri::command]
pub async fn rareball_roll(app: AppHandle, map_id: String) -> Result<Value, String> {
    if !valid_pickup_id(&map_id) {
        return Err("not_found".to_string());
    }
    crate::creature::call(app, "POST", "/rareball/roll", Some(serde_json::json!({ "mapId": map_id }))).await
}

/// 희귀 아이템볼을 줍는다(`id` 는 서버가 발급한 값). 위치·사라졌는지·이미 주웠는지는 서버가 확인하고 오류 코드를 그대로 전달한다.
#[tauri::command]
pub async fn rareball_pick(app: AppHandle, id: String) -> Result<Value, String> {
    if !valid_pickup_id(&id) {
        return Err("not_found".to_string());
    }
    crate::creature::call(app, "POST", "/rareball/pick", Some(serde_json::json!({ "id": id }))).await
}

/// 광장 이벤트 NPC(크리스마스·새해)에게 선물을 받는다. 기간·위치·올해 이미 받았는지는 서버가 확인하고(이미 받았으면 `already: true`) 오류 코드를 그대로 전달한다.
#[tauri::command]
pub async fn event_gift(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/event/gift", Some(serde_json::json!({}))).await
}

/// 개발자 방 '만든 사람'에게 도감 완성 증서를 받는다. 도감 완성 여부·이미 받았는지는 서버가 확인하고(이미 받았으면 `already: true`) 오류 코드(`not_complete` 등)를 그대로 전달한다.
#[tauri::command]
pub async fn devroom_certificate(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/devroom/certificate", Some(serde_json::json!({}))).await
}

/// 이스터에그 ④ 보물찾기: 진행(찾은 칸 수).
#[tauri::command]
pub async fn treasure_get(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/treasure", None).await
}

/// 보물찾기 칸 조사(`spot` 0~6). 차례·위치·보상은 서버가 판정하고 오류 코드를 그대로 전달한다.
#[tauri::command]
pub async fn treasure_search(app: AppHandle, spot: u32) -> Result<Value, String> {
    if spot > 6 {
        return Err("invalid_spot".to_string());
    }
    crate::creature::call(app, "POST", "/treasure/search", Some(serde_json::json!({ "spot": spot }))).await
}

/// 알프의 유적 퍼즐: 푼 목록.
#[tauri::command]
pub async fn alph_puzzles_get(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/alph/puzzles", None).await
}

/// 알프의 유적 퍼즐을 풀었다고 서버에 기록한다(`puzzle` 예: kabuto). 다시 보내도 한 번만 기록된다.
#[tauri::command]
pub async fn alph_puzzle_solve(app: AppHandle, puzzle: String) -> Result<Value, String> {
    if !valid_pickup_id(&puzzle) {
        return Err("invalid_puzzle".to_string());
    }
    crate::creature::call(app, "POST", "/alph/puzzle/solve", Some(serde_json::json!({ "puzzle": puzzle }))).await
}

/// 알프의 유적 숨은 아이템 방을 연다(`puzzle` 예: kabuto). 투구는 동굴탈출로프 1개 소모, 프테라는 파티 포켓몬의 플래시. 서버가 조건을 확인하고 다시 보내도 한 번만 처리한다.
#[tauri::command]
pub async fn alph_hidden_open(app: AppHandle, puzzle: String) -> Result<Value, String> {
    if !valid_pickup_id(&puzzle) {
        return Err("invalid_puzzle".to_string());
    }
    crate::creature::call(app, "POST", "/alph/hidden/open", Some(serde_json::json!({ "puzzle": puzzle }))).await
}

fn valid_pickup_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 48 && id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

#[cfg(test)]
mod pickup_tests {
    use super::valid_pickup_id;

    #[test]
    fn pickup_ids() {
        assert!(valid_pickup_id("alph-potion"));
        assert!(!valid_pickup_id(""));
        assert!(!valid_pickup_id("../x"));
        assert!(!valid_pickup_id("Alph"));
        assert!(!valid_pickup_id(&"a".repeat(49)));
    }
}

#[tauri::command]
pub async fn wild_action(app: AppHandle, action: Value) -> Result<Value, String> {
    let resp = crate::creature::call(app.clone(), "POST", "/wild/action", Some(action)).await?;
    // 관장 승리 보상(입력 횟수)이 있으면 서버 잔액으로 화면의 입력 횟수를 맞춘다.
    sync_balance(&app, &resp);
    // 전투가 끝났으면(battle 이 null 이거나 result 가 있음) 1번이 기절해 보이는 대표(파티에서 체력이 남은 첫 포켓몬)가 바뀌었을 수 있다.
    let battle = resp.get("battle");
    if battle.is_none_or(Value::is_null) || battle.and_then(|b| b.get("result")).is_some_and(|r| !r.is_null()) {
        crate::creature::refresh_representative(&app);
    }
    Ok(resp)
}

#[tauri::command]
pub async fn trainers_get(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/trainers", None).await
}

#[tauri::command]
pub async fn trainer_start(app: AppHandle, trainer_id: String) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/trainer/start", Some(serde_json::json!({ "trainerId": trainer_id }))).await
}

fn sync_balance(app: &AppHandle, resp: &Value) {
    if let Some(b) = resp.get("balance").and_then(Value::as_u64) {
        let input = app.state::<std::sync::Arc<crate::input::InputState>>();
        let snap = input.set_server_balance(b);
        crate::input::emit_count(app, &snap);
    }
}

#[tauri::command]
pub async fn center_heal(app: AppHandle) -> Result<Value, String> {
    let resp = crate::creature::call(app.clone(), "POST", "/center/heal", Some(serde_json::json!({}))).await?;
    // 회복하면 1번이 다시 살아나 보이는 대표가 바뀔 수 있다.
    crate::creature::refresh_representative(&app);
    Ok(resp)
}

#[tauri::command]
pub async fn use_bag_item(app: AppHandle, item: String, creature_id: String) -> Result<Value, String> {
    let resp = crate::creature::call(app.clone(), "POST", "/bag/use", Some(serde_json::json!({ "item": item, "creatureId": creature_id }))).await?;
    // 기력의조각 등으로 1번이 살아나면 보이는 대표가 바뀐다.
    crate::creature::refresh_representative(&app);
    Ok(resp)
}

#[tauri::command]
pub async fn get_last_position(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/position", None).await
}

#[tauri::command]
pub async fn get_pokedex(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/pokedex", None).await
}

/// 도감 세대 완성 보상 받기(서버가 잡은 수를 다시 세어 판정). 입력 횟수 잔액을 서버 값으로 맞춘다.
#[tauri::command]
pub async fn claim_dex_reward(app: AppHandle, generation: u32, stage: String) -> Result<Value, String> {
    if stage != "half" && stage != "full" {
        return Err("invalid_request".into());
    }
    let resp = crate::creature::call(app.clone(), "POST", "/pokedex/reward", Some(serde_json::json!({ "generation": generation, "stage": stage }))).await?;
    sync_balance(&app, &resp);
    Ok(resp)
}

/// 명예의 전당 목록(최근 순, 로그인한 누구나)
#[tauri::command]
pub async fn get_hall(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/hall", None).await
}

/// 전당 장면이 끝났다: 챔피언까지 이긴 리그 도전을 끝낸다(다음 도전은 일목부터).
#[tauri::command]
pub async fn hall_finish(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "POST", "/hall/finish", None).await
}

#[tauri::command]
pub async fn get_evolutions(app: AppHandle) -> Result<Value, String> {
    crate::creature::call(app, "GET", "/evolutions", None).await
}

#[tauri::command]
pub async fn evolve_creature(app: AppHandle, creature_id: String, to: u32) -> Result<Value, String> {
    check_id(&creature_id)?;
    let path = format!("/creatures/{creature_id}/evolve");
    tauri::async_runtime::spawn_blocking(move || crate::creature::request(&app, "POST", &path, Some(serde_json::json!({ "to": to }))))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn get_moves(app: AppHandle, creature_id: String) -> Result<Value, String> {
    check_id(&creature_id)?;
    let path = format!("/creatures/{creature_id}/moves");
    tauri::async_runtime::spawn_blocking(move || crate::creature::request(&app, "GET", &path, None))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn learn_move(app: AppHandle, creature_id: String, move_id: u32, forget_slot: Option<u32>) -> Result<Value, String> {
    check_id(&creature_id)?;
    let body = serde_json::json!({ "moveId": move_id, "forgetSlot": forget_slot });
    let path = format!("/creatures/{creature_id}/moves/learn");
    let app2 = app.clone();
    let resp = tauri::async_runtime::spawn_blocking(move || crate::creature::request(&app2, "POST", &path, Some(body)))
        .await
        .map_err(|e| e.to_string())??;
    // 잊은 기술을 다시 배우면 입력 횟수가 줄어든다. 서버 잔액으로 화면의 입력 횟수를 맞춘다(상점과 같은 방식).
    if let Some(b) = resp.get("balance").and_then(Value::as_u64) {
        let input = app.state::<std::sync::Arc<crate::input::InputState>>();
        let snap = input.set_server_balance(b);
        crate::input::emit_count(&app, &snap);
    }
    Ok(resp)
}

/// 비전머신 아이템 id 는 영소문자와 `-` 만 허용한다(경로에 넣기 전 검사).
fn check_item(item: &str) -> Result<(), String> {
    if !item.is_empty() && item.len() <= 32 && item.chars().all(|c| c.is_ascii_lowercase() || c == '-') {
        Ok(())
    } else {
        Err("invalid_item".into())
    }
}

#[tauri::command]
pub async fn hm_targets(app: AppHandle, item: String) -> Result<Value, String> {
    check_item(&item)?;
    let path = format!("/hm/{item}/targets");
    tauri::async_runtime::spawn_blocking(move || crate::creature::request(&app, "GET", &path, None))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn teach_hm(app: AppHandle, creature_id: String, item: String, forget_slot: Option<u32>) -> Result<Value, String> {
    check_id(&creature_id)?;
    check_item(&item)?;
    let body = serde_json::json!({ "item": item, "forgetSlot": forget_slot });
    let path = format!("/creatures/{creature_id}/teach-hm");
    tauri::async_runtime::spawn_blocking(move || crate::creature::request(&app, "POST", &path, Some(body)))
        .await
        .map_err(|e| e.to_string())?
}

/// 기술머신 CD 아이템 id 는 `tm-` 와 숫자만 허용한다(경로에 넣기 전 검사).
fn check_cd_item(item: &str) -> Result<(), String> {
    match item.strip_prefix("tm-") {
        Some(n) if !n.is_empty() && n.len() <= 4 && n.chars().all(|c| c.is_ascii_digit()) => Ok(()),
        _ => Err("invalid_item".into()),
    }
}

/// 가방의 기술머신 CD 목록.
#[tauri::command]
pub async fn get_cds(app: AppHandle) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || crate::creature::request(&app, "GET", "/cds", None))
        .await
        .map_err(|e| e.to_string())?
}

/// CD 를 가르칠 수 있는 파티 포켓몬 목록.
#[tauri::command]
pub async fn cd_targets(app: AppHandle, item: String) -> Result<Value, String> {
    check_cd_item(&item)?;
    let path = format!("/cd/{item}/targets");
    tauri::async_runtime::spawn_blocking(move || crate::creature::request(&app, "GET", &path, None))
        .await
        .map_err(|e| e.to_string())?
}

/// CD 로 기술을 가르친다(성공하면 CD 1개 소모). 판정과 소모는 서버가 한 트랜잭션으로 한다.
#[tauri::command]
pub async fn teach_cd(app: AppHandle, creature_id: String, item: String, forget_slot: Option<u32>) -> Result<Value, String> {
    check_id(&creature_id)?;
    check_cd_item(&item)?;
    let body = serde_json::json!({ "item": item, "forgetSlot": forget_slot });
    let path = format!("/creatures/{creature_id}/teach-cd");
    tauri::async_runtime::spawn_blocking(move || crate::creature::request(&app, "POST", &path, Some(body)))
        .await
        .map_err(|e| e.to_string())?
}

/// 공중날기: 타운맵에서 고른 마을(`plaza`, `tc-town`, `jh-town`)의 센터 앞으로. 조건 확인과 위치 변경은 서버가 한다. 오류 코드는 그대로 전달한다.
#[tauri::command]
pub async fn fly_to(app: AppHandle, town: String) -> Result<Value, String> {
    check_town(&town)?;
    let body = serde_json::json!({ "town": town });
    tauri::async_runtime::spawn_blocking(move || crate::creature::request(&app, "POST", "/fly", Some(body)))
        .await
        .map_err(|e| e.to_string())?
}

/// 필드 기술(`cut` 풀베기, `surf` 파도타기): 조건(뱃지·파티에 그 기술)을 서버가 확인하고 쓸 포켓몬 이름을 돌려준다.
/// `surf` 는 올라탈 물 칸 (x, y) 도 함께 보내고, 서버가 그 칸이 물이고 내 위치 가까이인지 확인해 파도타기 중으로 기억한다. 오류 코드는 그대로 전달한다.
#[tauri::command]
pub async fn field_move(app: AppHandle, r#move: String, x: Option<i64>, y: Option<i64>) -> Result<Value, String> {
    check_field_move(&r#move)?;
    let body = if r#move == "surf" { serde_json::json!({ "move": r#move, "x": x, "y": y }) } else { serde_json::json!({ "move": r#move }) };
    tauri::async_runtime::spawn_blocking(move || crate::creature::request(&app, "POST", "/field-move", Some(body)))
        .await
        .map_err(|e| e.to_string())?
}

fn check_field_move(m: &str) -> Result<(), String> {
    if !m.is_empty() && m.len() <= 16 && m.chars().all(|c| c.is_ascii_lowercase() || c == '-') {
        Ok(())
    } else {
        Err("invalid_move".to_string())
    }
}

#[cfg(test)]
mod field_move_tests {
    use super::check_field_move;

    #[test]
    fn move_names() {
        assert!(check_field_move("cut").is_ok());
        assert!(check_field_move("surf").is_ok());
        assert!(check_field_move("rock").is_ok());
        assert_eq!(check_field_move("").unwrap_err(), "invalid_move");
        assert_eq!(check_field_move("../x").unwrap_err(), "invalid_move");
        assert_eq!(check_field_move("Cut").unwrap_err(), "invalid_move");
    }
}

fn check_town(town: &str) -> Result<(), String> {
    if !town.is_empty() && town.len() <= 32 && town.chars().all(|c| c.is_ascii_lowercase() || c == '-') {
        Ok(())
    } else {
        Err("invalid_town".to_string())
    }
}

#[cfg(test)]
mod fly_tests {
    use super::check_town;

    #[test]
    fn town_ids() {
        assert!(check_town("plaza").is_ok());
        assert!(check_town("tc-town").is_ok());
        assert!(check_town("jh-town").is_ok());
        assert_eq!(check_town("").unwrap_err(), "invalid_town");
        assert_eq!(check_town("../x").unwrap_err(), "invalid_town");
    }
}

/// 개체 id 는 서버가 준 UUID 이다. 경로에 넣기 전에 영숫자와 `-` 만 허용한다.
fn check_id(id: &str) -> Result<(), String> {
    if !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        Ok(())
    } else {
        Err("invalid_request".to_string())
    }
}
