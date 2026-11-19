//! Windows 입력·잠금 판정의 순수 로직(플랫폼 공통으로 컴파일해 Mac 에서도 시험한다).
//! 메시지 번호는 Windows 문서의 값이다. 키 값은 눌림 표시(반복 거르기)에만 쓰고 어디에도 남기지 않는다. 좌표는 다루지 않는다.
#![cfg_attr(not(windows), allow(dead_code))]

pub const WM_KEYDOWN: u32 = 0x0100;
pub const WM_KEYUP: u32 = 0x0101;
pub const WM_SYSKEYDOWN: u32 = 0x0104;
pub const WM_SYSKEYUP: u32 = 0x0105;
pub const WM_LBUTTONDOWN: u32 = 0x0201;
pub const WM_RBUTTONDOWN: u32 = 0x0204;
pub const WM_MBUTTONDOWN: u32 = 0x0207;
pub const WM_XBUTTONDOWN: u32 = 0x020B;
pub const WTS_SESSION_LOCK: usize = 7;
pub const WTS_SESSION_UNLOCK: usize = 8;

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum Hit {
    Count,
    Ignore,
}

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum KeyMsg {
    Down,
    Up,
    Other,
}

/// 키보드 메시지 종류 분류(wParam 만 본다).
pub fn classify_key(msg: u32) -> KeyMsg {
    match msg {
        WM_KEYDOWN | WM_SYSKEYDOWN => KeyMsg::Down,
        WM_KEYUP | WM_SYSKEYUP => KeyMsg::Up,
        _ => KeyMsg::Other,
    }
}

/// 같은 키의 누름이 이 시간(ms) 안에 다시 오면 반복으로 본다(실제 키 반복 간격 30~500ms 보다 길게).
pub const REPEAT_WINDOW_MS: u64 = 500;
/// IME 가 가로챈 키(VK_PROCESSKEY). 실제 키와 섞이므로 눌림 표시를 쓰지 않고 이 간격(ms)보다 가까운 중복만 거른다.
pub const VK_PROCESSKEY: u32 = 0xE5;
pub const PROCESSKEY_DEDUP_MS: u64 = 35;

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum DownResult {
    /// 새 누름(셈)
    Counted,
    /// 반복이라 버림
    Repeat,
    /// 뗌을 놓친 것으로 보고 새 누름으로 셈(시간 만료)
    Expired,
}

impl DownResult {
    pub fn counted(self) -> bool {
        self != DownResult::Repeat
    }
}

/// 키 반복 거르개. 저수준 훅에는 반복 표시가 없으므로, 눌려 있는 키를 256비트 표시와 키별 마지막 누름 시각으로만
/// 메모리에 둔다. 뗌에서 표시를 끈다. 뗌을 놓쳐도 마지막 누름 후 `REPEAT_WINDOW_MS` 가 지나면 새 누름으로 센다.
/// 시각은 호출자가 넣는 단조 증가 ms 값이다. 그 외 기록은 남기지 않는다.
#[derive(Debug)]
pub struct KeyRepeatFilter {
    pressed: [u64; 4],
    last_down: [u64; 256],
}

impl Default for KeyRepeatFilter {
    fn default() -> Self {
        Self::new()
    }
}

impl KeyRepeatFilter {
    pub const fn new() -> Self {
        Self { pressed: [0; 4], last_down: [0; 256] }
    }

    /// 누름. `now_ms` 는 단조 증가 시각(ms).
    pub fn on_down(&mut self, vk: u32, now_ms: u64) -> DownResult {
        let v = (vk & 0xFF) as usize;
        let t = now_ms + 1; // 0 은 '기록 없음'
        let prev = self.last_down[v];
        self.last_down[v] = t;
        if vk == VK_PROCESSKEY {
            return if prev != 0 && t.saturating_sub(prev) < PROCESSKEY_DEDUP_MS {
                DownResult::Repeat
            } else {
                DownResult::Counted
            };
        }
        let (i, m) = Self::pos(vk);
        let was_pressed = self.pressed[i] & m != 0;
        self.pressed[i] |= m;
        if !was_pressed {
            DownResult::Counted
        } else if t.saturating_sub(prev) <= REPEAT_WINDOW_MS {
            DownResult::Repeat
        } else {
            DownResult::Expired
        }
    }

    pub fn on_up(&mut self, vk: u32) {
        let (i, m) = Self::pos(vk);
        self.pressed[i] &= !m;
    }

    pub fn clear(&mut self) {
        self.pressed = [0; 4];
        self.last_down = [0; 256];
    }

    /// 지금 눌림 표시가 켜진 키 개수(진단용 횟수).
    pub fn pressed_count(&self) -> u32 {
        self.pressed.iter().map(|w| w.count_ones()).sum()
    }

    fn pos(vk: u32) -> (usize, u64) {
        let v = (vk & 0xFF) as usize;
        (v / 64, 1u64 << (v % 64))
    }
}

/// 마우스: 왼쪽·오른쪽·가운데·추가 버튼 '누름'만 센다(macOS 와 같은 기준).
pub fn classify_mouse(msg: u32) -> Hit {
    match msg {
        WM_LBUTTONDOWN | WM_RBUTTONDOWN | WM_MBUTTONDOWN | WM_XBUTTONDOWN => Hit::Count,
        _ => Hit::Ignore,
    }
}

/// 세션 알림(WM_WTSSESSION_CHANGE)의 wParam 으로 잠금 상태를 갱신한다.
pub fn locked_after(current: bool, wparam: usize) -> bool {
    match wparam {
        WTS_SESSION_LOCK => true,
        WTS_SESSION_UNLOCK => false,
        _ => current,
    }
}

/// 디스플레이 전원 알림 값(0 꺼짐, 1 켜짐, 2 어두워짐)에서 꺼짐 여부.
pub fn display_off_from(data: u8) -> bool {
    data == 0
}

/// 이벤트의 대상 프로세스가 이 프로세스인가(macOS 탭에서 자기 앱 키를 거르는 데 쓴다). 0 은 "모름".
#[allow(dead_code)] // macOS 탭에서만 쓴다
pub fn is_own_pid(target: i64, own: u32) -> bool {
    target > 0 && target == own as i64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn own_pid_match() {
        assert!(is_own_pid(42, 42));
        assert!(!is_own_pid(0, 0));
        assert!(!is_own_pid(7, 42));
        assert!(!is_own_pid(-1, 42));
    }

    #[test]
    fn classify_key_messages() {
        assert_eq!(classify_key(WM_KEYDOWN), KeyMsg::Down);
        assert_eq!(classify_key(WM_SYSKEYDOWN), KeyMsg::Down);
        assert_eq!(classify_key(WM_KEYUP), KeyMsg::Up);
        assert_eq!(classify_key(WM_SYSKEYUP), KeyMsg::Up);
        assert_eq!(classify_key(0x0102), KeyMsg::Other);
    }

    /// (true=down, vk, 시각ms)
    fn count(f: &mut KeyRepeatFilter, ev: &[(bool, u32, u64)]) -> usize {
        let mut n = 0;
        for &(down, vk, t) in ev {
            if down {
                if f.on_down(vk, t).counted() {
                    n += 1;
                }
            } else {
                f.on_up(vk);
            }
        }
        n
    }

    #[test]
    fn held_key_counts_once() {
        let mut f = KeyRepeatFilter::new();
        let mut ev: Vec<_> = (0..5).map(|i| (true, 0x41, i * 33)).collect();
        ev.push((false, 0x41, 200));
        assert_eq!(count(&mut f, &ev), 1);
    }

    #[test]
    fn repeat_100ms_counts_once() {
        let mut f = KeyRepeatFilter::new();
        let ev: Vec<_> = (0..10).map(|i| (true, 0x41, i * 100)).collect();
        assert_eq!(count(&mut f, &ev), 1);
    }

    #[test]
    fn missed_up_recounts_after_window() {
        let mut f = KeyRepeatFilter::new();
        assert_eq!(f.on_down(0x41, 0), DownResult::Counted);
        assert_eq!(f.on_down(0x41, 600), DownResult::Expired);
        // 시각이 갱신되므로 이어지는 반복은 다시 버린다
        assert_eq!(f.on_down(0x41, 700), DownResult::Repeat);
    }

    #[test]
    fn down_only_taps_all_count() {
        let mut f = KeyRepeatFilter::new();
        let ev: Vec<_> = (0..5).map(|i| (true, 0x41, i * 600)).collect();
        assert_eq!(count(&mut f, &ev), 5);
    }

    #[test]
    fn up_then_immediate_down_counts() {
        let mut f = KeyRepeatFilter::new();
        let ev = [(true, 0x41, 0), (false, 0x41, 10), (true, 0x41, 20), (false, 0x41, 30)];
        assert_eq!(count(&mut f, &ev), 2);
    }

    #[test]
    fn processkey_mixed_with_real_keys() {
        let mut f = KeyRepeatFilter::new();
        // 뗌 없이 0xE5 가 150ms 간격으로 오면 모두 센다, 35ms 안의 중복은 거른다
        let ev = [(true, 0xE5, 0), (true, 0xE5, 150), (true, 0xE5, 160), (true, 0x41, 170), (true, 0xE5, 400)];
        assert_eq!(count(&mut f, &ev), 4);
        // 0xE5 는 다른 키의 눌림 표시에 영향을 주지 않는다
        assert_eq!(f.pressed_count(), 1);
    }

    #[test]
    fn rollover_counts_both() {
        let mut f = KeyRepeatFilter::new();
        let ev = [(true, 0x41, 0), (true, 0x42, 5), (false, 0x41, 50), (false, 0x42, 60)];
        assert_eq!(count(&mut f, &ev), 2);
    }

    #[test]
    fn rollover_with_repeat_of_first_key() {
        let mut f = KeyRepeatFilter::new();
        let ev = [(true, 0x41, 0), (true, 0x42, 10), (true, 0x41, 40)];
        assert_eq!(count(&mut f, &ev), 2);
    }

    #[test]
    fn clear_forgets_pressed_keys() {
        let mut f = KeyRepeatFilter::new();
        assert!(f.on_down(0x41, 0).counted());
        assert!(!f.on_down(0x41, 10).counted());
        f.clear();
        assert_eq!(f.pressed_count(), 0);
        assert!(f.on_down(0x41, 20).counted());
    }

    #[test]
    fn boundary_codes() {
        let mut f = KeyRepeatFilter::new();
        for vk in [0u32, 63, 64, 127, 128, 191, 192, 255] {
            assert!(f.on_down(vk, 0).counted(), "{vk}");
            assert!(!f.on_down(vk, 1).counted(), "{vk}");
        }
        f.on_up(255);
        assert!(f.on_down(255, 2).counted());
        assert!(!f.on_down(0, 3).counted()); // 0 은 아직 눌림
        assert!(f.on_down(254, 4).counted()); // 인접 키는 영향 없음
    }

    #[test]
    fn mouse_counts_only_button_down() {
        for m in [WM_LBUTTONDOWN, WM_RBUTTONDOWN, WM_MBUTTONDOWN, WM_XBUTTONDOWN] {
            assert_eq!(classify_mouse(m), Hit::Count);
        }
        assert_eq!(classify_mouse(0x0202), Hit::Ignore); // 왼쪽 뗌
        assert_eq!(classify_mouse(0x0200), Hit::Ignore); // 이동
        assert_eq!(classify_mouse(0x020A), Hit::Ignore); // 휠
    }

    #[test]
    fn lock_and_display_state() {
        assert!(locked_after(false, WTS_SESSION_LOCK));
        assert!(!locked_after(true, WTS_SESSION_UNLOCK));
        assert!(locked_after(true, 5)); // 무관한 알림은 상태 유지
        assert!(display_off_from(0));
        assert!(!display_off_from(1));
        assert!(!display_off_from(2));
    }
}
