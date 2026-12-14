//! 서버 연결 감시.
//!
//! - 시작 직후와 연결이 끊긴 동안은 "확인 중"이며 입력 적립을 보류한다.
//! - 확인 중 상태가 제한 시간(기본 30초) 안에 복구되지 않으면 안내 후 앱 전체를 종료한다.
//! - 로그인 전에는 `/health` 로, 로그인 중에는 WebSocket(ping/pong)으로 확인한다.
//! - 같은 계정이 다른 곳에서 로그인하면(서버 알림) 앱을 끄지 않고 로그인 화면으로 돌린다.
//! - 확인은 Rust 가 맡는다(웹뷰가 숨겨져 있어도 동작한다).

use std::{
    sync::{Arc, Mutex},
    thread,
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

use crate::{
    input::{server_url, InputState},
    ws::{self, ConnectError, Fatal, Poll},
};

const HEALTHY_INTERVAL: Duration = Duration::from_secs(5);
const CHECKING_INTERVAL: Duration = Duration::from_secs(2);
/// WebSocket 재연결 간격
const RECONNECT_INTERVAL: Duration = Duration::from_secs(2);
/// 로그인 전 반복 주기(로그인·로그아웃을 빨리 알아채기 위한 짧은 틱)
const IDLE_TICK: Duration = Duration::from_millis(250);
const PING_TIMEOUT: Duration = Duration::from_secs(2);
/// 연결 끊김 안내창이 이보다 빨리 닫히면 게임 키를 누르다 실수로 닫은 것으로 보고 다시 띄운다
const DIALOG_MIN_READ: Duration = Duration::from_millis(1500);
/// 안내창을 다시 띄우는 것까지 포함한 최대 표시 횟수
const DIALOG_MAX_SHOWS: u32 = 3;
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

/// 로그인 전 `/health` 확인 주기를 지났는가.
fn health_due(last: Option<Instant>, healthy: bool) -> bool {
    let interval = if healthy { HEALTHY_INTERVAL } else { CHECKING_INTERVAL };
    last.is_none_or(|t| t.elapsed() >= interval)
}

fn fatal_message(f: Fatal) -> &'static str {
    match f {
        Fatal::Replaced => crate::auth::REPLACED_MESSAGE,
        Fatal::Invalid => crate::auth::ENDED_MESSAGE,
    }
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
        let mut healthy = false;
        let mut last_health: Option<Instant> = None;
        // 로그인 중에만 있다: (토큰, 연결)
        let mut client: Option<(String, ws::Client)> = None;
        let mut last_connect: Option<Instant> = None;
        // 친구 창 흔들기: 마지막으로 입력 횟수를 보낸 시각
        let mut last_keys = Instant::now();

        loop {
            let session = crate::auth::current_session(&app);
            match session {
                None => {
                    // 로그아웃·세션 끊김: 연결을 정리하고 /health 확인으로 돌아간다.
                    if let Some((_, c)) = client.take() {
                        c.close();
                    }
                    crate::boxtimer::clear(&app);
                    if let Some(out) = app.try_state::<std::sync::Arc<crate::presence::PresenceOut>>() {
                        out.clear();
                    }
                    last_connect = None;
                    if health_due(last_health, healthy) {
                        healthy = ping(&agent, &url);
                        last_health = Some(Instant::now());
                    }
                }
                Some((_, token)) => {
                    last_health = None;
                    // 계정이 바뀌었으면 이전 연결은 닫는다.
                    if client.as_ref().is_some_and(|(t, _)| *t != token) {
                        if let Some((_, c)) = client.take() {
                            c.close();
                        }
                        healthy = false;
                    }
                    if client.is_none() {
                        if last_connect.is_none_or(|t| t.elapsed() >= RECONNECT_INTERVAL) {
                            last_connect = Some(Instant::now());
                            match ws::Client::connect(&url, &token) {
                                Ok(c) => {
                                    client = Some((token.clone(), c));
                                    healthy = true;
                                    // 화면이 빠진 글을 다시 받도록 알린다.
                                    let _ = app.emit("chat-connected", ());
                                    crate::unread::refresh(&app);
                                    let _ = app.emit("presence-connected", ());
                                    let _ = app.emit("duel-connected", ());
                                    let _ = app.emit("trade-connected", ());
                                    if let Some(out) = app.try_state::<std::sync::Arc<crate::presence::PresenceOut>>() {
                                        out.resend_last();
                                    }
                                }
                                Err(ConnectError::Fatal(f)) => {
                                    healthy = false;
                                    if ws::should_handle_notice(
                                        crate::auth::current_session(&app).as_ref().map(|s| s.1.as_str()),
                                        &token,
                                    ) {
                                        crate::auth::session_ended(&app, &token, fatal_message(f));
                                    }
                                }
                                Err(ConnectError::Failed) => healthy = false,
                            }
                        } else {
                            healthy = false;
                        }
                    }
                    if let Some((t, c)) = client.as_mut() {
                        if let Some(out) = app.try_state::<std::sync::Arc<crate::presence::PresenceOut>>() {
                            for m in out.drain() {
                                c.send_text(&m);
                            }
                        }
                        // 0.5초마다 그동안 친 횟수(숫자만)를 보낸다. 0이면 보내지 않는다.
                        if last_keys.elapsed() >= crate::presence::KEYS_INTERVAL {
                            last_keys = Instant::now();
                            if let Some(m) = input.as_ref().and_then(|i| crate::presence::keys_message(i.take_shake())) {
                                c.send_text(&m);
                            }
                        }
                        let polled = c.poll(crate::active_time::screen_paused());
                        if let Some(b) = c.take_box() {
                            crate::boxtimer::update(&app, b);
                        }
                        for ev in c.take_chat() {
                            let me = crate::auth::current_session(&app).map(|s| s.0);
                            crate::notify::on_chat_event(&app, me.as_deref(), &ev);
                            crate::bubbles::on_chat_event(&app, me.as_deref(), &ev);
                            crate::unread::on_chat_event(&app, me.as_deref(), &ev);
                            let _ = app.emit("chat-event", ev);
                        }
                        for ev in c.take_duel() {
                            // 대전이 끝나면 기절한 포켓몬이 파티 맨 뒤로 가 대표가 바뀔 수 있다.
                            if ev["type"] == "duel_end" {
                                crate::creature::refresh_representative(&app);
                            }
                            let _ = app.emit("duel-event", ev);
                        }
                        for ev in c.take_trade() {
                            let _ = app.emit("trade-event", ev);
                        }
                        for ev in c.take_presence() {
                            if ev["type"] == "box_gift" {
                                crate::notify::on_box_gift(&app, &ev);
                            }
                            let _ = app.emit("presence-event", ev);
                        }
                        for (id, n) in c.take_keys() {
                            crate::pals::shake(&app, &id, n);
                        }
                        match polled {
                            Poll::Alive => healthy = true,
                            Poll::Lost => {
                                healthy = false;
                                client = None;
                                eprintln!("[connection] WebSocket 연결을 잃었습니다 - 재연결 시도");
                            }
                            Poll::Fatal(f) => {
                                let t = t.clone();
                                client = None;
                                healthy = false;
                                if ws::should_handle_notice(
                                    crate::auth::current_session(&app).as_ref().map(|s| s.1.as_str()),
                                    &t,
                                ) {
                                    crate::auth::session_ended(&app, &t, fatal_message(f));
                                }
                            }
                        }
                    }
                }
            }

            // 연결이 없는 동안 쌓인 횟수는 다시 연결됐을 때 한꺼번에 보내지 않고 버린다.
            if client.is_none() {
                if let Some(i) = &input {
                    i.take_shake();
                }
            }

            let was_healthy = checking_since.is_none();
            let snap = if healthy {
                checking_since = None;
                ConnectionSnapshot { state: "connected", seconds_left: None }
            } else {
                let since = *checking_since.get_or_insert_with(Instant::now);
                let elapsed = since.elapsed();
                if elapsed >= limit {
                    // 안내 후 앱 전체 종료. 남은 입력은 종료 처리에서 로컬에 보존된다.
                    eprintln!("[connection] {}초 동안 서버에 연결하지 못해 종료합니다", elapsed.as_secs());
                    // 게임 키(Enter·Space)를 누르다 안내창이 읽기도 전에 닫히지 않게, 너무 빨리 닫히면 다시 띄운다
                    for shown in 1..=DIALOG_MAX_SHOWS {
                        let shown_at = Instant::now();
                        app.dialog()
                            .message("서버와 연결할 수 없어 게임을 종료합니다.\n네트워크와 서버 상태를 확인한 뒤 다시 실행해 주세요.")
                            .title("연결 끊김")
                            .kind(MessageDialogKind::Error)
                            .blocking_show();
                        if !dismissed_too_fast(shown_at.elapsed()) {
                            break;
                        }
                        eprintln!("[connection] 안내창이 너무 빨리 닫혔습니다 ({shown}/{DIALOG_MAX_SHOWS})");
                    }
                    eprintln!("[connection] 안내창 확인됨, 앱을 종료합니다");
                    app.exit(0);
                    return;
                }
                if was_healthy {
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
            // 연결 중이면 poll 의 읽기 제한 시간이 틱 역할을 한다.
            if client.is_none() {
                thread::sleep(IDLE_TICK);
            }
        }
    });
}

/// 안내창이 읽을 틈 없이 닫혔는지(실수로 눌린 키로 닫힌 것으로 본다)
fn dismissed_too_fast(elapsed: Duration) -> bool {
    elapsed < DIALOG_MIN_READ
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dialog_dismissed_too_fast() {
        assert!(dismissed_too_fast(Duration::from_millis(0)));
        assert!(dismissed_too_fast(Duration::from_millis(1499)));
        assert!(!dismissed_too_fast(Duration::from_millis(1500)));
        assert!(!dismissed_too_fast(Duration::from_secs(10)));
    }

    #[test]
    fn health_check_schedule() {
        assert!(health_due(None, true));
        assert!(!health_due(Some(Instant::now()), true));
        assert!(!health_due(Some(Instant::now()), false));
    }

    #[test]
    fn fatal_messages_differ() {
        assert_ne!(fatal_message(Fatal::Replaced), fatal_message(Fatal::Invalid));
    }
}
