//! 유효 실행 시간: 상자 타이머·시간 경험치의 기준이 되는 "적립 가능했던 시간".
//!
//! 화면 잠금, 디스플레이 절전, 시스템 절전, 서버 연결 확인 중에는 늘지 않는다.
//! 해제된 뒤에는 멈춘 시점부터 이어서 늘고, 멈춰 있던 시간을 소급해서 더하지 않는다.
//! (이 값은 아직 메모리에만 있다. 상자 타이머 연결과 저장은 5단계에서 한다.)

use std::{
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

use crate::input::InputState;

const TICK: Duration = Duration::from_secs(1);
/// 틱 간격이 이보다 크면 그 사이에 기기가 잠들었던 것으로 보고 더하지 않는다.
const MAX_GAP_MS: u64 = 5_000;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Status {
    Active,
    ScreenLocked,
    DisplayAsleep,
    /// 서버 연결 확인 중
    Connecting,
    /// 로그인 전(또는 세션 끊김)
    LoggedOut,
}

impl Status {
    fn as_str(self) -> &'static str {
        match self {
            Status::Active => "active",
            Status::ScreenLocked => "locked",
            Status::DisplayAsleep => "displayAsleep",
            Status::Connecting => "connecting",
            Status::LoggedOut => "loggedOut",
        }
    }
}

/// 시간 계산만 하는 순수 로직(시계와 OS 상태는 바깥에서 넣어 준다 → 단위 테스트 가능).
#[derive(Default)]
pub struct Accumulator {
    last_ms: Option<u64>,
    last_active: bool,
    total_ms: u64,
}

impl Accumulator {
    /// `now_ms`: 벽시계 시각, `active`: 지금 적립 가능한 상태인지.
    /// 직전 틱과 이번 틱이 모두 적립 가능했고 간격이 정상일 때만 그 간격을 더한다.
    pub fn tick(&mut self, now_ms: u64, active: bool) -> u64 {
        if let Some(last) = self.last_ms {
            let dt = now_ms.saturating_sub(last);
            if active && self.last_active && dt <= MAX_GAP_MS {
                self.total_ms += dt;
            }
        }
        self.last_ms = Some(now_ms);
        self.last_active = active;
        self.total_ms
    }

    pub fn total_ms(&self) -> u64 {
        self.total_ms
    }
}

#[derive(Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct ActiveTimeSnapshot {
    pub active_ms: u64,
    pub status: &'static str,
}

pub struct ActiveTime(Mutex<(Accumulator, Status)>);

#[tauri::command]
pub fn get_active_time(state: tauri::State<'_, Arc<ActiveTime>>) -> ActiveTimeSnapshot {
    let g = state.0.lock().unwrap();
    ActiveTimeSnapshot { active_ms: g.0.total_ms(), status: g.1.as_str() }
}

/// 화면 잠금 또는 디스플레이 절전 중인가(1초 틱마다 갱신). 연결 스레드가 서버에 pause/resume 을 알릴 때 쓴다.
static SCREEN_PAUSED: AtomicBool = AtomicBool::new(false);

pub fn screen_paused() -> bool {
    SCREEN_PAUSED.load(Ordering::Relaxed)
}

fn read_screen_paused() -> bool {
    sys::screen_locked() || sys::display_asleep()
}

fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_millis() as u64)
}

pub fn start(app: &AppHandle) {
    let shared = Arc::new(ActiveTime(Mutex::new((Accumulator::default(), Status::Connecting))));
    app.manage(Arc::clone(&shared));
    SCREEN_PAUSED.store(read_screen_paused(), Ordering::Relaxed);

    let app = app.clone();
    thread::spawn(move || {
        let input = app.try_state::<Arc<InputState>>().map(|s| Arc::clone(&*s));
        let mut last_sent: Option<ActiveTimeSnapshot> = None;
        loop {
            thread::sleep(TICK);
            SCREEN_PAUSED.store(read_screen_paused(), Ordering::Relaxed);
            let status = if !input.as_ref().is_some_and(|i| i.is_active()) {
                Status::LoggedOut
            } else if sys::screen_locked() {
                Status::ScreenLocked
            } else if sys::display_asleep() {
                Status::DisplayAsleep
            } else if input.as_ref().is_some_and(|i| i.is_paused()) {
                Status::Connecting
            } else {
                Status::Active
            };

            let snap = {
                let mut g = shared.0.lock().unwrap();
                let total = g.0.tick(now_ms(), status == Status::Active);
                g.1 = status;
                ActiveTimeSnapshot { active_ms: total, status: status.as_str() }
            };

            // 관리 창이 보일 때만 화면에 보낸다(숨겨진 동안은 갱신하지 않음).
            let visible = app
                .get_webview_window("main")
                .and_then(|w| w.is_visible().ok())
                .unwrap_or(false);
            if visible && last_sent.as_ref() != Some(&snap) {
                let _ = app.emit_to("main", "active-time", snap.clone());
                last_sent = Some(snap);
            }
        }
    });
}

#[cfg(target_os = "macos")]
mod sys {
    use core_foundation::{
        base::{CFType, TCFType},
        boolean::CFBoolean,
        dictionary::{CFDictionary, CFDictionaryRef},
        string::CFString,
    };
    use core_graphics::display::CGDisplay;

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGSessionCopyCurrentDictionary() -> CFDictionaryRef;
    }

    /// 화면 잠금 여부(로그인 세션 정보의 CGSSessionScreenIsLocked).
    pub fn screen_locked() -> bool {
        unsafe {
            let ptr = CGSessionCopyCurrentDictionary();
            if ptr.is_null() {
                return false;
            }
            let dict: CFDictionary<CFString, CFType> = CFDictionary::wrap_under_create_rule(ptr);
            dict.find(&CFString::from_static_string("CGSSessionScreenIsLocked"))
                .and_then(|v| v.downcast::<CFBoolean>())
                .map(bool::from)
                .unwrap_or(false)
        }
    }

    /// 주 디스플레이가 꺼져(절전) 있는지.
    pub fn display_asleep() -> bool {
        CGDisplay::main().is_asleep()
    }
}

#[cfg(windows)]
mod sys {
    pub use crate::win::{display_asleep, screen_locked};
}

#[cfg(not(any(target_os = "macos", windows)))]
mod sys {
    pub fn screen_locked() -> bool {
        false
    }
    pub fn display_asleep() -> bool {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_continuous_active_time() {
        let mut a = Accumulator::default();
        a.tick(0, true);
        a.tick(1_000, true);
        assert_eq!(a.tick(2_000, true), 2_000);
    }

    #[test]
    fn does_not_count_while_locked_and_resumes_without_catch_up() {
        let mut a = Accumulator::default();
        a.tick(0, true);
        a.tick(1_000, true); // 1초 쌓임
        a.tick(2_000, false); // 잠금: 직전 구간(1~2초)은 잠금 시작 시점이라 보수적으로 제외
        for t in 3..=60 {
            a.tick(t * 1_000, false); // 1분 가까이 잠겨 있음
        }
        assert_eq!(a.total_ms(), 1_000);
        a.tick(61_000, true); // 잠금 해제 첫 틱: 이전이 비활성이라 더하지 않음
        assert_eq!(a.total_ms(), 1_000);
        a.tick(62_000, true); // 이후부터 이어서 쌓임
        assert_eq!(a.total_ms(), 2_000);
    }

    #[test]
    fn sleep_gap_is_not_counted() {
        let mut a = Accumulator::default();
        a.tick(0, true);
        a.tick(1_000, true);
        // 노트북이 10분 잠들었다 깨어남: 틱 간격이 비정상적으로 크다.
        a.tick(1_000 + 600_000, true);
        assert_eq!(a.total_ms(), 1_000);
        a.tick(1_000 + 601_000, true);
        assert_eq!(a.total_ms(), 2_000);
    }

    #[test]
    fn connection_check_pauses_accrual() {
        let mut a = Accumulator::default();
        a.tick(0, true);
        a.tick(1_000, true);
        a.tick(2_000, false); // 서버 확인 중
        a.tick(3_000, false);
        a.tick(4_000, true);
        a.tick(5_000, true);
        assert_eq!(a.total_ms(), 2_000);
    }

    #[test]
    fn logged_out_does_not_accrue() {
        assert_eq!(Status::LoggedOut.as_str(), "loggedOut");
        let mut a = Accumulator::default();
        a.tick(0, true);
        a.tick(1_000, true);
        a.tick(2_000, false); // 로그아웃
        a.tick(3_000, false);
        assert_eq!(a.total_ms(), 1_000);
    }

    #[test]
    fn real_system_status_is_readable_now() {
        // 이 컴퓨터에서 지금 상태를 실제로 읽어 본다(패닉·링크 오류가 없는지).
        println!("screen_locked={} display_asleep={}", sys::screen_locked(), sys::display_asleep());
    }
}
