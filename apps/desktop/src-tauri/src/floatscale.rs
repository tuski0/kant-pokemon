//! 플로팅 창(내 대표·친구 포켓몬) 크기 배율. 설정에서 50·75·100·125·150% 중 하나를 고른다.
//! 이 기기에만 앱 설정 폴더의 `float-scale.json` 에 저장한다. 창을 처음 만들 때부터 알아야 해서 Rust 가 읽는다.

use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicU32, Ordering},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};

pub const LEVELS: [u32; 5] = [50, 75, 100, 125, 150];
const DEFAULT: u32 = 100;

static PERCENT: AtomicU32 = AtomicU32::new(DEFAULT);

#[derive(Serialize, Deserialize)]
struct Saved {
    percent: u32,
}

/// 저장 파일 내용에서 배율을 읽는다. 허용 단계가 아니면 None.
fn parse(text: &str) -> Option<u32> {
    let s: Saved = serde_json::from_str(text).ok()?;
    LEVELS.contains(&s.percent).then_some(s.percent)
}

fn file(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|d| d.join("float-scale.json"))
}

/// 시작할 때 저장된 배율을 읽는다(창을 만들기 전에 호출).
pub fn init(app: &AppHandle) {
    let p = file(app)
        .and_then(|f| fs::read_to_string(f).ok())
        .and_then(|t| parse(&t))
        .unwrap_or(DEFAULT);
    PERCENT.store(p, Ordering::Relaxed);
}

pub fn percent() -> u32 {
    PERCENT.load(Ordering::Relaxed)
}

/// 배율(1.0 = 100%).
pub fn factor() -> f64 {
    percent() as f64 / 100.0
}

/// 기본 크기에 배율을 곱한 논리 크기(정수로 반올림).
pub fn scaled(base: f64) -> f64 {
    (base * factor()).round()
}

#[tauri::command]
pub fn get_float_scale() -> u32 {
    percent()
}

#[tauri::command]
pub fn set_float_scale(app: AppHandle, percent: u32) -> Result<(), String> {
    if !LEVELS.contains(&percent) {
        return Err("invalid_scale".into());
    }
    if PERCENT.swap(percent, Ordering::Relaxed) == percent {
        return Ok(());
    }
    if let Some(path) = file(&app) {
        if let Some(dir) = path.parent() {
            let _ = fs::create_dir_all(dir);
        }
        if let Ok(text) = serde_json::to_string(&Saved { percent }) {
            let _ = fs::write(path, text);
        }
    }
    crate::pet::apply_scale(&app);
    crate::pals::apply_scale(&app);
    let _ = app.emit("float-scale-changed", percent);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_accepts_only_known_levels() {
        assert_eq!(parse(r#"{"percent":125}"#), Some(125));
        assert_eq!(parse(r#"{"percent":50}"#), Some(50));
        assert_eq!(parse(r#"{"percent":110}"#), None);
        assert_eq!(parse("nonsense"), None);
    }

    #[test]
    fn scaled_sizes_are_whole_numbers() {
        PERCENT.store(75, Ordering::Relaxed);
        assert_eq!(scaled(192.0), 144.0);
        assert_eq!(scaled(214.0), 161.0);
        PERCENT.store(150, Ordering::Relaxed);
        assert_eq!(scaled(256.0), 384.0);
        PERCENT.store(DEFAULT, Ordering::Relaxed);
    }
}
