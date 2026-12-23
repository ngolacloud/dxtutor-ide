//! ADR-0018 G4: the commit that broke a test. Thin adapters over `tutor_eval::gitwork::bisect`, which has the
//! rules; here live the searches in course (one per open folder) and the person's worktree setup.
//!
//! A step takes as long as the project's tests. While it runs the search is out of the table: stopping only
//! forgets it, and the worktree is removed as soon as that test run ends.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use tutor_eval::gitwork::{
    bisect::{self, Plan, Request, Session, State},
    codev,
    setup::{self, Setup},
};

/// `id` tells a search from a later one of the same folder.
struct Slot {
    id: u64,
    /// `None` while a step runs
    session: Option<Session>,
}

static SEARCHES: Mutex<Option<HashMap<PathBuf, Slot>>> = Mutex::new(None);

fn table() -> MutexGuard<'static, Option<HashMap<PathBuf, Slot>>> {
    let mut t = SEARCHES.lock().unwrap_or_else(|e| e.into_inner());
    t.get_or_insert_with(HashMap::new);
    t
}

fn key(root: &str) -> PathBuf {
    std::fs::canonicalize(root).unwrap_or_else(|_| PathBuf::from(root))
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("bisect task failed: {e}"))?
}

/// What the person chose for the new worktrees of this repository (links, copies).
fn setup_of(file: &Path, root: &Path) -> Setup {
    codev::repo_id(root)
        .map(|id| setup::load(file, &id))
        .unwrap_or_default()
}

fn begin(root: &str, s: Session) -> State {
    static NEXT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let state = s.state();
    let id = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let old = table().get_or_insert_with(HashMap::new).insert(
        key(root),
        Slot {
            id,
            session: Some(s),
        },
    );
    drop(old); // out of the lock: it removes a folder
    state
}

fn advance(root: &str) -> Result<State, String> {
    let k = key(root);
    let (id, mut s) = {
        let mut t = table();
        let slot = t
            .as_mut()
            .and_then(|m| m.get_mut(&k))
            .ok_or("no search in course in this folder")?;
        let s = slot
            .session
            .take()
            .ok_or("this search is already testing a commit")?;
        (slot.id, s)
    };
    let r = s.step();
    let keep = r.as_ref().is_ok_and(|st| st.outcome.is_none());
    let mut t = table();
    if let Some(m) = t.as_mut() {
        if m.get(&k).is_some_and(|x| x.id == id) {
            if keep {
                m.insert(
                    k,
                    Slot {
                        id,
                        session: Some(s),
                    },
                );
                return r;
            }
            m.remove(&k);
        } else if keep {
            // stopped, or another search took its place, while the test ran
            drop(t);
            drop(s);
            return Err("STOPPED".into());
        }
    }
    drop(t);
    drop(s);
    r
}

fn forget(root: &str) -> bool {
    let old = table().as_mut().and_then(|m| m.remove(&key(root)));
    old.is_some()
}

/// The two ends, how many commits and test runs, and the exact commands (for the approval). Read-only.
#[tauri::command]
pub async fn git_bisect_plan(
    app: tauri::AppHandle,
    root: String,
    request: Request,
) -> Result<Plan, String> {
    let file = super::codev_worktree::setup_file(&app)?;
    blocking(move || {
        let root = Path::new(&root);
        bisect::plan(root, &setup_of(&file, root), &request)
    })
    .await
}

/// Creates the temporary worktree, only if the commands are still `expected` (the ones the person approved).
#[tauri::command]
pub async fn git_bisect_start(
    app: tauri::AppHandle,
    root: String,
    request: Request,
    expected: String,
) -> Result<State, String> {
    let file = super::codev_worktree::setup_file(&app)?;
    blocking(move || {
        let dir = Path::new(&root);
        let s = Session::start(dir, &setup_of(&file, dir), &request, &expected)?;
        Ok(begin(&root, s))
    })
    .await
}

/// Tests ONE commit and says where the search goes next; the worktree goes away with the answer.
#[tauri::command]
pub async fn git_bisect_step(root: String) -> Result<State, String> {
    blocking(move || advance(&root)).await
}

/// Stops the search of this folder and removes its worktree (after the test in course). `false`: there was none.
#[tauri::command]
pub async fn git_bisect_stop(root: String) -> Result<bool, String> {
    blocking(move || Ok(forget(&root))).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn g(d: &Path, a: &[&str]) {
        let o = Command::new("git")
            .arg("-C")
            .arg(d)
            .args(a)
            .output()
            .unwrap();
        assert!(
            o.status.success(),
            "git {a:?}: {}",
            String::from_utf8_lossy(&o.stderr)
        );
    }

    /// Three commits; the test breaks at the third. `slow`: each test run takes that long.
    fn repo(slow: &str) -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        let p = d.path();
        g(p, &["init", "-q", "-b", "main"]);
        g(p, &["config", "user.name", "Ana"]);
        g(p, &["config", "user.email", "ana@example.com"]);
        g(p, &["config", "commit.gpgsign", "false"]);
        std::fs::create_dir(p.join("tests")).unwrap();
        std::fs::write(p.join("tests/__init__.py"), "").unwrap();
        std::fs::write(p.join("requirements.txt"), "").unwrap();
        std::fs::write(
            p.join("test_n.py"),
            format!("import time, unittest\nfrom n import N\n\n\nclass T(unittest.TestCase):\n    def test_n(self):\n        time.sleep({slow})\n        self.assertLess(N, 2)\n"),
        )
        .unwrap();
        for i in 0..3 {
            std::fs::write(p.join("n.py"), format!("N = {i}\n")).unwrap();
            g(p, &["add", "-A"]);
            g(p, &["commit", "-q", "-m", &format!("n {i}")]);
        }
        d
    }

    fn open(d: &Path) -> String {
        let r = Request {
            good: "HEAD~2".into(),
            bad: "HEAD".into(),
            runner: "unittest:.".into(),
            test: String::new(),
        };
        let s = Setup::default();
        let shown = bisect::plan(d, &s, &r).unwrap().display;
        let root = d.display().to_string();
        begin(&root, Session::start(d, &s, &r, &shown).unwrap());
        root
    }

    fn worktrees(d: &Path) -> usize {
        let o = Command::new("git")
            .arg("-C")
            .arg(d)
            .args(["worktree", "list"])
            .output()
            .unwrap();
        String::from_utf8_lossy(&o.stdout).lines().count()
    }

    #[test]
    fn a_search_ends_with_the_commit_and_no_worktree() {
        let d = repo("0");
        let root = open(d.path());
        assert_eq!(worktrees(d.path()), 2);
        let last = loop {
            let s = advance(&root).unwrap();
            if let Some(o) = s.outcome {
                break o;
            }
        };
        assert_eq!(last.commits[0].subject, "n 2");
        assert_eq!(worktrees(d.path()), 1);
        assert!(advance(&root).unwrap_err().contains("no search"));
        assert!(!forget(&root));
    }

    #[test]
    fn stopping_works_between_two_tests_and_during_one() {
        let d = repo("0");
        let root = open(d.path());
        advance(&root).unwrap();
        assert!(forget(&root));
        assert_eq!(worktrees(d.path()), 1);

        let d = repo("1");
        let root = open(d.path());
        let r2 = root.clone();
        let run = std::thread::spawn(move || advance(&r2));
        // the step took the search out of the table: a second one is refused
        while table()
            .as_ref()
            .and_then(|m| m.get(&key(&root)))
            .is_some_and(|s| s.session.is_some())
        {
            std::thread::sleep(std::time::Duration::from_millis(5));
        }
        assert!(advance(&root).unwrap_err().contains("already testing"));
        assert!(forget(&root));
        assert_eq!(run.join().unwrap().unwrap_err(), "STOPPED");
        assert_eq!(worktrees(d.path()), 1);
    }
}
