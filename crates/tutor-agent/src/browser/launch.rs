//! Finding a Chromium-family browser on this machine and starting it for the agent: its own throwaway profile, no
//! window by default, and a network that reaches only this machine.
//!
//! Which browser: `DXTUTOR_BROWSER` (a path), else Chrome, Chromium, Edge, Brave or Chrome for Testing where each
//! system installs them, else the Chromium Playwright downloaded (macOS, Linux). None is bundled: without one the tool says how to get one.
//!
//! The network rule is the browser's, so it holds for everything the page does (links, redirects, `fetch`, images,
//! WebSockets, a typed address), not just for the addresses the tool opens:
//! - `--proxy-server` points at a port where nothing listens: every connection goes to it and fails, except the ones
//!   Chromium never proxies — `localhost` and the loopback addresses (`127.0.0.1`, `[::1]`);
//! - `--host-resolver-rules` resolves no name but `localhost` (and maps every IP literal but the loopback ones to
//!   «not found»), so not even a DNS question leaves the machine;
//! - WebRTC only through the (dead) proxy: no UDP to the outside.
//!
//! The profile is a new folder in the system's temporary folder, removed when the browser closes: no cookies, logins
//! or history of the person's own browser, and nothing kept between sessions. Downloads are refused (`Browser.
//! setDownloadBehavior`, set by the tool).

use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use super::cdp::{self, Cdp};

/// The proxy that refuses everything: port 1 of this machine (tcpmux, never served).
pub const DEAD_PROXY: &str = "http://127.0.0.1:1";
/// The page size the agent sees (CSS pixels).
pub const WIDTH: u32 = 1280;
pub const HEIGHT: u32 = 800;

/// Where each system installs the browsers this tool can drive, in order of preference.
pub fn candidates() -> Vec<PathBuf> {
    let mut out = vec![];
    if cfg!(target_os = "macos") {
        let apps = [
            ("Google Chrome", "Google Chrome"),
            ("Chromium", "Chromium"),
            ("Google Chrome for Testing", "Google Chrome for Testing"),
            ("Microsoft Edge", "Microsoft Edge"),
            ("Brave Browser", "Brave Browser"),
        ];
        let mut roots = vec![PathBuf::from("/Applications")];
        if let Some(h) = std::env::var_os("HOME") {
            roots.push(PathBuf::from(h).join("Applications"));
        }
        for root in &roots {
            for (app, bin) in apps {
                out.push(root.join(format!("{app}.app/Contents/MacOS/{bin}")));
            }
        }
    } else if cfg!(windows) {
        let mut roots = vec![];
        for v in ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"] {
            if let Some(p) = std::env::var_os(v) {
                roots.push(PathBuf::from(p));
            }
        }
        for root in &roots {
            for rel in [
                r"Google\Chrome\Application\chrome.exe",
                r"Chromium\Application\chrome.exe",
                r"Microsoft\Edge\Application\msedge.exe",
                r"BraveSoftware\Brave-Browser\Application\brave.exe",
            ] {
                out.push(root.join(rel));
            }
        }
    } else {
        let names = [
            "google-chrome",
            "google-chrome-stable",
            "chromium",
            "chromium-browser",
            "chrome",
            "microsoft-edge",
            "microsoft-edge-stable",
            "brave-browser",
        ];
        let path = std::env::var_os("PATH").unwrap_or_default();
        for name in names {
            for dir in std::env::split_paths(&path).filter(|d| d.is_absolute()) {
                out.push(dir.join(name));
            }
        }
        out.push(PathBuf::from("/snap/bin/chromium"));
    }
    out.extend(playwright());
    out
}

/// The Chromium Playwright keeps for its tests, newest first: many machines have it and no installed browser.
fn playwright() -> Vec<PathBuf> {
    let cache = if cfg!(target_os = "macos") {
        "Library/Caches/ms-playwright"
    } else if cfg!(target_os = "linux") {
        ".cache/ms-playwright"
    } else {
        return vec![];
    };
    match std::env::var_os("HOME") {
        Some(h) => playwright_in(&PathBuf::from(h).join(cache)),
        None => vec![],
    }
}

fn playwright_in(cache: &Path) -> Vec<PathBuf> {
    let dirs = |p: &Path, prefix: &str| -> Vec<PathBuf> {
        std::fs::read_dir(p)
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| e.file_name().to_string_lossy().starts_with(prefix))
            .map(|e| e.path())
            .collect()
    };
    let mut builds: Vec<(u32, PathBuf)> = dirs(cache, "chromium-")
        .into_iter()
        .filter_map(|p| {
            let n = p.file_name()?.to_str()?.rsplit('-').next()?.parse().ok()?;
            Some((n, p))
        })
        .collect();
    builds.sort_by_key(|b| std::cmp::Reverse(b.0));
    builds
        .iter()
        // `chrome-mac`, `chrome-mac-arm64`, `chrome-linux`, `chrome-linux64`
        .flat_map(|(_, p)| dirs(p, "chrome-"))
        .flat_map(|d| {
            [
                "Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
                "Chromium.app/Contents/MacOS/Chromium",
                "chrome",
            ]
            .map(|b| d.join(b))
        })
        .collect()
}

/// The browser to drive: `DXTUTOR_BROWSER` when set (it must exist), else the first candidate installed.
pub fn find() -> Result<PathBuf, String> {
    if let Some(p) = std::env::var_os("DXTUTOR_BROWSER").filter(|p| !p.is_empty()) {
        let p = PathBuf::from(p);
        return if p.is_file() {
            Ok(p)
        } else {
            Err(format!(
                "DXTUTOR_BROWSER is {}, which is not a file",
                p.display()
            ))
        };
    }
    candidates().into_iter().find(|p| p.is_file()).ok_or_else(|| {
        "no Chromium-family browser on this machine (Google Chrome, Chromium, Microsoft Edge or Brave). Install one, \
         or point DXTUTOR_BROWSER at its executable"
            .to_string()
    })
}

/// The command line: what makes the browser the agent's (profile, window, network) — see the module's notes.
pub fn args(profile: &Path, headed: bool, pipe: bool) -> Vec<String> {
    let mut a = vec![
        format!("--user-data-dir={}", profile.display()),
        "--no-first-run".into(),
        "--no-default-browser-check".into(),
        "--disable-background-networking".into(),
        "--disable-component-update".into(),
        "--disable-sync".into(),
        "--disable-extensions".into(),
        "--disable-default-apps".into(),
        "--disable-client-side-phishing-detection".into(),
        "--disable-domain-reliability".into(),
        "--disable-breakpad".into(),
        "--metrics-recording-only".into(),
        "--mute-audio".into(),
        // no keychain or keyring prompt for a profile that keeps nothing
        "--password-store=basic".into(),
        "--use-mock-keychain".into(),
        "--disable-features=Translate,OptimizationHints,MediaRouter,DialMediaRouteProvider,AutofillServerCommunication,InterestFeedContentSuggestions".into(),
        format!("--proxy-server={DEAD_PROXY}"),
        "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1, EXCLUDE [::1]".into(),
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp".into(),
        "--webrtc-ip-handling-policy=disable_non_proxied_udp".into(),
        format!("--window-size={WIDTH},{HEIGHT}"),
    ];
    if !headed {
        a.push("--headless=new".into());
        a.push("--hide-scrollbars".into());
    }
    a.push(if pipe {
        "--remote-debugging-pipe".into()
    } else {
        "--remote-debugging-port=0".into()
    });
    a.push("about:blank".into());
    a
}

/// A running browser: the process, its profile folder and the connection. Dropped, it closes and leaves nothing.
pub struct Browser {
    child: Child,
    profile: PathBuf,
    pub cdp: Cdp,
    pub program: PathBuf,
}

impl Browser {
    /// The throwaway profile folder (removed when the browser closes).
    pub fn profile_dir(&self) -> &Path {
        &self.profile
    }
}

impl Drop for Browser {
    fn drop(&mut self) {
        let _ = self.cdp.call(None, "Browser.close", serde_json::json!({}));
        let until = Instant::now() + Duration::from_secs(3);
        while Instant::now() < until {
            if let Ok(Some(_)) = self.child.try_wait() {
                break;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        let _ = self.child.kill();
        let _ = self.child.wait();
        // the browser's helpers may hold files a moment longer
        for _ in 0..20 {
            if std::fs::remove_dir_all(&self.profile).is_ok() || !self.profile.exists() {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
    }
}

fn new_profile() -> Result<PathBuf, String> {
    let mut b = [0u8; 8];
    getrandom::fill(&mut b).map_err(|e| e.to_string())?;
    let name: String = b.iter().map(|x| format!("{x:02x}")).collect();
    let dir = std::env::temp_dir().join(format!("dxtutor-browser-{name}"));
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    Ok(dir)
}

/// The pipe is the way on Unix (`DXTUTOR_BROWSER_PORT=1` forces the port, as on Windows — the tests use it).
fn use_pipe() -> bool {
    cfg!(unix) && std::env::var_os("DXTUTOR_BROWSER_PORT").is_none_or(|v| v.is_empty() || v == "0")
}

/// Starts the browser `program` with the agent's rules and connects to it.
pub fn start(program: &Path, headed: bool) -> Result<Browser, String> {
    let profile = new_profile()?;
    let pipe = use_pipe();
    let mut cmd = Command::new(program);
    cmd.args(args(&profile, headed, pipe))
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    let started = if pipe {
        start_pipe(cmd)
    } else {
        start_port(cmd, &profile)
    };
    match started {
        Ok((child, cdp)) => Ok(Browser {
            child,
            profile,
            cdp,
            program: program.to_path_buf(),
        }),
        Err(e) => {
            let _ = std::fs::remove_dir_all(&profile);
            Err(format!("{}: {e}", program.display()))
        }
    }
}

#[cfg(unix)]
fn start_pipe(mut cmd: Command) -> Result<(Child, Cdp), String> {
    use std::os::fd::AsRawFd;
    use std::os::unix::process::CommandExt;
    // ours → the browser's fd 3; the browser's fd 4 → ours
    let (to_r, to_w) = std::io::pipe().map_err(|e| e.to_string())?;
    let (from_r, from_w) = std::io::pipe().map_err(|e| e.to_string())?;
    let (a, b) = (to_r.as_raw_fd(), from_w.as_raw_fd());
    unsafe {
        cmd.pre_exec(move || {
            // dup2 clears close-on-exec on the copy; the same fd number keeps it, so clear it by hand
            for (fd, want) in [(a, 3), (b, 4)] {
                if fd == want {
                    let fl = libc::fcntl(fd, libc::F_GETFD);
                    libc::fcntl(fd, libc::F_SETFD, fl & !libc::FD_CLOEXEC);
                } else if libc::dup2(fd, want) < 0 {
                    return Err(std::io::Error::last_os_error());
                }
            }
            Ok(())
        });
    }
    let child = cmd.spawn().map_err(|e| e.to_string())?;
    drop(to_r);
    drop(from_w);
    let rx = cdp::read_pipe(from_r);
    let mut c = Cdp::new(Box::new(cdp::PipeOut(to_w)), rx);
    c.timeout = Duration::from_secs(30);
    c.call(None, "Browser.getVersion", serde_json::json!({}))
        .map_err(|e| format!("the browser did not start ({e})"))?;
    c.timeout = Duration::from_secs(20);
    Ok((child, c))
}

#[cfg(not(unix))]
fn start_pipe(_cmd: Command) -> Result<(Child, Cdp), String> {
    Err("the DevTools pipe is only on Unix".into())
}

/// The port: the browser picks it and writes it, with the browser's address, in `DevToolsActivePort`.
fn start_port(mut cmd: Command, profile: &Path) -> Result<(Child, Cdp), String> {
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    let file = profile.join("DevToolsActivePort");
    let until = Instant::now() + Duration::from_secs(30);
    let (port, path) = loop {
        if let Ok(s) = std::fs::read_to_string(&file) {
            let mut l = s.lines();
            if let (Some(p), Some(path)) = (l.next(), l.next()) {
                if let Ok(p) = p.trim().parse::<u16>() {
                    break (p, path.trim().to_string());
                }
            }
        }
        if let Ok(Some(st)) = child.try_wait() {
            return Err(format!("the browser exited ({st})"));
        }
        if Instant::now() > until {
            let _ = child.kill();
            return Err("the browser did not open its DevTools port in 30 s".into());
        }
        std::thread::sleep(Duration::from_millis(100));
    };
    match cdp::ws::connect(port, &path) {
        Ok((out, rx)) => Ok((child, Cdp::new(Box::new(out), rx))),
        Err(e) => {
            let _ = child.kill();
            Err(e)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_command_line_keeps_the_browser_on_this_machine_and_in_its_own_profile() {
        let a = args(Path::new("/tmp/p"), false, true);
        let has = |s: &str| a.iter().any(|x| x == s);
        assert!(has("--user-data-dir=/tmp/p"));
        assert!(has("--proxy-server=http://127.0.0.1:1"));
        assert!(has(
            "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1, EXCLUDE [::1]"
        ));
        assert!(has(
            "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"
        ));
        assert!(has("--headless=new") && has("--remote-debugging-pipe"));
        assert!(has("--disable-extensions") && has("--use-mock-keychain"));
        // never a flag that would open the loopback exception to the proxy, or turn off the browser's own sandbox
        assert!(!a.iter().any(|x| x.contains("<-loopback>")
            || x == "--no-sandbox"
            || x.contains("proxy-bypass")));
        assert_eq!(a.last().map(String::as_str), Some("about:blank"));
        let headed = args(Path::new("/tmp/p"), true, false);
        assert!(!headed.iter().any(|x| x.starts_with("--headless")));
        assert!(headed.iter().any(|x| x == "--remote-debugging-port=0"));
    }

    #[test]
    fn the_newest_chromium_of_playwright_is_a_browser_too() {
        let d = tempfile::tempdir().unwrap();
        let bin = |build: &str| {
            d.path().join(build).join(
                "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
            )
        };
        for b in [
            "chromium-999",
            "chromium-1260",
            "chromium_headless_shell-1300",
        ] {
            std::fs::create_dir_all(bin(b).parent().unwrap()).unwrap();
            std::fs::write(bin(b), "").unwrap();
        }
        let found: Vec<_> = playwright_in(d.path())
            .into_iter()
            .filter(|p| p.is_file())
            .collect();
        assert_eq!(found, [bin("chromium-1260"), bin("chromium-999")]);
        assert!(playwright_in(&d.path().join("nope")).is_empty());
    }

    #[test]
    fn every_system_has_places_to_look() {
        assert!(!candidates().is_empty());
        assert!(candidates().iter().all(|p| p.is_absolute()));
    }
}
