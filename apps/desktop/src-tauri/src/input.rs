//! 전역 입력 횟수 집계와 서버 동기화.
//!
//! - OS 이벤트로 받아 **횟수만** 센다. 키 내용·문자열은 읽지도 저장하지도 않는다.
//! - 입력마다 화면 갱신·네트워크·디스크 쓰기를 하지 않는다. 횟수는 원자 카운터에만 쌓는다.
//!   디스크에는 2초마다(바뀌었을 때만) 반영한다. 화면에는 입력이 들어오면 리포터를 깨워 바로 보내되, 최대 50ms 간격으로 묶는다(바뀌었을 때만).
//! - 서버에는 쓸 때만 보낸다: 로그인 직후, 직접 로그아웃, 앱 종료, 그리고 `sync_input_now`(상자 개봉 등 입력 소모 직전 호출 예정). 주기 동기화는 없다.
//!   전송은 묶음 번호(batch_id)를 붙여 재전송해도 서버가 한 번만 더한다.

use std::{
    collections::hash_map::RandomState,
    fs,
    hash::{BuildHasher, Hasher},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex, OnceLock,
    },
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

/// 대표 캐릭터 반응 이벤트의 최소 간격.
const PULSE_MIN_INTERVAL_MS: u64 = 60;
/// 화면 갱신 최소 간격(초당 최대 20번).
const REPORT_MIN_INTERVAL: Duration = Duration::from_millis(50);
/// 입력 신호 없이 값이 바뀐 경우(동기화 결과 등)를 놓치지 않기 위한 느린 확인 주기.
const REPORT_FALLBACK: Duration = Duration::from_secs(1);
const SAVE_INTERVAL: Duration = Duration::from_secs(2);
const MAX_BALANCE: u64 = 60_000;
const SYNC_PATH: &str = "/input/sync";
const BALANCE_PATH: &str = "/input/balance";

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
    /// 로그인한 계정이 있을 때만 true. false 면 입력을 세지 않는다.
    active: AtomicBool,
    /// 지금 적립 중인 계정 id.
    account: Mutex<Option<String>>,
    last_pulse_ms: AtomicU64,
    sync: Mutex<SyncData>,
    /// 동기화를 한 번에 하나만 실행한다.
    gate: Mutex<()>,
    /// 지금 계정의 저장 파일(계정마다 다르다). 로그인 전에는 None.
    file: Mutex<Option<PathBuf>>,
    server_url: String,
    /// 화면 리포터 스레드. 입력이 들어오면 깨운다.
    reporter: OnceLock<thread::Thread>,
    /// 대표 캐릭터 반응 신호 스레드. 훅 콜백이 창 IPC 로 막히지 않도록 신호만 넘긴다.
    pulser: OnceLock<thread::Thread>,
    pulse_pending: AtomicBool,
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
    fn new(server_url: String) -> Self {
        InputState {
            pending: AtomicU64::new(0),
            dirty: AtomicBool::new(false),
            listening: AtomicBool::new(false),
            paused: AtomicBool::new(true), // 첫 연결이 확인될 때까지 보류
            active: AtomicBool::new(false),
            account: Mutex::new(None),
            last_pulse_ms: AtomicU64::new(0),
            sync: Mutex::new(SyncData {
                last_status: "로그인 필요".into(),
                ..Default::default()
            }),
            gate: Mutex::new(()),
            file: Mutex::new(None),
            server_url,
            reporter: OnceLock::new(),
            pulser: OnceLock::new(),
            pulse_pending: AtomicBool::new(false),
        }
    }

    /// 화면 리포터를 깨운다(입력 스레드를 막지 않는 unpark 한 번).
    fn wake_reporter(&self) {
        if let Some(t) = self.reporter.get() {
            t.unpark();
        }
    }

    /// 로그인한 계정으로 적립을 시작한다. 그 계정의 저장 파일을 읽는다.
    fn activate(&self, account_id: &str, file: Option<PathBuf>) {
        let _gate = self.gate.lock().unwrap();
        let mut file_guard = self.file.lock().unwrap();
        let persist = file
            .as_ref()
            .and_then(|f| fs::read_to_string(f).ok())
            .and_then(|t| serde_json::from_str::<Persist>(&t).ok())
            .unwrap_or_default();
        self.pending.store(persist.pending, Ordering::Relaxed);
        {
            let mut s = self.sync.lock().unwrap();
            s.in_flight = persist.in_flight;
            s.server_balance = persist.server_balance;
            s.last_status = "아직 동기화 안 함".into();
        }
        *file_guard = file;
        *self.account.lock().unwrap() = Some(account_id.to_string());
        self.dirty.store(true, Ordering::Relaxed);
        self.active.store(true, Ordering::Relaxed);
    }

    /// 적립을 멈추고 메모리 카운터를 비운다. `discard` 면 미전송 입력과 계정 파일을 버린다.
    fn deactivate(&self, discard: bool) {
        self.active.store(false, Ordering::Relaxed);
        let _gate = self.gate.lock().unwrap();
        if !discard {
            self.save();
        }
        let mut file_guard = self.file.lock().unwrap();
        if discard {
            if let Some(f) = file_guard.as_ref() {
                let _ = fs::remove_file(f);
            }
        }
        *file_guard = None;
        self.pending.store(0, Ordering::Relaxed);
        {
            let mut s = self.sync.lock().unwrap();
            *s = SyncData { last_status: "로그인 필요".into(), ..Default::default() };
        }
        *self.account.lock().unwrap() = None;
        self.dirty.store(true, Ordering::Relaxed);
    }

    pub(crate) fn is_active(&self) -> bool {
        self.active.load(Ordering::Relaxed)
    }

    /// 입력을 세어도 되는지(로그인 상태이고 서버 연결이 확인된 때).
    fn accepting(&self) -> bool {
        should_accept(self.active.load(Ordering::Relaxed), self.paused.load(Ordering::Relaxed))
    }

    pub(crate) fn is_paused(&self) -> bool {
        self.paused.load(Ordering::Relaxed)
    }

    pub(crate) fn set_paused(&self, paused: bool) {
        self.paused.store(paused, Ordering::Relaxed);
    }

    /// 서버가 알려 준 잔액으로 맞춘다(상자 개봉 후).
    pub(crate) fn set_server_balance(&self, balance: u64) -> InputSnapshot {
        self.sync.lock().unwrap().server_balance = balance;
        self.dirty.store(true, Ordering::Relaxed);
        self.snapshot()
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
        let file_guard = self.file.lock().unwrap();
        let Some(path) = file_guard.as_ref() else { return };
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
    fn sync_now(&self, session: &(String, String), timeout: Duration) -> Result<(), SyncError> {
        let _gate = self.gate.lock().unwrap();
        if self.account.lock().unwrap().as_deref() != Some(session.0.as_str()) {
            return Err(SyncError::Other("로그인 필요".into()));
        }
        let bearer = format!("Bearer {}", session.1);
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
                .set("Authorization", &bearer)
                .send_json(serde_json::json!({ "batchId": b.id, "delta": b.delta })),
            None => agent
                .get(&format!("{}{}", self.server_url, BALANCE_PATH))
                .set("Authorization", &bearer)
                .call(),
        };

        let outcome = result
            .map_err(|e| match e {
                ureq::Error::Status(401, _) => SyncError::Unauthorized,
                other => SyncError::Other(other.to_string()),
            })
            .and_then(|r| r.into_json::<SyncResponse>().map_err(|e| SyncError::Other(e.to_string())));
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
                Err(SyncError::Unauthorized) => s.last_status = "세션이 끊겼습니다".into(),
                Err(SyncError::Other(e)) => s.last_status = format!("동기화 실패: {e}"),
            }
        }
        self.dirty.store(true, Ordering::Relaxed);
        outcome.map(|_| ())
    }
}

pub(crate) enum SyncError {
    /// 서버가 401 session_invalid 를 줬다.
    Unauthorized,
    Other(String),
}

impl std::fmt::Display for SyncError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SyncError::Unauthorized => write!(f, "세션이 끊겼습니다"),
            SyncError::Other(e) => write!(f, "{e}"),
        }
    }
}

/// 입력을 세어도 되는지: 로그인 상태이고 연결 확인 중이 아닐 때만.
fn should_accept(active: bool, paused: bool) -> bool {
    active && !paused
}

/// 계정별 저장 파일 경로. 계정 id 에서 파일명에 쓸 수 없는 글자는 `_` 로 바꾼다.
fn account_file(dir: &std::path::Path, account_id: &str) -> PathBuf {
    let safe: String = account_id
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' })
        .collect();
    dir.join(format!("input-{safe}.json"))
}

/// 401 이면 세션이 끊긴 것이므로 미전송 입력을 버려야 한다.
fn should_discard_on(err: &SyncError) -> bool {
    matches!(err, SyncError::Unauthorized)
}

pub(crate) fn new_batch_id() -> String {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_nanos());
    let random = RandomState::new().build_hasher().finish();
    format!("{nanos:x}-{random:x}")
}

/// 서버 주소: 실행 시 `KANT_SERVER_URL` → 빌드 시 `KANT_DEFAULT_SERVER_URL` → 로컬 개발 서버.
pub(crate) fn server_url() -> String {
    resolve_server_url(std::env::var("KANT_SERVER_URL").ok(), option_env!("KANT_DEFAULT_SERVER_URL"))
}

fn resolve_server_url(runtime: Option<String>, build_default: Option<&str>) -> String {
    runtime
        .filter(|s| !s.trim().is_empty())
        .or_else(|| build_default.filter(|s| !s.trim().is_empty()).map(String::from))
        .unwrap_or_else(|| "http://127.0.0.1:3001".into())
        .trim_end_matches('/')
        .to_string()
}

#[tauri::command]
pub fn get_input_state(state: tauri::State<'_, Arc<InputState>>) -> InputSnapshot {
    state.snapshot()
}

/// 현재 로그인 세션으로 동기화한다. 401 이면 세션 끊김 처리(미전송 폐기·로그아웃 상태)를 한다.
fn sync_with_session(app: &AppHandle, state: &InputState, timeout: Duration) -> Result<(), String> {
    let Some(session) = crate::auth::current_session(app) else {
        return Err("로그인 필요".into());
    };
    match state.sync_now(&session, timeout) {
        Ok(()) => Ok(()),
        Err(e) => {
            if should_discard_on(&e) {
                crate::auth::session_invalid(app, &session.1);
            }
            Err(e.to_string())
        }
    }
}

/// 상자 개봉·전투 시작 직전에 호출한다(지금은 관리 창의 버튼에서 호출).
#[tauri::command]
pub async fn sync_input_now(
    app: AppHandle,
    state: tauri::State<'_, Arc<InputState>>,
) -> Result<InputSnapshot, String> {
    sync_input_now_inner(app, Arc::clone(&state)).await
}

/// 게임 창과(상자 칸이 열려 있으면) 대표 창에 입력 수를 보낸다.
pub fn emit_count(app: &AppHandle, snap: &InputSnapshot) {
    let _ = app.emit_to("main", "input-count", snap.clone());
    if crate::pet::wants_count() {
        let _ = app.emit_to("pet", "input-count", snap.clone());
    }
}

pub async fn sync_input_now_inner(app: AppHandle, state: Arc<InputState>) -> Result<InputSnapshot, String> {
    let worker = Arc::clone(&state);
    let app2 = app.clone();
    let result = tauri::async_runtime::spawn_blocking(move || sync_with_session(&app2, &worker, Duration::from_secs(5)))
        .await
        .map_err(|e| e.to_string())?;
    let snap = state.snapshot();
    emit_count(&app, &snap);
    result.map(|_| snap)
}

pub fn start(app: &AppHandle) {
    let state = Arc::new(InputState::new(server_url()));
    // 예전의 계정 구분 없는 입력 파일은 더 이상 읽지 않는다.
    if let Ok(dir) = app.path().app_data_dir() {
        let _ = fs::remove_file(dir.join("input-state.json"));
    }
    app.manage(Arc::clone(&state));
    spawn_saver(Arc::clone(&state));
    spawn_reporter(app.clone(), Arc::clone(&state));
    spawn_pulser(app.clone(), Arc::clone(&state));
    spawn_listener(app.clone(), state);
}

/// 로그인 직후: 그 계정의 파일을 읽고, 남은 전송분 재전송·서버 잔액 조회를 백그라운드에서 한다.
pub fn activate(app: &AppHandle, account_id: &str) {
    let Some(state) = app.try_state::<Arc<InputState>>().map(|s| Arc::clone(&*s)) else { return };
    let file = app.path().app_data_dir().ok().map(|d| account_file(&d, account_id));
    state.activate(account_id, file);
    spawn_syncer(app.clone(), state, account_id.to_string());
}

/// 로그아웃·세션 끊김: 적립을 멈추고 메모리를 비운다. `discard` 면 미전송 입력을 버린다.
pub fn deactivate(app: &AppHandle, discard: bool) {
    if let Some(state) = app.try_state::<Arc<InputState>>() {
        state.deactivate(discard);
    }
}

/// 직접 로그아웃 직전: 남은 입력을 그 계정으로 보낸다(실패해도 진행).
pub fn flush_before_logout(app: &AppHandle) {
    if let Some(state) = app.try_state::<Arc<InputState>>() {
        let _ = sync_with_session(app, &state, Duration::from_secs(3));
    }
}

/// 앱 종료 직전: 로그인 상태면 남은 입력을 서버로 보내고 저장한다. 서버가 안 되면 로컬 파일에 남는다.
pub fn flush_on_exit(app: &AppHandle) {
    if let Some(state) = app.try_state::<Arc<InputState>>() {
        if let Some(session) = crate::auth::current_session(app) {
            let _ = state.sync_now(&session, Duration::from_secs(2));
        }
        state.save();
    }
}

/// 입력 한 번을 기록한다. 호출 빈도가 높으므로 원자 연산과 가벼운 간격 검사만 한다.
fn record(_app: &AppHandle, state: &InputState, epoch: Instant) {
    record_n(state, epoch, 1);
}

/// 프런트가 한 번에 보내는 키 횟수의 상한.
const MAX_OWN_KEYS_PER_CALL: u64 = 50;

fn clamp_own_keys(n: u64) -> u64 {
    n.min(MAX_OWN_KEYS_PER_CALL)
}

static EPOCH: OnceLock<Instant> = OnceLock::new();

/// 자기 창(게임 창·대표 창)에서 센 키 횟수를 받는다. 키 내용은 받지 않는다(횟수만).
/// 훅이 자기 창 키를 못 받으므로 화면이 센다. 프런트가 최대 50ms 마다 묶어서 보낸다.
#[tauri::command]
pub fn count_own_keys(state: tauri::State<'_, Arc<InputState>>, n: u64) {
    let n = clamp_own_keys(n);
    if n == 0 {
        return;
    }
    #[cfg(windows)]
    crate::win::note_ui_keys(n);
    record_n(&state, *EPOCH.get_or_init(Instant::now), n);
}

fn record_n(state: &InputState, epoch: Instant, n: u64) {
    if !state.accepting() {
        return;
    }
    state.pending.fetch_add(n, Ordering::Relaxed);
    state.dirty.store(true, Ordering::Relaxed);
    state.wake_reporter();

    let now = epoch.elapsed().as_millis() as u64;
    let last = state.last_pulse_ms.load(Ordering::Relaxed);
    if now.saturating_sub(last) >= PULSE_MIN_INTERVAL_MS
        && state
            .last_pulse_ms
            .compare_exchange(last, now, Ordering::Relaxed, Ordering::Relaxed)
            .is_ok()
    {
        // 훅 콜백(입력 스레드)에서 창 IPC 를 하지 않는다: 웹뷰가 바쁠 때 콜백이 늦으면 Windows 가 훅을 떼거나 입력을 놓칠 수 있다.
        state.pulse_pending.store(true, Ordering::Relaxed);
        if let Some(t) = state.pulser.get() {
            t.unpark();
        }
    }
}

/// 반응 신호를 입력 스레드 밖에서 대표 창으로 보낸다.
fn spawn_pulser(app: AppHandle, state: Arc<InputState>) {
    let handle = thread::spawn({
        let state = Arc::clone(&state);
        move || loop {
            thread::park_timeout(REPORT_FALLBACK);
            if state.pulse_pending.swap(false, Ordering::Relaxed) {
                let _ = app.emit_to("pet", "input-pulse", ());
            }
        }
    });
    let _ = state.pulser.set(handle.thread().clone());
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

/// 로그인 직후 한 번만 동기화한다(남은 전송분 재전송·잔액 읽기). 주기 동기화는 하지 않는다.
fn spawn_syncer(app: AppHandle, state: Arc<InputState>, account_id: String) {
    thread::spawn(move || {
        thread::sleep(Duration::from_millis(300));
        if state.account.lock().unwrap().as_deref() == Some(account_id.as_str()) {
            let _ = sync_with_session(&app, &state, Duration::from_secs(5));
        }
    });
}

/// 마지막으로 보낸 뒤 50ms 안이면 남은 시간을, 아니면 0(지금 보냄)을 돌려준다.
fn report_delay(since_last_send: Option<Duration>) -> Duration {
    match since_last_send {
        Some(e) if e < REPORT_MIN_INTERVAL => REPORT_MIN_INTERVAL - e,
        _ => Duration::ZERO,
    }
}

/// 입력이 들어오면 깨어나 바로(최대 50ms 간격으로 묶어) 보낸다. 값이 바뀌었을 때만 보낸다.
/// 게임 창은 보일 때만, 대표 창은 상자 칸이 열려 있을 때만. 입력이 없으면 1초 확인 외에는 잠든다.
fn spawn_reporter(app: AppHandle, state: Arc<InputState>) {
    let handle = thread::spawn({
        let state = Arc::clone(&state);
        move || {
            let mut last_main: Option<InputSnapshot> = None;
            let mut last_pet: Option<InputSnapshot> = None;
            let mut last_send: Option<Instant> = None;
            loop {
                thread::park_timeout(REPORT_FALLBACK);
                let wait = report_delay(last_send.map(|t| t.elapsed()));
                if !wait.is_zero() {
                    thread::sleep(wait);
                }
                let main_visible = app
                    .get_webview_window("main")
                    .and_then(|w| w.is_visible().ok())
                    .unwrap_or(false);
                let pet_wants = crate::pet::wants_count();
                if !main_visible && !pet_wants {
                    continue;
                }
                let snap = state.snapshot();
                let mut sent = false;
                if main_visible && last_main.as_ref() != Some(&snap) {
                    let _ = app.emit_to("main", "input-count", snap.clone());
                    last_main = Some(snap.clone());
                    sent = true;
                }
                if pet_wants && last_pet.as_ref() != Some(&snap) {
                    let _ = app.emit_to("pet", "input-count", snap.clone());
                    last_pet = Some(snap);
                    sent = true;
                }
                if sent {
                    last_send = Some(Instant::now());
                }
            }
        }
    });
    let _ = state.reporter.set(handle.thread().clone());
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
        let epoch = *EPOCH.get_or_init(Instant::now);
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
                            // macOS 탭은 자기 앱 키도 받으므로 화면 쪽 세기(count_own_keys)는 Windows 에서만 켠다.
                            if event.get_integer_value_field(EventField::KEYBOARD_EVENT_AUTOREPEAT) == 0 {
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

/// Windows: 저수준 훅(`win.rs`). 콜백은 `record`(원자 카운터와 반응 신호)만 부른다.
#[cfg(windows)]
fn spawn_listener(app: AppHandle, state: Arc<InputState>) {
    let epoch = *EPOCH.get_or_init(Instant::now);
    let (app_cb, state_cb, state_l) = (app, Arc::clone(&state), state);
    crate::win::spawn_input_hook(
        move || record(&app_cb, &state_cb, epoch),
        move |on| state_l.listening.store(on, Ordering::Relaxed),
    );
}

/// macOS·Windows 외(개발용 Linux 등)는 지원하지 않는다.
#[cfg(not(any(target_os = "macos", windows)))]
fn spawn_listener(_app: AppHandle, _state: Arc<InputState>) {}

#[cfg(test)]
mod tests {
    /// 실네트워크 시험(수동): ureq 가 https 에서 동작하는가.
    #[test]
    #[ignore]
    fn live_https_get() {
        let res = ureq::get("https://example.com").timeout(Duration::from_secs(10)).call().unwrap();
        assert_eq!(res.status(), 200);
    }

    #[test]
    fn own_keys_are_clamped() {
        assert_eq!(clamp_own_keys(0), 0);
        assert_eq!(clamp_own_keys(7), 7);
        assert_eq!(clamp_own_keys(50), 50);
        assert_eq!(clamp_own_keys(51), 50);
        assert_eq!(clamp_own_keys(u64::MAX), 50);
    }

    #[test]
    fn server_url_priority() {
        assert_eq!(resolve_server_url(None, None), "http://127.0.0.1:3001");
        assert_eq!(resolve_server_url(None, Some("https://a.example/")), "https://a.example");
        assert_eq!(resolve_server_url(Some("http://b:1/".into()), Some("https://a.example")), "http://b:1");
        assert_eq!(resolve_server_url(Some("".into()), Some("https://a.example")), "https://a.example");
    }

    use super::*;
    use std::path::Path;

    #[test]
    fn report_delay_coalesces_to_50ms() {
        assert_eq!(report_delay(None), Duration::ZERO);
        assert_eq!(report_delay(Some(Duration::from_millis(50))), Duration::ZERO);
        assert_eq!(report_delay(Some(Duration::from_millis(80))), Duration::ZERO);
        assert_eq!(report_delay(Some(Duration::from_millis(0))), Duration::from_millis(50));
        assert_eq!(report_delay(Some(Duration::from_millis(20))), Duration::from_millis(30));
    }

    #[test]
    fn file_is_per_account() {
        let dir = Path::new("/data");
        assert_ne!(account_file(dir, "a1"), account_file(dir, "b2"));
        assert_eq!(account_file(dir, "a1"), Path::new("/data/input-a1.json"));
        // 경로 구분자 등은 파일명에 들어가지 않는다.
        assert_eq!(account_file(dir, "../x/y"), Path::new("/data/input-___x_y.json"));
    }

    #[test]
    fn unauthorized_discards_pending() {
        assert!(should_discard_on(&SyncError::Unauthorized));
        assert!(!should_discard_on(&SyncError::Other("timeout".into())));
    }

    #[test]
    fn no_accrual_before_login_or_while_paused() {
        assert!(!should_accept(false, false));
        assert!(!should_accept(false, true));
        assert!(!should_accept(true, true));
        assert!(should_accept(true, false));
    }

    fn temp_dir(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!("kant-input-test-{}-{name}", std::process::id()))
    }

    #[test]
    fn activate_switches_files_and_deactivate_clears() {
        let dir = temp_dir("switch");
        let st = InputState::new("http://127.0.0.1:1".into());
        st.activate("a", Some(account_file(&dir, "a")));
        assert!(st.is_active());
        st.pending.store(5, Ordering::Relaxed);
        st.deactivate(false); // 보존: 계정 a 파일에 남는다
        assert!(!st.is_active());
        assert_eq!(st.snapshot().count, 0);

        st.activate("b", Some(account_file(&dir, "b")));
        assert_eq!(st.snapshot().count, 0); // 다른 계정은 a 의 입력을 보지 않는다
        st.deactivate(false);

        st.activate("a", Some(account_file(&dir, "a")));
        assert_eq!(st.pending.load(Ordering::Relaxed), 5);
        st.deactivate(true); // 세션 끊김: 버린다
        assert!(!account_file(&dir, "a").exists());
        st.activate("a", Some(account_file(&dir, "a")));
        assert_eq!(st.pending.load(Ordering::Relaxed), 0);
        st.deactivate(false);
        let _ = fs::remove_dir_all(&dir);
    }
}
