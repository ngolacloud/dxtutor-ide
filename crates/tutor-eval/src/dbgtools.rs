//! Where the debuggers are, and what to install when they are missing (Run and Debug).
//!
//! The app started from the desktop launcher has the session's `PATH`, not the login shell's: an `lldb-dap`
//! installed by swiftly (`~/.local/share/swiftly/bin`), or by a distribution under a versioned name (`lldb-dap-18`,
//! `/usr/lib/llvm-18/bin/lldb-dap`), was never found, and the pane only said «install gdb». The search uses the
//! login shell's `PATH` (the host sets it once: [`set_search_path`]) and the places the toolchains put it; what is
//! missing comes with the command that installs it on this system ([`install_hints`]). Only finds: runs nothing.

use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use serde::Serialize;

type PathFn = Box<dyn Fn() -> OsString + Send + Sync>;
static SEARCH: OnceLock<PathFn> = OnceLock::new();

/// The host gives the `PATH` to search (the login shell's). Set once; later calls change nothing.
pub fn set_search_path(f: impl Fn() -> OsString + Send + Sync + 'static) {
    let _ = SEARCH.set(Box::new(f));
}

/// The `PATH` the debuggers are looked up in: the host's, or the process's.
pub fn search_path() -> OsString {
    SEARCH
        .get()
        .map(|f| f())
        .or_else(|| std::env::var_os("PATH"))
        .unwrap_or_default()
}

fn home() -> Option<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from)
}

#[cfg(unix)]
fn executable(p: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt;
    p.metadata()
        .map(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
        .unwrap_or(false)
}
#[cfg(not(unix))]
fn executable(p: &Path) -> bool {
    p.is_file()
}

/// Where the toolchains put an `lldb-dap` that is not on the `PATH`: swiftly, Homebrew's LLVM, and the
/// distributions' `/usr/lib/llvm-<n>/bin` (the newest first).
pub fn extra_dirs(home: Option<&Path>, usr_lib: &Path) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Some(h) = home {
        out.push(h.join(".local/share/swiftly/bin"));
        out.push(h.join(".local/bin"));
    }
    out.push(PathBuf::from("/opt/homebrew/opt/llvm/bin"));
    out.push(PathBuf::from("/usr/local/opt/llvm/bin"));
    let mut llvm: Vec<(u32, PathBuf)> = std::fs::read_dir(usr_lib)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().to_string_lossy().to_string();
            let v = name.strip_prefix("llvm-")?.parse::<u32>().ok()?;
            Some((v, e.path().join("bin")))
        })
        .collect();
    llvm.sort_by_key(|x| std::cmp::Reverse(x.0));
    out.extend(llvm.into_iter().map(|(_, p)| p));
    out
}

/// Where Apple puts `lldb-dap` on macOS: the Command Line Tools and every Xcode in `/Applications` (`Xcode.app`,
/// `Xcode-beta.app`, …). `/usr/bin` only has the `lldb` shim — `lldb-dap` has none, so with the Command Line Tools
/// installed (`xcrun -f lldb-dap` finds it) the pane still said «no DAP adapter» and F5 did nothing on a Mac.
pub fn apple_dirs(applications: &Path, developer: &Path) -> Vec<PathBuf> {
    let mut out = vec![developer.join("CommandLineTools/usr/bin")];
    let mut xcodes: Vec<PathBuf> = std::fs::read_dir(applications)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| {
            let n = e.file_name().to_string_lossy().to_string();
            n.starts_with("Xcode") && n.ends_with(".app")
        })
        .map(|e| e.path().join("Contents/Developer/usr/bin"))
        .collect();
    xcodes.sort();
    out.extend(xcodes);
    out
}

/// `name` in the `PATH`'s folders, then in `extra`.
pub fn find_in(name: &str, path: &OsStr, extra: &[PathBuf]) -> Option<PathBuf> {
    std::env::split_paths(path)
        .chain(extra.iter().cloned())
        .map(|d| d.join(name))
        .find(|p| executable(p))
}

/// The newest `<base>-<n>` (`lldb-dap-18`) in `dirs`.
fn versioned(base: &str, dirs: &[PathBuf]) -> Option<PathBuf> {
    let prefix = format!("{base}-");
    let mut best: Option<(u32, PathBuf)> = None;
    for d in dirs {
        for e in std::fs::read_dir(d).into_iter().flatten().flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let Some(v) = name
                .strip_prefix(&prefix)
                .and_then(|n| n.parse::<u32>().ok())
            else {
                continue;
            };
            if executable(&e.path()) && best.as_ref().is_none_or(|(b, _)| v > *b) {
                best = Some((v, e.path()));
            }
        }
    }
    best.map(|(_, p)| p)
}

/// The stdio DAP adapter: `lldb-dap` (or the older `lldb-vscode`) on the `PATH` or in `extra`, then a versioned one
/// (`lldb-dap-18`, what Ubuntu installs).
pub fn lldb_dap_in(path: &OsStr, extra: &[PathBuf]) -> Option<PathBuf> {
    for name in crate::dapc::STDIO_ADAPTERS {
        if let Some(p) = find_in(name, path, extra) {
            return Some(p);
        }
    }
    let dirs: Vec<PathBuf> = std::env::split_paths(path)
        .chain(extra.iter().cloned())
        .collect();
    crate::dapc::STDIO_ADAPTERS
        .iter()
        .find_map(|n| versioned(n, &dirs))
}

/// The `lldb-dap` this app uses.
pub fn lldb_dap() -> Option<PathBuf> {
    let mut extra = extra_dirs(home().as_deref(), Path::new("/usr/lib"));
    if cfg!(target_os = "macos") {
        extra.extend(apple_dirs(
            Path::new("/Applications"),
            Path::new("/Library/Developer"),
        ));
    }
    lldb_dap_in(&search_path(), &extra)
}

/// The `gdb` this app uses.
pub fn gdb() -> Option<PathBuf> {
    find_in("gdb", &search_path(), &[])
}

/// What installs a missing debugger here: the system's package manager (shown, never run — it asks for `sudo`).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallHint {
    /// `lldb-dap` or `gdb`
    pub tool: String,
    /// `apt`, `dnf`, `pacman`, `zypper`, `xcode`
    pub manager: String,
    pub command: String,
}

/// The distribution's family, from `/etc/os-release` (`ID` and `ID_LIKE`).
fn family(os_release: &str) -> Option<&'static str> {
    let mut ids = Vec::new();
    for l in os_release.lines() {
        if let Some(v) = l.strip_prefix("ID=").or_else(|| l.strip_prefix("ID_LIKE=")) {
            ids.extend(v.trim_matches('"').split_whitespace().map(str::to_string));
        }
    }
    let has = |xs: &[&str]| ids.iter().any(|i| xs.contains(&i.as_str()));
    if has(&["debian", "ubuntu"]) {
        Some("apt")
    } else if has(&["fedora", "rhel", "centos"]) {
        Some("dnf")
    } else if has(&["arch"]) {
        Some("pacman")
    } else if has(&["suse", "opensuse"]) {
        Some("zypper")
    } else {
        None
    }
}

/// The commands that install what is missing. `os` is `std::env::consts::OS`; `os_release` the text of
/// `/etc/os-release` (Linux). An unknown system gets none: the pane names what to install.
pub fn install_hints(lldb_dap: bool, gdb: bool, os: &str, os_release: &str) -> Vec<InstallHint> {
    let hint = |tool: &str, manager: &str, command: String| InstallHint {
        tool: tool.into(),
        manager: manager.into(),
        command,
    };
    let mut out = Vec::new();
    if os == "macos" {
        if !lldb_dap {
            out.push(hint("lldb-dap", "xcode", "xcode-select --install".into()));
        }
        return out;
    }
    let Some(m) = (if os == "linux" {
        family(os_release)
    } else {
        None
    }) else {
        return out;
    };
    let install = |pkg: &str| match m {
        "apt" => format!("sudo apt install {pkg}"),
        "dnf" => format!("sudo dnf install {pkg}"),
        "pacman" => format!("sudo pacman -S {pkg}"),
        _ => format!("sudo zypper install {pkg}"),
    };
    // Ubuntu's `lldb` brings `lldb-dap-<n>`; Fedora's and Arch's bring `lldb-dap`
    if !lldb_dap {
        out.push(hint("lldb-dap", m, install("lldb")));
    }
    if !gdb {
        out.push(hint("gdb", m, install("gdb")));
    }
    out
}

/// The install hints for this machine.
pub fn install_hints_here(lldb_dap: bool, gdb: bool) -> Vec<InstallHint> {
    let rel = std::fs::read_to_string("/etc/os-release").unwrap_or_default();
    install_hints(lldb_dap, gdb, std::env::consts::OS, &rel)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn exe(p: &Path) {
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        tutor_testkit::write_exec(p, "#!/bin/sh\n");
    }

    #[test]
    fn lldb_dap_is_found_outside_the_apps_path() {
        let t = tempfile::tempdir().unwrap();
        let (bin, home, usr_lib) = (
            t.path().join("bin"),
            t.path().join("home"),
            t.path().join("usr/lib"),
        );
        std::fs::create_dir_all(&bin).unwrap();
        let path = bin.clone().into_os_string();
        let extra = || extra_dirs(Some(&home), &usr_lib);
        assert_eq!(lldb_dap_in(&path, &extra()), None);

        // the distribution's: /usr/lib/llvm-<n>/bin, the newest
        exe(&usr_lib.join("llvm-17/bin/lldb-dap"));
        exe(&usr_lib.join("llvm-18/bin/lldb-dap"));
        assert_eq!(
            lldb_dap_in(&path, &extra()),
            Some(usr_lib.join("llvm-18/bin/lldb-dap"))
        );
        // swiftly's comes before them
        exe(&home.join(".local/share/swiftly/bin/lldb-dap"));
        assert_eq!(
            lldb_dap_in(&path, &extra()),
            Some(home.join(".local/share/swiftly/bin/lldb-dap"))
        );
        // and the PATH's before everything
        exe(&bin.join("lldb-dap"));
        assert_eq!(lldb_dap_in(&path, &extra()), Some(bin.join("lldb-dap")));
    }

    #[test]
    fn on_a_mac_the_command_line_tools_and_xcode_count() {
        let t = tempfile::tempdir().unwrap();
        let (apps, dev) = (t.path().join("Applications"), t.path().join("Developer"));
        std::fs::create_dir_all(apps.join("Safari.app")).unwrap();
        let path = t.path().join("bin").into_os_string();
        assert_eq!(lldb_dap_in(&path, &apple_dirs(&apps, &dev)), None);
        // only Xcode-beta has it
        exe(&apps.join("Xcode-beta.app/Contents/Developer/usr/bin/lldb-dap"));
        assert_eq!(
            lldb_dap_in(&path, &apple_dirs(&apps, &dev)),
            Some(apps.join("Xcode-beta.app/Contents/Developer/usr/bin/lldb-dap"))
        );
        // the Command Line Tools (what `xcode-select --install` gives) come first
        exe(&dev.join("CommandLineTools/usr/bin/lldb-dap"));
        assert_eq!(
            lldb_dap_in(&path, &apple_dirs(&apps, &dev)),
            Some(dev.join("CommandLineTools/usr/bin/lldb-dap"))
        );
    }

    #[test]
    fn a_versioned_lldb_dap_counts_and_the_newest_wins() {
        let t = tempfile::tempdir().unwrap();
        let bin = t.path().join("bin");
        exe(&bin.join("lldb-dap-17"));
        exe(&bin.join("lldb-dap-19"));
        exe(&bin.join("lldb-dap-x"));
        std::fs::write(bin.join("lldb-dap-20"), "not executable").unwrap();
        let path = bin.clone().into_os_string();
        assert_eq!(lldb_dap_in(&path, &[]), Some(bin.join("lldb-dap-19")));
    }

    #[test]
    fn the_older_name_still_counts() {
        let t = tempfile::tempdir().unwrap();
        exe(&t.path().join("lldb-vscode"));
        assert_eq!(
            lldb_dap_in(t.path().as_os_str(), &[]),
            Some(t.path().join("lldb-vscode"))
        );
    }

    #[test]
    fn the_install_hints_follow_the_system() {
        let ubuntu = "NAME=\"Ubuntu\"\nID=ubuntu\nID_LIKE=debian\n";
        assert_eq!(
            install_hints(false, false, "linux", ubuntu)
                .iter()
                .map(|h| (h.tool.as_str(), h.command.as_str()))
                .collect::<Vec<_>>(),
            vec![
                ("lldb-dap", "sudo apt install lldb"),
                ("gdb", "sudo apt install gdb")
            ]
        );
        assert_eq!(
            install_hints(true, false, "linux", "ID=fedora\n")[0].command,
            "sudo dnf install gdb"
        );
        assert_eq!(
            install_hints(false, true, "linux", "ID=\"manjaro\"\nID_LIKE=arch\n")[0].command,
            "sudo pacman -S lldb"
        );
        assert_eq!(
            install_hints(
                false,
                true,
                "linux",
                "ID=opensuse-tumbleweed\nID_LIKE=\"opensuse suse\"\n"
            )[0]
            .manager,
            "zypper"
        );
        assert!(install_hints(true, true, "linux", ubuntu).is_empty());
        assert!(install_hints(false, false, "linux", "ID=nixos\n").is_empty());
        assert_eq!(
            install_hints(false, false, "macos", "")[0].command,
            "xcode-select --install"
        );
    }
}
