//! 새 버전 확인·설치. 화면이 부른다: 설정의 "업데이트 확인" 버튼과 자동 확인(켤 때·30분마다, `updateNotice.ts`).
//! 서버 주소는 앱이 쓰는 서버와 같고, 요청에는 플랫폼·현재 버전만 들어간다.
use std::sync::Mutex;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::input::server_url;

#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Update>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheck {
    pub current_version: String,
    pub new_version: Option<String>,
    pub notes: Option<String>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct Progress {
    downloaded: u64,
    total: Option<u64>,
}

/// 실패 사유를 화면에 보이기 쉬운 짧은 코드로 바꾼다(프런트가 한국어로 풀어 쓴다).
fn reason(e: &tauri_plugin_updater::Error) -> String {
    use tauri_plugin_updater::Error as E;
    match e {
        E::Reqwest(_) | E::Network(_) => "network".into(),
        E::Minisign(_) | E::Base64(_) | E::SignatureUtf8(_) => "signature".into(),
        other => format!("other:{other}"),
    }
}

#[tauri::command]
pub async fn update_check(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<UpdateCheck, String> {
    let current_version = app.package_info().version.to_string();
    if cfg!(debug_assertions) {
        return Err("dev".into());
    }
    let url = format!("{}/updates/{{{{target}}}}/{{{{arch}}}}/{{{{current_version}}}}", server_url());
    let url = url.parse().map_err(|_| "other:bad_url".to_string())?;
    let updater = app
        .updater_builder()
        .endpoints(vec![url])
        .map_err(|e| reason(&e))?
        .build()
        .map_err(|e| reason(&e))?;
    let found = updater.check().await.map_err(|e| reason(&e))?;
    let out = UpdateCheck {
        current_version,
        new_version: found.as_ref().map(|u| u.version.clone()),
        notes: found.as_ref().and_then(|u| u.body.clone()),
    };
    *pending.0.lock().unwrap() = found;
    Ok(out)
}

/// 내려받아 설치하고 앱을 다시 시작한다. 진행률은 `update-progress` 이벤트로 보낸다.
#[tauri::command]
pub async fn update_install(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<(), String> {
    let update = pending.0.lock().unwrap().take().ok_or_else(|| "other:no_update".to_string())?;
    let mut downloaded: u64 = 0;
    let emitter = app.clone();
    update
        .download_and_install(
            move |chunk, total| {
                downloaded += chunk as u64;
                let _ = emitter.emit("update-progress", Progress { downloaded, total });
            },
            || {},
        )
        .await
        .map_err(|e| reason(&e))?;
    app.restart()
}

#[tauri::command]
pub fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}
