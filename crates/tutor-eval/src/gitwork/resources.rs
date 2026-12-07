//! UI phase 10b: every worktree of a repository — the main one, the Co-Dev's, the external agents' and any other
//! the person made — with what it costs: its size on disk, its uncommitted changes, when it last changed. And
//! removing one by its path, with the command the person approved: `git worktree remove` (never `--force`:
//! uncommitted changes keep it, the branch stays) or `git worktree prune` when its folder is already gone. The main
//! worktree is never removed. Read only, but for [`remove_path`].

use std::path::Path;
use std::time::UNIX_EPOCH;

use serde::Serialize;

use super::codev::{
    canon, dirty_files, info_of, removal_of, run_removal, same_path, trimmed, worktrees, Removal,
};

/// What a folder takes on disk (symbolic links are not followed: a linked `node_modules` is the main tree's).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Size {
    pub bytes: u64,
    pub files: u64,
    /// stopped at the cap: the folder is at least this big
    pub partial: bool,
}

/// The most entries [`size_of`] reads before it stops (`partial`).
pub const SIZE_CAP: u64 = 400_000;

/// The size of everything under `dir` (files, and links as links), at most `cap` entries.
pub fn size_of(dir: &Path, cap: u64) -> Size {
    let mut s = Size::default();
    let mut stack = vec![dir.to_path_buf()];
    let mut seen = 0u64;
    while let Some(d) = stack.pop() {
        let Ok(rd) = std::fs::read_dir(&d) else {
            continue;
        };
        for e in rd.flatten() {
            seen += 1;
            if seen > cap {
                s.partial = true;
                return s;
            }
            let Ok(m) = std::fs::symlink_metadata(e.path()) else {
                continue;
            };
            if m.is_dir() {
                stack.push(e.path());
            } else {
                s.files += 1;
                s.bytes += m.len();
            }
        }
    }
    s
}

/// One worktree as the resources view lists it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Entry {
    pub path: String,
    /// `None` when detached
    pub branch: Option<String>,
    pub head: String,
    /// the main worktree (never removed)
    pub main: bool,
    pub locked: bool,
    /// git still lists it, but its folder is gone
    pub prunable: bool,
    /// uncommitted files, tracked or new (never ignored)
    pub dirty: usize,
    /// the time of its HEAD commit (ms since the epoch)
    pub last_commit_ms: Option<u64>,
    /// the newest change on disk git knows of: its index, or an uncommitted file (ms since the epoch)
    pub last_change_ms: Option<u64>,
    pub size: Size,
}

fn mtime_ms(p: &Path) -> Option<u64> {
    let t = std::fs::metadata(p).ok()?.modified().ok()?;
    Some(t.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64)
}

fn entry_of(w: &crate::gitx::Worktree, main: bool, cap: u64) -> Entry {
    let top = Path::new(&w.path);
    let live = !w.prunable && top.is_dir();
    let dirty = if live { dirty_files(top) } else { vec![] };
    let last_commit_ms = live
        .then(|| trimmed(top, &["log", "-1", "--format=%ct", "HEAD"]))
        .flatten()
        .and_then(|s| s.parse::<u64>().ok())
        .map(|s| s * 1000);
    let index = live
        .then(|| {
            trimmed(
                top,
                &["rev-parse", "--path-format=absolute", "--git-path", "index"],
            )
        })
        .flatten();
    let last_change_ms = index
        .iter()
        .filter_map(|i| mtime_ms(Path::new(i)))
        .chain(
            dirty
                .iter()
                .take(2000)
                .filter_map(|f| mtime_ms(&top.join(f))),
        )
        .max();
    Entry {
        path: w.path.clone(),
        branch: w.branch.clone(),
        head: w.head.clone(),
        main,
        locked: w.locked,
        prunable: !live,
        dirty: dirty.len(),
        last_commit_ms,
        last_change_ms,
        size: if live {
            size_of(top, cap)
        } else {
            Size::default()
        },
    }
}

/// Every worktree of the repository at `root`, the main one first (as `git worktree list` gives them).
pub fn entries(root: &Path) -> Result<Vec<Entry>, String> {
    entries_capped(root, SIZE_CAP)
}

/// [`entries`] with another cap on the entries each size reads (the tests).
pub fn entries_capped(root: &Path, cap: u64) -> Result<Vec<Entry>, String> {
    Ok(worktrees(root)?
        .iter()
        .enumerate()
        .map(|(i, w)| entry_of(w, i == 0, cap))
        .collect())
}

/// What removing the linked worktree at `path` runs (and the uncommitted files that would keep it). Only a
/// worktree `git worktree list` gives for this repository, never the main one.
pub fn removal_plan(root: &Path, path: &str) -> Result<Removal, String> {
    let all = worktrees(root)?;
    let at = all
        .iter()
        .position(|w| same_path(&w.path, Path::new(path)))
        .ok_or_else(|| format!("{path} is not a worktree of this repository"))?;
    if at == 0 {
        return Err("the main worktree is never removed".into());
    }
    let w = &all[at];
    let key = Path::new(&w.path)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    Ok(removal_of(root, info_of(root, &key, w)))
}

/// Removes the linked worktree at `path` if the command is still the approved one and it has no uncommitted
/// changes (`removed: false` with the files, otherwise). The branch stays.
pub fn remove_path(root: &Path, path: &str, approved: &str) -> Result<Removal, String> {
    let r = removal_plan(root, path)?;
    if approved.trim() != r.command {
        return Err(format!(
            "the worktree changed since the approval: the command is now\n{}",
            r.command
        ));
    }
    run_removal(root, r)
}

/// Is `p` inside the folder `top` (both made canonical)?
pub fn inside(p: &Path, top: &Path) -> bool {
    canon(p).starts_with(canon(top))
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
    fn every_worktree_with_its_cost_and_removing_one_by_its_path() {
        let t = tempfile::tempdir().unwrap();
        let repo = t.path().join("repo");
        std::fs::create_dir(&repo).unwrap();
        git(&repo, &["init", "-q"]);
        std::fs::write(repo.join("a.txt"), "hello").unwrap();
        git(&repo, &["add", "."]);
        git(&repo, &["commit", "-qm", "one"]);
        let wt = t.path().join("wt-1");
        let gone = t.path().join("wt-gone");
        git(
            &repo,
            &["worktree", "add", "-q", "-b", "feat", wt.to_str().unwrap()],
        );
        git(
            &repo,
            &["worktree", "add", "-q", "-b", "old", gone.to_str().unwrap()],
        );
        std::fs::write(wt.join("big.bin"), vec![0u8; 10_000]).unwrap();
        std::os::unix::fs::symlink("/usr", wt.join("linked")).unwrap();

        let e = entries(&repo).unwrap();
        assert_eq!(e.len(), 3);
        assert!(e[0].main && !e[1].main);
        let w = e
            .iter()
            .find(|x| x.branch.as_deref() == Some("feat"))
            .unwrap();
        assert_eq!(w.dirty, 2, "big.bin and the link are uncommitted: {w:?}");
        assert!(
            w.size.bytes >= 10_005 && !w.size.partial,
            "the link counts as a link, never /usr: {w:?}"
        );
        assert!(w.last_commit_ms.is_some() && w.last_change_ms.is_some());
        let capped = entries_capped(&repo, 2).unwrap();
        assert!(capped[1].size.partial);

        // the main tree is never removed; a path that is not a worktree is refused
        assert!(removal_plan(&repo, repo.to_str().unwrap())
            .unwrap_err()
            .contains("main"));
        assert!(removal_plan(&repo, "/tmp/nowhere").is_err());

        // uncommitted changes keep it; the approved command must be the planned one
        let p = removal_plan(&repo, wt.to_str().unwrap()).unwrap();
        assert!(p.command.contains("worktree remove --"), "{}", p.command);
        assert!(remove_path(&repo, wt.to_str().unwrap(), "git worktree remove --force x").is_err());
        let kept = remove_path(&repo, wt.to_str().unwrap(), &p.command).unwrap();
        assert!(!kept.removed && kept.dirty.len() == 2);
        assert!(wt.is_dir());

        // a clean one goes and its branch stays; one whose folder is gone is pruned
        std::fs::remove_dir_all(&gone).unwrap();
        let e = entries(&repo).unwrap();
        assert!(e.iter().any(|x| x.prunable && x.size == Size::default()));
        let p = removal_plan(&repo, gone.to_str().unwrap()).unwrap();
        assert!(p.command.ends_with("worktree prune"), "{}", p.command);
        assert!(
            remove_path(&repo, gone.to_str().unwrap(), &p.command)
                .unwrap()
                .removed
        );
        std::fs::remove_file(wt.join("big.bin")).unwrap();
        std::fs::remove_file(wt.join("linked")).unwrap();
        let p = removal_plan(&repo, wt.to_str().unwrap()).unwrap();
        assert!(
            remove_path(&repo, wt.to_str().unwrap(), &p.command)
                .unwrap()
                .removed
        );
        assert!(!wt.exists());
        assert_eq!(entries(&repo).unwrap().len(), 1);
        git(&repo, &["rev-parse", "--verify", "feat"]);
        assert!(inside(&repo.join("a.txt"), &repo) && !inside(t.path(), &repo));
    }
}
