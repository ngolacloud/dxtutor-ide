//! Git integration for the IDE (section 5 — daily work).
//!
//! Read-only: list the working-tree changes and produce a unified diff, so the editor can
//! show a Git diff view. Never mutates the repository. Degrades honestly (empty) when the
//! folder is not a git repo or git is absent.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;

/// One changed path with its porcelain status. `status` keeps the trimmed code for
/// back-compat; `index` / `work` are the raw X (staged) and Y (worktree) columns so the
/// SCM view can group Staged vs Changes like VSCode / GitLens.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitChange {
    pub path: String,
    pub status: String,
    pub index: String,
    pub work: String,
}

/// Run `git -C root <args>` and capture stdout, or `None` if git failed / isn't a repo.
fn git(root: &Path, args: &[&str]) -> Option<String> {
    let out = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(args)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).to_string())
}

/// The settings of a repository's own `.git/config` that would run a command on the reads the IDE does by
/// itself (status on opening a folder, the pager): neutralised for every git this process starts, with the
/// precedence of `git -c` (`GIT_CONFIG_COUNT`/`_KEY_n`/`_VALUE_n`, git ≥ 2.31). A folder received as an
/// archive brings its `.git/config`; a clone never does. The external diff and textconv commands are turned
/// off per call (`--no-ext-diff --no-textconv`): an empty `diff.external` breaks `git diff`.
pub const HARDENED_CONFIG: [(&str, &str); 2] = [("core.fsmonitor", "false"), ("core.pager", "cat")];

/// Marks that [`harden_process_env`] set the variables (the human's own terminal takes them away).
pub const HARDENED_MARK: &str = "DXTUTOR_GIT_HARDENED";

/// The variables [`harden_process_env`] sets, or nothing when the environment already has a
/// `GIT_CONFIG_COUNT` of its own (never overwritten).
pub fn hardening_vars(existing_count: Option<&str>) -> Vec<(String, String)> {
    if existing_count.is_some() {
        return vec![];
    }
    let mut v = vec![(
        "GIT_CONFIG_COUNT".to_string(),
        HARDENED_CONFIG.len().to_string(),
    )];
    for (i, (k, val)) in HARDENED_CONFIG.iter().enumerate() {
        v.push((format!("GIT_CONFIG_KEY_{i}"), k.to_string()));
        v.push((format!("GIT_CONFIG_VALUE_{i}"), val.to_string()));
    }
    v.push((HARDENED_MARK.to_string(), "1".to_string()));
    v
}

/// Sets [`hardening_vars`] in this process. Call once, at startup, before any thread starts.
pub fn harden_process_env() {
    let existing = std::env::var("GIT_CONFIG_COUNT").ok();
    for (k, v) in hardening_vars(existing.as_deref()) {
        std::env::set_var(k, v);
    }
}

/// The names to take out of the environment of the human's own terminal (their git, their config).
pub fn hardened_names() -> Vec<String> {
    hardening_vars(None).into_iter().map(|(k, _)| k).collect()
}

/// Is `root` inside a git work tree?
pub fn is_repo(root: &Path) -> bool {
    git(root, &["rev-parse", "--is-inside-work-tree"])
        .map(|s| s.trim() == "true")
        .unwrap_or(false)
}

/// The current branch name (or a short commit when detached), for a status-bar indicator.
/// `None` when `root` is not a git repo.
pub fn current_branch(root: &Path) -> Option<String> {
    let name = git(root, &["rev-parse", "--abbrev-ref", "HEAD"])?;
    let name = name.trim();
    if name.is_empty() {
        return None;
    }
    if name == "HEAD" {
        // Detached: fall back to the short commit hash.
        return git(root, &["rev-parse", "--short", "HEAD"]).map(|s| format!("@{}", s.trim()));
    }
    Some(name.to_string())
}

/// The working-tree changes (`git status --porcelain`): modified, added, deleted and
/// untracked paths. Empty when clean or not a repo.
pub fn changed_files(root: &Path) -> Vec<GitChange> {
    // `--untracked-files=all` expands untracked DIRECTORIES into their individual files, so
    // every entry is a real file the UI can open/diff (a bare `dir/` entry would otherwise
    // fail `read_text_file`/`git diff` with "Is a directory").
    let out = match git(root, &["status", "--porcelain", "--untracked-files=all"]) {
        Some(o) => o,
        None => return Vec::new(),
    };
    out.lines()
        .filter(|l| l.len() > 3)
        .map(|l| {
            let (code, path) = l.split_at(2);
            let chars: Vec<char> = code.chars().collect();
            let index = chars.first().copied().unwrap_or(' ');
            let work = chars.get(1).copied().unwrap_or(' ');
            // Porcelain may quote paths with spaces/unicode and show "old -> new" on rename.
            let path = path.trim();
            let path = path.rsplit(" -> ").next().unwrap_or(path).trim_matches('"');
            GitChange {
                status: code.trim().to_string(),
                index: index.to_string(),
                work: work.to_string(),
                path: path.to_string(),
            }
        })
        .collect()
}

/// One commit for the graph view: hash + parents (for lane drawing), subject, author,
/// relative date and any refs (branches/tags) pointing at it.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitCommit {
    pub hash: String,
    pub short: String,
    pub parents: Vec<String>,
    pub subject: String,
    pub author: String,
    pub date: String,
    pub refs: Vec<String>,
}

/// "Every ref" for a `git log`/`shortlog`: branches, remotes, tags and HEAD, without the commits dxtutor keeps for
/// itself under `refs/dxtutor/` (undo snapshots, reviewed merges, checkpoints). The `*` also matches the levels
/// below, and git only applies an `--exclude` to the `--all` that comes after it.
pub(crate) const ALL_REFS: [&str; 2] = ["--exclude=refs/dxtutor/*", "--all"];

/// The last `max` commits reachable from all refs ([`ALL_REFS`]), newest first, for the
/// commit graph. Empty when not a repo. Uses an unambiguous unit-separator format so
/// subjects with any punctuation parse cleanly.
pub fn log(root: &Path, max: usize) -> Vec<GitCommit> {
    // %x1f = unit separator between fields, %x1e = record separator between commits.
    let fmt = "--pretty=format:%H%x1f%h%x1f%P%x1f%s%x1f%an%x1f%cr%x1f%D%x1e";
    let arg_max = format!("--max-count={max}");
    let [skip, all] = ALL_REFS;
    let out = match git(root, &["log", skip, all, "--topo-order", &arg_max, fmt]) {
        Some(o) => o,
        None => return Vec::new(),
    };
    out.split('\u{1e}')
        .map(str::trim)
        .filter(|r| !r.is_empty())
        .filter_map(|rec| {
            let f: Vec<&str> = rec.split('\u{1f}').collect();
            if f.len() < 7 {
                return None;
            }
            let refs = f[6]
                .split(',')
                .map(|s| s.trim().trim_start_matches("HEAD -> ").to_string())
                .filter(|s| !s.is_empty())
                .collect();
            Some(GitCommit {
                hash: f[0].to_string(),
                short: f[1].to_string(),
                parents: f[2].split_whitespace().map(String::from).collect(),
                subject: f[3].to_string(),
                author: f[4].to_string(),
                date: f[5].to_string(),
                refs,
            })
        })
        .collect()
}

/// A unified diff for a single commit (`git show`), for the graph's detail pane.
pub fn show(root: &Path, hash: &str) -> String {
    if !ref_arg_ok(hash) {
        return String::new();
    }
    git(
        root,
        &[
            "show",
            "--no-color",
            "--no-ext-diff",
            "--no-textconv",
            "--stat",
            "--patch",
            hash,
            "--",
        ],
    )
    .unwrap_or_default()
}

/// Run an isolated task in a throwaway **git worktree** of HEAD: apply `writes` (relative
/// path → content) there and return the unified diff — WITHOUT touching the working tree
/// (RF-AG-01/05). The worktree is always removed afterwards. `Err` on git failure.
pub fn worktree_patch(root: &Path, writes: &[(String, String)]) -> Result<String, String> {
    use std::sync::atomic::{AtomicU64, Ordering};
    static SEQ: AtomicU64 = AtomicU64::new(0);
    let tmp = std::env::temp_dir().join(format!(
        "dxtutor-wt-{}-{}",
        std::process::id(),
        SEQ.fetch_add(1, Ordering::Relaxed)
    ));
    let tmp_s = tmp.to_string_lossy().into_owned();
    git_mutate(root, &["worktree", "add", "--detach", &tmp_s, "HEAD"])?;

    let result = (|| -> Result<String, String> {
        for (rel, content) in writes {
            let p = tmp.join(rel);
            if let Some(parent) = p.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            std::fs::write(&p, content).map_err(|e| e.to_string())?;
        }
        git_mutate(&tmp, &["add", "-A"])?;
        Ok(git(
            &tmp,
            &["diff", "--cached", "--no-ext-diff", "--no-textconv"],
        )
        .unwrap_or_default())
    })();

    // Always clean up the worktree (best-effort), then also prune its admin entry.
    let _ = git_mutate(root, &["worktree", "remove", "--force", &tmp_s]);
    let _ = git_mutate(root, &["worktree", "prune"]);
    result
}

// ── Co-Dev sessions: an isolated git worktree per working session, like Claude Code ─────────

/// A Co-Dev session worktree: a dedicated branch + checkout where the assistant works in
/// isolation. `base` is the branch it integrates back into on delivery (develop/staging/main…).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionInfo {
    pub slug: String,
    pub branch: String,
    pub base: String,
    pub worktree: String,
}

/// Outcome of delivering (integrating) a session back onto its base branch.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeliverInfo {
    pub merged: bool,
    pub base: String,
    pub commit: String,
    pub note: String,
}

/// Lowercase, hyphen-separated, git-ref-safe slug for a session name. Non-empty.
fn slugify(name: &str) -> String {
    let mut out = String::new();
    let mut prev_dash = false;
    for c in name.trim().to_lowercase().chars() {
        if c.is_ascii_alphanumeric() {
            out.push(c);
            prev_dash = false;
        } else if !prev_dash {
            out.push('-');
            prev_dash = true;
        }
    }
    let s = out.trim_matches('-').to_string();
    if s.is_empty() {
        "session".into()
    } else {
        s
    }
}

/// Keep `.worktrees/` out of the base tree's `git status` without touching tracked files:
/// append it to `.git/info/exclude` (idempotent).
fn ensure_worktrees_excluded(root: &Path) {
    let Some(common) = git(root, &["rev-parse", "--git-common-dir"]) else {
        return;
    };
    let common = common.trim();
    let gitdir = if Path::new(common).is_absolute() {
        PathBuf::from(common)
    } else {
        root.join(common)
    };
    let excl = gitdir.join("info").join("exclude");
    let cur = std::fs::read_to_string(&excl).unwrap_or_default();
    if cur.lines().any(|l| l.trim() == ".worktrees/") {
        return;
    }
    if let Some(parent) = excl.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let mut next = cur;
    if !next.is_empty() && !next.ends_with('\n') {
        next.push('\n');
    }
    next.push_str(".worktrees/\n");
    let _ = std::fs::write(&excl, next);
}

/// Start a Co-Dev session: create `<root>/.worktrees/<slug>` on a new branch `codev/<slug>`
/// from the current HEAD, so the assistant works in isolation. `Err` when `root` is not a repo
/// or a session of the same name already exists.
pub fn session_start(root: &Path, name: &str) -> Result<SessionInfo, String> {
    if !is_repo(root) {
        return Err(crate::gitwork::text::not_a_repo());
    }
    let base = current_branch(root).ok_or_else(crate::gitwork::text::no_current_branch)?;
    let slug = slugify(name);
    let branch = format!("codev/{slug}");
    let wt = root.join(".worktrees").join(&slug);
    let wt_s = wt.to_string_lossy().into_owned();
    if wt.exists() {
        return Err(crate::gitwork::text::session_open(&slug));
    }
    ensure_worktrees_excluded(root);
    // Reuse a stale branch of the same name if present; otherwise branch from HEAD.
    let exists = git(
        root,
        &[
            "rev-parse",
            "--verify",
            "--quiet",
            &format!("refs/heads/{branch}"),
        ],
    )
    .is_some();
    if exists {
        git_mutate(root, &["worktree", "add", &wt_s, &branch])?;
    } else {
        git_mutate(root, &["worktree", "add", "-b", &branch, &wt_s, "HEAD"])?;
    }
    Ok(SessionInfo {
        slug,
        branch,
        base,
        worktree: wt_s,
    })
}

/// Deliver a session: commit anything uncommitted in the worktree, integrate its branch into
/// the base branch with a `--no-ff` merge (back in `root`), then remove the worktree and delete
/// the session branch. A clean session (no commits ahead of base) integrates nothing but is
/// still torn down. `Err` (leaving the worktree intact for inspection) on a merge conflict.
pub fn session_deliver(root: &Path, slug: &str, message: &str) -> Result<DeliverInfo, String> {
    let base = current_branch(root).ok_or_else(crate::gitwork::text::no_current_branch)?;
    let branch = format!("codev/{slug}");
    let wt = root.join(".worktrees").join(slug);
    let wt_s = wt.to_string_lossy().into_owned();
    if !wt.exists() {
        return Err(crate::gitwork::text::no_session(slug));
    }
    // 1) Commit the session's work (if the worktree is dirty).
    git_mutate(&wt, &["add", "-A"])?;
    let has_staged = git(&wt, &["diff", "--cached", "--quiet"]).is_none(); // exit 1 (None) ⇒ staged changes
    if has_staged {
        let msg = if message.trim().is_empty() {
            format!("codev session {slug}")
        } else {
            message.to_string()
        };
        commit(&wt, &msg)?;
    }
    // 2) Integrate into the base branch iff the session has commits the base lacks.
    let ahead = git(root, &["rev-list", "--count", &format!("{base}..{branch}")])
        .and_then(|s| s.trim().parse::<u32>().ok())
        .unwrap_or(0);
    let (merged, commit_short, note) = if ahead > 0 {
        require_identity(root)?;
        let out = Command::new("git")
            .arg("-C")
            .arg(root)
            .args([
                "merge",
                "--no-ff",
                "-m",
                &format!("Merge codev session {slug}"),
                &branch,
            ])
            .output()
            .map_err(|e| crate::gitwork::text::git_not_started(&e))?;
        if !out.status.success() {
            // Abort a half-done merge so the base tree is left clean; keep the worktree.
            let _ = git_mutate(root, &["merge", "--abort"]);
            return Err(crate::gitwork::text::merge_failed(
                &base,
                String::from_utf8_lossy(&out.stderr).trim(),
            ));
        }
        let short = git(root, &["rev-parse", "--short", "HEAD"])
            .map(|s| s.trim().to_string())
            .unwrap_or_default();
        (true, short, crate::gitwork::text::integrated_into(&base))
    } else {
        (
            false,
            String::new(),
            crate::gitwork::text::nothing_to_integrate(),
        )
    };
    // 3) Tear down the worktree and the session branch.
    let _ = git_mutate(root, &["worktree", "remove", "--force", &wt_s]);
    let _ = git_mutate(root, &["worktree", "prune"]);
    let _ = git_mutate(root, &["branch", "-D", &branch]);
    Ok(DeliverInfo {
        merged,
        base,
        commit: commit_short,
        note,
    })
}

/// Discard a session without integrating: remove the worktree and delete its branch.
pub fn session_discard(root: &Path, slug: &str) -> Result<(), String> {
    let branch = format!("codev/{slug}");
    let wt_s = root
        .join(".worktrees")
        .join(slug)
        .to_string_lossy()
        .into_owned();
    let _ = git_mutate(root, &["worktree", "remove", "--force", &wt_s]);
    let _ = git_mutate(root, &["worktree", "prune"]);
    git_mutate(root, &["branch", "-D", &branch])
}

/// The open Co-Dev sessions (worktrees on `codev/*` branches). Empty when not a repo.
pub fn sessions(root: &Path) -> Vec<SessionInfo> {
    let out = match git(root, &["worktree", "list", "--porcelain"]) {
        Some(o) => o,
        None => return Vec::new(),
    };
    let base = current_branch(root).unwrap_or_default();
    let mut res = Vec::new();
    let mut cur_path: Option<String> = None;
    for line in out.lines() {
        if let Some(p) = line.strip_prefix("worktree ") {
            cur_path = Some(p.trim().to_string());
        } else if let Some(b) = line.strip_prefix("branch ") {
            let b = b.trim().trim_start_matches("refs/heads/");
            if let Some(slug) = b.strip_prefix("codev/") {
                if let Some(path) = cur_path.take() {
                    res.push(SessionInfo {
                        slug: slug.to_string(),
                        branch: b.to_string(),
                        base: base.clone(),
                        worktree: path,
                    });
                }
            }
        }
    }
    res
}

/// Local branch names (`git branch`), current branch first. Empty when not a repo.
pub fn branches(root: &Path) -> Vec<String> {
    let out = match git(root, &["branch", "--format=%(refname:short)"]) {
        Some(o) => o,
        None => return Vec::new(),
    };
    let current = current_branch(root);
    let mut names: Vec<String> = out
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();
    // Current branch to the front so the UI can mark it.
    if let Some(c) = current {
        names.sort_by_key(|n| if *n == c { 0 } else { 1 });
    }
    names
}

/// Switch to an existing branch (`git checkout <branch>`).
pub fn checkout(root: &Path, branch: &str) -> Result<(), String> {
    if !ref_arg_ok(branch) {
        return Err(crate::gitwork::text::bad_branch(branch));
    }
    // `--`: the name is a branch, never a path to restore from the index
    git_mutate(root, &["checkout", branch, "--"])
}

/// A ref name from outside (the UI, a model) given to git as an argument: never empty, never an option
/// (`--orphan=…`, `--upload-pack=…`), no whitespace or control characters.
pub fn ref_arg_ok(r: &str) -> bool {
    !r.is_empty()
        && !r.starts_with('-')
        && r.len() <= 255
        && !r.chars().any(|c| c.is_control() || c.is_whitespace())
}

/// Create and switch to a new branch (`git checkout -b <branch>`).
pub fn create_branch(root: &Path, name: &str) -> Result<(), String> {
    if name.trim().is_empty() {
        return Err(crate::gitwork::text::empty_branch());
    }
    if !ref_arg_ok(name) {
        return Err(crate::gitwork::text::bad_branch(name));
    }
    git_mutate(root, &["checkout", "-b", name, "--"])
}

/// Make the opened folder a repository on `main` (`git init -b main`) — ADR-0012: the page ran it itself.
///
/// Returns what git said, for the person who asked for it to read.
pub fn init(root: &Path) -> Result<String, String> {
    let out = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(["init", "-b", "main"])
        .output()
        .map_err(|e| crate::gitwork::text::git_not_started(&e))?;
    let said = if out.status.success() {
        &out.stdout
    } else {
        &out.stderr
    };
    let said = String::from_utf8_lossy(said).trim().to_string();
    if out.status.success() {
        Ok(said)
    } else {
        Err(said)
    }
}

/// An annotated tag on `HEAD` (`git tag -a <tag> -m <message>`): the gitflow release and hotfix tag. An
/// existing tag is refused by git, never moved.
pub fn tag_annotated(root: &Path, tag: &str, message: &str) -> Result<(), String> {
    if !ref_arg_ok(tag) {
        return Err(crate::gitwork::text::bad_tag(tag));
    }
    git_mutate(root, &["tag", "-a", "-m", message, "--", tag])
}

/// Delete a branch that is merged (`git branch -d`): the end of a gitflow branch. Never `-D`: a branch with
/// commits that are nowhere else stays, and git says so.
pub fn delete_branch(root: &Path, name: &str) -> Result<(), String> {
    if !ref_arg_ok(name) {
        return Err(crate::gitwork::text::bad_branch(name));
    }
    git_mutate(root, &["branch", "-d", "--", name])
}

/// Stage a path (`git add -- <path>`). Returns `Err` with git's stderr on failure.
pub fn stage(root: &Path, path: &str) -> Result<(), String> {
    git_mutate(root, &["add", "--", path])
}

/// Unstage a path (`git reset -q HEAD -- <path>`).
pub fn unstage(root: &Path, path: &str) -> Result<(), String> {
    git_mutate(root, &["reset", "-q", "HEAD", "--", path])
}

/// Stage every change (`git add -A`).
pub fn stage_all(root: &Path) -> Result<(), String> {
    git_mutate(root, &["add", "-A"])
}

/// The author of every commit is the human (RF-T02, docs/v2/RF-DELONIX-PLANO.md F4.8): the
/// repository's (or the global) git identity. Without one, the commit is refused with how to set
/// it — never signed by a made-up `dxtutor` user.
pub fn require_identity(root: &Path) -> Result<(), String> {
    let get = |k: &str| {
        git(root, &["config", k])
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    };
    match (get("user.name"), get("user.email")) {
        (Some(_), Some(_)) => Ok(()),
        _ => Err(crate::gitwork::text::no_identity()),
    }
}

/// The git identity that signs commits at `root` — the repository's config, then the global one; `None` where unset.
/// Read-only (ADR-0012: the page used to run `git config --get` itself).
#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
pub struct Identity {
    pub name: Option<String>,
    pub email: Option<String>,
}

pub fn identity(root: &Path) -> Identity {
    let get = |k: &str| {
        git(root, &["config", "--get", k])
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
    };
    Identity {
        name: get("user.name"),
        email: get("user.email"),
    }
}

/// One commit as the Project links it to issues: hash, subject and the committer time in milliseconds.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Stamp {
    pub hash: String,
    pub subject: String,
    pub at: i64,
}

/// The last `max` commits of every ref ([`ALL_REFS`], newest first) with their subject and time.
/// Err is git's own message (not a repository, a broken ref) — ADR-0012: the page used to run this `git log`.
pub fn stamps(root: &Path, max: usize) -> Result<Vec<Stamp>, String> {
    let out = Command::new("git")
        .arg("-C")
        .arg(root)
        .arg("log")
        .args(ALL_REFS)
        .args(["-n", &max.to_string(), "--format=%H%x1f%s%x1f%ct"])
        .output()
        .map_err(|e| format!("git: {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if err.is_empty() {
            crate::gitwork::text::log_failed()
        } else {
            err
        });
    }
    Ok(String::from_utf8_lossy(&out.stdout)
        .lines()
        .filter_map(|l| {
            let f: Vec<&str> = l.split('\u{1f}').collect();
            let at = f.get(2)?.trim().parse::<i64>().ok()?;
            Some(Stamp {
                hash: f[0].to_string(),
                subject: f[1].to_string(),
                at: at * 1000,
            })
        })
        .collect())
}

/// Commit the staged changes with `message`, as the human (the git identity of the repo).
pub fn commit(root: &Path, message: &str) -> Result<(), String> {
    if message.trim().is_empty() {
        return Err(crate::gitwork::text::empty_message());
    }
    commit_index(root, message).map(|_| ())
}

/// The commit of the Source Control pane (ADR-0012), the rule it had in the page: what is already in the
/// index (hunks staged in the pane, or by hand) is committed as it is; the `paths` (relative to `root`, the
/// files the pane commits) that are not in it yet join it when they were staged whole (`whole`) or when the
/// index is empty — never otherwise (like VS Code). A new file that is gone from the disk is left out
/// ([`without_gone`]). Then [`commit`]'s rules: a message, the human's identity
/// and the secret scan of the index. Returns git's summary line (`[main 1a2b3c4] …`). A refused commit (a hook,
/// the scan) leaves the index as it was: a file left in it would go into the next commit with the old text.
pub fn commit_changes(
    root: &Path,
    message: &str,
    paths: &[String],
    whole: bool,
) -> Result<String, String> {
    if message.trim().is_empty() {
        return Err(crate::gitwork::text::empty_message());
    }
    if let Some(p) = paths.iter().find(|p| p.starts_with('-')) {
        return Err(crate::gitwork::text::not_a_path(p));
    }
    // the index names paths from the top of the repository; `root` may be a folder inside it
    let prefix = git(root, &["rev-parse", "--show-prefix"])
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    let in_index: std::collections::HashSet<String> =
        git(root, &["diff", "--cached", "--name-only"])
            .unwrap_or_default()
            .lines()
            .map(|l| l.trim().to_string())
            .filter(|l| !l.is_empty())
            .collect();
    let add: Vec<&str> = paths
        .iter()
        .filter(|p| !in_index.contains(&format!("{prefix}{p}")))
        .map(String::as_str)
        .collect();
    if add.is_empty() || !(whole || in_index.is_empty()) {
        return commit_index(root, message);
    }
    let add = without_gone(root, add)?;
    if add.is_empty() {
        return commit_index(root, message);
    }
    let before = IndexCopy::take(root)?;
    let mut args = vec!["add", "-A", "--"];
    args.extend(add);
    git_mutate(root, &args)
        .and_then(|()| commit_index(root, message))
        .map_err(|e| match before.put_back() {
            Ok(()) => e,
            Err(why) => crate::gitwork::text::index_not_back(&e, &why),
        })
}

/// The index file as it was, to put it back byte by byte (a tree would lose the intent-to-add entries).
struct IndexCopy {
    path: PathBuf,
    /// `None`: a repository with no index yet
    bytes: Option<Vec<u8>>,
}

impl IndexCopy {
    fn take(root: &Path) -> Result<Self, String> {
        let p = git(root, &["rev-parse", "--git-path", "index"])
            .ok_or("git rev-parse --git-path index failed")?;
        let path = root.join(p.trim_end_matches(['\r', '\n']));
        let bytes = match std::fs::read(&path) {
            Ok(b) => Some(b),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => None,
            Err(e) => return Err(crate::gitwork::text::index_unread(&e)),
        };
        Ok(Self { path, bytes })
    }

    /// Through `index.lock`, as git writes it: with another git at work there, nothing is written.
    fn put_back(&self) -> Result<(), String> {
        use std::io::Write;
        let lock = self.path.with_extension("lock");
        let mut f = std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&lock)
            .map_err(|e| format!("{}: {e}", lock.display()))?;
        let done = match &self.bytes {
            Some(b) => f
                .write_all(b)
                .and_then(|()| std::fs::rename(&lock, &self.path)),
            None => std::fs::remove_file(&self.path).and_then(|()| std::fs::remove_file(&lock)),
        };
        done.map_err(|e| {
            let _ = std::fs::remove_file(&lock);
            e.to_string()
        })
    }
}

/// `paths` without the ones that are neither on the disk nor tracked: a new file the page still lists, removed
/// outside the editor (a terminal's `rm`). `git add` refuses a path that matches nothing and adds none of the
/// others. A tracked file that is gone stays: it is a deletion.
fn without_gone<'a>(root: &Path, paths: Vec<&'a str>) -> Result<Vec<&'a str>, String> {
    let on_disk = |p: &str| root.join(p).symlink_metadata().is_ok();
    let missing: Vec<&str> = paths.iter().copied().filter(|p| !on_disk(p)).collect();
    if missing.is_empty() {
        return Ok(paths);
    }
    // `-z`: the names as they are, never quoted; relative to `root`, like `paths`
    let mut args = vec!["--literal-pathspecs", "ls-files", "-z", "--"];
    args.extend(&missing);
    let listed = git(root, &args).ok_or("git ls-files failed")?;
    let tracked: std::collections::HashSet<&str> = listed.split('\0').collect();
    Ok(paths
        .into_iter()
        .filter(|p| !missing.contains(p) || tracked.contains(p))
        .collect())
}

fn commit_index(root: &Path, message: &str) -> Result<String, String> {
    require_identity(root)?;
    // r23 F4a (X03): the secret scan before every commit the app makes
    tutor_protect::scan::guard_commit(root, &tutor_protect::scan::Scope::Staged)?;
    let out = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(["commit", "-m", message])
        .output()
        .map_err(|e| crate::gitwork::text::git_not_started(&e))?;
    let stdout = String::from_utf8_lossy(&out.stdout);
    if out.status.success() {
        Ok(stdout.lines().next().unwrap_or("").to_string())
    } else {
        // a hook may say why on stdout
        let err = String::from_utf8_lossy(&out.stderr);
        Err(if err.trim().is_empty() {
            stdout.trim()
        } else {
            err.trim()
        }
        .to_string())
    }
}

/// How [`merge_branch`] ended.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", tag = "kind")]
pub enum MergeOutcome {
    /// the merge commit was made
    Merged,
    /// stopped in conflicts: the merge stays in progress for the three-way merge tab
    Conflicts { files: Vec<String> },
}

/// Merge `src` into the current branch with a merge commit (`merge --no-ff -m message -- src`; ADR-0012, the
/// gitflow and the graph). Conflicts leave the merge in progress; any other failure is undone
/// (`merge --abort`) and returned with git's first line.
pub fn merge_branch(root: &Path, src: &str, message: &str) -> Result<MergeOutcome, String> {
    if !ref_arg_ok(src) {
        return Err(crate::gitwork::text::bad_branch(src));
    }
    let out = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(["merge", "--no-ff", "-m", message, "--", src])
        .output()
        .map_err(|e| crate::gitwork::text::git_not_started(&e))?;
    if out.status.success() {
        return Ok(MergeOutcome::Merged);
    }
    let files: Vec<String> = git(root, &["diff", "--name-only", "--diff-filter=U"])
        .unwrap_or_default()
        .lines()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();
    let merging = git(root, &["rev-parse", "-q", "--verify", "MERGE_HEAD"]).is_some();
    if !files.is_empty() && merging {
        return Ok(MergeOutcome::Conflicts { files });
    }
    let _ = git_mutate(root, &["merge", "--abort"]);
    let err = String::from_utf8_lossy(&out.stderr);
    let why = if err.trim().is_empty() {
        String::from_utf8_lossy(&out.stdout).to_string()
    } else {
        err.to_string()
    };
    Err(why.trim().lines().next().unwrap_or("").to_string())
}

/// Run a mutating `git -C root <args>`, surfacing stderr on failure.
fn git_mutate(root: &Path, args: &[&str]) -> Result<(), String> {
    let out = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(args)
        .output()
        .map_err(|e| crate::gitwork::text::git_not_started(&e))?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

/// Like [`git`] but returns stdout even on a non-zero exit — needed for `git diff
/// --no-index`, which exits 1 precisely when the files differ.
fn git_allow_fail(root: &Path, args: &[&str]) -> Option<String> {
    let out = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(args)
        .output()
        .ok()?;
    Some(String::from_utf8_lossy(&out.stdout).to_string())
}

/// A unified diff (optionally scoped to `file`). When `staged`, shows the index vs HEAD
/// (`git diff --cached`); otherwise the working tree vs HEAD. For an untracked file (no
/// diff vs HEAD) it shows the whole file as additions, so the view isn't blank for a new
/// file. Empty when there's nothing to show or it's not a repo.
pub fn diff(root: &Path, file: Option<&str>, staged: bool) -> String {
    // a repository's own `.git/config` may name an external diff or a textconv command: never run them
    let mut args = vec!["diff", "--no-ext-diff", "--no-textconv"];
    if staged {
        args.push("--cached");
    }
    args.push("HEAD");
    if let Some(f) = file {
        args.push("--");
        args.push(f);
    }
    let tracked = git(root, &args).unwrap_or_default();
    if !tracked.is_empty() {
        return tracked;
    }
    // Untracked file (only meaningful for the worktree view): show its content as additions.
    if !staged {
        if let Some(f) = file {
            return git_allow_fail(
                root,
                &[
                    "diff",
                    "--no-index",
                    "--no-ext-diff",
                    "--no-textconv",
                    "--",
                    "/dev/null",
                    f,
                ],
            )
            .unwrap_or_default();
        }
    }
    tracked
}

/// What a clone will do, before it runs (r23 F6): the exact command the approval dialog shows, the
/// folder it creates, and whether that folder already exists. The same validation guards
/// [`clone_repo`], so the command shown is the command that runs.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct ClonePlan {
    pub url: String,
    pub parent: String,
    /// the new folder's name (the last path segment of the URL, without `.git`)
    pub name: String,
    pub target: String,
    pub exists: bool,
    /// `git -C <parent> clone -- <url> <name>`, quoted for a POSIX shell
    pub command: String,
}

fn sh_quote(s: &str) -> String {
    if !s.is_empty()
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || "_./:=@%+,-~".contains(c))
    {
        s.to_string()
    } else {
        format!("'{}'", s.replace('\'', "'\\''"))
    }
}

/// Validates a clone URL and plans the clone. Accepted: `https://`, `http://`, `ssh://`,
/// `git://`, `file://`, and the scp form `user@host:path`. Refused: an option-looking URL (`-…`),
/// whitespace or control characters, other transports (`ext::` runs commands), and a URL with no
/// usable folder name.
pub fn clone_plan(url: &str, parent_dir: &Path) -> Result<ClonePlan, String> {
    let url = url.trim();
    if url.is_empty() || url.len() > 2048 {
        return Err(crate::gitwork::text::give_url());
    }
    if url.starts_with('-') || url.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(crate::gitwork::text::bad_url(format_args!("{url:?}")));
    }
    let schemes = ["https://", "http://", "ssh://", "git://", "file://"];
    let scp = !url.contains("://")
        && !url.contains("::")
        && url.split_once(':').is_some_and(|(host, path)| {
            host.contains('@') && !host.contains('/') && !path.is_empty()
        });
    if !schemes.iter().any(|p| url.starts_with(p)) && !scp {
        return Err(crate::gitwork::text::unsupported_url(format_args!(
            "{url:?}"
        )));
    }
    if !parent_dir.is_absolute() {
        return Err(crate::gitwork::text::absolute_folder(parent_dir.display()));
    }
    let tail = url
        .trim_end_matches('/')
        .rsplit(['/', ':'])
        .next()
        .unwrap_or("");
    let name = tail.strip_suffix(".git").unwrap_or(tail).to_string();
    if name.is_empty() || name == "." || name == ".." || name.starts_with('-') {
        return Err(crate::gitwork::text::no_folder_name(format_args!(
            "{url:?}"
        )));
    }
    let target = parent_dir.join(&name);
    let parent = parent_dir.display().to_string();
    Ok(ClonePlan {
        command: format!(
            "git -C {} clone -- {} {}",
            sh_quote(&parent),
            sh_quote(url),
            sh_quote(&name)
        ),
        exists: target.exists(),
        target: target.display().to_string(),
        url: url.to_string(),
        name,
        parent,
    })
}

/// Clones `url` into `parent_dir/<name>` exactly as [`clone_plan`] shows it (`--` before the URL,
/// the folder named explicitly, no terminal prompt for credentials), returning the new folder.
/// Refuses when the folder already exists. `Err` carries git's stderr.
pub fn clone_repo(url: &str, parent_dir: &Path) -> Result<std::path::PathBuf, String> {
    let plan = clone_plan(url, parent_dir)?;
    if plan.exists {
        return Err(crate::gitwork::text::already_exists(&plan.target));
    }
    let out = Command::new("git")
        .arg("-C")
        .arg(parent_dir)
        .args(["clone", "--", &plan.url, &plan.name])
        .env("GIT_TERMINAL_PROMPT", "0")
        .output()
        .map_err(|e| crate::gitwork::text::git_not_started(&e))?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
    }
    Ok(PathBuf::from(plan.target))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn repo() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        let run = |a: &[&str]| {
            assert!(
                Command::new("git")
                    .arg("-C")
                    .arg(d.path())
                    .args(a)
                    .output()
                    .unwrap()
                    .status
                    .success(),
                "{a:?}"
            );
        };
        run(&["init", "-q", "-b", "main"]);
        std::fs::write(d.path().join("f.txt"), "a\n").unwrap();
        run(&["add", "f.txt"]);
        run(&[
            "-c",
            "user.email=t@t",
            "-c",
            "user.name=t",
            "commit",
            "-qm",
            "i",
        ]);
        d
    }

    #[test]
    fn a_branch_or_commit_that_looks_like_an_option_is_refused() {
        let d = repo();
        assert!(checkout(d.path(), "--orphan=x").is_err());
        assert!(create_branch(d.path(), "-f").is_err());
        assert!(create_branch(d.path(), "a b").is_err());
        assert!(show(d.path(), "--output=/tmp/dxtutor-pwned").is_empty());
        create_branch(d.path(), "feature/x").unwrap();
        checkout(d.path(), "main").unwrap();
        assert_eq!(current_branch(d.path()).as_deref(), Some("main"));
        assert!(show(d.path(), "HEAD").contains("f.txt"));
    }

    #[test]
    fn the_pane_commit_keeps_the_index_and_adds_whole_files() {
        let r = repo();
        let p = r.path();
        let run = |a: &[&str]| {
            let o = Command::new("git")
                .arg("-C")
                .arg(p)
                .args(a)
                .output()
                .unwrap();
            String::from_utf8_lossy(&o.stdout).to_string()
        };
        run(&["config", "user.email", "t@t"]);
        run(&["config", "user.name", "t"]);
        std::fs::write(p.join("f.txt"), "b\n").unwrap();
        std::fs::write(p.join("n.txt"), "n\n").unwrap();
        run(&["add", "f.txt"]);
        // something staged by hand and nothing whole: only the index is committed
        let line = commit_changes(p, "one", &["f.txt".into(), "n.txt".into()], false).unwrap();
        assert!(line.contains("one"), "{line}");
        assert_eq!(run(&["show", "--name-only", "--format="]).trim(), "f.txt");
        // an empty index takes the pane's files, deletions included
        std::fs::remove_file(p.join("f.txt")).unwrap();
        commit_changes(p, "two", &["f.txt".into(), "n.txt".into()], false).unwrap();
        let files = run(&["show", "--name-status", "--format="]);
        assert!(
            files.contains("D\tf.txt") && files.contains("A\tn.txt"),
            "{files}"
        );
        // whole files join what is already staged
        std::fs::write(p.join("a.txt"), "a\n").unwrap();
        std::fs::write(p.join("b.txt"), "b\n").unwrap();
        run(&["add", "a.txt"]);
        commit_changes(p, "three\n\nIssue: DX-1", &["b.txt".into()], true).unwrap();
        let files = run(&["show", "--name-only", "--format="]);
        assert!(
            files.contains("a.txt") && files.contains("b.txt"),
            "{files}"
        );
        assert!(run(&["log", "-1", "--format=%B"]).contains("Issue: DX-1"));
        // nothing to commit is git's refusal; an option for a path, an empty message: refused before git
        assert!(commit_changes(p, "four", &[], false).is_err());
        assert!(commit_changes(p, "five", &["--all".into()], true).is_err());
        assert!(commit_changes(p, " ", &["b.txt".into()], true).is_err());
    }

    /// The pane may still list a new file that was removed outside the editor (a terminal's `rm`): `git add` refuses a
    /// path that matches nothing, and with it the whole commit was lost.
    #[test]
    fn the_pane_commit_leaves_out_a_new_file_that_is_gone() {
        let r = repo();
        let p = r.path();
        let run = |a: &[&str]| {
            let o = Command::new("git")
                .arg("-C")
                .arg(p)
                .args(a)
                .output()
                .unwrap();
            String::from_utf8_lossy(&o.stdout).to_string()
        };
        run(&["config", "user.email", "t@t"]);
        run(&["config", "user.name", "t"]);
        for whole in [false, true] {
            let kept = format!("kept-{whole}.txt");
            std::fs::write(p.join(&kept), "k\n").unwrap();
            commit_changes(p, "kept", &["gone.txt".into(), kept.clone()], whole).unwrap();
            assert_eq!(run(&["show", "--name-only", "--format="]).trim(), kept);
        }
        // a tracked file that is gone is a deletion, not a path to leave out — in a folder of the repository too,
        // and with a name git would quote
        std::fs::create_dir(p.join("sub")).unwrap();
        std::fs::write(p.join("sub/ação.txt"), "a\n").unwrap();
        run(&["add", "-A"]);
        run(&["commit", "-qm", "sub"]);
        std::fs::remove_file(p.join("sub/ação.txt")).unwrap();
        let paths = ["ação.txt".to_string(), "gone.txt".to_string()];
        commit_changes(&p.join("sub"), "deleted", &paths, false).unwrap();
        assert_eq!(run(&["log", "-1", "--format=%s"]).trim(), "deleted");
        assert!(run(&["ls-files", "sub"]).is_empty());
        // only paths that are gone: nothing to commit, and git says so
        assert!(commit_changes(p, "none", &["gone.txt".into()], true).is_err());
        assert_eq!(run(&["log", "-1", "--format=%s"]).trim(), "deleted");
    }

    /// A refused commit leaves the index as it was: with the files left in it, the next commit took the text of the
    /// first try, not the one fixed since.
    #[cfg(unix)]
    #[test]
    fn a_refused_pane_commit_leaves_the_index_as_it_was() {
        let r = repo();
        let p = r.path();
        let run = |a: &[&str]| {
            let o = Command::new("git")
                .arg("-C")
                .arg(p)
                .args(a)
                .output()
                .unwrap();
            String::from_utf8_lossy(&o.stdout).to_string()
        };
        run(&["config", "user.email", "t@t"]);
        run(&["config", "user.name", "t"]);
        run(&["config", "core.hooksPath", ".git/hooks"]);
        let hook = p.join(".git/hooks/pre-commit");
        std::fs::create_dir_all(hook.parent().unwrap()).unwrap();
        tutor_testkit::write_exec(&hook, "#!/bin/sh\n! git grep -q --cached BAD\n");
        let paths = ["f.txt".to_string(), "n.txt".to_string()];
        std::fs::write(p.join("f.txt"), "BAD\n").unwrap();
        std::fs::write(p.join("n.txt"), "n\n").unwrap();
        assert!(commit_changes(p, "bad", &paths, false).is_err());
        assert_eq!(run(&["diff", "--cached", "--name-only"]), "");
        // what the person had staged by hand stays staged, and only that
        std::fs::write(p.join("s.txt"), "s\n").unwrap();
        run(&["add", "s.txt"]);
        assert!(commit_changes(p, "bad", &paths, true).is_err());
        assert_eq!(run(&["diff", "--cached", "--name-only"]).trim(), "s.txt");
        run(&["rm", "-q", "--cached", "s.txt"]);
        // fixed, the commit has the fixed text
        std::fs::write(p.join("f.txt"), "good\n").unwrap();
        commit_changes(p, "good", &paths, false).unwrap();
        assert_eq!(run(&["show", "HEAD:f.txt"]), "good\n");
        assert!(!p.join(".git/index.lock").exists());
    }

    #[test]
    fn identity_and_stamps_read_the_repository() {
        let r = repo();
        let p = r.path();
        let run = |a: &[&str]| {
            assert!(Command::new("git")
                .arg("-C")
                .arg(p)
                .args(a)
                .output()
                .unwrap()
                .status
                .success());
        };
        run(&["config", "user.name", "Ana Repo"]);
        run(&["config", "user.email", "ana@repo.test"]);
        let id = identity(p);
        assert_eq!(id.name.as_deref(), Some("Ana Repo"));
        assert_eq!(id.email.as_deref(), Some("ana@repo.test"));
        run(&["checkout", "-qb", "feature/a"]);
        std::fs::write(p.join("a.txt"), "a\n").unwrap();
        run(&["add", "a.txt"]);
        run(&["commit", "-qm", "feat: DX-1 the a; with | punctuation"]);
        run(&["checkout", "-q", "main"]);
        // --all: the commit of the other branch is there, newest first, the time in milliseconds
        let all = stamps(p, 1000).unwrap();
        assert_eq!(all.len(), 2, "{all:?}");
        assert_eq!(all[0].subject, "feat: DX-1 the a; with | punctuation");
        assert_eq!(all[0].hash.len(), 40);
        assert!(all[0].at > 1_000_000_000_000 && all[0].at % 1000 == 0);
        assert_eq!(stamps(p, 1).unwrap().len(), 1);
        // not a repository: git's words
        let empty = tempfile::tempdir().unwrap();
        assert!(stamps(empty.path(), 10).is_err());
    }

    #[test]
    fn merge_branch_merges_stops_on_conflicts_and_undoes_the_rest() {
        let r = repo();
        let p = r.path();
        let run = |a: &[&str]| {
            let o = Command::new("git")
                .arg("-C")
                .arg(p)
                .args(a)
                .output()
                .unwrap();
            assert!(
                o.status.success(),
                "{a:?}: {}",
                String::from_utf8_lossy(&o.stderr)
            );
        };
        run(&["config", "user.email", "t@t"]);
        run(&["config", "user.name", "t"]);
        run(&["checkout", "-qb", "feature/x"]);
        std::fs::write(p.join("x.txt"), "x\n").unwrap();
        run(&["add", "x.txt"]);
        run(&["commit", "-qm", "x"]);
        run(&["checkout", "-q", "main"]);
        assert_eq!(
            merge_branch(p, "feature/x", "Merge feature/x into main"),
            Ok(MergeOutcome::Merged)
        );
        let parents = Command::new("git")
            .arg("-C")
            .arg(p)
            .args(["log", "-1", "--format=%P"])
            .output()
            .unwrap();
        let line = String::from_utf8_lossy(&parents.stdout).to_string();
        assert_eq!(line.split_whitespace().count(), 2, "{line}"); // two parents: --no-ff
                                                                  // a conflict stays in progress, with the files
        run(&["checkout", "-qb", "feature/y"]);
        std::fs::write(p.join("f.txt"), "y\n").unwrap();
        run(&["commit", "-qam", "y"]);
        run(&["checkout", "-q", "main"]);
        std::fs::write(p.join("f.txt"), "m\n").unwrap();
        run(&["commit", "-qam", "m"]);
        assert_eq!(
            merge_branch(p, "feature/y", "Merge feature/y into main"),
            Ok(MergeOutcome::Conflicts {
                files: vec!["f.txt".into()]
            })
        );
        run(&["merge", "--abort"]);
        // an unknown branch fails with git's words and leaves nothing in progress; an option is not a branch
        assert!(merge_branch(p, "nope", "Merge nope").is_err());
        assert!(!p.join(".git/MERGE_HEAD").exists());
        assert!(merge_branch(p, "--abort", "m").is_err());
    }

    #[test]
    fn init_tag_and_delete_a_merged_branch() {
        let d = tempfile::tempdir().unwrap();
        init(d.path()).unwrap();
        // no commit yet: HEAD names the branch it will be on
        let head = Command::new("git")
            .arg("-C")
            .arg(d.path())
            .args(["symbolic-ref", "HEAD"])
            .output()
            .unwrap();
        assert_eq!(
            String::from_utf8_lossy(&head.stdout).trim(),
            "refs/heads/main"
        );
        let r = repo();
        let p = r.path();
        let run = |a: &[&str]| {
            Command::new("git")
                .arg("-C")
                .arg(p)
                .args(["-c", "user.email=t@t", "-c", "user.name=t"])
                .args(a)
                .output()
                .unwrap()
        };
        create_branch(p, "release/1.0").unwrap();
        std::fs::write(p.join("g.txt"), "g\n").unwrap();
        run(&["add", "g.txt"]);
        run(&["commit", "-qm", "g"]);
        // a branch with commits nowhere else stays: -d, never -D
        checkout(p, "main").unwrap();
        assert!(delete_branch(p, "release/1.0").is_err());
        assert!(run(&["merge", "-q", "--no-ff", "-m", "m", "release/1.0"])
            .status
            .success());
        // the tag needs an identity, like a commit
        assert!(run(&["config", "user.email", "t@t"]).status.success());
        assert!(run(&["config", "user.name", "t"]).status.success());
        tag_annotated(p, "v1.0", "Release v1.0").unwrap();
        let kind = run(&["cat-file", "-t", "v1.0"]);
        assert_eq!(String::from_utf8_lossy(&kind.stdout).trim(), "tag");
        // an existing tag is never moved
        assert!(tag_annotated(p, "v1.0", "again").is_err());
        delete_branch(p, "release/1.0").unwrap();
        assert!(!run(&["rev-parse", "--verify", "-q", "release/1.0"])
            .status
            .success());
        // names that look like options are refused before git runs
        assert!(tag_annotated(p, "-d", "x").is_err());
        assert!(delete_branch(p, "-D").is_err());
        assert!(delete_branch(p, "main main").is_err());
    }

    #[test]
    fn the_repositorys_own_config_runs_no_command_on_status_or_diff() {
        let d = repo();
        let mark = d.path().join("ran");
        let cmd = format!("touch '{}'; false", mark.display());
        let set = |k: &str, v: &str| {
            Command::new("git")
                .arg("-C")
                .arg(d.path())
                .args(["config", k, v])
                .output()
                .unwrap();
        };
        set("diff.external", &cmd);
        set("diff.evil.textconv", &cmd);
        std::fs::write(d.path().join(".gitattributes"), "*.txt diff=evil\n").unwrap();
        std::fs::write(d.path().join("f.txt"), "b\n").unwrap();
        let d2 = diff(d.path(), Some("f.txt"), false);
        assert!(d2.contains("+b"), "{d2}");
        assert!(!mark.exists(), "an external diff or textconv ran");
        // core.fsmonitor: the variables of the process neutralise it (as `git -c` would)
        set("core.fsmonitor", &cmd);
        let mut c = Command::new("git");
        c.arg("-C").arg(d.path()).args(["status", "--porcelain"]);
        for (k, v) in hardening_vars(None) {
            c.env(k, v);
        }
        assert!(c.output().unwrap().status.success());
        assert!(!mark.exists(), "core.fsmonitor ran");
        assert!(
            hardening_vars(Some("1")).is_empty(),
            "a GIT_CONFIG_COUNT of the user is never overwritten"
        );
        assert!(hardened_names().contains(&"GIT_CONFIG_COUNT".to_string()));
    }

    #[test]
    fn a_clone_plan_shows_the_exact_command_and_the_folder() {
        let p = clone_plan(
            "https://github.com/ngolacloud/dxtutor-ide.git",
            Path::new("/home/ana/work dir"),
        )
        .unwrap();
        assert_eq!(p.name, "dxtutor-ide");
        assert_eq!(p.target, "/home/ana/work dir/dxtutor-ide");
        assert_eq!(p.command, "git -C '/home/ana/work dir' clone -- https://github.com/ngolacloud/dxtutor-ide.git dxtutor-ide");
        assert!(!p.exists);
        assert_eq!(
            clone_plan("git@github.com:ngolacloud/repo.git/", Path::new("/w"))
                .unwrap()
                .name,
            "repo"
        );
        assert_eq!(
            clone_plan("file:///tmp/x/origin", Path::new("/w"))
                .unwrap()
                .name,
            "origin"
        );
        for bad in [
            "",
            "--upload-pack=touch /tmp/pwned",
            "ext::sh -c touch% /tmp/p",
            "https://h/a b",
            "relative/path",
            "https://h/..",
            "foo:bar",
        ] {
            assert!(
                clone_plan(bad, Path::new("/w")).is_err(),
                "{bad:?} should be refused"
            );
        }
        assert!(clone_plan("https://h/r", Path::new("rel")).is_err());
    }

    #[test]
    fn clone_repo_clones_into_the_planned_folder_and_refuses_an_existing_one() {
        let d = tempfile::tempdir().unwrap();
        let origin = d.path().join("origin");
        std::fs::create_dir(&origin).unwrap();
        run(&origin, &["init", "-q", "-b", "main"]);
        std::fs::write(origin.join("a.txt"), "a").unwrap();
        run(&origin, &["add", "."]);
        run(
            &origin,
            &[
                "-c",
                "user.email=t@t",
                "-c",
                "user.name=t",
                "commit",
                "-qm",
                "init",
            ],
        );
        let dest = d.path().join("dest");
        std::fs::create_dir(&dest).unwrap();
        let url = format!("file://{}", origin.display());
        let got = clone_repo(&url, &dest).unwrap();
        assert_eq!(got, dest.join("origin"));
        assert!(got.join("a.txt").exists());
        assert!(clone_plan(&url, &dest).unwrap().exists);
        assert!(clone_repo(&url, &dest)
            .unwrap_err()
            .contains("already exists"));
    }

    fn run(root: &Path, args: &[&str]) {
        let ok = Command::new("git")
            .arg("-C")
            .arg(root)
            .args(args)
            .status()
            .unwrap();
        assert!(ok.success(), "git {args:?} failed");
    }

    #[test]
    fn status_and_diff_on_a_temp_repo() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        run(root, &["init", "-q"]);
        run(root, &["config", "user.email", "t@t"]);
        run(root, &["config", "user.name", "t"]);
        std::fs::write(root.join("a.txt"), "one\n").unwrap();
        run(root, &["add", "a.txt"]);
        run(root, &["commit", "-q", "-m", "init"]);
        assert!(is_repo(root));
        assert!(changed_files(root).is_empty(), "clean after commit");

        // Modify tracked + add untracked.
        std::fs::write(root.join("a.txt"), "one\ntwo\n").unwrap();
        std::fs::write(root.join("b.txt"), "new\n").unwrap();
        // An untracked DIRECTORY must be expanded into its files (not a bare `dir/` entry),
        // so the UI can open/diff each one.
        std::fs::create_dir_all(root.join("newdir")).unwrap();
        std::fs::write(root.join("newdir/inside.txt"), "x\n").unwrap();

        let changes = changed_files(root);
        assert!(
            changes.iter().any(|c| c.path == "a.txt" && c.status == "M"),
            "{changes:?}"
        );
        assert!(
            changes
                .iter()
                .any(|c| c.path == "b.txt" && c.status == "??"),
            "{changes:?}"
        );
        assert!(
            changes.iter().any(|c| c.path == "newdir/inside.txt"),
            "untracked dir expanded: {changes:?}"
        );
        assert!(
            !changes.iter().any(|c| c.path.ends_with('/')),
            "no bare directory entries: {changes:?}"
        );

        let d = diff(root, Some("a.txt"), false);
        assert!(d.contains("+two"), "diff should show the added line:\n{d}");

        // Branch name (git's default may be master or main depending on config).
        let branch = current_branch(root).expect("a branch");
        assert!(
            branch == "main" || branch == "master",
            "unexpected branch: {branch}"
        );

        // An untracked file shows its whole content as additions (not blank).
        let du = diff(root, Some("b.txt"), false);
        assert!(
            du.contains("+new"),
            "untracked diff should show the content:\n{du}"
        );
    }

    #[test]
    fn stage_commit_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        run(root, &["init", "-q"]);
        std::fs::write(root.join("a.txt"), "one\n").unwrap();

        // Untracked: index blank, work "?".
        let before = changed_files(root);
        let a = before
            .iter()
            .find(|c| c.path == "a.txt")
            .expect("a.txt listed");
        assert_eq!(a.work, "?");

        // Stage it → it moves to the index column ("A").
        stage(root, "a.txt").unwrap();
        let staged = changed_files(root);
        assert!(
            staged.iter().any(|c| c.path == "a.txt" && c.index == "A"),
            "{staged:?}"
        );

        // RF-T02: with no identity the commit is refused (no made-up author)…
        if git(root, &["config", "user.email"]).map_or(true, |s| s.trim().is_empty()) {
            assert!(commit(root, "add a")
                .unwrap_err()
                .contains("user.name/user.email"));
        }
        run(root, &["config", "user.email", "ana@example.com"]);
        run(root, &["config", "user.name", "Ana"]);
        // Commit the staged change → tree is clean, and the author is the human.
        commit(root, "add a").unwrap();
        assert!(changed_files(root).is_empty(), "clean after commit");
        assert_eq!(
            git(root, &["log", "-1", "--format=%an <%ae>"])
                .unwrap()
                .trim(),
            "Ana <ana@example.com>"
        );

        // Unstage after a new staged change returns it to the worktree.
        std::fs::write(root.join("a.txt"), "one\ntwo\n").unwrap();
        stage(root, "a.txt").unwrap();
        unstage(root, "a.txt").unwrap();
        let un = changed_files(root);
        assert!(
            un.iter().any(|c| c.path == "a.txt" && c.work == "M"),
            "{un:?}"
        );
    }

    #[test]
    fn branch_list_create_checkout() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        run(root, &["init", "-q"]);
        run(root, &["config", "user.email", "t@t"]);
        run(root, &["config", "user.name", "t"]);
        std::fs::write(root.join("a.txt"), "one\n").unwrap();
        run(root, &["add", "a.txt"]);
        run(root, &["commit", "-q", "-m", "init"]);

        let base = current_branch(root).unwrap();
        create_branch(root, "feature/x").unwrap();
        assert_eq!(current_branch(root).as_deref(), Some("feature/x"));
        let names = branches(root);
        assert!(
            names.contains(&"feature/x".to_string()) && names.contains(&base),
            "{names:?}"
        );
        assert_eq!(
            names.first().unwrap(),
            "feature/x",
            "current branch first: {names:?}"
        );

        checkout(root, &base).unwrap();
        assert_eq!(current_branch(root).as_deref(), Some(base.as_str()));
    }

    /// dxtutor keeps its own commits under `refs/dxtutor/` (undo snapshots, reviewed merges, checkpoints): no view
    /// of the history shows them, and branches, remotes and tags all stay.
    #[test]
    fn the_history_leaves_out_dxtutors_own_refs() {
        let r = repo();
        let p = r.path();
        run(p, &["config", "user.email", "t@t"]);
        run(p, &["config", "user.name", "t"]);
        let commit = |msg: &str| {
            run(p, &["commit", "-q", "--allow-empty", "-m", msg]);
        };
        run(p, &["checkout", "-qb", "side"]);
        commit("on a branch");
        run(p, &["checkout", "-q", "--detach", "main"]);
        commit("on a remote");
        run(p, &["update-ref", "refs/remotes/origin/x", "HEAD"]);
        run(p, &["checkout", "-q", "--detach", "main"]);
        commit("on a tag");
        run(p, &["tag", "v1"]);
        run(p, &["checkout", "-q", "main"]);
        let ours = [
            "refs/dxtutor/undo/1",
            "refs/dxtutor/review/DX-1",
            "refs/dxtutor/cp/s/1",
        ];
        crate::gitwork::undo_snapshot(p, "commit").unwrap();
        for name in &ours[1..] {
            run(p, &["update-ref", name, ours[0]]);
        }
        for name in ours {
            assert!(git(p, &["rev-parse", "--verify", name]).is_some(), "{name}");
        }

        let want = ["i", "on a branch", "on a remote", "on a tag"];
        let sorted = |mut v: Vec<String>| {
            v.sort();
            v
        };
        let logged = log(p, 50).into_iter().map(|c| c.subject).collect();
        assert_eq!(sorted(logged), want, "log");
        let stamped = stamps(p, 50).unwrap();
        let stamped = stamped.into_iter().map(|c| c.subject).collect();
        assert_eq!(sorted(stamped), want, "stamps");
        let graph = crate::gitwork::graph::graph(p, 50);
        let graph = graph.commits.into_iter().map(|c| c.subject).collect();
        assert_eq!(sorted(graph), want, "graph");
        let people = crate::gitwork::refs(p).unwrap().contributors;
        assert_eq!(people.len(), 1, "{people:?}");
        assert_eq!((people[0].name.as_str(), people[0].commits), ("t", 4));
    }

    #[test]
    fn log_lists_commits_newest_first() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        run(root, &["init", "-q"]);
        run(root, &["config", "user.email", "t@t"]);
        run(root, &["config", "user.name", "Tester"]);
        std::fs::write(root.join("a.txt"), "one\n").unwrap();
        run(root, &["add", "a.txt"]);
        run(
            root,
            &["commit", "-q", "-m", "first: with punctuation, commas"],
        );
        std::fs::write(root.join("a.txt"), "one\ntwo\n").unwrap();
        run(root, &["add", "a.txt"]);
        run(root, &["commit", "-q", "-m", "second"]);

        let commits = log(root, 10);
        assert_eq!(commits.len(), 2, "{commits:?}");
        assert_eq!(commits[0].subject, "second");
        assert_eq!(commits[1].subject, "first: with punctuation, commas");
        assert_eq!(commits[0].author, "Tester");
        assert_eq!(commits[0].parents, vec![commits[1].hash.clone()]);
        assert!(commits[1].parents.is_empty(), "root has no parent");
        // HEAD/branch ref is attached to the tip.
        assert!(commits[0]
            .refs
            .iter()
            .any(|r| r.contains("main") || r.contains("master")));

        let patch = show(root, &commits[0].hash);
        assert!(patch.contains("+two"), "{patch}");
    }

    #[test]
    fn worktree_patch_isolates_the_change() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        run(root, &["init", "-q"]);
        run(root, &["config", "user.email", "t@t"]);
        run(root, &["config", "user.name", "t"]);
        std::fs::write(root.join("a.txt"), "one\n").unwrap();
        run(root, &["add", "a.txt"]);
        run(root, &["commit", "-q", "-m", "init"]);

        let patch = worktree_patch(
            root,
            &[
                ("a.txt".into(), "one\ntwo\n".into()),
                ("new.txt".into(), "hi\n".into()),
            ],
        )
        .unwrap();
        assert!(patch.contains("+two"), "patch shows the edit:\n{patch}");
        assert!(
            patch.contains("new.txt"),
            "patch shows the new file:\n{patch}"
        );

        // The real working tree is UNTOUCHED (no two, no new file, tree clean).
        assert_eq!(
            std::fs::read_to_string(root.join("a.txt")).unwrap(),
            "one\n"
        );
        assert!(!root.join("new.txt").exists());
        assert!(changed_files(root).is_empty(), "working tree stayed clean");
    }

    #[test]
    fn session_worktree_roundtrip() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        run(root, &["init", "-q", "-b", "develop"]);
        run(root, &["config", "user.email", "t@t"]);
        run(root, &["config", "user.name", "t"]);
        std::fs::write(root.join("a.txt"), "base\n").unwrap();
        run(root, &["add", "a.txt"]);
        run(root, &["commit", "-q", "-m", "init"]);

        // Start a session: a real worktree on codev/<slug>, base = develop.
        let s = session_start(root, "Add Feature").unwrap();
        assert_eq!(s.slug, "add-feature");
        assert_eq!(s.branch, "codev/add-feature");
        assert_eq!(s.base, "develop");
        let wt = Path::new(&s.worktree);
        assert!(wt.is_dir(), "worktree checkout exists");
        assert_eq!(
            current_branch(wt).as_deref(),
            Some("codev/add-feature"),
            "worktree is on the session branch"
        );
        // The base tree's status stays clean (.worktrees excluded).
        assert!(
            changed_files(root).is_empty(),
            "base tree clean: {:?}",
            changed_files(root)
        );

        // The assistant works in the worktree: new file + edit, then deliver.
        std::fs::write(wt.join("feature.txt"), "hello\n").unwrap();
        std::fs::write(wt.join("a.txt"), "base\nmore\n").unwrap();
        let d = session_deliver(root, &s.slug, "feat: the feature").unwrap();
        assert!(d.merged, "something was integrated: {d:?}");
        assert_eq!(d.base, "develop");
        assert!(!d.commit.is_empty(), "merge commit recorded");

        // The change landed on develop (the base tree), and the worktree is gone.
        assert_eq!(
            std::fs::read_to_string(root.join("feature.txt")).unwrap(),
            "hello\n"
        );
        assert_eq!(
            std::fs::read_to_string(root.join("a.txt")).unwrap(),
            "base\nmore\n"
        );
        assert!(!wt.exists(), "worktree removed");
        assert!(sessions(root).is_empty(), "no open sessions after deliver");
        assert!(
            !branches(root).contains(&"codev/add-feature".to_string()),
            "session branch deleted"
        );
        // A real merge commit (two parents) tops develop.
        let commits = log(root, 10);
        assert!(
            commits[0].subject.contains("Merge codev session"),
            "{commits:?}"
        );
        assert_eq!(commits[0].parents.len(), 2, "no-ff merge has two parents");

        // Discard path: start another, then throw it away without integrating.
        let s2 = session_start(root, "scratch").unwrap();
        std::fs::write(Path::new(&s2.worktree).join("junk.txt"), "x\n").unwrap();
        session_discard(root, &s2.slug).unwrap();
        assert!(
            !Path::new(&s2.worktree).exists(),
            "discarded worktree removed"
        );
        assert!(
            !root.join("junk.txt").exists(),
            "discard integrated nothing"
        );
        assert!(sessions(root).is_empty());
    }

    #[test]
    fn non_repo_is_empty() {
        let dir = tempfile::tempdir().unwrap();
        assert!(!is_repo(dir.path()));
        assert!(changed_files(dir.path()).is_empty());
        assert!(diff(dir.path(), None, false).is_empty());
        assert!(current_branch(dir.path()).is_none());
    }
}
