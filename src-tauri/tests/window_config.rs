//! The main window is built in `setup` (`main_window`, `src-tauri/src/lib.rs`: its web store is in memory only in a
//! self-test), so every config must leave it uncreated. A `tauri.<platform>.conf.json` replaces the whole `windows`
//! list of the base config: on 2026-12-22 the macOS one left out the label and `create: false`, Tauri created the
//! window from the config and the setup created it again — the app quit at start on macOS.
use std::path::Path;

fn main_window(file: &Path) -> Option<serde_json::Value> {
    let text = std::fs::read_to_string(file).unwrap();
    let json: serde_json::Value = serde_json::from_str(&text).unwrap();
    let windows = json.pointer("/app/windows")?.as_array().unwrap().clone();
    assert_eq!(
        windows.len(),
        1,
        "{}: one window, the main one",
        file.display()
    );
    Some(windows[0].clone())
}

#[test]
fn every_config_leaves_the_main_window_to_setup() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let base = main_window(&dir.join("tauri.conf.json")).expect("the base config has the window");
    let mut seen = 0;
    for entry in std::fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        let name = path.file_name().unwrap().to_string_lossy().to_string();
        if !(name.starts_with("tauri.") && name.ends_with(".conf.json")) {
            continue;
        }
        let Some(w) = main_window(&path) else {
            continue;
        };
        seen += 1;
        assert_eq!(
            w["label"], "main",
            "{name}: the window is «main» (main_window looks it up by label)"
        );
        assert_eq!(
            w["create"], false,
            "{name}: «create»: false, or the window is made twice and the app quits"
        );
        for key in base.as_object().unwrap().keys() {
            assert!(w.get(key).is_some(), "{name}: the window lost «{key}» of tauri.conf.json (the list is replaced, not merged)");
        }
    }
    assert!(seen >= 2, "the base config and at least the macOS one");
}

/// The signed macOS bundle runs with the hardened runtime: without these two entitlements the system refuses the camera
/// and the microphone without ever asking, whatever `Info.plist` says (seen on 2026-12-26, the first native build).
#[test]
fn the_macos_bundle_may_ask_for_the_camera_and_the_microphone() {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let text = std::fs::read_to_string(dir.join("tauri.macos.conf.json")).unwrap();
    let json: serde_json::Value = serde_json::from_str(&text).unwrap();
    let file = json
        .pointer("/bundle/macOS/entitlements")
        .and_then(|v| v.as_str())
        .expect("the macOS config names the entitlements");
    let entitlements = std::fs::read_to_string(dir.join(file)).unwrap();
    for key in ["camera", "audio-input"] {
        assert!(
            entitlements.contains(&format!("com.apple.security.device.{key}")),
            "{key}"
        );
    }
    let info = std::fs::read_to_string(dir.join("Info.plist")).unwrap();
    for key in ["NSCameraUsageDescription", "NSMicrophoneUsageDescription"] {
        assert!(info.contains(key), "{key}");
    }
}
