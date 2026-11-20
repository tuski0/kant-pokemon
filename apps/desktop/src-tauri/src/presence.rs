//! 다른 플레이어 보기: 화면이 보낸 내 위치를 WebSocket 으로 서버에 보낸다. 위치만 다루고 저장하지 않는다.

use std::collections::VecDeque;
use std::sync::{Arc, Mutex};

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
