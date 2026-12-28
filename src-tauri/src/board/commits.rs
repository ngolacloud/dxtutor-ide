//! What git says of the commits of a folder, and the link of a commit to the issues it cites (Q3, ADR-0014 P2).

use super::*;

/// The commit `rev` of the repository `dir` is in, made on `branch` (the caller says which: the one checked out
/// for `HEAD`, the lane's for a lane commit, the worktree's for a Co-Dev worktree). `None` outside a repository,
/// before its first commit, or when `rev` is not a commit.
fn commit_info(
    dir: &Path,
    rev: &str,
    branch: Option<String>,
) -> Option<tutor_board::project::Commit> {
    if !tutor_eval::git::ref_arg_ok(rev) {
        return None;
    }
    let out = std::process::Command::new("git")
        .args([
            "log",
            "-1",
            "--format=%H%x00%s%x00%ct",
            "--end-of-options",
            rev,
            "--",
        ])
        .current_dir(dir)
        .output()
        .ok()
        .filter(|o| o.status.success())?;
    let line = String::from_utf8_lossy(&out.stdout).trim_end().to_string();
    let mut f = line.splitn(3, '\0');
    let (hash, subject, ct) = (f.next()?, f.next()?, f.next()?);
    Some(tutor_board::project::Commit {
        hash: hash.to_string(),
        subject: subject.to_string(),
        at: ct.trim().parse::<i64>().ok()? * 1000,
        branch: branch.filter(|b| !b.is_empty()),
    })
}

/// The commit at `HEAD` of the repository `dir` is in, with the branch it was made on (none when `HEAD` is
/// detached). `None` outside a repository or before its first commit.
fn head_commit(dir: &Path) -> Option<tutor_board::project::Commit> {
    let branch = std::process::Command::new("git")
        .args(["symbolic-ref", "--short", "-q", "HEAD"])
        .current_dir(dir)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());
    commit_info(dir, "HEAD", branch)
}

/// Q3 phase 2 (ADR-0014 P2): links the commit at `HEAD` of `root` — or, with `lane`, the tip of that branch (a
/// lane commit is made without a checkout) — to its issues. See [`project_link_head`].
pub(super) fn link_head(
    store: &mut ProjectStore,
    root: &str,
    actor: &str,
    lane: Option<&str>,
) -> Result<Option<Project>, ProjectError> {
    let commit = match lane.map(str::trim).filter(|b| !b.is_empty()) {
        Some(b) if !tutor_eval::git::ref_arg_ok(b) => {
            return Err(ProjectError {
                code: "invalid".into(),
                message: format!("not a branch: {b}"),
                overridable: false,
            })
        }
        Some(b) => commit_info(
            Path::new(root),
            &format!("refs/heads/{b}"),
            Some(b.to_string()),
        ),
        None => head_commit(Path::new(root)),
    };
    let Some(commit) = commit else {
        return Ok(None);
    };
    store.link_commits_if_project(root, actor, now_ms(), vec![commit])
}

/// ADR-0014 P2b: links the commit `sha` that the app made in `dir` (a Co-Dev worktree) on `branch` to the issues
/// of the Project at `project` — only when that folder has one (never creates it). The commit is already made: a
/// link that fails is said in the log and never undoes it.
pub fn link_commit(db: &Path, project: &str, dir: &Path, sha: &str, branch: Option<String>) {
    let Some(commit) = commit_info(dir, sha, branch) else {
        return;
    };
    let r = ProjectStore::open(db).and_then(|mut st| {
        st.link_commits_if_project(project, &actor(project), now_ms(), vec![commit])
            .map_err(|e| e.message)
    });
    if let Err(e) = r {
        eprintln!("[project] linking {sha} to its issues failed: {e}");
    }
}

pub(super) fn git_config(dir: &Path, key: &str) -> String {
    std::process::Command::new("git")
        .args(["config", key])
        .current_dir(dir)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default()
}

/// A hora do commit do `HEAD` em ms (0 sem git, sem repositório ou sem commits).
pub(super) fn head_commit_ms(root: &Path) -> i64 {
    std::process::Command::new("git")
        .args(["log", "-1", "--format=%ct", "HEAD"])
        .current_dir(root)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .and_then(|o| {
            String::from_utf8_lossy(&o.stdout)
                .trim()
                .parse::<i64>()
                .ok()
        })
        .map_or(0, |s| s * 1000)
}
