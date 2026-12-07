//! The worktrees view (UI phase 10b): every worktree of the open repository — the main one, the Co-Dev's, the
//! external agents' and any other — with what it costs (size, changes, last activity, the processes that run in
//! it), and the two actions, each approved by the person and audited in the open folder before and with the
//! result: removing a linked worktree (`git worktree remove`, never forced; the branch stays) and putting one to
//! sleep (SIGTERM to the processes the person saw; the worktree stays). The rules are in
//! `tutor_eval::gitwork::resources` and `crate::worktree_resources`.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tutor_eval::gitwork::{
    codev::{self, Removal},
    resources::{self, Entry},
};

use crate::worktree_resources::{processes_in, sleep, Proc, Slept, Target, MEASURED};

/// One worktree as the view shows it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    #[serde(flatten)]
    pub entry: Entry,
    /// `main`, `codev` (a Co-Dev's, Multi Co-Dev phase 3), `agent` (an external agent's) or `other`
    pub kind: &'static str,
    /// the folder name of a Co-Dev or agent worktree (the issue key, `agent/<cli>-<n>`'s key)
    pub key: Option<String>,
    /// the issue of a Co-Dev worktree, and its project in the workspace
    pub issue: Option<String>,
    pub project: Option<String>,
    /// the open Co-Dev session that works in it
    pub session: Option<String>,
    pub processes: Vec<Proc>,
    /// the exact command that removes it (none for the main worktree)
    pub remove: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    /// processes are measured on this system (Linux)
    pub measured: bool,
    pub items: Vec<Item>,
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("worktree task failed: {e}"))?
}

fn canon(p: &Path) -> PathBuf {
    std::fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf())
}

struct Bases {
    codev: PathBuf,
    agent: PathBuf,
    db: PathBuf,
}

fn bases(app: &tauri::AppHandle) -> Result<Bases, String> {
    Ok(Bases {
        codev: super::codev_worktree::base(app)?,
        agent: super::agents::base(app)?,
        db: crate::board::db_path(app)?,
    })
}

fn kind_of(root: &Path, b: &Bases, e: &Entry) -> (&'static str, Option<String>) {
    if e.main {
        return ("main", None);
    }
    let p = Path::new(&e.path);
    let parent = p.parent().map(canon);
    let key = p.file_name().map(|n| n.to_string_lossy().to_string());
    let under = |base: &Path| codev::repo_dir(root, base).ok().map(|d| canon(&d)) == parent;
    if under(&b.agent) {
        ("agent", key)
    } else if under(&b.codev) {
        ("codev", key)
    } else {
        ("other", None)
    }
}

fn overview(root: &str, b: &Bases) -> Result<Overview, String> {
    let r = Path::new(root);
    let entries = resources::entries(r)?;
    let listed = crate::codev_worktree::list(&b.db, &b.codev, root).unwrap_or_default();
    let procs = processes_in(
        &entries
            .iter()
            .map(|e| PathBuf::from(&e.path))
            .collect::<Vec<_>>(),
    );
    let items = entries
        .into_iter()
        .zip(procs)
        .map(|(entry, processes)| {
            let (kind, key) = kind_of(r, b, &entry);
            let codev = listed.iter().find(|l| {
                kind == "codev" && canon(Path::new(&l.info.path)) == canon(Path::new(&entry.path))
            });
            Item {
                kind,
                key,
                issue: codev.map(|l| l.issue.clone()),
                project: codev.and_then(|l| l.project.clone()),
                session: crate::codev_worktree::session_in(&entry.path),
                remove: (!entry.main)
                    .then(|| {
                        resources::removal_plan(r, &entry.path)
                            .ok()
                            .map(|x| x.command)
                    })
                    .flatten(),
                processes,
                entry,
            }
        })
        .collect();
    Ok(Overview {
        measured: MEASURED,
        items,
    })
}

/// Every worktree of the repository of `root`, with its cost. Read only.
#[tauri::command]
pub async fn worktrees_overview(app: tauri::AppHandle, root: String) -> Result<Overview, String> {
    let b = bases(&app)?;
    blocking(move || overview(root.trim(), &b)).await
}

fn still_running(path: &str) -> Result<(), String> {
    let p = processes_in(&[PathBuf::from(path)]).remove(0);
    if p.is_empty() {
        return Ok(());
    }
    let list = p
        .iter()
        .map(|x| format!("{} {}", x.pid, x.command))
        .collect::<Vec<_>>()
        .join("; ");
    Err(format!(
        "{} process(es) still run in it ({list}): put it to sleep first",
        p.len()
    ))
}

/// Removes the linked worktree at `path` with the approved `command` (never forced: uncommitted changes keep it;
/// the branch stays). Refused while a Co-Dev session or a process works in it. Audited.
#[tauri::command]
pub async fn worktree_remove(
    app: tauri::AppHandle,
    root: String,
    path: String,
    command: String,
    decided_at: Option<i64>,
) -> Result<Removal, String> {
    let b = bases(&app)?;
    blocking(move || {
        let root = root.trim().to_string();
        let r = Path::new(&root);
        let plan = resources::removal_plan(r, &path)?;
        let entry = resources::entries_capped(r, 0)?
            .into_iter()
            .find(|e| canon(Path::new(&e.path)) == canon(Path::new(&plan.path)))
            .ok_or_else(|| format!("{path} is not a worktree of this repository"))?;
        if let Some(s) = crate::codev_worktree::session_in(&plan.path) {
            return Err(format!(
                "the Co-Dev session {s} works in it: close it first"
            ));
        }
        still_running(&plan.path)?;
        match kind_of(r, &b, &entry) {
            // the Co-Dev's own clean-up: its issue's log, its rules
            ("codev", Some(key)) => {
                crate::codev_worktree::remove(&b.db, &b.codev, &root, &key, &command, decided_at)
            }
            _ => crate::board::audited(
                &crate::board::audit_for(&app, &root),
                "worktrees",
                "worktree.remove",
                command.clone(),
                &plan.path,
                || resources::remove_path(r, &plan.path, &command),
            ),
        }
    })
    .await
}

/// Puts the linked worktree at `path` to sleep: SIGTERM to the approved processes that are still the same and
/// still in it (the worktree stays). Audited with their command lines.
#[tauri::command]
pub async fn worktree_sleep(
    app: tauri::AppHandle,
    root: String,
    path: String,
    targets: Vec<Target>,
) -> Result<Slept, String> {
    blocking(move || {
        let root = root.trim().to_string();
        let plan = resources::removal_plan(Path::new(&root), &path)?; // a linked worktree of this repository
        if targets.is_empty() {
            return Err("no process to stop".into());
        }
        let now = processes_in(&[PathBuf::from(&plan.path)]).remove(0);
        let shown = targets
            .iter()
            .map(|t| {
                let c = now
                    .iter()
                    .find(|p| p.pid == t.pid)
                    .map(|p| p.command.as_str())
                    .unwrap_or("?");
                format!("kill -TERM {}  # {c}", t.pid)
            })
            .collect::<Vec<_>>()
            .join("\n");
        crate::board::audited(
            &crate::board::audit_for(&app, &root),
            "worktrees",
            "worktree.sleep",
            shown,
            &plan.path,
            || {
                sleep(
                    Path::new(&plan.path),
                    &targets,
                    std::time::Duration::from_secs(5),
                )
            },
        )
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn git(dir: &Path, args: &[&str]) {
        let o = Command::new("git")
            .args([
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@t",
                "-c",
                "init.defaultBranch=main",
            ])
            .args(args)
            .current_dir(dir)
            .output()
            .unwrap();
        assert!(
            o.status.success(),
            "git {args:?}: {}",
            String::from_utf8_lossy(&o.stderr)
        );
    }

    #[test]
    fn each_worktree_says_whose_it_is_and_a_running_one_is_not_removed() {
        let t = tempfile::tempdir().unwrap();
        let repo = t.path().join("repo");
        std::fs::create_dir(&repo).unwrap();
        git(&repo, &["init", "-q"]);
        std::fs::write(repo.join("a.txt"), "a").unwrap();
        git(&repo, &["add", "."]);
        git(&repo, &["commit", "-qm", "one"]);
        let b = Bases {
            codev: t.path().join("worktrees"),
            agent: t.path().join("agent-worktrees"),
            db: t.path().join("board.sqlite3"),
        };
        let cdir = codev::repo_dir(&repo, &b.codev).unwrap().join("DX-1");
        let adir = codev::repo_dir(&repo, &b.agent).unwrap().join("claude-1");
        let other = t.path().join("mine");
        for (d, br) in [(&cdir, "dx-1"), (&adir, "agent/claude-1"), (&other, "mine")] {
            std::fs::create_dir_all(d.parent().unwrap()).unwrap();
            git(
                &repo,
                &["worktree", "add", "-q", "-b", br, d.to_str().unwrap()],
            );
        }
        let o = overview(repo.to_str().unwrap(), &b).unwrap();
        let kinds: Vec<(&str, Option<&str>)> =
            o.items.iter().map(|i| (i.kind, i.key.as_deref())).collect();
        assert_eq!(kinds[0], ("main", None));
        assert!(
            kinds.contains(&("codev", Some("DX-1")))
                && kinds.contains(&("agent", Some("claude-1")))
        );
        assert!(kinds.contains(&("other", None)));
        assert!(o.items[0].remove.is_none() && o.items[1..].iter().all(|i| i.remove.is_some()));

        if MEASURED {
            let mut p = Command::new("sleep")
                .arg("30")
                .current_dir(&other)
                .spawn()
                .unwrap();
            std::thread::sleep(std::time::Duration::from_millis(100));
            let o = overview(repo.to_str().unwrap(), &b).unwrap();
            let mine = o.items.iter().find(|i| i.kind == "other").unwrap();
            assert_eq!(
                mine.processes.iter().map(|x| x.pid).collect::<Vec<_>>(),
                vec![p.id()]
            );
            let e = still_running(&mine.entry.path).unwrap_err();
            assert!(
                e.contains("sleep 30") && e.contains("put it to sleep first"),
                "{e}"
            );
            let _ = p.kill();
            let _ = p.wait();
            assert!(still_running(&mine.entry.path).is_ok());
        }
    }
}
