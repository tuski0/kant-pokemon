//! 채팅 화면용 서버 호출. 토큰은 Rust 에서만 붙이고, 허용된 `/chat/...` 경로만 중계한다.
//! 글 내용은 로그에 남기지 않는다(이 파일은 아무것도 출력하지 않는다).

use serde_json::Value;
use tauri::AppHandle;

/// 허용 경로: `/chat/` 로 시작하고 `..`·`//`·`?` 이외의 이상한 문자가 없다(쿼리는 허용).
fn path_allowed(path: &str) -> bool {
    path.starts_with("/chat/")
        && !path.contains("..")
        && !path.contains("//")
        && path.chars().all(|c| c.is_ascii_alphanumeric() || "/_-?=&.".contains(c))
}

fn method_allowed(m: &str) -> bool {
    matches!(m, "GET" | "POST" | "PUT")
}

#[tauri::command]
pub async fn chat_call(app: AppHandle, method: String, path: String, body: Option<Value>) -> Result<Value, String> {
    if !method_allowed(&method) || !path_allowed(&path) {
        return Err("invalid_request".to_string());
    }
    let is_read = method == "PUT" && path.ends_with("/read");
    let handle = app.clone();
    let res = tauri::async_runtime::spawn_blocking(move || crate::creature::request(&app, &method, &path, body))
        .await
        .map_err(|e| e.to_string())?;
    // 읽음 처리가 서버에 기록됐으니 플로팅 창 배지를 서버 값으로 다시 맞춘다(게임 채팅 화면·작은 채팅 창 공통).
    if is_read && res.is_ok() {
        crate::unread::refresh(&handle);
    }
    res
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_chat_paths() {
        assert!(path_allowed("/chat/global"));
        assert!(path_allowed("/chat/dm/abc_1/read"));
        assert!(path_allowed("/chat/global?limit=50"));
        assert!(!path_allowed("/creatures"));
        assert!(!path_allowed("/chat/../auth/logout"));
        assert!(!path_allowed("/chat//x"));
        assert!(!path_allowed("/chat/x y"));
        assert!(method_allowed("PUT"));
        assert!(!method_allowed("DELETE"));
    }
}
