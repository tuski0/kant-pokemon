//! 플로팅 창 모서리의 "안 읽은 수" 배지와 작은 채팅 창 탭의 안 읽은 수.
//! 기준은 서버의 읽음 기록이다: 앱이 연결될 때와 읽음 처리(PUT .../read) 직후 `/chat/dms` 로 맞추고,
//! 그 사이에 오는 새 글은 여기서 하나씩 더한다(작은 채팅 창에 열려 있는 대화는 더하지 않는다).
//! 친구 창: 그 친구의 안 읽은 귓속말. 내 대표 창: 안 읽은 전체 채팅 + 화면에 창이 없는 친구의 안 읽은 귓속말.
//! 글 내용은 다루지 않고 수만 센다(저장·로그 없음). 서버가 기준이라 앱을 껐다 켜도 같은 수로 시작한다.

use std::{
    sync::{Mutex, OnceLock},
    thread,
};

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, WebviewWindow};

use crate::bubbles::Open;

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Dm {
    pub login: String,
    pub name: String,
    pub unread: u32,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Counts {
    pub global: u32,
    /// 대화 상대. 맨 앞이 가장 최근 대화.
    pub dms: Vec<Dm>,
}

/// 작은 채팅 창 탭에 보내는 값.
#[derive(Clone, Serialize, Debug, PartialEq)]
pub struct Snapshot {
    pub global: u32,
    pub dms: Vec<DmItem>,
}

#[derive(Clone, Serialize, Debug, PartialEq)]
pub struct DmItem {
    pub login: String,
    pub name: String,
    pub unread: u32,
    /// 그 친구의 플로팅 창이 화면에 있다(있으면 탭이 아니라 그 창 배지로 보인다).
    #[serde(rename = "hasWindow")]
    pub has_window: bool,
}

/// `/chat/dms` 응답에서 값을 읽는다.
pub fn parse_dms(v: &Value) -> Option<Counts> {
    let global = v["globalUnread"].as_u64()? as u32;
    let dms = v["conversations"]
        .as_array()?
        .iter()
        .filter_map(|c| {
            let login = c["peerLoginId"].as_str()?.to_string();
            let name = c["peerName"].as_str().filter(|s| !s.is_empty()).unwrap_or(&login).to_string();
            Some(Dm { login, name, unread: c["unread"].as_u64().unwrap_or(0) as u32 })
        })
        .collect();
    Some(Counts { global, dms })
}

/// 새 채팅 글 하나를 반영한다. 값이 바뀌면 true. `open` 은 작은 채팅 창에 열려 있는 대화(그 대화는 바로 읽으므로 더하지 않는다).
pub fn apply_event(c: &mut Counts, me: Option<&str>, ev: &Value, open: &Open) -> bool {
    let m = &ev["message"];
    let sender = m["senderLoginId"].as_str().unwrap_or("");
    let mine = crate::notify::sent_by_me(me, ev);
    match ev["type"].as_str() {
        Some("chat_global") => {
            if mine || *open == Open::Global {
                return false;
            }
            c.global += 1;
            true
        }
        Some("chat_dm") => {
            let (login, name) = if mine {
                (m["recipientLoginId"].as_str().unwrap_or(""), m["recipientName"].as_str().unwrap_or(""))
            } else {
                (sender, m["senderName"].as_str().unwrap_or(""))
            };
            if login.is_empty() {
                return false;
            }
            let name = if name.is_empty() { login } else { name };
            let mut dm = match c.dms.iter().position(|d| d.login == login) {
                Some(i) => c.dms.remove(i),
                None => Dm { login: login.to_string(), name: name.to_string(), unread: 0 },
            };
            dm.name = name.to_string();
            if !mine && *open != Open::Dm(name.to_string()) {
                dm.unread += 1;
            }
            c.dms.insert(0, dm);
            true
        }
        _ => false,
    }
}

pub fn snapshot(c: &Counts, has_window: impl Fn(&str) -> bool) -> Snapshot {
    Snapshot {
        global: c.global,
        dms: c
            .dms
            .iter()
            .map(|d| DmItem { login: d.login.clone(), name: d.name.clone(), unread: d.unread, has_window: has_window(&d.name) })
            .collect(),
    }
}

/// 내 대표 창 배지: 전체 + 창이 없는 친구의 귓속말.
pub fn pet_badge(c: &Counts, has_window: impl Fn(&str) -> bool) -> u32 {
    c.global + c.dms.iter().filter(|d| !has_window(&d.name)).map(|d| d.unread).sum::<u32>()
}

/// 친구 창 배지: 그 친구의 귓속말.
pub fn pal_badge(c: &Counts, name: &str) -> u32 {
    c.dms.iter().filter(|d| d.name == name).map(|d| d.unread).sum()
}

fn counts() -> &'static Mutex<Counts> {
    static S: OnceLock<Mutex<Counts>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(Counts::default()))
}

/// 안 읽은 전체 합(전체 채팅 + 모든 귓속말). Dock·작업표시줄 숫자가 이 값이다.
pub fn total(c: &Counts) -> u32 {
    c.global + c.dms.iter().map(|d| d.unread).sum::<u32>()
}

/// 모든 플로팅 창 배지와 작은 채팅 창 탭, Dock·작업표시줄 숫자에 지금 값을 알린다.
pub fn publish(app: &AppHandle) {
    let c = counts().lock().unwrap().clone();
    crate::notify::update_dock(app, total(&c));
    let wins = crate::pals::window_list();
    let has = |name: &str| wins.iter().any(|(_, n)| n == name);
    // 작은 채팅 창 탭과 게임 창(홈 채팅 버튼·채팅 화면 탭 배지)이 같은 값을 따른다.
    let snap = snapshot(&c, has);
    let _ = app.emit_to("chatwin", "unread-changed", snap.clone());
    let _ = app.emit_to("main", "unread-changed", snap);
    let _ = app.emit_to("pet", "unread-badge", pet_badge(&c, has));
    for (label, name) in &wins {
        let _ = app.emit_to(label.as_str(), "unread-badge", pal_badge(&c, name));
    }
}

/// 서버 값으로 맞춘다(연결될 때, 읽음 처리 직후). 네트워크 호출이라 따로 돌린다. 실패하면 그대로 둔다.
pub fn refresh(app: &AppHandle) {
    let app = app.clone();
    thread::spawn(move || {
        if let Some(c) = crate::creature::request(&app, "GET", "/chat/dms", None).ok().as_ref().and_then(parse_dms) {
            *counts().lock().unwrap() = c;
            publish(&app);
        }
    });
}

/// 연결 스레드가 채팅 이벤트를 받을 때마다 부른다.
pub fn on_chat_event(app: &AppHandle, me: Option<&str>, ev: &Value) {
    let open = crate::chatwin::open_conversation(app);
    if apply_event(&mut counts().lock().unwrap(), me, ev, &open) {
        publish(app);
    }
}

/// 로그아웃·대표 창 숨김: 값을 비운다.
pub fn clear(app: &AppHandle) {
    *counts().lock().unwrap() = Counts::default();
    publish(app);
}

/// 플로팅 창이 처음 뜰 때 자기 배지 수를 읽는다(그 전에 온 알림을 놓치지 않도록).
#[tauri::command]
pub fn get_unread_badge(window: WebviewWindow) -> u32 {
    let c = counts().lock().unwrap().clone();
    let wins = crate::pals::window_list();
    if window.label() == "pet" {
        pet_badge(&c, |n| wins.iter().any(|(_, x)| x == n))
    } else {
        wins.iter().find(|(l, _)| l == window.label()).map(|(_, n)| pal_badge(&c, n)).unwrap_or(0)
    }
}

/// 작은 채팅 창이 탭을 그릴 때 읽는다.
#[tauri::command]
pub fn get_unread_snapshot() -> Snapshot {
    let c = counts().lock().unwrap().clone();
    let wins = crate::pals::window_list();
    snapshot(&c, |n| wins.iter().any(|(_, x)| x == n))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn dm_ev(from: &str, name: &str, to: &str, to_name: &str) -> Value {
        json!({"type":"chat_dm","message":{"id":1,"senderId":from,"senderLoginId":from,"senderName":name,"recipientLoginId":to,"recipientName":to_name,"body":"x"}})
    }
    fn global_ev(from: &str) -> Value {
        json!({"type":"chat_global","message":{"id":1,"senderId":from,"senderLoginId":from,"senderName":from,"body":"x"}})
    }

    #[test]
    fn parses_server_dms() {
        let v = json!({"globalUnread":3,"conversations":[{"peerLoginId":"kim","peerName":"철수","unread":2,"last":{}},{"peerLoginId":"lee","peerName":"","unread":0,"last":{}}]});
        let c = parse_dms(&v).unwrap();
        assert_eq!(c.global, 3);
        assert_eq!(c.dms[0], Dm { login: "kim".into(), name: "철수".into(), unread: 2 });
        assert_eq!(c.dms[1].name, "lee"); // 이름이 비면 로그인 ID
        assert!(parse_dms(&json!({})).is_none());
    }

    #[test]
    fn incoming_messages_add_and_own_messages_do_not() {
        let mut c = Counts::default();
        assert!(apply_event(&mut c, Some("me"), &global_ev("kim"), &Open::None));
        assert!(!apply_event(&mut c, Some("me"), &global_ev("me"), &Open::None));
        assert_eq!(c.global, 1);
        assert!(apply_event(&mut c, Some("me"), &dm_ev("kim", "철수", "me", "나"), &Open::None));
        assert!(apply_event(&mut c, Some("me"), &dm_ev("kim", "철수", "me", "나"), &Open::None));
        assert_eq!(c.dms, vec![Dm { login: "kim".into(), name: "철수".into(), unread: 2 }]);
    }

    #[test]
    fn open_conversation_is_not_counted() {
        let mut c = Counts::default();
        assert!(!apply_event(&mut c, Some("me"), &global_ev("kim"), &Open::Global));
        apply_event(&mut c, Some("me"), &dm_ev("kim", "철수", "me", "나"), &Open::Dm("철수".into()));
        assert_eq!(c.dms[0].unread, 0); // 대화 상대 목록에는 올라가지만 안 읽은 수는 그대로
        assert_eq!(c.global, 0);
    }

    #[test]
    fn my_own_dm_creates_a_conversation_with_zero_unread_and_moves_it_first() {
        let mut c = Counts { global: 0, dms: vec![Dm { login: "a".into(), name: "에이".into(), unread: 1 }] };
        apply_event(&mut c, Some("me"), &dm_ev("me", "나", "kim", "철수"), &Open::None);
        assert_eq!(c.dms[0], Dm { login: "kim".into(), name: "철수".into(), unread: 0 });
        assert_eq!(c.dms.len(), 2);
    }

    #[test]
    fn dock_total_is_everything_unread_regardless_of_friend_windows() {
        let c = Counts {
            global: 2,
            dms: vec![
                Dm { login: "kim".into(), name: "철수".into(), unread: 3 },
                Dm { login: "lee".into(), name: "영희".into(), unread: 4 },
            ],
        };
        assert_eq!(total(&c), 9);
        assert_eq!(total(&Counts::default()), 0);
    }

    #[test]
    fn reading_in_the_floating_window_or_the_game_chat_screen_lowers_the_same_total() {
        // 서버 읽음 기록이 바뀌면(어느 화면에서든 PUT .../read) /chat/dms 를 다시 읽어 Counts 를 맞춘다 → 합계·플로팅 배지가 같이 줄어든다.
        let before = parse_dms(&json!({"globalUnread":2,"conversations":[
            {"peerLoginId":"kim","peerName":"철수","unread":3,"last":{}},
            {"peerLoginId":"lee","peerName":"영희","unread":4,"last":{}}]})).unwrap();
        assert_eq!(total(&before), 9);
        // 작은 창에서 철수 대화를 읽음
        let after_float = parse_dms(&json!({"globalUnread":2,"conversations":[
            {"peerLoginId":"kim","peerName":"철수","unread":0,"last":{}},
            {"peerLoginId":"lee","peerName":"영희","unread":4,"last":{}}]})).unwrap();
        assert_eq!(total(&after_float), 6);
        assert_eq!(pal_badge(&after_float, "철수"), 0);
        // 게임 채팅 화면에서 전체 탭을 읽음 → 내 대표 배지(전체 몫)도 0, 합계도 준다
        let after_main = parse_dms(&json!({"globalUnread":0,"conversations":[
            {"peerLoginId":"kim","peerName":"철수","unread":0,"last":{}},
            {"peerLoginId":"lee","peerName":"영희","unread":4,"last":{}}]})).unwrap();
        assert_eq!(total(&after_main), 4);
        assert_eq!(pet_badge(&after_main, |n| n == "철수"), 4); // 영희는 창이 없어 대표 몫
    }

    #[test]
    fn badges_split_between_friend_windows_and_my_pet() {
        let c = Counts {
            global: 2,
            dms: vec![
                Dm { login: "kim".into(), name: "철수".into(), unread: 3 }, // 창 있음
                Dm { login: "lee".into(), name: "영희".into(), unread: 4 }, // 창 없음
            ],
        };
        let has = |n: &str| n == "철수";
        assert_eq!(pal_badge(&c, "철수"), 3);
        assert_eq!(pal_badge(&c, "영희"), 4);
        assert_eq!(pet_badge(&c, has), 2 + 4); // 전체 + 창 없는 친구
        let s = snapshot(&c, has);
        assert_eq!(s.dms[0].has_window, true);
        assert_eq!(s.dms[1].has_window, false);
    }
}
