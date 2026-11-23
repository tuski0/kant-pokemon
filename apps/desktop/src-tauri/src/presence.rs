//! 다른 플레이어 보기: 화면이 보낸 내 위치를 WebSocket 으로 서버에 보낸다. 위치만 다루고 저장하지 않는다.

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};
use std::time::Duration;

/// 친구 창 흔들기: 그동안 친 입력 횟수를 서버에 보내는 간격(0.5초). 1~2초로 늘려도 된다(친구 창 재생은 이 간격 안에 끝난다).
pub const KEYS_INTERVAL: Duration = Duration::from_millis(500);
/// 한 번에 보내는 횟수 상한(서버도 같은 값으로 자른다: shared `KEYS_RELAY_MAX`).
const KEYS_MAX: u64 = 20;

/// 지난 간격 동안 친 횟수를 서버 메시지로. 0이면 보내지 않는다(None). 키 내용은 없고 숫자 하나뿐이다.
pub fn keys_message(n: u64) -> Option<String> {
    if n == 0 {
        return None;
    }
    Some(serde_json::json!({ "type": "keys", "n": n.min(KEYS_MAX) }).to_string())
}

const MAX_QUEUE: usize = 16;

#[derive(Default)]
pub struct PresenceOut {
    queue: Mutex<VecDeque<String>>,
    last: Mutex<Option<String>>,
}

impl PresenceOut {
    pub fn push(&self, msg: String) {
        *self.last.lock().unwrap() = Some(msg.clone());
        let mut q = self.queue.lock().unwrap();
        q.push_back(msg);
        while q.len() > MAX_QUEUE {
            q.pop_front();
        }
    }

    /// 보낼 것을 모두 꺼낸다.
    pub fn drain(&self) -> Vec<String> {
        self.queue.lock().unwrap().drain(..).collect()
    }

    /// 다시 연결되면 마지막 위치를 한 번 더 보내 서버가 나를 알게 한다.
    pub fn resend_last(&self) {
        if let Some(m) = self.last.lock().unwrap().clone() {
            self.queue.lock().unwrap().push_back(m);
        }
    }

    /// 로그아웃: 쌓인 것과 마지막 위치를 버린다.
    pub fn clear(&self) {
        self.queue.lock().unwrap().clear();
        *self.last.lock().unwrap() = None;
    }
}

#[tauri::command]
pub fn send_position(state: tauri::State<'_, Arc<PresenceOut>>, x: u32, y: u32, dir: String, mode: String, ms: u32) {
    let msg = serde_json::json!({ "type": "pos", "x": x, "y": y, "dir": dir, "mode": mode, "ms": ms });
    state.push(msg.to_string());
}

/// 건물 안에 들어갔다: 다른 플레이어 화면에서 사라진다. 나오면 FieldView 가 위치를 다시 보낸다.
#[tauri::command]
pub fn send_presence_hide(state: tauri::State<'_, Arc<PresenceOut>>) {
    state.push(serde_json::json!({ "type": "pos_hide" }).to_string());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keys_message_is_only_a_capped_count() {
        assert_eq!(keys_message(0), None);
        assert_eq!(keys_message(3).as_deref(), Some(r#"{"n":3,"type":"keys"}"#));
        assert_eq!(keys_message(5000).as_deref(), Some(r#"{"n":20,"type":"keys"}"#));
    }

    #[test]
    fn keeps_latest_and_resends_after_reconnect() {
        let p = PresenceOut::default();
        for i in 0..40 {
            p.push(format!("m{i}"));
        }
        let sent = p.drain();
        assert_eq!(sent.len(), MAX_QUEUE);
        assert_eq!(sent.last().unwrap(), "m39");
        assert!(p.drain().is_empty());
        p.resend_last();
        assert_eq!(p.drain(), vec!["m39".to_string()]);
        p.clear();
        p.resend_last();
        assert!(p.drain().is_empty());
    }
}
