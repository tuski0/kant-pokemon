//! 서버 WebSocket 클라이언트(블로킹, `ws://` 와 `wss://`).
//!
//! - 연결 직후 첫 메시지로 토큰을 보낸다(URL 에 넣지 않는다).
//! - 짧은 읽기 제한 시간으로 `poll` 을 부르는 쪽이 로그아웃·계정 전환을 놓치지 않게 한다.
//! - 토큰·비밀번호는 로그로 남기지 않는다.

use std::{
    net::{TcpStream, ToSocketAddrs},
    time::{Duration, Instant},
};

use tungstenite::{
    client::IntoClientRequest, client_tls_with_config, stream::MaybeTlsStream, Message, WebSocket,
};

pub const PING_INTERVAL: Duration = Duration::from_secs(5);
pub const PONG_TIMEOUT: Duration = Duration::from_secs(3);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(3);
const READY_TIMEOUT: Duration = Duration::from_secs(3);
/// 읽기 제한 시간. 짧을수록 위치 알림을 빨리 보낸다(걷는 동안 한 칸이 67~270ms).
const READ_TICK: Duration = Duration::from_millis(50);

pub const CLOSE_REPLACED: u16 = 4001;
pub const CLOSE_INVALID: u16 = 4002;

/// 서버가 세션을 끝냈다는 알림.
#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Fatal {
    /// 같은 계정이 다른 곳에서 로그인했다.
    Replaced,
    /// 세션이 무효가 됐다(재설정·로그아웃 등).
    Invalid,
}

/// 서버가 재는 상자 타이머 상태(`box` 메시지).
#[derive(Debug, PartialEq, Eq, Clone, Copy, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BoxMsg {
    pub has_box: bool,
    pub progress_ms: u64,
    pub interval_ms: u64,
    pub running: bool,
}

/// 서버 텍스트 메시지의 종류.
#[derive(Debug, PartialEq, Eq)]
pub enum ServerMsg {
    Ready,
    Pong,
    Box(BoxMsg),
    /// 채팅 이벤트(`chat_global`, `chat_dm`). 화면이 해석하도록 JSON 을 그대로 넘긴다(내용은 로그에 남기지 않는다).
    Chat(serde_json::Value),
    /// 다른 플레이어 위치(`presence`, `presence_leave`). 화면이 해석한다.
    Presence(serde_json::Value),
    /// 플레이어 대전 이벤트(`duel_invite`, `duel_cancelled`, `duel_start`, `duel_phase`, `duel_turn`, `duel_end`). 내용은 로그에 남기지 않는다.
    Duel(serde_json::Value),
    /// 플레이어 교환 이벤트(`trade_invite`, `trade_cancelled`, `trade_start`, `trade_update`, `trade_end`). 내용은 로그에 남기지 않는다.
    Trade(serde_json::Value),
    /// 친구가 친 입력 횟수(`keys`): (친구 id, 횟수). 친구 창을 흔든다.
    Keys(String, u64),
    Fatal(Fatal),
    Other,
}

/// `box` 메시지의 본문. 필드가 하나라도 빠지거나 타입이 다르면 None.
pub fn parse_box(v: &serde_json::Value) -> Option<BoxMsg> {
    Some(BoxMsg {
        has_box: v.get("hasBox")?.as_bool()?,
        progress_ms: v.get("progressMs")?.as_u64()?,
        interval_ms: v.get("intervalMs")?.as_u64()?,
        running: v.get("running")?.as_bool()?,
    })
}

/// 잠금·절전 상태가 바뀐 경우에만 보낼 메시지를 돌려준다(바뀌지 않았으면 None).
/// `sent`: 서버가 알고 있는 상태(인증 직후는 재개 = false).
pub fn pause_message(desired: bool, sent: bool) -> Option<&'static str> {
    match (desired, sent) {
        (true, false) => Some(r#"{"type":"pause"}"#),
        (false, true) => Some(r#"{"type":"resume"}"#),
        _ => None,
    }
}

pub fn classify_text(text: &str) -> ServerMsg {
    let value = serde_json::from_str::<serde_json::Value>(text).ok();
    let kind = value
        .as_ref()
        .and_then(|v| v.get("type").and_then(|t| t.as_str().map(String::from)));
    match kind.as_deref() {
        Some("box") => value.as_ref().and_then(parse_box).map_or(ServerMsg::Other, ServerMsg::Box),
        Some("chat_global") | Some("chat_dm") => match value {
            Some(v) if v.get("message").is_some_and(|m| m.is_object()) => ServerMsg::Chat(v),
            _ => ServerMsg::Other,
        },
        // time_levelup(시간 경험치 레벨업 알림), roster(접속 중인 친구의 대표 포켓몬), box_gift(친구가 내 상자를 대신 열어 줬다)도 같은 통로로 화면에 넘긴다.
        Some("presence") | Some("presence_leave") | Some("time_levelup") | Some("roster") | Some("box_gift") => value.map_or(ServerMsg::Other, ServerMsg::Presence),
        Some("duel_invite") | Some("duel_cancelled") | Some("duel_start") | Some("duel_phase") | Some("duel_turn") | Some("duel_end") => {
            value.map_or(ServerMsg::Other, ServerMsg::Duel)
        }
        Some("trade_invite") | Some("trade_cancelled") | Some("trade_start") | Some("trade_update") | Some("trade_end") => {
            value.map_or(ServerMsg::Other, ServerMsg::Trade)
        }
        Some("keys") => {
            let id = value.as_ref().and_then(|v| v.get("id")?.as_str().map(String::from));
            let n = value.as_ref().and_then(|v| v.get("n")?.as_u64());
            match (id, n) {
                (Some(id), Some(n)) if n > 0 => ServerMsg::Keys(id, n),
                _ => ServerMsg::Other,
            }
        }
        Some("ready") => ServerMsg::Ready,
        Some("pong") => ServerMsg::Pong,
        Some("session_replaced") => ServerMsg::Fatal(Fatal::Replaced),
        Some("session_invalid") => ServerMsg::Fatal(Fatal::Invalid),
        _ => ServerMsg::Other,
    }
}

/// close 코드 → 세션 종료 여부. 그 밖의 코드는 일시적 끊김이다.
pub fn classify_close(code: u16) -> Option<Fatal> {
    match code {
        CLOSE_REPLACED => Some(Fatal::Replaced),
        CLOSE_INVALID => Some(Fatal::Invalid),
        _ => None,
    }
}

/// ping 을 보낸 뒤 아무 응답이 없는 시간이 제한을 넘었는가.
pub fn pong_overdue(waiting_for: Option<Duration>) -> bool {
    waiting_for.is_some_and(|d| d >= PONG_TIMEOUT)
}

/// 알림을 처리할지: 알림을 받은 연결의 토큰이 지금 세션의 토큰과 같을 때만 처리한다.
/// (직접 로그아웃 뒤 늦게 오는 알림, 이미 다른 계정으로 바뀐 뒤의 알림을 무시한다.)
pub fn should_handle_notice(current_token: Option<&str>, notice_token: &str) -> bool {
    current_token == Some(notice_token)
}

/// 서버 주소 → (`host:port`, 웹소켓 URL). `http://` → `ws://`(기본 80), `https://` → `wss://`(기본 443).
/// 그 밖의 스킴은 None.
pub fn ws_endpoint(server_url: &str) -> Option<(String, String)> {
    let (rest, scheme, default_port) = if let Some(r) = server_url.strip_prefix("https://") {
        (r, "wss", 443)
    } else if let Some(r) = server_url.strip_prefix("http://") {
        (r, "ws", 80)
    } else {
        return None;
    };
    let rest = rest.trim_end_matches('/');
    if rest.is_empty() {
        return None;
    }
    let addr = if rest.contains(':') { rest.to_string() } else { format!("{rest}:{default_port}") };
    Some((addr, format!("{scheme}://{rest}/ws")))
}

#[derive(Debug, PartialEq, Eq)]
pub enum ConnectError {
    Fatal(Fatal),
    /// 서버에 닿지 못함·시간 초과 등(재시도 대상)
    Failed,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Poll {
    Alive,
    Lost,
    Fatal(Fatal),
}

pub struct Client {
    socket: WebSocket<MaybeTlsStream<TcpStream>>,
    last_ping: Instant,
    /// ping 을 보낸 뒤 아직 아무 메시지도 못 받았다면 그 시각
    awaiting_since: Option<Instant>,
    /// 서버에 알린 멈춤 상태(인증 직후 서버 기본은 재개)
    sent_paused: bool,
    /// 받았지만 아직 꺼내 가지 않은 box 메시지
    box_msg: Option<BoxMsg>,
    /// 받았지만 아직 꺼내 가지 않은 채팅 이벤트
    chat_msgs: Vec<serde_json::Value>,
    /// 받았지만 아직 꺼내 가지 않은 위치 알림
    presence_msgs: Vec<serde_json::Value>,
    /// 받았지만 아직 꺼내 가지 않은 친구 입력 횟수
    keys_msgs: Vec<(String, u64)>,
    /// 받았지만 아직 꺼내 가지 않은 대전 이벤트
    duel_msgs: Vec<serde_json::Value>,
    /// 받았지만 아직 꺼내 가지 않은 교환 이벤트
    trade_msgs: Vec<serde_json::Value>,
}

fn tcp_of(stream: &MaybeTlsStream<TcpStream>) -> &TcpStream {
    match stream {
        MaybeTlsStream::Plain(s) => s,
        MaybeTlsStream::Rustls(s) => s.get_ref(),
        _ => unreachable!("rustls-tls-webpki-roots 만 켜져 있다"),
    }
}

fn is_timeout(e: &tungstenite::Error) -> bool {
    matches!(e, tungstenite::Error::Io(io)
        if matches!(io.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut))
}

impl Client {
    /// 연결 → auth 전송 → ready 수신까지. 토큰은 첫 메시지로만 보낸다.
    pub fn connect(server_url: &str, token: &str) -> Result<Client, ConnectError> {
        let (addr, url) = ws_endpoint(server_url).ok_or(ConnectError::Failed)?;
        let sock_addr = addr
            .to_socket_addrs()
            .ok()
            .and_then(|mut a| a.next())
            .ok_or(ConnectError::Failed)?;
        let stream = TcpStream::connect_timeout(&sock_addr, CONNECT_TIMEOUT).map_err(|_| ConnectError::Failed)?;
        let _ = stream.set_nodelay(true);
        // 핸드셰이크 동안은 넉넉한 제한 시간
        stream.set_read_timeout(Some(CONNECT_TIMEOUT)).map_err(|_| ConnectError::Failed)?;
        stream.set_write_timeout(Some(CONNECT_TIMEOUT)).map_err(|_| ConnectError::Failed)?;
        let request = url.as_str().into_client_request().map_err(|_| ConnectError::Failed)?;
        // connector 를 주지 않으면 스킴대로: wss:// 는 webpki 루트로 서버 인증서를 검증하고(검증을 끄지 않는다),
        // ws:// 는 평문이다.
        let (mut socket, _) =
            client_tls_with_config(request, stream, None, None).map_err(|_| ConnectError::Failed)?;

        let auth = serde_json::json!({ "type": "auth", "token": token }).to_string();
        socket.send(Message::text(auth)).map_err(|_| ConnectError::Failed)?;

        tcp_of(socket.get_ref()).set_read_timeout(Some(READ_TICK)).map_err(|_| ConnectError::Failed)?;
        let deadline = Instant::now() + READY_TIMEOUT;
        loop {
            if Instant::now() >= deadline {
                return Err(ConnectError::Failed);
            }
            match socket.read() {
                Ok(Message::Text(t)) => match classify_text(&t) {
                    ServerMsg::Ready => break,
                    ServerMsg::Fatal(f) => return Err(ConnectError::Fatal(f)),
                    _ => {}
                },
                Ok(Message::Close(frame)) => {
                    let fatal = frame.and_then(|f| classify_close(u16::from(f.code)));
                    return Err(fatal.map_or(ConnectError::Failed, ConnectError::Fatal));
                }
                Ok(_) => {}
                Err(e) if is_timeout(&e) => {}
                Err(_) => return Err(ConnectError::Failed),
            }
        }
        Ok(Client { socket, last_ping: Instant::now(), awaiting_since: None, sent_paused: false, box_msg: None, chat_msgs: Vec::new(), presence_msgs: Vec::new(), keys_msgs: Vec::new(), duel_msgs: Vec::new(), trade_msgs: Vec::new() })
    }

    /// 받은 box 메시지를 꺼낸다.
    pub fn take_box(&mut self) -> Option<BoxMsg> {
        self.box_msg.take()
    }

    /// 받은 채팅 이벤트를 모두 꺼낸다.
    pub fn take_chat(&mut self) -> Vec<serde_json::Value> {
        std::mem::take(&mut self.chat_msgs)
    }

    /// 받은 위치 알림을 모두 꺼낸다.
    pub fn take_presence(&mut self) -> Vec<serde_json::Value> {
        std::mem::take(&mut self.presence_msgs)
    }

    /// 받은 친구 입력 횟수를 모두 꺼낸다.
    pub fn take_keys(&mut self) -> Vec<(String, u64)> {
        std::mem::take(&mut self.keys_msgs)
    }

    /// 받은 대전 이벤트를 모두 꺼낸다.
    pub fn take_duel(&mut self) -> Vec<serde_json::Value> {
        std::mem::take(&mut self.duel_msgs)
    }

    /// 받은 교환 이벤트를 모두 꺼낸다.
    pub fn take_trade(&mut self) -> Vec<serde_json::Value> {
        std::mem::take(&mut self.trade_msgs)
    }

    /// 텍스트 메시지를 보낸다. 실패하면 false(연결 상태는 poll 이 판단한다).
    pub fn send_text(&mut self, text: &str) -> bool {
        self.socket.send(Message::text(text)).is_ok()
    }

    /// 최대 읽기 제한 시간(50ms)만큼 기다리며 메시지 하나를 처리하고, 필요하면 ping 을 보낸다.
    /// `paused`: 지금 화면 잠금·절전 중인가. 서버가 아는 상태와 다를 때만 pause/resume 을 보낸다.
    pub fn poll(&mut self, paused: bool) -> Poll {
        match self.socket.read() {
            Ok(Message::Text(t)) => {
                self.awaiting_since = None;
                match classify_text(&t) {
                    ServerMsg::Fatal(f) => return Poll::Fatal(f),
                    ServerMsg::Box(b) => self.box_msg = Some(b),
                    ServerMsg::Chat(v) => {
                        // 화면이 닫혀 있어도 쌓이지 않게 상한을 둔다.
                        if self.chat_msgs.len() < 200 {
                            self.chat_msgs.push(v);
                        }
                    }
                    ServerMsg::Presence(v) if self.presence_msgs.len() < 400 => self.presence_msgs.push(v),
                    // 친구 입력 횟수는 친구 한 명당 초당 2번 안팎이다. 화면이 못 따라가면 오래된 것은 버린다.
                    ServerMsg::Keys(id, n) if self.keys_msgs.len() < 100 => self.keys_msgs.push((id, n)),
                    // 대전 이벤트는 드물고 하나하나 중요하다(턴 결과). 상한만 둔다.
                    ServerMsg::Duel(v) if self.duel_msgs.len() < 100 => self.duel_msgs.push(v),
                    ServerMsg::Trade(v) if self.trade_msgs.len() < 100 => self.trade_msgs.push(v),
                    _ => {}
                }
            }
            Ok(Message::Close(frame)) => {
                return match frame.and_then(|f| classify_close(u16::from(f.code))) {
                    Some(f) => Poll::Fatal(f),
                    None => Poll::Lost,
                };
            }
            // 서버의 ping 프레임도 살아 있다는 증거다. pong 응답은 라이브러리가 큐에 넣는다.
            Ok(_) => self.awaiting_since = None,
            Err(e) if is_timeout(&e) => {}
            Err(_) => return Poll::Lost,
        }

        if let Some(msg) = pause_message(paused, self.sent_paused) {
            match self.socket.send(Message::text(msg)) {
                Ok(()) => self.sent_paused = paused,
                // 큐에는 들어갔을 수 있어 다음 틱에 다시 보내지 않는다(중복은 서버가 무시하는 멱등 메시지).
                Err(e) if is_timeout(&e) => self.sent_paused = paused,
                Err(_) => return Poll::Lost,
            }
        }

        if self.awaiting_since.is_none() && self.last_ping.elapsed() >= PING_INTERVAL {
            let ping = serde_json::json!({ "type": "ping" }).to_string();
            match self.socket.send(Message::text(ping)) {
                Ok(()) => {}
                Err(e) if is_timeout(&e) => {}
                Err(_) => return Poll::Lost,
            }
            self.last_ping = Instant::now();
            self.awaiting_since = Some(Instant::now());
        } else {
            // 밀려 있는 pong 응답 등을 내보낸다.
            match self.socket.flush() {
                Ok(()) => {}
                Err(e) if is_timeout(&e) => {}
                Err(_) => return Poll::Lost,
            }
        }
        if pong_overdue(self.awaiting_since.map(|t| t.elapsed())) {
            return Poll::Lost;
        }
        Poll::Alive
    }

    pub fn close(mut self) {
        let _ = self.socket.close(None);
        let _ = self.socket.flush();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn text_messages_are_classified() {
        assert_eq!(classify_text(r#"{"type":"ready","account":{}}"#), ServerMsg::Ready);
        assert_eq!(classify_text(r#"{"type":"pong"}"#), ServerMsg::Pong);
        assert_eq!(classify_text(r#"{"type":"session_replaced"}"#), ServerMsg::Fatal(Fatal::Replaced));
        assert_eq!(classify_text(r#"{"type":"session_invalid"}"#), ServerMsg::Fatal(Fatal::Invalid));
        assert_eq!(classify_text(r#"{"type":"battle_result"}"#), ServerMsg::Other);
        // 친구가 내 상자를 대신 열어 줬다는 알림은 화면으로 넘긴다
        assert!(matches!(classify_text(r#"{"type":"box_gift","byName":"a","reward":{"kind":"egg"}}"#), ServerMsg::Presence(_)));
        assert_eq!(classify_text("garbage"), ServerMsg::Other);
    }

    #[test]
    fn box_message_is_parsed() {
        let m = classify_text(r#"{"type":"box","hasBox":true,"progressMs":1500,"intervalMs":1200000,"running":false}"#);
        assert_eq!(
            m,
            ServerMsg::Box(BoxMsg { has_box: true, progress_ms: 1500, interval_ms: 1_200_000, running: false })
        );
        // 필드 누락·잘못된 타입은 무시
        assert_eq!(classify_text(r#"{"type":"box","hasBox":true}"#), ServerMsg::Other);
        assert_eq!(
            classify_text(r#"{"type":"box","hasBox":"yes","progressMs":1,"intervalMs":2,"running":true}"#),
            ServerMsg::Other
        );
    }

    #[test]
    fn friend_keys_are_parsed() {
        assert_eq!(classify_text(r#"{"type":"keys","id":"p1","n":4}"#), ServerMsg::Keys("p1".into(), 4));
        // id 나 횟수가 없거나 0·음수·문자면 무시
        assert_eq!(classify_text(r#"{"type":"keys","n":4}"#), ServerMsg::Other);
        assert_eq!(classify_text(r#"{"type":"keys","id":"p1","n":0}"#), ServerMsg::Other);
        assert_eq!(classify_text(r#"{"type":"keys","id":"p1","n":-2}"#), ServerMsg::Other);
        assert_eq!(classify_text(r#"{"type":"keys","id":"p1","n":"4"}"#), ServerMsg::Other);
    }

    #[test]
    fn duel_events_are_forwarded() {
        for t in ["duel_invite", "duel_cancelled", "duel_start", "duel_phase", "duel_turn", "duel_end"] {
            let m = classify_text(&format!(r#"{{"type":"{t}","x":1}}"#));
            assert!(matches!(m, ServerMsg::Duel(_)), "{t}");
        }
        assert_eq!(classify_text(r#"{"type":"duel_other"}"#), ServerMsg::Other);
    }

    #[test]
    fn trade_events_are_forwarded() {
        for t in ["trade_invite", "trade_cancelled", "trade_start", "trade_update", "trade_end"] {
            let m = classify_text(&format!(r#"{{"type":"{t}","x":1}}"#));
            assert!(matches!(m, ServerMsg::Trade(_)), "{t}");
        }
        assert_eq!(classify_text(r#"{"type":"trade_other"}"#), ServerMsg::Other);
    }

    #[test]
    fn chat_events_are_classified() {
        let g = classify_text(r#"{"type":"chat_global","message":{"id":3,"body":"hi"}}"#);
        assert!(matches!(g, ServerMsg::Chat(_)));
        let d = classify_text(r#"{"type":"chat_dm","message":{"id":4}}"#);
        assert!(matches!(d, ServerMsg::Chat(_)));
        // message 가 없거나 객체가 아니면 무시
        assert_eq!(classify_text(r#"{"type":"chat_dm"}"#), ServerMsg::Other);
        assert_eq!(classify_text(r#"{"type":"chat_global","message":"x"}"#), ServerMsg::Other);
    }

    #[test]
    fn pause_is_sent_only_on_change() {
        assert_eq!(pause_message(true, false), Some(r#"{"type":"pause"}"#));
        assert_eq!(pause_message(false, true), Some(r#"{"type":"resume"}"#));
        assert_eq!(pause_message(false, false), None);
        assert_eq!(pause_message(true, true), None);
    }

    #[test]
    fn close_codes_are_classified() {
        assert_eq!(classify_close(4001), Some(Fatal::Replaced));
        assert_eq!(classify_close(4002), Some(Fatal::Invalid));
        assert_eq!(classify_close(1000), None);
        assert_eq!(classify_close(1006), None);
    }

    #[test]
    fn pong_wait_limit() {
        assert!(!pong_overdue(None));
        assert!(!pong_overdue(Some(Duration::from_millis(2999))));
        assert!(pong_overdue(Some(Duration::from_secs(3))));
    }

    #[test]
    fn late_notice_after_own_logout_is_ignored() {
        assert!(should_handle_notice(Some("t1"), "t1"));
        // 직접 로그아웃해 세션이 없어진 뒤
        assert!(!should_handle_notice(None, "t1"));
        // 다른 토큰으로 다시 로그인한 뒤
        assert!(!should_handle_notice(Some("t2"), "t1"));
    }

    #[test]
    fn endpoint_from_server_url() {
        assert_eq!(
            ws_endpoint("http://127.0.0.1:3001"),
            Some(("127.0.0.1:3001".into(), "ws://127.0.0.1:3001/ws".into()))
        );
        assert_eq!(ws_endpoint("http://example.com").unwrap().0, "example.com:80");
        assert_eq!(ws_endpoint("http://"), None);
        assert_eq!(ws_endpoint("https://"), None);
        assert_eq!(ws_endpoint("ftp://example.com"), None);
        assert_eq!(ws_endpoint("example.com"), None);
    }

    #[test]
    fn https_endpoint_is_wss() {
        assert_eq!(
            ws_endpoint("https://kant-example.duckdns.org"),
            Some(("kant-example.duckdns.org:443".into(), "wss://kant-example.duckdns.org/ws".into()))
        );
        assert_eq!(
            ws_endpoint("https://example.com:8443/"),
            Some(("example.com:8443".into(), "wss://example.com:8443/ws".into()))
        );
    }

    /// 실네트워크 시험(수동): 공개 WSS 에코 서버와 TLS 핸드셰이크·메시지 왕복.
    #[test]
    #[ignore]
    fn live_wss_echo() {
        let (addr, url) = ("ws.postman-echo.com:443", "wss://ws.postman-echo.com/raw");
        let sock_addr = addr.to_socket_addrs().unwrap().next().unwrap();
        let stream = TcpStream::connect_timeout(&sock_addr, Duration::from_secs(5)).unwrap();
        stream.set_read_timeout(Some(Duration::from_secs(10))).unwrap();
        let request = url.into_client_request().unwrap();
        let (mut socket, _) =
            client_tls_with_config(request, stream, None, None).unwrap();
        socket.send(Message::text("hello")).unwrap();
        loop {
            match socket.read().unwrap() {
                Message::Text(t) if t.as_str() == "hello" => break,
                _ => {}
            }
        }
    }

    /// 실제 서버 연동 시험(수동): KANT_TEST_SERVER, KANT_TEST_TOKEN 이 필요하다.
    /// 연결되면 같은 계정으로 다른 곳에서 로그인해 session_replaced 를 받는지 본다.
    #[test]
    #[ignore]
    fn live_replaced_notice() {
        let server = std::env::var("KANT_TEST_SERVER").unwrap();
        let token = std::env::var("KANT_TEST_TOKEN").unwrap();
        let mut c = Client::connect(&server, &token).expect("ready");
        eprintln!("READY");
        let start = Instant::now();
        while start.elapsed() < Duration::from_secs(30) {
            match c.poll(false) {
                Poll::Alive => {}
                other => {
                    eprintln!("GOT {other:?} after {:?}", start.elapsed());
                    assert_eq!(other, Poll::Fatal(Fatal::Replaced));
                    return;
                }
            }
        }
        panic!("알림을 받지 못함");
    }
}
