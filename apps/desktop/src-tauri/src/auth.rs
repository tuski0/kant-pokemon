//! 계정 로그인·가입·비밀번호 재설정과 자동 로그인.
//!
//! - 서버 호출은 전부 Rust 에서 한다(웹뷰는 IPC 만). 토큰은 웹뷰로 넘기지 않는다.
//! - 세션은 앱 데이터 폴더의 `session.json`(`{token, loginId}`, 유닉스 0600)에 둔다.
//! - 비밀번호는 저장·로그하지 않는다.

use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
    thread,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

use crate::input::server_url;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);
const RETRY_INTERVAL: Duration = Duration::from_secs(2);
const ADMIN_MESSAGE: &str = "운영자 계정은 운영자 웹에서 사용하세요";
const RELOGIN_MESSAGE: &str = "다시 로그인해 주세요";
pub(crate) const REPLACED_MESSAGE: &str = "다른 곳에서 같은 계정으로 로그인해 접속이 끊겼습니다. 다시 로그인해 주세요.";
pub(crate) const ENDED_MESSAGE: &str = "세션이 종료되었습니다. 다시 로그인해 주세요.";

#[derive(Serialize, Clone, PartialEq, Eq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct AuthState {
    /// "checking" | "loggedOut" | "loggedIn"
    pub status: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub login_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub role: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub message: Option<String>,
}

impl AuthState {
    fn logged_out(message: Option<&str>) -> Self {
        AuthState { status: "loggedOut", login_id: None, role: None, message: message.map(String::from) }
    }
    fn checking() -> Self {
        AuthState { status: "checking", login_id: None, role: None, message: None }
    }
    fn logged_in(login_id: String, role: String) -> Self {
        AuthState { status: "loggedIn", login_id: Some(login_id), role: Some(role), message: None }
    }
}

#[derive(Serialize, Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct Session {
    token: String,
    login_id: String,
}

#[derive(Deserialize)]
struct AccountInfo {
    id: String,
    #[serde(rename = "loginId")]
    login_id: String,
    role: String,
}

#[derive(Deserialize)]
struct LoginResponse {
    token: String,
    account: AccountInfo,
}

#[derive(Deserialize)]
struct MeResponse {
    account: AccountInfo,
}

pub struct AuthShared {
    state: Mutex<AuthState>,
    /// (계정 id, 토큰). 웹뷰로는 넘기지 않는다.
    session: Mutex<Option<(String, String)>>,
    file: Option<PathBuf>,
    server_url: String,
}

// ---- 세션 파일 ----

fn save_session(path: &Path, session: &Session) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let text = serde_json::to_string(session).map_err(std::io::Error::other)?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, text)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&tmp, fs::Permissions::from_mode(0o600))?;
    }
    fs::rename(&tmp, path)
}

fn load_session(path: &Path) -> Option<Session> {
    serde_json::from_str(&fs::read_to_string(path).ok()?).ok()
}

fn delete_session(path: &Path) {
    let _ = fs::remove_file(path);
}

// ---- 오류 변환 ----

/// 서버 오류 응답 본문 `{error: "..."}` 에서 코드를 꺼낸다.
/// `too_many_attempts` 는 대기 초를 붙여 `too_many_attempts:<초>` 로 넘긴다.
fn parse_error_code(body: &str) -> Option<String> {
    let v = serde_json::from_str::<serde_json::Value>(body).ok()?;
    let code = v.get("error")?.as_str()?;
    if code == "too_many_attempts" {
        if let Some(sec) = v.get("retryAfterSec").and_then(|x| x.as_u64()) {
            return Some(format!("{code}:{sec}"));
        }
    }
    Some(code.to_string())
}

pub(crate) enum CallError {
    /// 서버가 준 오류 코드(없으면 "unknown")
    Server(u16, String),
    Network,
}

pub(crate) fn classify(err: ureq::Error) -> CallError {
    match err {
        ureq::Error::Status(status, resp) => {
            let body = resp.into_string().unwrap_or_default();
            CallError::Server(status, parse_error_code(&body).unwrap_or_else(|| "unknown".into()))
        }
        ureq::Error::Transport(_) => CallError::Network,
    }
}

/// 프런트로 넘기는 오류 문자열: 서버 코드 또는 "network".
pub(crate) fn to_code(e: CallError) -> String {
    match e {
        CallError::Server(_, code) => code,
        CallError::Network => "network".into(),
    }
}

/// 운영자 계정은 데스크톱에서 쓰지 않는다.
fn is_rejected_role(role: &str) -> bool {
    role == "admin"
}

// ---- 상태 ----

impl AuthShared {
    fn agent(&self) -> ureq::Agent {
        ureq::AgentBuilder::new().timeout(REQUEST_TIMEOUT).build()
    }

    fn set_state(&self, app: &AppHandle, next: AuthState) -> AuthState {
        {
            let mut cur = self.state.lock().unwrap();
            if *cur == next {
                return next;
            }
            *cur = next.clone();
        }
        let _ = app.emit("auth-state", next.clone());
        // 로그인된 동안, 대표 개체가 있을 때만 대표 캐릭터를 보인다(creature 가 판단).
        crate::creature::on_auth_changed(app, next.status == "loggedIn");
        next
    }

    fn post_logout(&self, token: &str) {
        let _ = self
            .agent()
            .post(&format!("{}/auth/logout", self.server_url))
            .set("Authorization", &format!("Bearer {token}"))
            .call();
    }

    /// 로그인·가입 응답 처리. admin 이면 저장하지 않고 즉시 로그아웃한다.
    fn accept(&self, app: &AppHandle, resp: LoginResponse) -> AuthState {
        if is_rejected_role(&resp.account.role) {
            self.post_logout(&resp.token);
            return self.set_state(app, AuthState::logged_out(Some(ADMIN_MESSAGE)));
        }
        if let Some(file) = &self.file {
            let _ = save_session(file, &Session { token: resp.token.clone(), login_id: resp.account.login_id.clone() });
        }
        *self.session.lock().unwrap() = Some((resp.account.id.clone(), resp.token));
        crate::input::activate(app, &resp.account.id);
        self.set_state(app, AuthState::logged_in(resp.account.login_id, resp.account.role))
    }

    fn call_login(&self, path: &str, body: serde_json::Value) -> Result<LoginResponse, String> {
        self.agent()
            .post(&format!("{}{}", self.server_url, path))
            .send_json(body)
            .map_err(|e| to_code(classify(e)))?
            .into_json::<LoginResponse>()
            .map_err(|_| "network".to_string())
    }
}

/// 지금 로그인한 계정의 (계정 id, 토큰). 로그인 상태가 아니면 None.
pub(crate) fn current_session(app: &AppHandle) -> Option<(String, String)> {
    app.try_state::<Arc<AuthShared>>()?.session.lock().unwrap().clone()
}

/// 서버가 토큰을 거부했다(다른 곳에서 로그인 등). 미전송 입력을 버리고 로그인 전 상태로 돌린다.
/// `token` 이 지금 세션의 토큰이 아니면(이미 바뀜) 무시한다.
pub(crate) fn session_invalid(app: &AppHandle, token: &str) {
    session_ended(app, token, REPLACED_MESSAGE);
}

/// 서버 알림(WebSocket)으로 세션이 끝났다. 안내 문구만 다르고 처리는 같다.
pub(crate) fn session_ended(app: &AppHandle, token: &str, message: &str) {
    let Some(shared) = app.try_state::<Arc<AuthShared>>().map(|s| Arc::clone(&*s)) else { return };
    {
        let mut cur = shared.session.lock().unwrap();
        if cur.as_ref().map(|c| c.1.as_str()) != Some(token) {
            return;
        }
        *cur = None;
    }
    if let Some(f) = &shared.file {
        delete_session(f);
    }
    crate::input::deactivate(app, true);
    shared.set_state(app, AuthState::logged_out(Some(message)));
    crate::tray::show_main(app);
}

#[tauri::command]
pub fn get_auth_state(shared: tauri::State<'_, Arc<AuthShared>>) -> AuthState {
    shared.state.lock().unwrap().clone()
}

#[tauri::command]
pub async fn login(
    app: AppHandle,
    shared: tauri::State<'_, Arc<AuthShared>>,
    login_id: String,
    password: String,
) -> Result<AuthState, String> {
    let s = Arc::clone(&shared);
    tauri::async_runtime::spawn_blocking(move || {
        let resp = s.call_login("/auth/login", serde_json::json!({ "loginId": login_id, "password": password }))?;
        Ok(s.accept(&app, resp))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn signup(
    app: AppHandle,
    shared: tauri::State<'_, Arc<AuthShared>>,
    invite_code: String,
    login_id: String,
    password: String,
) -> Result<AuthState, String> {
    let s = Arc::clone(&shared);
    tauri::async_runtime::spawn_blocking(move || {
        let resp = s.call_login(
            "/auth/signup",
            serde_json::json!({ "inviteCode": invite_code, "loginId": login_id, "password": password }),
        )?;
        Ok(s.accept(&app, resp))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 성공하면 Ok(()). 실패는 서버 오류 코드 또는 "network".
#[tauri::command]
pub async fn reset_password(
    shared: tauri::State<'_, Arc<AuthShared>>,
    login_id: String,
    reset_code: String,
    new_password: String,
) -> Result<(), String> {
    let s = Arc::clone(&shared);
    tauri::async_runtime::spawn_blocking(move || {
        s.agent()
            .post(&format!("{}/auth/reset-password", s.server_url))
            .send_json(serde_json::json!({ "loginId": login_id, "resetCode": reset_code, "newPassword": new_password }))
            .map(|_| ())
            .map_err(|e| to_code(classify(e)))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn logout(app: AppHandle, shared: tauri::State<'_, Arc<AuthShared>>) -> Result<AuthState, String> {
    let s = Arc::clone(&shared);
    tauri::async_runtime::spawn_blocking(move || {
        // 남은 입력을 먼저 그 계정으로 보낸다(실패해도 진행).
        crate::input::flush_before_logout(&app);
        let session = s.session.lock().unwrap().take();
        if let Some((_, t)) = session {
            s.post_logout(&t); // 실패해도 진행
        }
        if let Some(f) = &s.file {
            delete_session(f);
        }
        crate::input::deactivate(&app, false);
        s.set_state(&app, AuthState::logged_out(None))
    })
    .await
    .map_err(|e| e.to_string())
}

/// 앱 시작: 세션 파일이 있으면 /auth/me 로 확인한다.
pub fn start(app: &AppHandle) {
    let file = app.path().app_data_dir().ok().map(|d| d.join("session.json"));
    let saved = file.as_deref().and_then(load_session);
    let initial = if saved.is_some() { AuthState::checking() } else { AuthState::logged_out(None) };
    let shared = Arc::new(AuthShared {
        state: Mutex::new(initial),
        session: Mutex::new(None),
        file,
        server_url: server_url(),
    });
    app.manage(Arc::clone(&shared));

    let Some(session) = saved else { return };
    let app = app.clone();
    thread::spawn(move || loop {
        let result = shared
            .agent()
            .get(&format!("{}/auth/me", shared.server_url))
            .set("Authorization", &format!("Bearer {}", session.token))
            .call()
            .map_err(classify)
            .and_then(|r| r.into_json::<MeResponse>().map_err(|_| CallError::Network));
        match result {
            Ok(me) if !is_rejected_role(&me.account.role) => {
                *shared.session.lock().unwrap() = Some((me.account.id.clone(), session.token.clone()));
                crate::input::activate(&app, &me.account.id);
                shared.set_state(&app, AuthState::logged_in(me.account.login_id, me.account.role));
                return;
            }
            Ok(_) | Err(CallError::Server(401, _)) => {
                if let Some(f) = &shared.file {
                    delete_session(f);
                }
                shared.set_state(&app, AuthState::logged_out(Some(RELOGIN_MESSAGE)));
                return;
            }
            // 네트워크 오류·그 밖의 서버 오류: 파일은 두고 다시 시도한다.
            Err(_) => thread::sleep(RETRY_INTERVAL),
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("kant-auth-test-{}-{name}", std::process::id()));
        dir.join("session.json")
    }

    #[test]
    fn session_file_roundtrip() {
        let path = temp_path("roundtrip");
        assert!(load_session(&path).is_none());
        let s = Session { token: "tok".into(), login_id: "alice".into() };
        save_session(&path, &s).unwrap();
        assert_eq!(load_session(&path), Some(s));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
        }
        delete_session(&path);
        assert!(load_session(&path).is_none());
        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn corrupt_session_file_is_none() {
        let path = temp_path("corrupt");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, "not json").unwrap();
        assert!(load_session(&path).is_none());
        let _ = fs::remove_dir_all(path.parent().unwrap());
    }

    #[test]
    fn error_body_to_code() {
        assert_eq!(parse_error_code(r#"{"error":"invite_invalid"}"#).as_deref(), Some("invite_invalid"));
        assert_eq!(
            parse_error_code(r#"{"error":"too_many_attempts","retryAfterSec":5400}"#).as_deref(),
            Some("too_many_attempts:5400")
        );
        assert_eq!(parse_error_code(r#"{"error":"too_many_attempts"}"#).as_deref(), Some("too_many_attempts"));
        assert_eq!(parse_error_code("oops"), None);
        assert_eq!(parse_error_code(r#"{"x":1}"#), None);
    }

    #[test]
    fn admin_role_rejected() {
        assert!(is_rejected_role("admin"));
        assert!(!is_rejected_role("player"));
    }

    #[test]
    fn code_conversion() {
        assert_eq!(to_code(CallError::Network), "network");
        assert_eq!(to_code(CallError::Server(409, "login_id_taken".into())), "login_id_taken");
    }
}
