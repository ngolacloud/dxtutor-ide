//! The files that change on disk, whoever writes them (ADR-0018 G7): what «Watch» re-runs the affected tests for. The
//! editor's own saves are only part of it — an agent, a terminal and `git checkout` write too.

use std::collections::{BTreeSet, HashSet};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::sync::{Arc, Mutex, Weak};
use std::time::{Duration, Instant};

use notify::event::{EventKind, ModifyKind};
use notify::{RecommendedWatcher, RecursiveMode, Watcher};

/// How long the disk stays quiet before the files are told.
const QUIET: Duration = Duration::from_millis(300);
/// The longest a change waits while others keep coming.
const LONGEST: Duration = Duration::from_secs(3);
/// More changes than this at once (a branch switch) tell the first ones.
const MAX_FILES: usize = 2000;
/// Linux watches folder by folder, out of a budget the whole session shares.
const MAX_DIRS: usize = 5000;
/// Never source code, and all a folder without git has to go by.
const SKIP: [&str; 6] = [
    ".git",
    "node_modules",
    "target",
    "__pycache__",
    ".venv",
    ".pytest_cache",
];

/// Linux has no recursive watch: `notify` would walk into `node_modules` and `target` too.
const BY_FOLDER: bool = cfg!(target_os = "linux");

/// Watches until it is dropped.
pub struct Watch {
    _watcher: Arc<Mutex<RecommendedWatcher>>,
}

/// Calls `on` with the files that changed (relative to `root`, sorted), without the ones git ignores.
pub fn start(root: &Path, on: impl Fn(Vec<String>) + Send + 'static) -> Result<Watch, String> {
    let root = root.canonicalize().map_err(|e| e.to_string())?;
    let (tx, rx) = channel();
    let watcher = notify::recommended_watcher(move |e| {
        let _ = tx.send(e);
    })
    .map_err(|e| e.to_string())?;
    let watcher = Arc::new(Mutex::new(watcher));
    if BY_FOLDER {
        let (dirs, _) = tree(&root, &root);
        if dirs.len() > MAX_DIRS {
            return Err(format!(
                "the project has more than {MAX_DIRS} folders to watch"
            ));
        }
        add(&watcher, &dirs)?;
    } else {
        watcher
            .lock()
            .map_err(|e| e.to_string())?
            .watch(&root, RecursiveMode::Recursive)
            .map_err(|e| e.to_string())?;
    }
    // the thread ends when the watcher goes: its end of the channel goes with it
    let weak = Arc::downgrade(&watcher);
    std::thread::spawn(move || {
        while let Ok(first) = rx.recv() {
            let mut got = BTreeSet::new();
            let since = Instant::now();
            take(&root, &weak, first, &mut got);
            while since.elapsed() < LONGEST {
                match rx.recv_timeout(QUIET) {
                    Ok(e) => take(&root, &weak, e, &mut got),
                    Err(RecvTimeoutError::Timeout) => break,
                    Err(RecvTimeoutError::Disconnected) => return,
                }
            }
            let files = wanted(&root, got);
            // stopped while git was answering
            if weak.strong_count() > 0 && !files.is_empty() {
                on(files);
            }
        }
    });
    Ok(Watch { _watcher: watcher })
}

fn add(watcher: &Mutex<RecommendedWatcher>, dirs: &[PathBuf]) -> Result<(), String> {
    let mut w = watcher.lock().map_err(|e| e.to_string())?;
    for d in dirs {
        w.watch(d, RecursiveMode::NonRecursive)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// The folders and files under `dir` that git does not ignore.
fn tree(root: &Path, dir: &Path) -> (Vec<PathBuf>, Vec<PathBuf>) {
    let (mut dirs, mut files) = (vec![], vec![]);
    if skipped(root, dir) {
        return (dirs, files);
    }
    let walk = ignore::WalkBuilder::new(dir)
        .hidden(false)
        .follow_links(false)
        .filter_entry(|e| !SKIP.iter().any(|s| e.file_name() == *s))
        .build();
    for e in walk.flatten() {
        match e.file_type() {
            Some(t) if t.is_dir() => dirs.push(e.into_path()),
            Some(t) if t.is_file() => files.push(e.into_path()),
            _ => {}
        }
        if dirs.len() > MAX_DIRS {
            break;
        }
    }
    (dirs, files)
}

fn skipped(root: &Path, p: &Path) -> bool {
    p.strip_prefix(root).map_or(true, |r| {
        r.components()
            .any(|c| SKIP.iter().any(|s| c.as_os_str() == *s))
    })
}

fn take(
    root: &Path,
    watcher: &Weak<Mutex<RecommendedWatcher>>,
    event: notify::Result<notify::Event>,
    got: &mut BTreeSet<PathBuf>,
) {
    let Ok(event) = event else { return };
    if matches!(
        event.kind,
        EventKind::Access(_) | EventKind::Modify(ModifyKind::Metadata(_))
    ) {
        return;
    }
    for p in event.paths {
        if got.len() >= MAX_FILES || skipped(root, &p) {
            continue;
        }
        if p.is_dir() {
            // a new folder may already have files in it by the time it is watched
            if BY_FOLDER && !matches!(event.kind, EventKind::Remove(_)) && p != root {
                let (dirs, files) = tree(root, &p);
                if let Some(w) = watcher.upgrade() {
                    let _ = add(&w, &dirs);
                }
                got.extend(files);
            }
        } else {
            got.insert(p);
        }
    }
}

/// Relative paths with `/`, without what git ignores.
fn wanted(root: &Path, got: BTreeSet<PathBuf>) -> Vec<String> {
    let files: Vec<String> = got
        .iter()
        .filter_map(|p| p.strip_prefix(root).ok())
        .map(|p| p.to_string_lossy().replace('\\', "/"))
        .filter(|p| !p.is_empty())
        .take(MAX_FILES)
        .collect();
    let out = ignored(root, &files);
    files.into_iter().filter(|f| !out.contains(f)).collect()
}

/// The files git ignores; none outside a repository.
fn ignored(root: &Path, files: &[String]) -> HashSet<String> {
    use std::io::Write;
    let child = Command::new("git")
        .args(["check-ignore", "-z", "--stdin"])
        .current_dir(root)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn();
    let Ok(mut child) = child else {
        return HashSet::new();
    };
    let list = files.join("\0") + "\0";
    // from another thread: git answers while it reads, and both pipes could fill
    let stdin = child.stdin.take();
    let feed = std::thread::spawn(move || {
        if let Some(mut s) = stdin {
            let _ = s.write_all(list.as_bytes());
        }
    });
    let out = child.wait_with_output();
    let _ = feed.join();
    out.map(|o| {
        String::from_utf8_lossy(&o.stdout)
            .split('\0')
            .filter(|s| !s.is_empty())
            .map(String::from)
            .collect()
    })
    .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::Receiver;

    fn watched(root: &Path) -> (Watch, Receiver<Vec<String>>) {
        let (tx, rx) = channel();
        let w = start(root, move |f| {
            let _ = tx.send(f);
        })
        .unwrap();
        // macOS may still tell of what was written just before the watch began
        while rx.recv_timeout(Duration::from_millis(900)).is_ok() {}
        (w, rx)
    }

    /// Everything told until the disk goes quiet.
    fn told(rx: &Receiver<Vec<String>>) -> BTreeSet<String> {
        let mut out = BTreeSet::new();
        let mut wait = Duration::from_secs(8);
        while let Ok(f) = rx.recv_timeout(wait) {
            out.extend(f);
            wait = Duration::from_millis(900);
        }
        out
    }

    fn set(v: &[&str]) -> BTreeSet<String> {
        v.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn tells_what_changed_and_not_what_git_ignores() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        let git = Command::new("git")
            .args(["init", "-q"])
            .current_dir(r)
            .status();
        assert!(git.unwrap().success());
        std::fs::create_dir_all(r.join("src")).unwrap();
        std::fs::create_dir_all(r.join("node_modules/x")).unwrap();
        std::fs::create_dir_all(r.join("out")).unwrap();
        std::fs::write(r.join(".gitignore"), "out/\n*.log\n").unwrap();
        std::fs::write(r.join("src/a.rs"), "1").unwrap();
        std::fs::write(r.join("src/gone.rs"), "1").unwrap();
        let (w, rx) = watched(r);

        std::fs::write(r.join("src/a.rs"), "22").unwrap();
        std::fs::remove_file(r.join("src/gone.rs")).unwrap();
        std::fs::write(r.join("src/b.log"), "x").unwrap();
        std::fs::write(r.join("out/c.rs"), "x").unwrap();
        std::fs::write(r.join("node_modules/x/i.js"), "x").unwrap();
        std::fs::write(r.join(".git/HEAD2"), "x").unwrap();
        assert_eq!(told(&rx), set(&["src/a.rs", "src/gone.rs"]));

        // a folder made later, with its files
        std::fs::create_dir_all(r.join("new/deep")).unwrap();
        std::fs::write(r.join("new/deep/m.rs"), "1").unwrap();
        assert_eq!(told(&rx), set(&["new/deep/m.rs"]));
        std::fs::write(r.join("new/deep/m.rs"), "22").unwrap();
        assert_eq!(told(&rx), set(&["new/deep/m.rs"]));

        // reading is no change
        let _ = std::fs::read(r.join("src/a.rs")).unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(900)).is_err());

        drop(w);
        std::fs::write(r.join("src/a.rs"), "333").unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(1200)).is_err());
    }

    #[test]
    fn a_folder_without_git_is_watched_too() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join("__pycache__")).unwrap();
        let (_w, rx) = watched(d.path());
        std::fs::write(d.path().join("__pycache__/m.pyc"), "1").unwrap();
        std::fs::write(d.path().join("m.py"), "1").unwrap();
        assert_eq!(told(&rx), set(&["m.py"]));
        assert!(start(&d.path().join("missing"), |_| ()).is_err());
    }
}
