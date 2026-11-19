//! 서버 연결 감시.
//!
//! - 시작 직후와 연결이 끊긴 동안은 "확인 중"이며 입력 적립을 보류한다.
//! - 확인 중 상태가 제한 시간(기본 30초) 안에 복구되지 않으면 안내 후 앱 전체를 종료한다.
//! - 확인은 Rust 가 맡는다(웹뷰가 숨겨져 있어도 동작한다).

use std::{
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

use crate::input::{server_url, InputState};

const HEALTHY_INTERVAL: Duration = Duration::from_secs(5);
const CHECKING_INTERVAL: Duration = Duration::from_secs(2);
const PING_TIMEOUT: Duration = Duration::from_secs(2);
const DEFAULT_LIMIT_SECS: u64 = 30;

#[derive(Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionSnapshot {
    /// "checking" | "connected"
    pub state: &'static str,
    /// checking 일 때 종료까지 남은 초
    pub seconds_left: Option<u64>,
}

pub struct ConnectionState(Mutex<ConnectionSnapshot>);

#[tauri::command]
pub fn get_connection_state(state: tauri::State<'_, Arc<ConnectionState>>) -> ConnectionSnapshot {
    state.0.lock().unwrap().clone()
}

fn limit() -> Duration {
    let secs = std::env::var("KANT_DISCONNECT_LIMIT_SECS")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(DEFAULT_LIMIT_SECS);
    Duration::from_secs(secs)
}

fn ping(agent: &ureq::Agent, url: &str) -> bool {
    agent
        .get(&format!("{url}/health"))
        .call()
        .map(|r| r.status() == 200)
        .unwrap_or(false)
}

pub fn start(app: &AppHandle) {
    let shared = Arc::new(ConnectionState(Mutex::new(ConnectionSnapshot {
        state: "checking",
        seconds_left: Some(limit().as_secs()),
    })));
    app.manage(Arc::clone(&shared));

    let app = app.clone();
    thread::spawn(move || {
        let agent = ureq::AgentBuilder::new().timeout(PING_TIMEOUT).build();
        let url = server_url();
        let limit = limit();
        let input = app.try_state::<Arc<InputState>>().map(|s| Arc::clone(&*s));
        // 앱 시작 시점부터 확인 중으로 센다. 처음부터 연결이 안 되면 같은 제한 시간 후 종료한다.
        let mut checking_since: Option<Instant> = Some(Instant::now());

        loop {
            let healthy = ping(&agent, &url);
            let snap = if healthy {
                checking_since = None;
                ConnectionSnapshot { state: "connected", seconds_left: None }
            } else {
                let since = *checking_since.get_or_insert_with(Instant::now);
                let elapsed = since.elapsed();
                if elapsed >= limit {
                    // 안내 후 앱 전체 종료. 남은 입력은 종료 처리에서 로컬에 보존된다.
                    eprintln!("[connection] {}초 동안 서버에 연결하지 못해 종료합니다", elapsed.as_secs());
                    app.dialog()
                        .message("서버와 연결할 수 없어 게임을 종료합니다.\n네트워크와 서버 상태를 확인한 뒤 다시 실행해 주세요.")
                        .title("연결 끊김")
                        .kind(MessageDialogKind::Error)
                        .blocking_show();
                    eprintln!("[connection] 안내창 확인됨, 앱을 종료합니다");
                    app.exit(0);
                    return;
                }
                if checking_since.is_some() && elapsed < Duration::from_secs(3) {
                    eprintln!("[connection] 서버 연결 확인 중 - 적립 보류");
                }
                ConnectionSnapshot {
                    state: "checking",
                    seconds_left: Some((limit - elapsed).as_secs()),
                }
            };

            if let Some(input) = &input {
                input.set_paused(snap.state != "connected");
            }
            {
                let mut cur = shared.0.lock().unwrap();
                if *cur != snap {
                    *cur = snap.clone();
                    let _ = app.emit("connection-state", snap.clone());
                }
            }
            thread::sleep(if healthy { HEALTHY_INTERVAL } else { CHECKING_INTERVAL });
        }
    });
}
