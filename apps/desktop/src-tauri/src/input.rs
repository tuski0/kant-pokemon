//! 전역 입력 횟수 집계와 서버 동기화.
//!
//! - OS 이벤트로 받아 **횟수만** 센다. 키 내용·문자열은 읽지도 저장하지도 않는다.
//! - 입력마다 화면 갱신·네트워크·디스크 쓰기를 하지 않는다. 횟수는 원자 카운터에만 쌓는다.
//!   디스크에는 2초마다(바뀌었을 때만) 반영한다. 화면에는 입력이 들어오면 리포터를 깨워 바로 보내되, 최대 50ms 간격으로 묶는다(바뀌었을 때만).
//! - 서버에는 쓸 때만 보낸다: 로그인 직후, 직접 로그아웃, 앱 종료, 그리고 `sync_input_now`(상자 개봉 등 입력 소모 직전 호출 예정). 주기 동기화는 없다.
//!   전송은 액션 큐(`actions.rs`)로 한다: 로컬 입력을 `input.sync` 액션(순서 번호 seq)으로 옮겨 쌓고,
//!   번호 순서대로 보낸다. 재전송해도 서버가 같은 번호는 한 번만 처리한다.

use std::{
    fs,
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Arc, Mutex, OnceLock,
    },
    thread,
    time::{Duration, Instant},
};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};

use crate::actions::{HttpTransport, Queue, Transport, TxError, KIND_BOX_GIFT, KIND_BOX_OPEN, KIND_INPUT_SYNC};

/// 대표 캐릭터 반응 이벤트의 최소 간격.
const PULSE_MIN_INTERVAL_MS: u64 = 60;
/// 화면 갱신 최소 간격(초당 최대 20번).
const REPORT_MIN_INTERVAL: Duration = Duration::from_millis(50);
/// 입력 신호 없이 값이 바뀐 경우(동기화 결과 등)를 놓치지 않기 위한 느린 확인 주기.
const REPORT_FALLBACK: Duration = Duration::from_secs(1);
const SAVE_INTERVAL: Duration = Duration::from_secs(2);
const MAX_BALANCE: u64 = 60_000;
/// 응답을 못 받았을 때 같은 번호로 다시 보내기 전 대기.
const RETRY_DELAY: Duration = Duration::from_millis(500);

/// 0.1.0 이하의 묶음(업그레이드 직후 한 번만 예전 경로로 보내고 비운다).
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
    /// 예전 버전이 남긴 전송 중 묶음(읽기만 하고 다시 쓰지 않는다).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    in_flight: Option<Batch>,
    #[serde(default)]
    queue: Queue,
    server_balance: u64,
}

#[derive(Default)]
struct SyncData {
    /// 예전 버전이 남긴 묶음. 첫 동기화에서 `/input/sync` 로 보내고 비운다.
    legacy: Option<Batch>,
    queue: Queue,
    /// 이번 로그인에서 서버의 `lastSeq` 와 번호를 맞췄는지.
    ready: bool,
    server_balance: u64,
    last_status: String,
}

/// 큐를 어떻게 돌릴지.
#[derive(Clone, PartialEq, Eq)]
enum Plan {
    /// 로컬 입력을 큐에 넣고 보낸다. 보낼 것이 없으면 잔액만 읽는다.
    Sync,
    /// 로컬 입력을 큐에 넣고 보낸다(로그아웃·종료용, 잔액 조회 없음).
    Flush,
    /// 입력 → 상자 개봉 순으로 큐에 넣고 보낸다. 앞서 못 끝낸 개봉이 있으면 그것을 다시 보낸다.
    BoxOpen,
    /// 입력 → 친구(서버 계정 id)의 상자 대신 열기 순으로 큐에 넣고 보낸다. 앞서 못 끝낸 것이 있으면 그것을 다시 보낸다.
    BoxGift(String),
}

/// 액션 하나의 처리 결과.
pub(crate) struct Done {
    pub kind: String,
    /// 성공이면 서버 result, 처리 결과로서의 실패(또는 버려진 액션)면 오류 코드.
    pub outcome: Result<Value, String>,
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
    /// 아직 친구에게 알리지 않은 입력 횟수(친구 창 흔들기용, 숫자 하나뿐). 연결 스레드가 0.5초마다 꺼내 보낸다.
    shake: AtomicU64,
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
            shake: AtomicU64::new(0),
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
            s.legacy = persist.in_flight;
            s.queue = persist.queue;
            s.ready = false;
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
        self.shake.store(0, Ordering::Relaxed);
        {
            let mut s = self.sync.lock().unwrap();
            *s = SyncData { last_status: "로그인 필요".into(), ..Default::default() };
        }
        *self.account.lock().unwrap() = None;
        self.dirty.store(true, Ordering::Relaxed);
    }

    /// 친구에게 알릴 입력 횟수를 꺼내고 0으로 되돌린다(횟수만, 내용 없음).
    pub(crate) fn take_shake(&self) -> u64 {
        self.shake.swap(0, Ordering::Relaxed)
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

    pub(crate) fn snapshot(&self) -> InputSnapshot {
        let s = self.sync.lock().unwrap();
        // 입력이 큐로 옮겨지는 순간(같은 잠금 안)과 겹치지 않게 잠근 뒤에 읽는다.
        let pending = self.pending.load(Ordering::Relaxed);
        let in_flight = s.legacy.as_ref().map_or(0, |b| b.delta) + s.queue.in_flight();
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
                in_flight: s.legacy.clone(),
                queue: s.queue.clone(),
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

    /// 로컬 입력을 `input.sync` 액션으로 옮긴다. 옮기는 순간(카운터 비우기 + 큐에 넣기)이 한 잠금 안이라
    /// 입력이 두 번 세어지거나 사라지지 않는다.
    fn enqueue_input(&self) {
        let mut s = self.sync.lock().unwrap();
        let delta = self.pending.swap(0, Ordering::Relaxed);
        if delta > 0 {
            s.queue.push(KIND_INPUT_SYNC, serde_json::json!({ "delta": delta }));
        }
    }

    /// 이번 로그인의 첫 전송 전에: 예전 묶음을 보내고, 서버 `lastSeq` 로 큐 번호를 맞춘다.
    fn ensure_ready(&self, tx: &mut dyn Transport) -> Result<(), SyncError> {
        if self.sync.lock().unwrap().ready {
            return Ok(());
        }
        let legacy = self.sync.lock().unwrap().legacy.clone();
        if let Some(b) = legacy {
            match tx.legacy_sync(&b.id, b.delta) {
                Ok(balance) => {
                    let mut s = self.sync.lock().unwrap();
                    s.server_balance = balance;
                    s.legacy = None;
                }
                // 서버가 받을 수 없는 묶음(4xx)은 버린다. 계속 막히지 않게.
                Err(TxError::Status(code, _)) if (400..500).contains(&code) => {
                    self.sync.lock().unwrap().legacy = None;
                }
                Err(e) => return Err(e.into()),
            }
            self.save();
        }
        let last = tx.last_seq()?;
        {
            let mut s = self.sync.lock().unwrap();
            s.queue.reconcile(last);
            s.ready = true;
        }
        self.save();
        Ok(())
    }

    /// 같은 번호로 보낸다. 응답을 못 받으면(네트워크) `retries` 번까지 다시 보낸다.
    fn post_with_retry(&self, tx: &mut dyn Transport, a: &crate::actions::Action, retries: u32) -> Result<Value, TxError> {
        let mut left = retries;
        loop {
            match tx.post(a) {
                Err(TxError::Network) if left > 0 => {
                    left -= 1;
                    thread::sleep(RETRY_DELAY);
                }
                other => return other,
            }
        }
    }

    /// 큐를 번호 순서대로 한 번에 하나씩 비운다. 네트워크 오류·세션 끊김이면 멈추고 남은 액션은 큐(파일)에 둔다.
    fn drain(&self, account: &str, tx: &mut dyn Transport, plan: Plan, retries: u32) -> Result<Vec<Done>, SyncError> {
        let _gate = self.gate.lock().unwrap();
        if self.account.lock().unwrap().as_deref() != Some(account) {
            return Err(SyncError::Other("로그인 필요".into()));
        }
        let result = self.drain_locked(tx, plan, retries);
        {
            let mut s = self.sync.lock().unwrap();
            match &result {
                Ok(done) => {
                    s.last_status = if done.is_empty() { "동기화 완료".into() } else { format!("동기화 완료 ({}건)", done.len()) };
                }
                Err(SyncError::Unauthorized) => s.last_status = "세션이 끊겼습니다".into(),
                Err(SyncError::Other(e)) => s.last_status = format!("동기화 실패: {e}"),
            }
        }
        self.save();
        self.dirty.store(true, Ordering::Relaxed);
        result
    }

    fn drain_locked(&self, tx: &mut dyn Transport, plan: Plan, retries: u32) -> Result<Vec<Done>, SyncError> {
        self.ensure_ready(tx)?;
        match &plan {
            Plan::Sync | Plan::Flush => self.enqueue_input(),
            Plan::BoxGift(target) => {
                let mut s = self.sync.lock().unwrap();
                // 앞서 응답을 못 받은 대신 열기가 큐에 남아 있으면 새로 넣지 않고 그것을 다시 보낸다.
                if !s.queue.has_kind(KIND_BOX_GIFT) {
                    let delta = self.pending.swap(0, Ordering::Relaxed);
                    if delta > 0 {
                        s.queue.push(KIND_INPUT_SYNC, serde_json::json!({ "delta": delta }));
                    }
                    s.queue.push(KIND_BOX_GIFT, serde_json::json!({ "targetId": target }));
                }
            }
            Plan::BoxOpen => {
                let mut s = self.sync.lock().unwrap();
                // 앞서 응답을 못 받은 개봉이 큐에 남아 있으면 새로 넣지 않고 그것을 다시 보낸다.
                if !s.queue.has_kind(KIND_BOX_OPEN) {
                    let delta = self.pending.swap(0, Ordering::Relaxed);
                    if delta > 0 {
                        s.queue.push(KIND_INPUT_SYNC, serde_json::json!({ "delta": delta }));
                    }
                    s.queue.push(KIND_BOX_OPEN, serde_json::json!({}));
                }
            }
        }
        self.save(); // 보내기 전에 저장: 응답을 못 받고 꺼져도 같은 번호로 재전송된다.

        let mut done = Vec::new();
        let mut regapped = false;
        loop {
            let Some(action) = self.sync.lock().unwrap().queue.front().cloned() else { break };
            match self.post_with_retry(tx, &action, retries) {
                Ok(body) => {
                    regapped = false;
                    let outcome = self.apply_response(&action, &body)?;
                    done.push(Done { kind: action.kind.clone(), outcome });
                }
                Err(TxError::Status(409, code)) if code == "seq_gap" && !regapped => {
                    // 앞 번호가 빠졌다: 서버 번호를 다시 받아 맞춘 뒤 같은 액션을 다시 보낸다.
                    regapped = true;
                    let last = tx.last_seq()?;
                    self.sync.lock().unwrap().queue.reconcile(last);
                }
                Err(TxError::Status(status, code))
                    if (status == 409 && code == "seq_conflict")
                        || (status == 400 && (code == "invalid_request" || code == "unknown_kind")) =>
                {
                    // 서버가 받을 수 없는 액션: 버리고 오류로 알린다(로그에는 번호와 종류만).
                    eprintln!("action dropped: seq={} kind={} error={code}", action.seq, action.kind);
                    self.sync.lock().unwrap().queue.ack(action.seq);
                    done.push(Done { kind: action.kind.clone(), outcome: Err(code) });
                }
                Err(e) => return Err(e.into()),
            }
            self.save();
        }

        // 보낼 것이 하나도 없었으면 잔액만 읽어 온다.
        if plan == Plan::Sync && done.is_empty() {
            let balance = tx.balance()?;
            self.sync.lock().unwrap().server_balance = balance;
        }
        Ok(done)
    }

    /// 200 응답을 큐에 반영한다. 처리 결과로서의 실패(`ok:false`)도 번호를 소비한다.
    fn apply_response(&self, action: &crate::actions::Action, body: &Value) -> Result<Result<Value, String>, SyncError> {
        let Some(ok) = body.get("ok").and_then(Value::as_bool) else {
            return Err(SyncError::Other("bad_response".into()));
        };
        let mut s = self.sync.lock().unwrap();
        s.queue.ack(action.seq);
        if !ok {
            let code = body.get("error").and_then(Value::as_str).unwrap_or("unknown").to_string();
            return Ok(Err(code));
        }
        let result = body.get("result").cloned().unwrap_or(Value::Null);
        let balance_key = if action.kind == KIND_BOX_OPEN || action.kind == KIND_BOX_GIFT { "inputBalance" } else { "balance" };
        if let Some(b) = result.get(balance_key).and_then(Value::as_u64) {
            s.server_balance = b;
        }
        Ok(Ok(result))
    }
}

impl From<TxError> for SyncError {
    fn from(e: TxError) -> Self {
        match e {
            TxError::Unauthorized => SyncError::Unauthorized,
            TxError::Network => SyncError::Other("network".into()),
            TxError::Status(_, code) => SyncError::Other(code),
        }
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

/// 현재 로그인 세션으로 큐를 돌린다. 401 이면 세션 끊김 처리(미전송 폐기·로그아웃 상태)를 한다.
fn run_with_session(
    app: &AppHandle,
    state: &InputState,
    plan: Plan,
    timeout: Duration,
    retries: u32,
) -> Result<Vec<Done>, SyncError> {
    let Some(session) = crate::auth::current_session(app) else {
        return Err(SyncError::Other("로그인 필요".into()));
    };
    let mut tx = HttpTransport::new(&state.server_url, &session.1, timeout);
    let result = state.drain(&session.0, &mut tx, plan, retries);
    if let Err(e) = &result {
        if should_discard_on(e) {
            crate::auth::session_invalid(app, &session.1);
        }
    }
    result
}

fn sync_with_session(app: &AppHandle, state: &InputState, timeout: Duration) -> Result<(), String> {
    run_with_session(app, state, Plan::Sync, timeout, 1).map(|_| ()).map_err(|e| e.to_string())
}

/// 상자 열기: 남은 입력(`input.sync`)과 `box.open` 을 순서대로 처리하고 개봉 결과(서버 result)를 돌려준다.
/// 실패는 서버 오류 코드 또는 "network" / "session_invalid".
pub(crate) fn open_box_blocking(app: &AppHandle, state: &InputState) -> Result<Value, String> {
    match run_with_session(app, state, Plan::BoxOpen, Duration::from_secs(5), 1) {
        Ok(done) => done
            .into_iter()
            .rev()
            .find(|d| d.kind == KIND_BOX_OPEN)
            .map_or_else(|| Err("network".to_string()), |d| d.outcome),
        Err(SyncError::Unauthorized) => Err("session_invalid".into()),
        Err(SyncError::Other(e)) if e == "로그인 필요" => Err("session_invalid".into()),
        Err(SyncError::Other(_)) => Err("network".into()),
    }
}

/// 친구의 상자 대신 열기: 남은 입력(`input.sync`)과 `box.gift` 를 순서대로 처리하고 서버 result 를 돌려준다.
/// 실패는 서버 오류 코드(invalid_target·target_no_box·not_enough_input) 또는 "network" / "session_invalid".
pub(crate) fn gift_box_blocking(app: &AppHandle, state: &InputState, target_id: &str) -> Result<Value, String> {
    match run_with_session(app, state, Plan::BoxGift(target_id.to_string()), Duration::from_secs(5), 1) {
        Ok(done) => done
            .into_iter()
            .rev()
            .find(|d| d.kind == KIND_BOX_GIFT)
            .map_or_else(|| Err("network".to_string()), |d| d.outcome),
        Err(SyncError::Unauthorized) => Err("session_invalid".into()),
        Err(SyncError::Other(e)) if e == "로그인 필요" => Err("session_invalid".into()),
        Err(SyncError::Other(_)) => Err("network".into()),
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
        let _ = run_with_session(app, &state, Plan::Flush, Duration::from_secs(3), 0);
    }
}

/// 앱 종료 직전: 로그인 상태면 남은 입력을 서버로 보내고 저장한다. 서버가 안 되면 로컬 파일에 남는다.
pub fn flush_on_exit(app: &AppHandle) {
    if let Some(state) = app.try_state::<Arc<InputState>>() {
        // 짧게 한 번만 보낸다. 못 보내면 큐가 파일에 남아 다음 로그인 때 이어서 보낸다.
        let _ = run_with_session(app, &state, Plan::Flush, Duration::from_secs(2), 0);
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
    state.shake.fetch_add(n, Ordering::Relaxed);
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
                let main_visible = crate::mainwin::is_shown(&app);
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
    fn shake_counts_only_accepted_inputs_and_resets_on_take() {
        let st = InputState::new("http://x".into());
        record_n(&st, Instant::now(), 3); // 로그인 전: 세지 않는다
        assert_eq!(st.take_shake(), 0);
        st.active.store(true, Ordering::Relaxed);
        st.paused.store(false, Ordering::Relaxed);
        let epoch = Instant::now();
        record_n(&st, epoch, 2);
        record_n(&st, epoch, 3);
        assert_eq!(st.take_shake(), 5);
        assert_eq!(st.take_shake(), 0); // 꺼내면 비워진다
        record_n(&st, epoch, 4);
        st.deactivate(false);
        assert_eq!(st.take_shake(), 0); // 로그아웃하면 버린다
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

    // ---- 액션 큐 ----

    use crate::actions::Action;
    use std::collections::VecDeque;

    /// 가짜 서버: 미리 정한 응답을 차례로 준다. 보낸 (seq, kind)를 기록한다.
    struct Fake {
        last_seq: u64,
        post_replies: VecDeque<Result<Value, TxError>>,
        sent: Vec<(u64, String)>,
        legacy_sent: Vec<(String, u64)>,
        state_calls: u32,
    }

    impl Fake {
        fn new(last_seq: u64) -> Self {
            Fake { last_seq, post_replies: VecDeque::new(), sent: vec![], legacy_sent: vec![], state_calls: 0 }
        }
    }

    impl Transport for Fake {
        fn last_seq(&mut self) -> Result<u64, TxError> {
            self.state_calls += 1;
            Ok(self.last_seq)
        }
        fn post(&mut self, a: &Action) -> Result<Value, TxError> {
            self.sent.push((a.seq, a.kind.clone()));
            self.post_replies.pop_front().expect("예상 밖의 전송")
        }
        fn balance(&mut self) -> Result<u64, TxError> {
            Ok(42)
        }
        fn legacy_sync(&mut self, id: &str, delta: u64) -> Result<u64, TxError> {
            self.legacy_sent.push((id.into(), delta));
            Ok(100)
        }
    }

    fn ok_sync(balance: u64) -> Result<Value, TxError> {
        Ok(serde_json::json!({"seq":0,"ok":true,"result":{"balance":balance}}))
    }

    fn ok_box(balance: u64) -> Result<Value, TxError> {
        Ok(serde_json::json!({"seq":0,"ok":true,"result":{"reward":{"kind":"egg"},"inputBalance":balance,"eggs":1}}))
    }

    fn active_state(name: &str) -> (InputState, PathBuf) {
        let dir = temp_dir(name);
        let _ = fs::remove_dir_all(&dir);
        let st = InputState::new("http://127.0.0.1:1".into());
        st.activate("a", Some(account_file(&dir, "a")));
        (st, dir)
    }

    #[test]
    fn input_then_box_open_sent_in_order_from_last_seq() {
        let (st, dir) = active_state("order");
        st.pending.store(30, Ordering::Relaxed);
        let mut tx = Fake::new(4);
        tx.post_replies.push_back(ok_sync(30));
        tx.post_replies.push_back(ok_box(5));
        let done = st.drain("a", &mut tx, Plan::BoxOpen, 0).ok().unwrap();
        assert_eq!(tx.sent, vec![(5, "input.sync".to_string()), (6, "box.open".to_string())]);
        assert_eq!(done.len(), 2);
        assert!(done[1].outcome.is_ok());
        let snap = st.snapshot();
        assert_eq!((snap.server_balance, snap.pending, snap.in_flight), (5, 0, 0));
        assert_eq!(st.sync.lock().unwrap().queue.last_acked, 6);
        let _ = fs::remove_dir_all(&dir);
    }

    fn ok_gift(balance: u64) -> Result<Value, TxError> {
        Ok(serde_json::json!({"seq":0,"ok":true,"result":{"ownerName":"친구","reward":{"kind":"egg"},"inputBalance":balance}}))
    }

    #[test]
    fn input_then_box_gift_sent_in_order_and_balance_follows() {
        let (st, dir) = active_state("gift-order");
        st.pending.store(30, Ordering::Relaxed);
        let mut tx = Fake::new(4);
        tx.post_replies.push_back(ok_sync(1030));
        tx.post_replies.push_back(ok_gift(30));
        let done = st.drain("a", &mut tx, Plan::BoxGift("friend-id".into()), 0).ok().unwrap();
        assert_eq!(tx.sent, vec![(5, "input.sync".to_string()), (6, "box.gift".to_string())]);
        assert_eq!(done.len(), 2);
        assert_eq!(done[1].kind, "box.gift");
        assert!(done[1].outcome.is_ok());
        assert_eq!(st.snapshot().server_balance, 30);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn box_gift_resent_with_same_target_when_response_lost() {
        let (st, dir) = active_state("gift-resend");
        let mut tx = Fake::new(0);
        tx.post_replies.push_back(Err(TxError::Network));
        assert!(st.drain("a", &mut tx, Plan::BoxGift("friend-id".into()), 0).is_err());
        let queued = st.sync.lock().unwrap().queue.front().cloned().unwrap();
        assert_eq!(queued.kind, "box.gift");
        assert_eq!(queued.payload["targetId"], "friend-id");
        // 같은 계정이 다른 친구를 골라도 응답을 못 받은 앞의 대신 열기를 먼저 다시 보낸다(새로 쌓지 않는다).
        let mut tx2 = Fake::new(0);
        tx2.post_replies.push_back(ok_gift(0));
        st.drain("a", &mut tx2, Plan::BoxGift("other-id".into()), 0).ok().unwrap();
        assert_eq!(tx2.sent, vec![(queued.seq, "box.gift".to_string())]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn no_double_count_when_response_lost() {
        let (st, dir) = active_state("lost");
        st.pending.store(10, Ordering::Relaxed);
        let mut tx = Fake::new(0);
        tx.post_replies.push_back(Err(TxError::Network));
        assert!(st.drain("a", &mut tx, Plan::Sync, 0).is_err());
        // 큐로 옮겨졌고 로컬 대기는 0, 화면 합계는 그대로.
        let snap = st.snapshot();
        assert_eq!((snap.pending, snap.in_flight, snap.count), (0, 10, 10));
        // 입력이 더 쌓여도 같은 번호(1)로 먼저 다시 보내고, 새 입력은 다음 번호(2).
        st.pending.store(3, Ordering::Relaxed);
        let mut tx2 = Fake::new(0);
        tx2.post_replies.push_back(ok_sync(10));
        tx2.post_replies.push_back(ok_sync(13));
        st.drain("a", &mut tx2, Plan::Sync, 0).ok().unwrap();
        assert_eq!(tx2.sent, vec![(1, "input.sync".to_string()), (2, "input.sync".to_string())]);
        assert_eq!(st.snapshot().count, 13);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn network_retry_resends_same_seq() {
        let (st, dir) = active_state("retry");
        st.pending.store(7, Ordering::Relaxed);
        let mut tx = Fake::new(0);
        tx.post_replies.push_back(Err(TxError::Network));
        tx.post_replies.push_back(ok_sync(7));
        st.drain("a", &mut tx, Plan::Sync, 1).ok().unwrap();
        assert_eq!(tx.sent, vec![(1, "input.sync".to_string()), (1, "input.sync".to_string())]);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn startup_reconcile_drops_processed_and_continues() {
        let (st, dir) = active_state("reconcile");
        {
            let mut s = st.sync.lock().unwrap();
            s.queue.last_acked = 2;
            s.queue.push("input.sync", serde_json::json!({"delta": 5})); // seq 3: 서버가 이미 처리
            s.queue.push("input.sync", serde_json::json!({"delta": 6})); // seq 4: 아직
        }
        let mut tx = Fake::new(3);
        tx.post_replies.push_back(ok_sync(11));
        st.drain("a", &mut tx, Plan::Flush, 0).ok().unwrap();
        assert_eq!(tx.sent, vec![(4, "input.sync".to_string())]);
        assert_eq!(st.sync.lock().unwrap().queue.next_seq(), 5);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn seq_gap_realigns_and_retries() {
        let (st, dir) = active_state("gap");
        {
            // 로컬은 5번까지 처리됐다고 알지만 서버는 2번까지만 받은 상태(서버 쪽이 되돌려짐).
            let mut s = st.sync.lock().unwrap();
            s.queue.last_acked = 5;
            s.ready = true;
        }
        st.pending.store(4, Ordering::Relaxed);
        let mut tx = Fake::new(2);
        tx.post_replies.push_back(Err(TxError::Status(409, "seq_gap".into())));
        tx.post_replies.push_back(ok_sync(4));
        st.drain("a", &mut tx, Plan::Sync, 0).ok().unwrap();
        // 6번으로 보냈다가 갭 응답 → 서버 lastSeq(2) 로 다시 맞춰 3번으로 재전송.
        assert_eq!(tx.sent, vec![(6, "input.sync".to_string()), (3, "input.sync".to_string())]);
        assert_eq!(tx.state_calls, 1);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn seq_gap_twice_gives_up_without_loop() {
        let (st, dir) = active_state("gap2");
        st.pending.store(4, Ordering::Relaxed);
        let mut tx = Fake::new(0);
        tx.post_replies.push_back(Err(TxError::Status(409, "seq_gap".into())));
        tx.post_replies.push_back(Err(TxError::Status(409, "seq_gap".into())));
        assert!(st.drain("a", &mut tx, Plan::Sync, 0).is_err());
        assert_eq!(st.snapshot().in_flight, 4); // 큐에 남는다
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn business_failure_consumes_seq_and_conflict_is_dropped() {
        let (st, dir) = active_state("fail");
        st.pending.store(1, Ordering::Relaxed);
        let mut tx = Fake::new(0);
        tx.post_replies.push_back(ok_sync(1));
        tx.post_replies.push_back(Ok(serde_json::json!({"seq":2,"ok":false,"error":"no_box"})));
        let done = st.drain("a", &mut tx, Plan::BoxOpen, 0).ok().unwrap();
        assert_eq!(done[1].outcome.as_ref().err().map(String::as_str), Some("no_box"));
        assert!(st.sync.lock().unwrap().queue.pending.is_empty());
        assert_eq!(st.sync.lock().unwrap().queue.last_acked, 2);

        // seq_conflict: 버리고 오류로 보고, 다음 번호는 계속 이어진다.
        let mut tx = Fake::new(2);
        tx.post_replies.push_back(Err(TxError::Status(409, "seq_conflict".into())));
        let done = st.drain("a", &mut tx, Plan::BoxOpen, 0).ok().unwrap();
        assert_eq!(done[0].outcome.as_ref().err().map(String::as_str), Some("seq_conflict"));
        assert!(st.sync.lock().unwrap().queue.pending.is_empty());
        assert_eq!(st.sync.lock().unwrap().queue.next_seq(), 4);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn pending_box_open_is_resent_not_duplicated() {
        let (st, dir) = active_state("boxreuse");
        let mut tx = Fake::new(0);
        tx.post_replies.push_back(Err(TxError::Network));
        assert!(st.drain("a", &mut tx, Plan::BoxOpen, 0).is_err());
        st.pending.store(9, Ordering::Relaxed); // 그 사이 쌓인 입력은 이번 개봉 뒤로
        let mut tx = Fake::new(0);
        tx.post_replies.push_back(ok_box(3));
        let done = st.drain("a", &mut tx, Plan::BoxOpen, 0).ok().unwrap();
        assert_eq!(tx.sent, vec![(1, "box.open".to_string())]);
        assert_eq!(done.len(), 1);
        assert_eq!(st.pending.load(Ordering::Relaxed), 9);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unauthorized_stops_and_queue_survives_until_discard() {
        let (st, dir) = active_state("unauth");
        st.pending.store(8, Ordering::Relaxed);
        let mut tx = Fake::new(0);
        tx.post_replies.push_back(Err(TxError::Unauthorized));
        assert!(matches!(st.drain("a", &mut tx, Plan::Sync, 0), Err(SyncError::Unauthorized)));
        st.deactivate(true); // 세션 끊김: 큐도 함께 버린다
        assert!(!account_file(&dir, "a").exists());
        st.activate("a", Some(account_file(&dir, "a")));
        assert_eq!(st.snapshot().count, 0);
        assert!(st.sync.lock().unwrap().queue.pending.is_empty());
        st.deactivate(false);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn queue_persists_across_restart() {
        let (st, dir) = active_state("persist");
        st.pending.store(12, Ordering::Relaxed);
        let mut tx = Fake::new(0);
        tx.post_replies.push_back(Err(TxError::Network));
        assert!(st.drain("a", &mut tx, Plan::Sync, 0).is_err());
        drop(st);
        // 앱을 껐다 켠 것처럼 새 상태로 같은 파일을 읽는다.
        let st2 = InputState::new("http://127.0.0.1:1".into());
        st2.activate("a", Some(account_file(&dir, "a")));
        assert_eq!(st2.snapshot().in_flight, 12);
        let mut tx = Fake::new(0);
        tx.post_replies.push_back(ok_sync(12));
        st2.drain("a", &mut tx, Plan::Flush, 0).ok().unwrap();
        assert_eq!(tx.sent, vec![(1, "input.sync".to_string())]);
        assert_eq!(st2.snapshot().count, 12);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn legacy_in_flight_is_sent_once_via_old_path() {
        let dir = temp_dir("legacy");
        let _ = fs::remove_dir_all(&dir);
        let file = account_file(&dir, "a");
        fs::create_dir_all(&dir).unwrap();
        fs::write(&file, r#"{"pending":2,"inFlight":{"id":"b1","delta":9},"serverBalance":1}"#).unwrap();
        let st = InputState::new("http://127.0.0.1:1".into());
        st.activate("a", Some(file.clone()));
        assert_eq!(st.snapshot().in_flight, 9);
        let mut tx = Fake::new(0);
        tx.post_replies.push_back(ok_sync(102));
        st.drain("a", &mut tx, Plan::Sync, 0).ok().unwrap();
        assert_eq!(tx.legacy_sent, vec![("b1".to_string(), 9)]);
        assert_eq!(tx.sent, vec![(1, "input.sync".to_string())]); // 남은 로컬 입력 2
        assert!(!fs::read_to_string(&file).unwrap().contains("inFlight"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn empty_sync_reads_balance_only() {
        let (st, dir) = active_state("balance");
        let mut tx = Fake::new(0);
        st.drain("a", &mut tx, Plan::Sync, 0).ok().unwrap();
        assert!(tx.sent.is_empty());
        assert_eq!(st.snapshot().server_balance, 42);
        let _ = fs::remove_dir_all(&dir);
    }
}
