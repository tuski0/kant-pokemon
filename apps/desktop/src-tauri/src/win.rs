//! Windows 전용 부분: 전역 입력 횟수 훅, 잠금·절전 감지, 대표 창 비활성 스타일.
//! 이 파일은 `cfg(windows)` 로만 컴파일된다.
//!
//! 개인정보: 키보드 훅에서는 `KBDLLHOOKSTRUCT.vkCode` 와 `flags`(주입 여부 비트 하나)만 읽는다.
//! vkCode 는 키 반복을 거르는 256비트 "눌려 있음" 표시와 키별 마지막 누름 시각(메모리에만, 뗌에서 표시 지움,
//! 잠금 때 전부 지움)에만 쓴다. 스캔 코드·문자 변환은 읽지 않고, vkCode 를 로그·저장·전송·이벤트에 쓰지 않으며
//! 다른 기록(최근 키 목록 등)도 만들지 않는다. 진단 출력(`KANT_INPUT_DEBUG=1`)은 횟수만 낸다.
//! 마우스 훅의 `lParam`(좌표)은 읽지 않는다. 메시지 종류(`wParam`)만 보고 센다.

use std::{
    ptr,
    sync::{
        atomic::{AtomicBool, AtomicU64, Ordering},
        Mutex, Once, OnceLock,
    },
    thread,
    time::{Duration, Instant},
};

use crate::wincore::{
    classify_key, classify_mouse, display_off_from, locked_after, DownResult, Hit, KeyMsg,
    KeyRepeatFilter, VK_PROCESSKEY,
};
use windows_sys::{
    core::GUID,
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        System::{
            LibraryLoader::GetModuleHandleW,
            Power::{RegisterPowerSettingNotification, POWERBROADCAST_SETTING},
            RemoteDesktop::{WTSRegisterSessionNotification, NOTIFY_FOR_THIS_SESSION},
            Threading::GetCurrentProcessId,
        },
        UI::WindowsAndMessaging::{
            CallNextHookEx, GetForegroundWindow, GetWindowThreadProcessId, CreateWindowExW, KBDLLHOOKSTRUCT, DefWindowProcW, DispatchMessageW, GetMessageW,
            GetWindowLongPtrW, RegisterClassW, SetWindowLongPtrW, SetWindowsHookExW,
            TranslateMessage, DEVICE_NOTIFY_WINDOW_HANDLE, GWL_EXSTYLE, HWND_MESSAGE, MSG,
            PBT_POWERSETTINGCHANGE, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_POWERBROADCAST,
            WM_WTSSESSION_CHANGE, WNDCLASSW, WS_EX_NOACTIVATE,
        },
    },
};

// ---------------------------------------------------------------- 입력 횟수

struct Hooks {
    on_input: Box<dyn Fn() + Send + Sync>,
}
static HOOKS: OnceLock<Hooks> = OnceLock::new();
/// 눌려 있는 키 표시(반복 거르기 전용). 훅 스레드와 잠금 감시 스레드가 쓰므로 Mutex 로 감싼다.
static KEY_FILTER: Mutex<KeyRepeatFilter> = Mutex::new(KeyRepeatFilter::new());

fn clear_pressed_keys() {
    if let Ok(mut f) = KEY_FILTER.lock() {
        f.clear();
    }
}

const LLKHF_INJECTED: u32 = 0x10;
static START: OnceLock<Instant> = OnceLock::new();

/// 진단 횟수(키 내용 없음). `KANT_INPUT_DEBUG=1` 일 때만 1초마다 stderr 로 낸다.
static D_DOWN: AtomicU64 = AtomicU64::new(0);
static D_UP: AtomicU64 = AtomicU64::new(0);
static D_COUNTED: AtomicU64 = AtomicU64::new(0);
static D_REPEAT: AtomicU64 = AtomicU64::new(0);
static D_EXPIRED: AtomicU64 = AtomicU64::new(0);
static D_PROCESSKEY: AtomicU64 = AtomicU64::new(0);
static D_INJECTED: AtomicU64 = AtomicU64::new(0);
static D_PRESSED: AtomicU64 = AtomicU64::new(0);
static D_OWN_SKIPPED: AtomicU64 = AtomicU64::new(0);
static D_UI_KEYS: AtomicU64 = AtomicU64::new(0);

/// 프런트(자기 창)에서 받은 키 횟수를 진단 카운터에 더한다. 횟수만, 내용 없음.
pub fn note_ui_keys(n: u64) {
    D_UI_KEYS.fetch_add(n, Ordering::Relaxed);
}

/// 전경 창이 이 프로세스의 창인가. 이 경우 키는 화면(웹뷰) 쪽에서 센다(훅에는 오지 않는 것으로 확인됨).
fn foreground_is_own() -> bool {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.is_null() {
            return false;
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        pid != 0 && pid == GetCurrentProcessId()
    }
}

fn bump(c: &AtomicU64) {
    c.fetch_add(1, Ordering::Relaxed);
}

fn spawn_debug_reporter() {
    if std::env::var("KANT_INPUT_DEBUG").ok().as_deref() != Some("1") {
        return;
    }
    thread::spawn(|| loop {
        thread::sleep(Duration::from_secs(1));
        let g = |c: &AtomicU64| c.load(Ordering::Relaxed);
        eprintln!(
            "[input-debug] down={} up={} counted={} repeat={} expired={} processkey={} injected={} pressed_now={} own_window_skipped={} ui_keys={}",
            g(&D_DOWN), g(&D_UP), g(&D_COUNTED), g(&D_REPEAT), g(&D_EXPIRED), g(&D_PROCESSKEY),
            g(&D_INJECTED), g(&D_PRESSED), g(&D_OWN_SKIPPED), g(&D_UI_KEYS)
        );
    });
}

unsafe extern "system" fn keyboard_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        let kind = classify_key(wparam as u32);
        if kind != KeyMsg::Other && lparam != 0 {
            // vkCode(눌림 표시용)와 주입 여부 비트만 읽는다. 어디에도 남기지 않는다.
            let info = &*(lparam as *const KBDLLHOOKSTRUCT);
            let vk = info.vkCode;
            if info.flags & LLKHF_INJECTED != 0 {
                bump(&D_INJECTED);
            }
            if vk == VK_PROCESSKEY {
                bump(&D_PROCESSKEY);
            }
            let now_ms = START.get_or_init(Instant::now).elapsed().as_millis() as u64;
            let counted = match KEY_FILTER.lock() {
                Ok(mut f) => {
                    let c = match kind {
                        KeyMsg::Down => {
                            bump(&D_DOWN);
                            let r = f.on_down(vk, now_ms);
                            match r {
                                DownResult::Counted => bump(&D_COUNTED),
                                DownResult::Repeat => bump(&D_REPEAT),
                                DownResult::Expired => {
                                    bump(&D_COUNTED);
                                    bump(&D_EXPIRED);
                                }
                            }
                            r.counted()
                        }
                        _ => {
                            bump(&D_UP);
                            f.on_up(vk);
                            false
                        }
                    };
                    D_PRESSED.store(f.pressed_count() as u64, Ordering::Relaxed);
                    c
                }
                Err(_) => false,
            };
            if counted && foreground_is_own() {
                // 자기 창이 전경이면 화면 쪽에서 센다. 훅으로 와도 두 번 세지 않는다.
                bump(&D_OWN_SKIPPED);
            } else if counted {
                if let Some(h) = HOOKS.get() {
                    (h.on_input)();
                }
            }
        }
    }
    CallNextHookEx(ptr::null_mut(), code, wparam, lparam)
}

unsafe extern "system" fn mouse_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 && classify_mouse(wparam as u32) == Hit::Count {
        if let Some(h) = HOOKS.get() {
            (h.on_input)();
        }
    }
    CallNextHookEx(ptr::null_mut(), code, wparam, lparam)
}

/// 전용 스레드에서 저수준 키보드·마우스 훅을 걸고 메시지 루프를 돈다.
/// 설치에 실패하면 `set_listening(false)` 후 3초마다 다시 시도한다.
pub fn spawn_input_hook(
    on_input: impl Fn() + Send + Sync + 'static,
    set_listening: impl Fn(bool) + Send + 'static,
) {
    let _ = HOOKS.set(Hooks { on_input: Box::new(on_input) });
    spawn_debug_reporter();
    thread::spawn(move || loop {
        clear_pressed_keys(); // 훅 재설치 때 '눌린 채' 표시가 남지 않게
        unsafe {
            let module = GetModuleHandleW(ptr::null());
            let kb = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_proc), module, 0);
            let ms = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_proc), module, 0);
            if kb.is_null() || ms.is_null() {
                set_listening(false);
                thread::sleep(Duration::from_secs(3));
                continue; // 훅 핸들은 프로세스 종료 시 정리된다(실패는 드물어 누수 무시)
            }
            set_listening(true);
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            set_listening(false);
        }
        thread::sleep(Duration::from_secs(3));
    });
}

// ---------------------------------------------------------------- 잠금·절전

static LOCKED: AtomicBool = AtomicBool::new(false);
static DISPLAY_OFF: AtomicBool = AtomicBool::new(false);
static WATCH: Once = Once::new();

/// GUID_CONSOLE_DISPLAY_STATE {6fe69556-704a-47a0-8f24-c28d936fda47}
const GUID_CONSOLE_DISPLAY_STATE: GUID = GUID {
    data1: 0x6fe69556,
    data2: 0x704a,
    data3: 0x47a0,
    data4: [0x8f, 0x24, 0xc2, 0x8d, 0x93, 0x6f, 0xda, 0x47],
};

unsafe extern "system" fn watch_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match msg {
        WM_WTSSESSION_CHANGE => {
            let now = locked_after(LOCKED.load(Ordering::Relaxed), wparam);
            if now {
                clear_pressed_keys(); // 잠금 중 뗌 메시지를 놓칠 수 있다
            }
            LOCKED.store(now, Ordering::Relaxed);
        }
        WM_POWERBROADCAST if wparam as u32 == PBT_POWERSETTINGCHANGE => {
            let s = lparam as *const POWERBROADCAST_SETTING;
            if !s.is_null() && (*s).DataLength >= 1 {
                DISPLAY_OFF.store(display_off_from((*s).Data[0]), Ordering::Relaxed);
            }
        }
        _ => {}
    }
    DefWindowProcW(hwnd, msg, wparam, lparam)
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

/// 숨은 메시지 전용 창을 만들고 세션·전원 알림을 등록한 뒤 메시지 루프를 돈다.
fn start_watch() {
    WATCH.call_once(|| {
        thread::spawn(|| unsafe {
            let class = wide("KantSessionWatch");
            let wc = WNDCLASSW {
                style: 0,
                lpfnWndProc: Some(watch_proc),
                cbClsExtra: 0,
                cbWndExtra: 0,
                hInstance: GetModuleHandleW(ptr::null()),
                hIcon: ptr::null_mut(),
                hCursor: ptr::null_mut(),
                hbrBackground: ptr::null_mut(),
                lpszMenuName: ptr::null(),
                lpszClassName: class.as_ptr(),
            };
            RegisterClassW(&wc);
            let hwnd = CreateWindowExW(
                0,
                class.as_ptr(),
                class.as_ptr(),
                0,
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                ptr::null_mut(),
                wc.hInstance,
                ptr::null(),
            );
            if hwnd.is_null() {
                return;
            }
            WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION);
            RegisterPowerSettingNotification(
                hwnd,
                &GUID_CONSOLE_DISPLAY_STATE,
                DEVICE_NOTIFY_WINDOW_HANDLE,
            );
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        });
    });
}

/// 화면 잠금 여부. 처음 호출될 때 감시 스레드를 시작한다(시작 전에 이미 잠겨 있었다면 해제될 때까지는 알 수 없다).
pub fn screen_locked() -> bool {
    start_watch();
    LOCKED.load(Ordering::Relaxed)
}

pub fn display_asleep() -> bool {
    start_watch();
    DISPLAY_OFF.load(Ordering::Relaxed)
}

// ---------------------------------------------------------------- 대표 창

/// 대표 창이 포커스를 가져가지 않게 `WS_EX_NOACTIVATE` 를 건다.
pub fn make_no_activate(hwnd: isize) {
    unsafe {
        let h = hwnd as HWND;
        let style = GetWindowLongPtrW(h, GWL_EXSTYLE);
        SetWindowLongPtrW(h, GWL_EXSTYLE, style | WS_EX_NOACTIVATE as isize);
    }
}

/// 수동 시험(ignored): 자기 프로세스 창이 포커스를 가진 상태에서 주입한 키(F24, 아무 기능 없음)가 훅에 세어지는가.
#[cfg(test)]
mod manual {
    use super::*;
    use std::sync::atomic::AtomicUsize;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, SetForegroundWindow, ShowWindow, SW_SHOW,
    };

    static N: AtomicUsize = AtomicUsize::new(0);

    #[repr(C)]
    struct KbdInput {
        typ: u32,
        _pad: u32,
        vk: u16,
        scan: u16,
        flags: u32,
        time: u32,
        extra: usize,
        _pad2: [u8; 8],
    }
    extern "system" {
        fn SendInput(n: u32, p: *const KbdInput, size: i32) -> u32;
    }

    fn tap(vk: u16) {
        for flags in [0u32, 2] {
            let i = KbdInput { typ: 1, _pad: 0, vk, scan: 0, flags, time: 0, extra: 0, _pad2: [0; 8] };
            unsafe { SendInput(1, &i, std::mem::size_of::<KbdInput>() as i32) };
        }
    }

    #[test]
    #[ignore]
    fn own_window_focus_counts() {
        spawn_input_hook(|| { N.fetch_add(1, Ordering::Relaxed); }, |_| {});
        std::thread::sleep(Duration::from_millis(500));
        let (tx, rx) = std::sync::mpsc::channel();
        thread::spawn(move || unsafe {
            let class = wide("KantTestWin");
            let wc = WNDCLASSW {
                style: 0, lpfnWndProc: Some(DefWindowProcW), cbClsExtra: 0, cbWndExtra: 0,
                hInstance: GetModuleHandleW(ptr::null()), hIcon: ptr::null_mut(), hCursor: ptr::null_mut(),
                hbrBackground: ptr::null_mut(), lpszMenuName: ptr::null(), lpszClassName: class.as_ptr(),
            };
            RegisterClassW(&wc);
            let h = CreateWindowExW(0, class.as_ptr(), class.as_ptr(), 0x10CF0000, 100, 100, 300, 200,
                ptr::null_mut(), ptr::null_mut(), wc.hInstance, ptr::null());
            ShowWindow(h, SW_SHOW);
            tap(0x12); SetForegroundWindow(h);
            tx.send(h as isize).unwrap();
            let mut msg: MSG = std::mem::zeroed();
            while GetMessageW(&mut msg, ptr::null_mut(), 0, 0) > 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
        });
        let h = rx.recv().unwrap();
        std::thread::sleep(Duration::from_millis(500));
        let before = N.load(Ordering::Relaxed);
        let fg = unsafe { GetForegroundWindow() } as isize;
        println!("own window foreground = {}", fg == h);
        for _ in 0..5 {
            tap(0x87);
            std::thread::sleep(Duration::from_millis(50));
        }
        std::thread::sleep(Duration::from_millis(300));
        println!("counted delta = {}", N.load(Ordering::Relaxed) - before);

        // 뗌 없이 누름만 여러 번(간격 600ms): 시간 만료로 모두 세어져야 한다
        let before = N.load(Ordering::Relaxed);
        for _ in 0..3 {
            let i = KbdInput { typ: 1, _pad: 0, vk: 0x87, scan: 0, flags: 0, time: 0, extra: 0, _pad2: [0; 8] };
            unsafe { SendInput(1, &i, std::mem::size_of::<KbdInput>() as i32) };
            std::thread::sleep(Duration::from_millis(600));
        }
        println!("down-only counted delta = {}", N.load(Ordering::Relaxed) - before);
    }
}
