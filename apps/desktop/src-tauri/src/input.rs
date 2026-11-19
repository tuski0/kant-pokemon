//! 전역 입력 횟수 집계와 서버 동기화.
//!
//! - OS 이벤트로 받아 **횟수만** 센다. 키 내용·문자열은 읽지도 저장하지도 않는다.
//! - 입력마다 화면 갱신·네트워크·디스크 쓰기를 하지 않는다. 횟수는 원자 카운터에만 쌓는다.
//!   디스크에는 2초마다(바뀌었을 때만), 화면에는 1초마다(바뀌었을 때만) 반영한다.
//! - 서버에는 필요할 때만 보낸다: 앱 시작, 5분마다, 앱 종료, 그리고 `sync_input_now`(상자 개봉·전투 시작 전 호출 예정).
//!   전송은 묶음 번호(batch_id)를 붙여 재전송해도 서버가 한 번만 더한다.

use std::{
    collections::hash_map::RandomState,
    fs,
    hash::{BuildHasher, Hasher},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex,
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

/// 대표 캐릭터 반응 이벤트의 최소 간격.
const PULSE_MIN_INTERVAL_MS: u64 = 60;
const REPORT_INTERVAL: Duration = Duration::from_secs(1);
const SAVE_INTERVAL: Duration = Duration::from_secs(2);
const PERIODIC_SYNC_INTERVAL: Duration = Duration::from_secs(5 * 60);
const MAX_BALANCE: u64 = 60_000;
const SYNC_PATH: &str = "/dev/input/sync";
const BALANCE_PATH: &str = "/dev/input/balance";

#[derive(Serialize, Deserialize, Clone)]
struct Batch {
    id: String,
    delta: u64,
}

/// 디스크에 저장하는 값. 앱이 비정상 종료되어도 아직 서버에 못 보낸 입력이 남는다.
#[derive(Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct Persist {
    pending: u64,
    in_flight: Option<Batch>,
    server_balance: u64,
}

#[derive(Default)]
struct SyncData {
    in_flight: Option<Batch>,
    server_balance: u64,
    last_status: String,
}

pub struct InputState {
    /// 아직 서버로 묶지 않은 로컬 입력 횟수.
    pending: AtomicU64,
    dirty: AtomicBool,
    listening: AtomicBool,
    /// 서버 연결 확인 중에는 적립을 보류한다(입력을 세지 않는다).
    paused: AtomicBool,
    last_pulse_ms: AtomicU64,
    sync: Mutex<SyncData>,
    /// 동기화를 한 번에 하나만 실행한다.
    gate: Mutex<()>,
    file: Option<PathBuf>,
    server_url: String,
}

#[derive(Serialize, Clone, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InputSnapshot {
    /// 화면에 보이는 잔액 = 서버 잔액 + 전송 중 + 로컬 대기 (60,000 상한)
    pub count: u64,
    pub server_balance: u64,
    pub pending: u64,
    pub in_flight: u64,
    pub listening: bool,
    pub last_status: String,
}

#[derive(Deserialize)]
struct SyncResponse {
    balance: u64,
}

impl InputState {
    fn new(file: Option<PathBuf>, server_url: String) -> Self {
        let state = InputState {
            pending: AtomicU64::new(0),
            dirty: AtomicBool::new(false),
            listening: AtomicBool::new(false),
            paused: AtomicBool::new(true), // 첫 연결이 확인될 때까지 보류
            last_pulse_ms: AtomicU64::new(0),
            sync: Mutex::new(SyncData {
                last_status: "아직 동기화 안 함".into(),
                ..Default::default()
            }),
            gate: Mutex::new(()),
            file,
            server_url,
        };
        if let Some(saved) = state.file.as_ref().and_then(|f| fs::read_to_string(f).ok()) {
            if let Ok(p) = serde_json::from_str::<Persist>(&saved) {
                state.pending.store(p.pending, Ordering::Relaxed);
                let mut s = state.sync.lock().unwrap();
                s.in_flight = p.in_flight;
                s.server_balance = p.server_balance;
            }
        }
        state
    }

    pub(crate) fn is_paused(&self) -> bool {
        self.paused.load(Ordering::Relaxed)
    }

    pub(crate) fn set_paused(&self, paused: bool) {
        self.paused.store(paused, Ordering::Relaxed);
    }

    fn snapshot(&self) -> InputSnapshot {
        let pending = self.pending.load(Ordering::Relaxed);
        let s = self.sync.lock().unwrap();
        let in_flight = s.in_flight.as_ref().map_or(0, |b| b.delta);
        InputSnapshot {
            count: (s.server_balance + in_flight + pending).min(MAX_BALANCE),
            server_balance: s.server_balance,
            pending,
            in_flight,
            listening: self.listening.load(Ordering::Relaxed),
            last_status: s.last_status.clone(),
        }
    }

    /// 임시 파일에 쓴 뒤 바꿔치기해서 쓰는 도중 종료돼도 파일이 깨지지 않게 한다.
    fn save(&self) {
        let Some(path) = &self.file else { return };
        let persist = {
            let s = self.sync.lock().unwrap();
            Persist {
                pending: self.pending.load(Ordering::Relaxed),
                in_flight: s.in_flight.clone(),
                server_balance: s.server_balance,
            }
        };
        let Ok(text) = serde_json::to_string(&persist) else { return };
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let tmp = path.with_extension("json.tmp");
        if fs::write(&tmp, text).is_ok() {
            let _ = fs::rename(&tmp, path);
        }
    }

    /// 서버와 동기화한다. 전송 중이던 묶음이 있으면 같은 번호로 다시 보낸다.
    /// 보낼 것이 없으면 잔액만 읽어 온다.
    fn sync_now(&self, timeout: Duration) -> Result<(), String> {
        let _gate = self.gate.lock().unwrap();
        let agent = ureq::AgentBuilder::new().timeout(timeout).build();

        // 보낼 묶음 결정: 기존 전송 중 묶음 > 새 묶음 > 없음
        let batch = {
            let mut s = self.sync.lock().unwrap();
            if s.in_flight.is_none() {
                let delta = self.pending.swap(0, Ordering::Relaxed);
                if delta > 0 {
                    s.in_flight = Some(Batch { id: new_batch_id(), delta });
                }
            }
            s.in_flight.clone()
        };
        self.save(); // 보내기 전에 저장: 응답을 못 받고 꺼져도 같은 번호로 재전송된다.

        let result = match &batch {
            Some(b) => agent
                .post(&format!("{}{}", self.server_url, SYNC_PATH))
                .send_json(serde_json::json!({ "batchId": b.id, "delta": b.delta })),
            None => agent.get(&format!("{}{}", self.server_url, BALANCE_PATH)).call(),
        };

        let outcome = result
            .map_err(|e| e.to_string())
            .and_then(|r| r.into_json::<SyncResponse>().map_err(|e| e.to_string()));
        {
            let mut s = self.sync.lock().unwrap();
            match &outcome {
                Ok(r) => {
                    s.server_balance = r.balance;
                    s.in_flight = None;
                    s.last_status = match &batch {
                        Some(b) => format!("동기화 완료 (+{})", b.delta),
                        None => "동기화 완료".into(),
                    };
                }
                Err(e) => s.last_status = format!("동기화 실패: {e}"),
            }
        }
        self.dirty.store(true, Ordering::Relaxed);
        outcome.map(|_| ())
    }
}

fn new_batch_id() -> String {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let random = RandomState::new().build_hasher().finish();
    format!("{nanos:x}-{random:x}")
}

pub(crate) fn server_url() -> String {
    std::env::var("KANT_SERVER_URL")
        .unwrap_or_else(|_| "http://127.0.0.1:3001".into())
        .trim_end_matches('/')
        .to_string()
}

#[tauri::command]
pub fn get_input_state(state: tauri::State<'_, Arc<InputState>>) -> InputSnapshot {
    state.snapshot()
}

/// 상자 개봉·전투 시작 직전에 호출한다(지금은 관리 창의 버튼에서 호출).
#[tauri::command]
pub async fn sync_input_now(
    app: AppHandle,
    state: tauri::State<'_, Arc<InputState>>,
) -> Result<InputSnapshot, String> {
    let state = Arc::clone(&state);
    let worker = Arc::clone(&state);
    let result = tauri::async_runtime::spawn_blocking(move || worker.sync_now(Duration::from_secs(5)))
        .await
        .map_err(|e| e.to_string())?;
    let snap = state.snapshot();
    let _ = app.emit_to("main", "input-count", snap.clone());
    result.map(|_| snap)
}

pub fn start(app: &AppHandle) {
    let file = app.path().app_data_dir().ok().map(|d| d.join("input-state.json"));
    let state = Arc::new(InputState::new(file, server_url()));
    app.manage(Arc::clone(&state));
    spawn_saver(Arc::clone(&state));
    spawn_syncer(Arc::clone(&state));
    spawn_reporter(app.clone(), Arc::clone(&state));
    spawn_listener(app.clone(), state);
}

/// 앱 종료 직전: 남은 입력을 서버로 보내고 저장한다. 서버가 안 되면 로컬 파일에 남는다.
pub fn flush_on_exit(app: &AppHandle) {
    if let Some(state) = app.try_state::<Arc<InputState>>() {
        let _ = state.sync_now(Duration::from_secs(2));
        state.save();
    }
}

/// 입력 한 번을 기록한다. 호출 빈도가 높으므로 원자 연산과 가벼운 간격 검사만 한다.
fn record(app: &AppHandle, state: &InputState, epoch: Instant) {
    if state.paused.load(Ordering::Relaxed) {
        return;
    }
    state.pending.fetch_add(1, Ordering::Relaxed);
    state.dirty.store(true, Ordering::Relaxed);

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

/// 바뀐 값만 2초마다 디스크에 저장한다.
fn spawn_saver(state: Arc<InputState>) {
    thread::spawn(move || loop {
        thread::sleep(SAVE_INTERVAL);
        if state.dirty.swap(false, Ordering::Relaxed) {
            state.save();
        }
    });
}

/// 시작 직후 한 번(남은 전송분 재전송·잔액 읽기), 이후 5분마다 느슨하게 동기화한다.
fn spawn_syncer(state: Arc<InputState>) {
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(1));
        loop {
            let _ = state.sync_now(Duration::from_secs(5));
            thread::sleep(PERIODIC_SYNC_INTERVAL);
        }
    });
}

/// 1초마다, 값이 바뀌었고 관리 창이 보일 때만 화면에 보낸다(숨겨진 동안은 갱신하지 않음).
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
            if last_sent.as_ref() != Some(&snap) {
                let _ = app.emit_to("main", "input-count", snap.clone());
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
