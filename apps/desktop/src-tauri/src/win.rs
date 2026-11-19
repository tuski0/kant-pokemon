//! Windows 전용 부분: 전역 입력 횟수 훅, 잠금·절전 감지, 대표 창 비활성 스타일.
//! 이 파일은 `cfg(windows)` 로만 컴파일된다.
//!
//! 개인정보: 키보드 훅에서는 `KBDLLHOOKSTRUCT.vkCode` **하나만** 읽어, 키 반복을 거르는
//! 256비트 "눌려 있음" 표시에만 쓴다(뗌에서 지움, 잠금 때 전부 지움). 스캔 코드·플래그·시각·문자 변환은
//! 읽지 않고, vkCode 를 로그·저장·전송·이벤트에 쓰지 않으며 다른 기록(최근 키 목록 등)도 만들지 않는다.
//! 마우스 훅의 `lParam`(좌표)은 읽지 않는다. 메시지 종류(`wParam`)만 보고 센다.

use std::{
    ptr,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex, Once, OnceLock,
    },
    thread,
    time::Duration,
};

use crate::wincore::{
    classify_key, classify_mouse, display_off_from, locked_after, Hit, KeyMsg, KeyRepeatFilter,
};
use windows_sys::{
    core::GUID,
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        System::{
            LibraryLoader::GetModuleHandleW,
            Power::{RegisterPowerSettingNotification, POWERBROADCAST_SETTING},
            RemoteDesktop::{WTSRegisterSessionNotification, NOTIFY_FOR_THIS_SESSION},
        },
        UI::WindowsAndMessaging::{
            CallNextHookEx, CreateWindowExW, KBDLLHOOKSTRUCT, DefWindowProcW, DispatchMessageW, GetMessageW,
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

unsafe extern "system" fn keyboard_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 {
        let kind = classify_key(wparam as u32);
        if kind != KeyMsg::Other && lparam != 0 {
            // vkCode 하나만 읽는다. 눌림 표시 외에는 어디에도 쓰지 않는다.
            let vk = (*(lparam as *const KBDLLHOOKSTRUCT)).vkCode;
            let counted = match KEY_FILTER.lock() {
                Ok(mut f) => match kind {
                    KeyMsg::Down => f.on_down(vk),
                    _ => {
                        f.on_up(vk);
                        false
                    }
                },
                Err(_) => false,
            };
            if counted {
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
