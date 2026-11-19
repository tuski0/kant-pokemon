//! 서버가 재는 상자 타이머 상태. 서버의 `box` 메시지를 받은 시각과 함께 보관하고 웹뷰에 알린다.
//! 0 이 되어도 앱이 스스로 상자를 만들지 않는다(서버의 다음 `box` 메시지를 기다린다).

use std::{
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::ws::BoxMsg;

#[derive(Serialize, Clone, Copy, PartialEq, Eq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct BoxState {
    #[serde(flatten)]
    pub msg: BoxMsg,
    /// 메시지를 받은 벽시계 시각(ms, epoch)
    pub received_at_ms: u64,
}

#[derive(Default)]
pub struct BoxShared(Mutex<Option<BoxState>>);

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

/// 다음 상자까지 남은 ms. `running` 이면 받은 뒤 지난 시간만큼 줄이고, 멈춰 있으면 줄이지 않는다.
/// (웹뷰가 같은 식으로 계산한다. Rust 쪽은 식의 기준과 시험용.)
#[cfg_attr(not(test), allow(dead_code))]
pub fn remaining_ms(s: &BoxState, now_ms: u64) -> u64 {
    let base = s.msg.interval_ms.saturating_sub(s.msg.progress_ms);
    if s.msg.running {
        base.saturating_sub(now_ms.saturating_sub(s.received_at_ms))
    } else {
        base
    }
}

fn set(app: &AppHandle, next: Option<BoxState>) {
    let Some(shared) = app.try_state::<Arc<BoxShared>>() else { return };
    let mut cur = shared.0.lock().unwrap();
    if *cur != next {
        *cur = next;
        let _ = app.emit("box-state", next);
    }
}

pub fn update(app: &AppHandle, msg: BoxMsg) {
    set(app, Some(BoxState { msg, received_at_ms: now_ms() }));
}

/// 로그아웃·세션 끊김: 이전 계정의 값을 지운다.
pub fn clear(app: &AppHandle) {
    set(app, None);
}

#[tauri::command]
pub async fn get_box_state(app: AppHandle) -> Result<Option<BoxState>, String> {
    let shared = app.state::<Arc<BoxShared>>();
    let cur = *shared.0.lock().unwrap();
    if cur.is_some() {
        return Ok(cur);
    }
    // 아직 WebSocket 으로 받은 값이 없으면(창이 일찍 열림) HTTP 로 한 번 조회한다.
    let v = crate::creature::call(app.clone(), "GET", "/box", None).await?;
    if let Some(msg) = crate::ws::parse_box(&v) {
        update(&app, msg);
    }
    Ok(app.state::<Arc<BoxShared>>().0.lock().unwrap().to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn st(running: bool, progress: u64) -> BoxState {
        BoxState {
            msg: BoxMsg { has_box: false, progress_ms: progress, interval_ms: 1_200_000, running },
            received_at_ms: 10_000,
        }
    }

    #[test]
    fn remaining_counts_down_while_running() {
        assert_eq!(remaining_ms(&st(true, 0), 10_000), 1_200_000);
        assert_eq!(remaining_ms(&st(true, 200_000), 15_000), 995_000);
    }

    #[test]
    fn remaining_is_frozen_when_paused() {
        assert_eq!(remaining_ms(&st(false, 200_000), 999_999), 1_000_000);
    }

    #[test]
    fn remaining_never_goes_below_zero() {
        assert_eq!(remaining_ms(&st(true, 1_199_000), 20_000), 0);
        assert_eq!(remaining_ms(&st(true, 2_000_000), 10_000), 0);
        // 시계가 거꾸로 가도 늘어나지 않는다
        assert_eq!(remaining_ms(&st(true, 0), 5_000), 1_200_000);
    }
}
