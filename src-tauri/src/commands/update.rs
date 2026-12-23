//! The IDE's own updates (tauri-plugin-updater): is there a newer signed release, and install it.
//!
//! - The UI chooses nothing: the endpoint (the `latest.json` of the latest PUBLISHED release on GitHub) and the
//!   public key are in the app's config at build time. A draft release is invisible to the updater: publishing it
//!   is the owner's decision.
//! - Without a public key (a dev build, or a release built without the updater secrets) the updater is OFF and
//!   says so (`configured: false`) — it never downloads something it cannot verify.
//! - Every download is checked against the minisign signature AND the version it was signed for
//!   (`requireSignedVersion`: a crafted `latest.json` cannot pair a newer number with an older, validly signed
//!   build).
//! - Installing needs the person's click in the UI (`app_update_install`); the IDE restarts afterwards.
//!   On Linux only the AppImage updates itself (a `.deb` or `.rpm` belongs to the system's package manager).

use serde::Serialize;
use tauri::{AppHandle, Emitter, Runtime};
use tauri_plugin_updater::UpdaterExt;

/// The event that carries the download's progress (`{downloaded, total}` in bytes; `total` may be `null`).
pub const PROGRESS_EVENT: &str = "update://progress";

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Available {
    pub version: String,
    pub current: String,
    /// The release's notes, as published (plain text or Markdown).
    pub notes: Option<String>,
    /// RFC 3339.
    pub date: Option<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct UpdateStatus {
    /// The build carries a public key: updates can be checked and verified.
    pub configured: bool,
    /// This install can replace itself (false for a Linux package outside an AppImage).
    pub installable: bool,
    pub current: String,
    pub available: Option<Available>,
}

/// The public key in the app's config (`plugins.updater.pubkey`), when there is one.
pub fn pubkey_of(plugins: &serde_json::Value) -> Option<String> {
    plugins
        .get("updater")
        .and_then(|u| u.get("pubkey"))
        .and_then(|k| k.as_str())
        .map(str::trim)
        .filter(|k| !k.is_empty())
        .map(str::to_string)
}

/// Whether this install can replace itself: `os`, and the `APPIMAGE` variable an AppImage sets.
pub fn installable(os: &str, appimage: Option<&std::ffi::OsStr>) -> bool {
    match os {
        "linux" => appimage.is_some_and(|p| !p.is_empty()),
        "macos" | "windows" => true,
        _ => false,
    }
}

fn configured<R: Runtime>(app: &AppHandle<R>) -> bool {
    let plugins = serde_json::to_value(&app.config().plugins).unwrap_or_default();
    pubkey_of(&plugins).is_some()
}

fn status<R: Runtime>(app: &AppHandle<R>, available: Option<Available>) -> UpdateStatus {
    UpdateStatus {
        configured: configured(app),
        installable: installable(
            std::env::consts::OS,
            std::env::var_os("APPIMAGE").as_deref(),
        ),
        current: app.package_info().version.to_string(),
        available,
    }
}

/// Is there a newer signed release? `configured: false` (and nothing asked of the network) without a public key.
#[tauri::command]
pub async fn app_update_check<R: Runtime>(app: AppHandle<R>) -> Result<UpdateStatus, String> {
    if !configured(&app) {
        return Ok(status(&app, None));
    }
    let updater = app.updater().map_err(|e| format!("UPDATE_CHECK: {e}"))?;
    let found = updater
        .check()
        .await
        .map_err(|e| format!("UPDATE_CHECK: {e}"))?;
    let available = found.map(|u| Available {
        version: u.version.clone(),
        current: u.current_version.clone(),
        notes: u.body.clone(),
        // as `latest.json` carries it (RFC 3339)
        date: u
            .raw_json
            .get("pub_date")
            .and_then(|d| d.as_str())
            .map(str::to_string),
    });
    Ok(status(&app, available))
}

/// Downloads the newer release, verifies it and installs it, then restarts the IDE. Emits [`PROGRESS_EVENT`].
/// Refuses where the updater is off (`UPDATE_OFF`), where this install cannot replace itself
/// (`UPDATE_NOT_INSTALLABLE`) and when there is nothing newer (`UPDATE_NONE`).
#[tauri::command]
pub async fn app_update_install<R: Runtime>(app: AppHandle<R>) -> Result<(), String> {
    if !configured(&app) {
        return Err("UPDATE_OFF: this build has no update key".into());
    }
    if !installable(
        std::env::consts::OS,
        std::env::var_os("APPIMAGE").as_deref(),
    ) {
        return Err(
            "UPDATE_NOT_INSTALLABLE: update this install with the system's package manager".into(),
        );
    }
    let updater = app.updater().map_err(|e| format!("UPDATE_CHECK: {e}"))?;
    let Some(update) = updater
        .check()
        .await
        .map_err(|e| format!("UPDATE_CHECK: {e}"))?
    else {
        return Err("UPDATE_NONE: already the latest version".into());
    };
    let mut downloaded: u64 = 0;
    let progress = app.clone();
    update
        .download_and_install(
            move |chunk, total| {
                downloaded += chunk as u64;
                let _ = progress.emit(
                    PROGRESS_EVENT,
                    serde_json::json!({"downloaded": downloaded, "total": total}),
                );
            },
            || {},
        )
        .await
        .map_err(|e| format!("UPDATE_INSTALL: {e}"))?;
    app.restart();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn without_a_public_key_the_updater_is_off() {
        assert_eq!(pubkey_of(&serde_json::json!({})), None);
        assert_eq!(
            pubkey_of(&serde_json::json!({"updater": {"pubkey": "  "}})),
            None
        );
        assert_eq!(
            pubkey_of(&serde_json::json!({"updater": {"pubkey": "dW50cnVzdGVk"}})),
            Some("dW50cnVzdGVk".into())
        );
    }

    #[test]
    fn on_linux_only_an_appimage_replaces_itself() {
        use std::ffi::OsStr;
        assert!(installable("macos", None));
        assert!(installable("windows", None));
        assert!(!installable("linux", None));
        assert!(!installable("linux", Some(OsStr::new(""))));
        assert!(installable(
            "linux",
            Some(OsStr::new("/home/x/dxtutor.AppImage"))
        ));
        assert!(!installable("freebsd", None));
    }

    /// The shipped config: the updater's endpoint is the latest PUBLISHED release, over HTTPS, the signed version
    /// is required, and no key is committed (the release workflow adds it).
    #[test]
    fn the_shipped_config_points_at_published_releases_and_requires_the_signed_version() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap();
        let u = &conf["plugins"]["updater"];
        assert_eq!(
            u["endpoints"],
            serde_json::json!([
                "https://github.com/ngolacloud/dxtutor-ide/releases/latest/download/latest.json"
            ])
        );
        assert_eq!(u["requireSignedVersion"], true);
        assert!(u.get("dangerousInsecureTransportProtocol").is_none());
        assert!(u.get("allowDowngrades").is_none());
        assert_eq!(u["pubkey"], "", "the key comes from the release workflow");
        assert_eq!(pubkey_of(&conf["plugins"]), None);
    }
}
