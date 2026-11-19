//! 전역 입력 횟수 집계.
//!
//! - OS 이벤트로 받아 **횟수만** 센다. 키 내용·문자열은 읽지도 저장하지도 않는다.
//! - 입력마다 화면 갱신·네트워크·DB 쓰기를 하지 않는다. 횟수는 원자 카운터에만 쌓고,
//!   화면에는 1초에 한 번(값이 바뀌었을 때만) 보낸다.
//! - 대표 캐릭터 반응용 `input-pulse` 이벤트는 최소 간격을 두고 보낸다(내용 없음).

use std::{
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc,
    },
    thread,
    time::{Duration, Instant},
};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};

/// 대표 캐릭터 반응 이벤트의 최소 간격.
const PULSE_MIN_INTERVAL_MS: u64 = 60;
/// 관리 창으로 횟수를 보내는 주기.
const REPORT_INTERVAL: Duration = Duration::from_secs(1);

#[derive(Default)]
pub struct InputState {
    count: AtomicU64,
    /// OS 입력 감시가 실제로 동작 중인지(권한 허용 여부 포함).
    listening: AtomicBool,
    /// 마지막 pulse 전송 시각(앱 시작 기준 ms).
    last_pulse_ms: AtomicU64,
}

#[derive(Serialize, Clone, Copy, PartialEq, Eq)]
pub struct InputSnapshot {
    pub count: u64,
    pub listening: bool,
}

impl InputState {
    fn snapshot(&self) -> InputSnapshot {
        InputSnapshot {
            count: self.count.load(Ordering::Relaxed),
            listening: self.listening.load(Ordering::Relaxed),
        }
    }
}

#[tauri::command]
pub fn get_input_state(state: tauri::State<'_, Arc<InputState>>) -> InputSnapshot {
    state.snapshot()
}

pub fn start(app: &AppHandle) {
    let state = Arc::new(InputState::default());
    app.manage(Arc::clone(&state));
    spawn_reporter(app.clone(), Arc::clone(&state));
    spawn_listener(app.clone(), state);
}

/// 입력 한 번을 기록한다. 호출 빈도가 높으므로 원자 연산과 가벼운 간격 검사만 한다.
fn record(app: &AppHandle, state: &InputState, epoch: Instant) {
    state.count.fetch_add(1, Ordering::Relaxed);

    let now = epoch.elapsed().as_millis() as u64;
    let last = state.last_pulse_ms.load(Ordering::Relaxed);
    if now.saturating_sub(last) >= PULSE_MIN_INTERVAL_MS
        && state
            .last_pulse_ms
            .compare_exchange(last, now, Ordering::Relaxed, Ordering::Relaxed)
            .is_ok()
    {
        let _ = app.emit_to("pet", "input-pulse", ());
    }
}

/// 1초마다, 값이 바뀌었고 관리 창이 보일 때만 횟수를 보낸다(숨겨진 동안은 갱신하지 않음).
fn spawn_reporter(app: AppHandle, state: Arc<InputState>) {
    thread::spawn(move || {
        let mut last_sent: Option<InputSnapshot> = None;
        loop {
            thread::sleep(REPORT_INTERVAL);
            let visible = app
                .get_webview_window("main")
                .and_then(|w| w.is_visible().ok())
                .unwrap_or(false);
            if !visible {
                continue;
            }
            let snap = state.snapshot();
            if last_sent != Some(snap) {
                let _ = app.emit_to("main", "input-count", snap);
                last_sent = Some(snap);
            }
        }
    });
}

#[cfg(target_os = "macos")]
fn spawn_listener(app: AppHandle, state: Arc<InputState>) {
    use core_foundation::runloop::CFRunLoop;
    use core_graphics::event::{
        CGEventTap, CGEventTapLocation, CGEventTapOptions, CGEventTapPlacement, CGEventType,
        CallbackResult, EventField,
    };

    #[link(name = "CoreGraphics", kind = "framework")]
    extern "C" {
        fn CGPreflightListenEventAccess() -> bool;
        fn CGRequestListenEventAccess() -> bool;
    }

    thread::spawn(move || {
        let epoch = Instant::now();
        let mut asked = false;
        loop {
            // 입력 모니터링 권한이 없으면 한 번 요청하고, 허용될 때까지 3초마다 다시 확인한다.
            if !unsafe { CGPreflightListenEventAccess() } {
                state.listening.store(false, Ordering::Relaxed);
                if !asked {
                    asked = true;
                    unsafe { CGRequestListenEventAccess() };
                }
                thread::sleep(Duration::from_secs(3));
                continue;
            }

            let (app_cb, state_cb) = (app.clone(), Arc::clone(&state));
            let result = CGEventTap::with_enabled(
                CGEventTapLocation::Session,
                CGEventTapPlacement::HeadInsertEventTap,
                CGEventTapOptions::ListenOnly,
                vec![
                    CGEventType::KeyDown,
                    CGEventType::LeftMouseDown,
                    CGEventType::RightMouseDown,
                    CGEventType::OtherMouseDown,
                ],
                move |_proxy, kind, event| {
                    match kind {
                        CGEventType::TapDisabledByTimeout | CGEventType::TapDisabledByUserInput => {
                            // 탭이 꺼졌다. 실행 루프를 멈춰 바깥 루프에서 다시 만든다.
                            CFRunLoop::get_current().stop();
                        }
                        CGEventType::KeyDown => {
                            // 키를 누르고 있어서 반복되는 이벤트는 1회로만 센다. 키 값은 읽지 않는다.
                            if event.get_integer_value_field(EventField::KEYBOARD_EVENT_AUTOREPEAT)
                                == 0
                            {
                                record(&app_cb, &state_cb, epoch);
                            }
                        }
                        _ => record(&app_cb, &state_cb, epoch),
                    }
                    CallbackResult::Keep
                },
                || {
                    state.listening.store(true, Ordering::Relaxed);
                    CFRunLoop::run_current();
                },
            );
            state.listening.store(false, Ordering::Relaxed);
            if result.is_err() {
                thread::sleep(Duration::from_secs(3));
            }
        }
    });
}

/// Windows 는 2단계 후반(실기기 검증 단계)에서 구현한다.
#[cfg(not(target_os = "macos"))]
fn spawn_listener(_app: AppHandle, _state: Arc<InputState>) {}
