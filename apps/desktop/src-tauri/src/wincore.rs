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

/// 키 반복 거르개. 저수준 훅에는 반복 표시가 없으므로, 눌려 있는 키를 256비트 표시로만 메모리에 둔다.
/// 이미 눌린 키의 다시 누름은 반복이라 세지 않고, 뗌에서 표시를 끈다. 그 외 기록은 남기지 않는다.
#[derive(Debug, Default)]
pub struct KeyRepeatFilter {
    pressed: [u64; 4],
}

impl KeyRepeatFilter {
    pub const fn new() -> Self {
        Self { pressed: [0; 4] }
    }

    /// 누름. 새로 눌린 키면 true(1회 셈), 반복이면 false.
    pub fn on_down(&mut self, vk: u32) -> bool {
        let (i, m) = Self::pos(vk);
        let fresh = self.pressed[i] & m == 0;
        self.pressed[i] |= m;
        fresh
    }

    pub fn on_up(&mut self, vk: u32) {
        let (i, m) = Self::pos(vk);
        self.pressed[i] &= !m;
    }

    pub fn clear(&mut self) {
        self.pressed = [0; 4];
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classify_key_messages() {
        assert_eq!(classify_key(WM_KEYDOWN), KeyMsg::Down);
        assert_eq!(classify_key(WM_SYSKEYDOWN), KeyMsg::Down);
        assert_eq!(classify_key(WM_KEYUP), KeyMsg::Up);
        assert_eq!(classify_key(WM_SYSKEYUP), KeyMsg::Up);
        assert_eq!(classify_key(0x0102), KeyMsg::Other);
    }

    fn count(f: &mut KeyRepeatFilter, ev: &[(bool, u32)]) -> usize {
        // (true=down, vk)
        let mut n = 0;
        for &(down, vk) in ev {
            if down {
                if f.on_down(vk) {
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
        let mut ev = vec![(true, 0x41); 5];
        ev.push((false, 0x41));
        assert_eq!(count(&mut f, &ev), 1);
    }

    #[test]
    fn rollover_counts_both() {
        let mut f = KeyRepeatFilter::new();
        let ev = [(true, 0x41), (true, 0x42), (false, 0x41), (false, 0x42)];
        assert_eq!(count(&mut f, &ev), 2);
    }

    #[test]
    fn rollover_with_repeat_of_first_key() {
        let mut f = KeyRepeatFilter::new();
        // A 누른 채 B 누름, A 반복 -> A 반복은 세지 않음
        let ev = [(true, 0x41), (true, 0x42), (true, 0x41)];
        assert_eq!(count(&mut f, &ev), 2);
    }

    #[test]
    fn rapid_same_key_taps_count_each() {
        let mut f = KeyRepeatFilter::new();
        let ev = [(true, 0x41), (false, 0x41), (true, 0x41), (false, 0x41)];
        assert_eq!(count(&mut f, &ev), 2);
    }

    #[test]
    fn clear_forgets_pressed_keys() {
        let mut f = KeyRepeatFilter::new();
        assert!(f.on_down(0x41));
        assert!(!f.on_down(0x41));
        f.clear();
        assert!(f.on_down(0x41));
    }

    #[test]
    fn boundary_codes() {
        let mut f = KeyRepeatFilter::new();
        for vk in [0u32, 63, 64, 127, 128, 191, 192, 255] {
            assert!(f.on_down(vk), "{vk}");
            assert!(!f.on_down(vk), "{vk}");
        }
        f.on_up(255);
        assert!(f.on_down(255));
        assert!(!f.on_down(0)); // 0 은 아직 눌림
        assert!(f.on_down(254)); // 인접 키는 영향 없음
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
