//! Multi Co-Dev, phase 3 — the use case behind the Co-Dev worktrees and file claims (independent of
//! Tauri; `commands::codev_worktree` is the thin adapter).
//!
//! - The worktree of an issue checks out the issue's branch: the one recorded on the issue, or the
//!   Project's name for it (`tutor_board::project::branches::branch_name`), which is then recorded.
//! - Creating one and cleaning a leftover up change the repository: they run only the exact commands
//!   the human approved, and go to the audit log BEFORE they run (one that cannot be recorded does
//!   not run) and again with the result. A commit in a worktree is the human's (the strip's
//!   «Commit»): local, on the issue's branch, after the secret scan, and audited.
//! - A worktree a live session works in is never removed from here (the session removes it when it
//!   closes, if it is clean).

use std::path::Path;

use tutor_board::project::{claims::Claim, ProjectStore};
use tutor_eval::gitwork::codev::{self as wt, FilePair, Removal, WorktreeInfo, WorktreePlan};

use crate::board::{actor, ide_audit_entry, now_ms, IdeAudit};
use crate::place::Place;

fn store(db: &Path) -> Result<ProjectStore, String> {
    ProjectStore::open(db)
}

/// The folders with a Project in the repository (`root`'s; only its own outside one): the same whichever of
/// its folders is open.
fn repo_roots(st: &ProjectStore, root: &str) -> Result<Vec<String>, String> {
    let top = crate::place::git_top(Path::new(root))
        .map(|t| t.display().to_string())
        .unwrap_or_else(|| root.to_string());
    crate::board::workspace_roots(st, &top).map_err(|e| e.message)
}

/// The branch of issue `key`, and whether it is recorded on the issue already. Two Projects of a repository
/// may have the same key with the same title: a name another one has (or would get before this one, the
/// outermost first) is told apart by the project's folder.
fn issue_branch(db: &Path, at: &Place, key: &str) -> Result<(String, bool), String> {
    use tutor_board::project::branches::branch_name;
    let st = store(db)?;
    let p = st.load(&at.board, now_ms()).map_err(|e| e.message)?;
    let i = p
        .issues
        .iter()
        .find(|i| i.key == key)
        .ok_or_else(|| format!("a issue {key} não existe"))?;
    let recorded = |b: &Option<String>| {
        b.as_deref()
            .map(str::trim)
            .filter(|b| !b.is_empty())
            .map(str::to_string)
    };
    if let Some(b) = recorded(&i.branch) {
        return Ok((b, true));
    }
    let name = branch_name(&i.key, &i.title, &i.kind);
    let own = Path::new(&at.board).components().count();
    let mut taken = false;
    for other in repo_roots(&st, &at.root)? {
        if other == at.board {
            continue;
        }
        let Some(o) = st.read(&other).map_err(|e| e.message)? else {
            continue;
        };
        let depth = Path::new(&other).components().count();
        let first = (depth, other.as_str()) < (own, at.board.as_str());
        taken |= o.issues.iter().any(|x| match recorded(&x.branch) {
            Some(b) => b == name,
            None => first && branch_name(&x.key, &x.title, &x.kind) == name,
        });
    }
    if !taken {
        return Ok((name, false));
    }
    let tag = branch_name("", &at.in_repo(), "").replace("feature/-", "");
    let tag = match tag.as_str() {
        "" | "feature/" => "root",
        t => t,
    };
    Ok((format!("{name}-{tag}"), false))
}

/// The name (folder) of the Co-Dev worktree of issue `key`: [`Place::git_name`], or the plain key for one made
/// before projects had their own name and still there.
pub fn worktree_name(db: &Path, base: &Path, at: &Place, key: &str) -> String {
    let name = at.git_name(key);
    // also one whose folder is gone: git still holds its branch there, and planning prunes it
    let known = |n: &str| find_any(base, &at.root, n).ok().flatten();
    if name != key && known(&name).is_none() {
        if let Some(w) = known(key) {
            if owner(db, at.dir(), &w).as_deref() == Some(at.board.as_str()) {
                return key.to_string();
            }
        }
    }
    name
}

/// One row of the audit log for a worktree operation (origin `ide`, feature `codev`), in the log of
/// `board`'s Project; who acts and the secrets to mask are the workspace's (`root`).
#[allow(clippy::too_many_arguments)]
pub(crate) fn record(
    db: &Path,
    root: &str,
    board: &str,
    action: &str,
    command: &str,
    scope: &str,
    outcome: &str,
    reason: Option<String>,
    decided_at: Option<i64>,
) -> Result<(), String> {
    let redactor = Place {
        root: root.into(),
        board: board.into(),
    }
    .redactor();
    let e = ide_audit_entry(
        &IdeAudit {
            feature: "codev".into(),
            action: action.into(),
            command: command.into(),
            scope: Some(scope.into()),
            approved: true,
            reason,
            outcome: Some(outcome.into()),
            decided_at,
        },
        &actor(root),
        now_ms(),
        &redactor,
    )
    .map_err(|e| e.message)?;
    store(db)?.record_audit(board, &e).map_err(|e| e.message)
}

/// The Project (its folder, among the workspace's) whose issue a worktree was made for: the one whose log
/// has its creation.
fn owner_by_log(st: &ProjectStore, roots: &[String], path: &str) -> Option<String> {
    let real = canon(path).display().to_string();
    let mut made = st.worktree_owners(&real).ok()?;
    if real != path {
        made.extend(st.worktree_owners(path).ok()?);
    }
    // one made for a folder of another checkout of the repository is not this one's
    made.into_iter()
        .find(|r| roots.contains(r) || Path::new(r).is_dir())
}

/// The Project (its folder) a worktree belongs to, among the repository's: the one it was made for, else the
/// one whose issue of that name records its branch.
fn owner(db: &Path, root: &Path, w: &WorktreeInfo) -> Option<String> {
    let root = root.display().to_string();
    let st = store(db).ok()?;
    let roots = repo_roots(&st, &root).ok()?;
    owner_by_log(&st, &roots, &w.path).or_else(|| {
        let branch = w.branch.as_deref()?;
        let is = |r: &String| {
            let at = Place {
                root: root.clone(),
                board: r.clone(),
            };
            st.read(r).ok().flatten().is_some_and(|p| {
                let on = |b: &Option<String>| b.as_deref().map(str::trim) == Some(branch);
                p.issues
                    .iter()
                    .any(|i| (i.key == w.key || at.git_name(&i.key) == w.key) && on(&i.branch))
            })
        };
        roots.iter().find(|r| is(r)).cloned()
    })
}

/// The Project (its folder) a worktree's operations are recorded in: its [`owner`]'s, else the open folder's.
fn board_of(db: &Path, root: &str, w: &WorktreeInfo) -> String {
    owner(db, Path::new(root), w).unwrap_or_else(|| root.to_string())
}

/// The worktree named `name` as the issue it is for: whose Project has it, and its key there.
fn issue_of(db: &Path, root: &str, w: &WorktreeInfo) -> Place {
    Place {
        root: root.to_string(),
        board: board_of(db, root, w),
    }
}

/// What starting a Co-Dev session on `key` needs (read-only).
/// `root` is the folder that is open; `board`, the one whose Project the issue is in (H2: a project of
/// the workspace, or `root` itself).
pub fn plan(
    db: &Path,
    base: &Path,
    root: &str,
    board: &str,
    key: &str,
    opts: &wt::Options,
) -> Result<WorktreePlan, String> {
    let at = Place {
        root: root.into(),
        board: board.into(),
    };
    let (branch, recorded) = issue_branch(db, &at, key)?;
    let name = worktree_name(db, base, &at, key);
    let p = wt::plan_with(Path::new(root), base, &name, &branch, opts)?;
    not_of_another_project(db, root, board, key, recorded, &p)?;
    if p.exists {
        not_of_another_issue(db, board, key, &p.path)?;
    }
    Ok(p)
}

/// ADR-0022 W1: is the worktree at `path` of the issue that has `key` now? One made for another issue that had the
/// same key (the Project was imported again, on another machine's numbers) is refused: its work is not this one's.
fn not_of_another_issue(db: &Path, board: &str, key: &str, path: &str) -> Result<(), String> {
    let now = crate::board::saved_issue(Some(db), board, key);
    match wt::issue_of(Path::new(path)) {
        Some((_, uid)) if !now.uid.is_empty() && uid != now.uid => Err(
            crate::codev_agent::text::worktree_of_another_issue(key, uid),
        ),
        _ => Ok(()),
    }
}

/// The worktree `w` is of the issue `key` from now on: checked, and written in it when it does not say yet.
pub fn keep_issue(db: &Path, board: &str, key: &str, w: &WorktreeInfo) -> Result<(), String> {
    not_of_another_issue(db, board, key, &w.path)?;
    let now = crate::board::saved_issue(Some(db), board, key);
    let top = Path::new(&w.path);
    if !now.uid.is_empty() && wt::issue_of(top).is_none() {
        wt::set_issue(top, &now.key, &now.uid)?;
    }
    Ok(())
}

/// Two Projects of a workspace may have the same key: the branch another Project recorded on its own `key`
/// is never this issue's, nor is a worktree made for it
/// (`recorded`: this issue's own branch is recorded on it).
fn not_of_another_project(
    db: &Path,
    root: &str,
    board: &str,
    key: &str,
    recorded: bool,
    plan: &WorktreePlan,
) -> Result<(), String> {
    let st = store(db)?;
    let roots = repo_roots(&st, root)?;
    let here = Path::new(board);
    let refused = |other: &str| {
        Err(format!(
            "a worktree e o ramo {} são da {key} de outro projecto do workspace ({other}): dá à issue outro ramo, ou integra e limpa essa worktree primeiro",
            plan.branch
        ))
    };
    if plan.exists {
        match owner_by_log(&st, &roots, &plan.path) {
            Some(o) if Path::new(&o) == here => return Ok(()),
            Some(o) => return refused(&o),
            None => {}
        }
    }
    for other in roots.into_iter().filter(|r| Path::new(r) != here) {
        // read only: a folder that only has audit rows does not get a Project here
        let Some(p) = st.read(&other).map_err(|e| e.message)? else {
            continue;
        };
        let taken = p.issues.iter().any(|i| {
            i.key == key
                && match i.branch.as_deref().map(str::trim).filter(|b| !b.is_empty()) {
                    Some(b) => b == plan.branch,
                    // not recorded in either: the name it would have, when the worktree is already there
                    None => {
                        plan.exists
                            && !recorded
                            && tutor_board::project::branches::branch_name(
                                &i.key, &i.title, &i.kind,
                            ) == plan.branch
                    }
                }
        });
        if taken && !plan.branch.is_empty() {
            return refused(&other);
        }
    }
    Ok(())
}

/// Creates the worktree of `key` with the approved `command` (and the same `opts` as its plan); an existing one is
/// returned as it is.
#[cfg(test)]
#[allow(clippy::too_many_arguments)]
pub fn create(
    db: &Path,
    base: &Path,
    root: &str,
    board: &str,
    key: &str,
    command: &str,
    decided_at: Option<i64>,
    opts: &wt::Options,
) -> Result<WorktreeInfo, String> {
    create_reporting(
        db,
        base,
        root,
        board,
        key,
        command,
        decided_at,
        opts,
        &mut |_| {},
    )
}

/// [`create`], telling `on` each step of the creation as it starts and ends (`wt::Progress`).
#[allow(clippy::too_many_arguments)]
pub fn create_reporting(
    db: &Path,
    base: &Path,
    root: &str,
    board: &str,
    key: &str,
    command: &str,
    decided_at: Option<i64>,
    opts: &wt::Options,
    on: &mut dyn FnMut(wt::Progress),
) -> Result<WorktreeInfo, String> {
    let at = Place {
        root: root.into(),
        board: board.into(),
    };
    let (branch, recorded) = issue_branch(db, &at, key)?;
    let dir = Path::new(root);
    let name = worktree_name(db, base, &at, key);
    let p = wt::plan_with(dir, base, &name, &branch, opts)?;
    not_of_another_project(db, root, board, key, recorded, &p)?;
    if !p.available {
        return Err(p
            .reason
            .unwrap_or_else(|| "sem worktrees nesta pasta".into()));
    }
    if p.exists {
        let w = wt::find(dir, base, &name)?.ok_or_else(|| format!("a worktree de {key} sumiu"))?;
        keep_issue(db, board, key, &w)?;
        return Ok(w);
    }
    if p.command != command.trim() {
        // nothing runs, so nothing to record: the human approves the new plan instead
        return Err(format!(
            "o repositório mudou desde a aprovação: os comandos são agora\n{}",
            p.command
        ));
    }
    let scope = format!("worktree {} · branch {}", p.path, p.branch);
    record(
        db,
        root,
        board,
        "worktree.create",
        command,
        &scope,
        "sent",
        None,
        decided_at,
    )
    .map_err(|e| format!("não foi feito: o registo de auditoria não o gravou ({e})"))?;
    let r = wt::create_with_progress(dir, base, &name, &branch, command, opts, on);
    // the real path: how the worktree is found again (`owner_by_log`)
    let scope = match &r {
        Ok(w) => format!(
            "worktree {} · branch {}",
            canon(&w.path).display(),
            p.branch
        ),
        Err(_) => scope,
    };
    let _ = record(
        db,
        root,
        board,
        "worktree.create",
        command,
        &scope,
        if r.is_ok() { "ok" } else { "failed" },
        r.as_ref().err().cloned(),
        decided_at,
    );
    let info = r?;
    // the worktree is made: one that could not be marked works as those of before the ids
    if let Err(e) = keep_issue(db, board, key, &info) {
        eprintln!("[codev] the worktree of {key} was not marked: {e}");
    }
    if !recorded {
        // the issue keeps the branch its Co-Dev works on (as «Create branch» does)
        let op = serde_json::from_value(
            serde_json::json!({"op": "update_issue", "key": key, "branch": branch}),
        )
        .map_err(|e| e.to_string())?;
        let _ = store(db).and_then(|mut st| {
            st.apply(board, &actor(root), now_ms(), op)
                .map(|_| ())
                .map_err(|e| e.message)
        });
    }
    Ok(info)
}

/// A Co-Dev worktree and the open session that works in it (`None`: kept, or left by a crash).
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listed {
    #[serde(flatten)]
    pub info: WorktreeInfo,
    pub session: Option<String>,
    /// the key of its issue (`key` names the worktree: another project's issue may have the same key)
    pub issue: String,
    /// the project of the workspace its issue is in (absent: the workspace's own)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    /// the exact command that cleans it up (for the approval dialog)
    pub remove: String,
}

fn canon(p: &str) -> std::path::PathBuf {
    std::fs::canonicalize(p).unwrap_or_else(|_| Path::new(p).to_path_buf())
}

/// The Co-Dev worktrees of the repository whose issues are in the open folder (or that nobody's log knows),
/// each with the open session working in it.
pub fn list(db: &Path, base: &Path, root: &str) -> Result<Vec<Listed>, String> {
    let live = crate::codev_agent::live_sessions();
    // what keeps a worktree is anywhere in it, also outside the open folder
    let whole = match crate::place::git_top(Path::new(root)) {
        Some(top) if top != Path::new(root) => wt::list(&top, base)?,
        _ => vec![],
    };
    Ok(wt::list(Path::new(root), base)?
        .into_iter()
        .filter_map(|info| {
            let at = issue_of(db, root, &info);
            if !Path::new(&at.board).starts_with(root) {
                return None; // another project's: the workspace lists it
            }
            let session = working_in(&live, &info.path);
            let mut info = info;
            if let Some(w) = whole.iter().find(|w| w.path == info.path) {
                info.dirty = w.dirty.clone();
            }
            let remove = wt::remove_command(Path::new(root), &info);
            Some(Listed {
                issue: at.key_of(&info.key),
                project: Some(at.project()).filter(|p| !p.is_empty()),
                info,
                session,
                remove,
            })
        })
        .collect())
}

fn find_any(base: &Path, root: &str, name: &str) -> Result<Option<WorktreeInfo>, String> {
    Ok(wt::list(Path::new(root), base)?
        .into_iter()
        .find(|w| w.key == name))
}

/// The session that works in the worktree at `top`: in any folder of it (which one depends on the folder that
/// was open when the session started).
fn working_in(live: &[crate::codev_agent::LiveSession], top: &str) -> Option<String> {
    let top = canon(top);
    live.iter()
        .find(|s| {
            s.worktree
                .as_deref()
                .is_some_and(|w| canon(w).starts_with(&top))
        })
        .map(|s| s.id.clone())
}

/// The open session that works in the worktree at `top`.
pub(crate) fn session_in(top: &str) -> Option<String> {
    // ADR-0010 G2b: or a run of an agent of the person's account
    working_in(&crate::codev_agent::live_sessions(), top)
        .or_else(|| crate::acp_host::running_in(Path::new(top)))
}

/// Cleans up the worktree of `key` (a leftover: no open session) with the approved `command`:
/// removed when it has no uncommitted changes, kept otherwise. The branch always stays.
pub fn remove(
    db: &Path,
    base: &Path,
    root: &str,
    key: &str,
    command: &str,
    decided_at: Option<i64>,
) -> Result<Removal, String> {
    let mut board = root.to_string();
    if let Ok(Some(w)) = find_any(base, root, key) {
        board = board_of(db, root, &w);
        if let Some(s) = session_in(&w.path) {
            return Err(format!(
                "a worktree de {key} é a da sessão Co-Dev {s}, que está aberta: fecha-a primeiro"
            ));
        }
    }
    let scope = format!("worktree of {key}");
    record(
        db,
        root,
        &board,
        "worktree.remove",
        command,
        &scope,
        "sent",
        None,
        decided_at,
    )
    .map_err(|e| format!("não foi feito: o registo de auditoria não o gravou ({e})"))?;
    let r = wt::remove(Path::new(root), base, key, Some(command));
    let (outcome, reason) = match &r {
        Ok(x) if x.removed => ("ok", None),
        Ok(x) => (
            "failed",
            Some(format!(
                "fica: alterações por commitar ({})",
                x.dirty.join(", ")
            )),
        ),
        Err(e) => ("failed", Some(e.clone())),
    };
    let _ = record(
        db,
        root,
        &board,
        "worktree.remove",
        command,
        &scope,
        outcome,
        reason,
        decided_at,
    );
    r
}

/// A file of the worktree of `key`, read-only (never a state file, as in the editor).
pub fn file(base: &Path, root: &str, key: &str, path: &str) -> Result<FilePair, String> {
    if crate::workspace::is_state_file(path) {
        return Err(format!(
            "{path} é um ficheiro de estado: guarda segredos, não se abre no IDE"
        ));
    }
    wt::file(Path::new(root), base, key, path)
}

/// Commits everything the worktree named `key` has on its branch (the human's «Commit»): the commit, the
/// folder whose Project has the issue, and the issue's key there.
pub fn commit(
    db: &Path,
    base: &Path,
    root: &str,
    key: &str,
    message: &str,
) -> Result<(String, String, String), String> {
    let found = wt::find(Path::new(root), base, key).ok().flatten();
    let at = match &found {
        Some(w) => issue_of(db, root, w),
        None => Place::workspace(root),
    };
    // ADR-0022 W1: the commit says its issue by the id that does not change (only when the Project has it)
    let saved = crate::board::saved_issue(Some(db), &at.board, &at.key_of(key));
    let message = &match saved.uid.is_empty() {
        true => message.to_string(),
        false => crate::board::with_issue_line(message, &saved.key, &saved.uid),
    };
    let r = wt::commit(Path::new(root), base, key, message);
    // ADR-0014 P2b: the commit links to the issue on the worktree's branch (only with a Project; never creates one)
    if let (Ok(sha), Some(w)) = (&r, &found) {
        crate::board::link_commit(db, &at.board, Path::new(&w.path), sha, w.branch.clone());
    }
    let shown = format!("git commit -m {:?} (worktree of {key})", message.trim());
    let _ = record(
        db,
        root,
        &at.board,
        "worktree.commit",
        &shown,
        &format!("worktree of {key}"),
        if r.is_ok() { "ok" } else { "failed" },
        r.as_ref().err().map(|e| tutor_protect::scan::summary(e)),
        None,
    );
    let issue = at.key_of(key);
    r.map(|sha| (sha, at.board, issue))
}

/// The file claims of the open folder, without the abandoned ones (dropped on the way).
pub fn claims(db: &Path, root: &str) -> Result<Vec<Claim>, String> {
    let (top, pre) = crate::codev_agent::claim_scope(Path::new(root));
    let mut st = store(db)?;
    st.release_abandoned_claims(&top, &crate::codev_agent::claim_abandoned)
        .map_err(|e| e.message)?;
    let all = st.claims(&top).map_err(|e| e.message)?;
    Ok(all
        .into_iter()
        .filter_map(|c| {
            let path = c.path.strip_prefix(pre.as_str())?.to_string();
            Some(Claim { path, ..c })
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn g(d: &Path, a: &[&str]) -> String {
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
        String::from_utf8_lossy(&o.stdout).trim().to_string()
    }

    /// A repository with one commit and a project with one Ready issue (DX-1, «Pagar com cartão»).
    fn setup() -> (
        tempfile::TempDir,
        tempfile::TempDir,
        std::path::PathBuf,
        String,
    ) {
        let r = tempfile::tempdir().unwrap();
        g(r.path(), &["init", "-q", "-b", "main"]);
        g(r.path(), &["config", "user.name", "Ana"]);
        g(r.path(), &["config", "user.email", "ana@example.com"]);
        std::fs::write(r.path().join("a.rs"), "fn a() {}\n").unwrap();
        g(r.path(), &["add", "."]);
        g(r.path(), &["commit", "-q", "-m", "init"]);
        let data = tempfile::tempdir().unwrap();
        let db = data.path().join("board.sqlite3");
        let root = r.path().display().to_string();
        let mut st = ProjectStore::open(&db).unwrap();
        let op = serde_json::from_value(
            serde_json::json!({"op": "create_issue", "title": "Pagar com cartão", "kind": "story"}),
        )
        .unwrap();
        st.apply(&root, "Ana", 1, op).unwrap();
        (r, data, db, root)
    }

    fn audit_rows(db: &Path, root: &str) -> Vec<(String, String)> {
        let st = ProjectStore::open(db).unwrap();
        let mut q = st
            .conn()
            .prepare(
                "SELECT call, outcome FROM audit WHERE root = ?1 AND tool = 'codev' ORDER BY id",
            )
            .unwrap();
        q.query_map([root], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect()
    }

    #[test]
    fn a_failed_creation_is_told_step_by_step_audited_and_can_be_tried_again() {
        let (r, data, db, root) = setup();
        let key = store(&db).unwrap().load(&root, 2).unwrap().issues[0]
            .key
            .clone();
        let base = data.path().join("worktrees");
        let p = plan(&db, &base, &root, &root, &key, &Default::default()).unwrap();
        let lock = r
            .path()
            .join(".git/refs/heads")
            .join(format!("{}.lock", p.branch));
        std::fs::create_dir_all(lock.parent().unwrap()).unwrap();
        std::fs::write(&lock, "").unwrap();
        let mut seen = vec![];
        let run = |seen: &mut Vec<(usize, &'static str)>| {
            create_reporting(
                &db,
                &base,
                &root,
                &root,
                &key,
                &p.command,
                Some(7),
                &Default::default(),
                &mut |x| seen.push((x.step, x.state)),
            )
        };
        assert!(run(&mut seen).is_err());
        assert_eq!(seen, [(1, "running"), (1, "failed")]);
        assert_eq!(
            audit_rows(&db, &root),
            [
                ("worktree.create".to_string(), "sent".to_string()),
                ("worktree.create".to_string(), "failed".to_string()),
            ]
        );
        // the same approved command, once git can do it
        std::fs::remove_file(&lock).unwrap();
        let mut seen = vec![];
        let w = run(&mut seen).unwrap();
        assert_eq!(seen, [(1, "running"), (1, "done")]);
        assert_eq!(w.branch.as_deref(), Some(p.branch.as_str()));
        assert_eq!(audit_rows(&db, &root).len(), 4);
    }

    #[test]
    fn creating_a_worktree_is_audited_before_and_after_and_records_the_branch() {
        let (_r, data, db, root) = setup();
        let key = store(&db).unwrap().load(&root, 2).unwrap().issues[0]
            .key
            .clone();
        let base = data.path().join("worktrees");
        let p = plan(&db, &base, &root, &root, &key, &Default::default()).unwrap();
        let want = format!("feature/{}-pagar-com-cartao", key.to_lowercase());
        assert_eq!(p.branch, want);
        assert!(p.available && !p.exists);
        // a command that is not the plan runs nothing
        assert!(create(
            &db,
            &base,
            &root,
            &root,
            &key,
            "git worktree add x",
            None,
            &Default::default()
        )
        .is_err());
        let info = create(
            &db,
            &base,
            &root,
            &root,
            &key,
            &p.command,
            Some(5),
            &Default::default(),
        )
        .unwrap();
        assert_eq!(info.branch.as_deref(), Some(want.as_str()));
        assert_eq!(
            audit_rows(&db, &root),
            [
                ("worktree.create".to_string(), "sent".to_string()),
                ("worktree.create".to_string(), "ok".to_string()),
            ]
        );
        // the issue keeps its branch
        let i = store(&db).unwrap().load(&root, 3).unwrap().issues[0].clone();
        assert_eq!(i.branch.as_deref(), Some(want.as_str()));
        // listed, with no open session; a file reads back; a state file never does
        let l = list(&db, &base, &root).unwrap();
        assert_eq!((l.len(), l[0].session.clone()), (1, None));
        assert_eq!(
            file(&base, &root, &key, "a.rs").unwrap().now.as_deref(),
            Some("fn a() {}\n")
        );
        assert!(file(&base, &root, &key, "infra/terraform.tfstate").is_err());
        // a change, committed by the human on the issue's branch
        std::fs::write(Path::new(&info.dir).join("a.rs"), "fn a() { 1 }\n").unwrap();
        // (the subject cites no issue: ADR-0014 P2b links it by the worktree's branch)
        let (sha, board, issue) = commit(&db, &base, &root, &key, "pay with the card").unwrap();
        assert_eq!((board, issue), (root.clone(), key.clone()));
        assert_eq!(g(Path::new(&root), &["rev-parse", "--short", &want]), sha);
        let i = store(&db).unwrap().load(&root, 4).unwrap().issues[0].clone();
        let linked: Vec<&str> = i.links.iter().map(|l| l.title.as_str()).collect();
        assert_eq!(
            linked,
            ["pay with the card"],
            "the worktree's commit is linked to its issue"
        );
        // cleaned up with the approved command; the branch stays
        let rm = wt::remove_plan(Path::new(&root), &base, &key).unwrap();
        let gone = remove(&db, &base, &root, &key, &rm.command, None).unwrap();
        assert!(gone.removed);
        assert!(list(&db, &base, &root).unwrap().is_empty());
        assert!(audit_rows(&db, &root).ends_with(&[
            ("worktree.commit".to_string(), "ok".to_string()),
            ("worktree.remove".to_string(), "sent".to_string()),
            ("worktree.remove".to_string(), "ok".to_string()),
        ]));
        // the next plan reuses the recorded branch
        assert!(
            !plan(&db, &base, &root, &root, &key, &Default::default())
                .unwrap()
                .new_branch
        );
    }

    #[test]
    fn an_issue_of_a_workspace_project_gets_its_worktree_and_never_another_projects() {
        let (r, data, db, root) = setup();
        let base = data.path().join("worktrees");
        let web = r.path().join("apps/web");
        std::fs::create_dir_all(&web).unwrap();
        let web = web.display().to_string();
        let root_key = store(&db).unwrap().load(&root, 2).unwrap().issues[0]
            .key
            .clone();
        let prefix = root_key.rsplit_once('-').unwrap().0.to_string();
        let mut st = store(&db).unwrap();
        for op in [
            serde_json::json!({"op": "settings", "key_prefix": prefix}),
            serde_json::json!({"op": "create_issue", "title": "Carrinho", "kind": "story"}),
            serde_json::json!({"op": "create_issue", "title": "Só no web", "kind": "story"}),
        ] {
            st.apply(&web, "Ana", 1, serde_json::from_value(op).unwrap())
                .unwrap();
        }
        // only the Project of apps/web has the second issue: found there, not in the workspace's
        let own = format!("{prefix}-2");
        assert!(plan(&db, &base, &root, &root, &own, &Default::default()).is_err());
        let p = plan(&db, &base, &root, &web, &own, &Default::default()).unwrap();
        assert_eq!(
            p.branch,
            format!("feature/{}-so-no-web", own.to_lowercase())
        );
        create(
            &db,
            &base,
            &root,
            &web,
            &own,
            &p.command,
            None,
            &Default::default(),
        )
        .unwrap();
        let i = st.load(&web, 3).unwrap();
        let i = i.issues.iter().find(|i| i.key == own).unwrap();
        assert_eq!(i.branch.as_deref(), Some(p.branch.as_str()));
        assert_eq!(
            audit_rows(&db, &web).len(),
            2,
            "in the log of the issue's Project"
        );
        assert!(audit_rows(&db, &root).is_empty());
        // what happens to that worktree later goes to the same log; the workspace's log has them all
        let l = list(&db, &base, &root).unwrap();
        assert_eq!(
            (l[0].project.as_deref(), l[0].issue.as_str()),
            (Some("apps/web"), own.as_str())
        );
        let name = l[0].info.key.clone();
        assert_ne!(name, own, "its own name");
        // a commit in it masks the workspace's secrets, in the log of the project
        std::fs::write(r.path().join(".env"), "DB_PASSWORD=hunter2-of-the-root\n").unwrap();
        std::fs::write(Path::new(&l[0].info.dir).join("w.txt"), "w\n").unwrap();
        let (_, board, issue) =
            commit(&db, &base, &root, &name, "uses hunter2-of-the-root").unwrap();
        assert_eq!((&board, &issue), (&web, &own));
        let row = st.audit(&web, None).unwrap().pop().unwrap();
        let shown = row.command.unwrap();
        assert!(
            shown.starts_with("git commit") && !shown.contains("hunter2"),
            "{shown}"
        );
        std::fs::remove_file(r.path().join(".env")).unwrap();
        // even after the issue records another branch
        let op =
            serde_json::json!({"op": "update_issue", "key": own, "branch": "feature/elsewhere"});
        st.apply(&web, "Ana", 4, serde_json::from_value(op).unwrap())
            .unwrap();
        let rm = wt::remove_plan(Path::new(&root), &base, &name).unwrap();
        assert!(
            remove(&db, &base, &root, &name, &rm.command, None)
                .unwrap()
                .removed
        );
        assert_eq!(audit_rows(&db, &web).len(), 5);
        assert!(audit_rows(&db, &root).is_empty());
        let roots = || crate::board::workspace_roots(&store(&db).unwrap(), &root).unwrap();
        let log = store(&db).unwrap().audit_of(&root, &roots()).unwrap();
        assert_eq!(log.len(), 5);
        assert!(
            log.iter().all(|e| e.project.as_deref() == Some("apps/web")),
            "each row says its project"
        );
        assert_eq!(
            roots(),
            [root.clone(), web.clone()],
            "never a folder that only shares the start of the name"
        );
        st.record_audit(&format!("{root}-other"), &Default::default())
            .unwrap();
        // another repository inside the folder is not the workspace's, unless it says so; a project
        // folder that is gone keeps its rows, and reading them gives it no Project
        let sub = r.path().join("vendor/lib");
        std::fs::create_dir_all(&sub).unwrap();
        g(&sub, &["init", "-q"]);
        let (sub, gone) = (sub.display().to_string(), format!("{root}/old"));
        for at in [&sub, &gone] {
            st.record_audit(at, &Default::default()).unwrap();
        }
        assert_eq!(roots(), [root.clone(), web.clone(), gone.clone()]);
        plan(&db, &base, &root, &root, &root_key, &Default::default()).unwrap();
        assert_eq!(st.read(&gone).unwrap().map(|p| p.issues.len()), None);
        let file = r.path().join(".dxtutor/workspace.json");
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(&file, r#"{"projects": [{"path": "vendor/lib"}]}"#).unwrap();
        assert!(roots().contains(&sub));
        std::fs::remove_file(&file).unwrap();
        // the same key in both: each has its worktree, at the same time
        let p = plan(&db, &base, &root, &root, &root_key, &Default::default()).unwrap();
        create(
            &db,
            &base,
            &root,
            &root,
            &root_key,
            &p.command,
            None,
            &Default::default(),
        )
        .unwrap();
        let pw = plan(&db, &base, &root, &web, &root_key, &Default::default()).unwrap();
        assert!(!pw.exists && pw.path != p.path);
        create(
            &db,
            &base,
            &root,
            &web,
            &root_key,
            &pw.command,
            None,
            &Default::default(),
        )
        .unwrap();
        let at = |l: &Listed| (l.issue.clone(), l.project.clone());
        assert_eq!(
            list(&db, &base, &root)
                .unwrap()
                .iter()
                .map(at)
                .collect::<Vec<_>>(),
            [
                (root_key.clone(), None),
                (root_key.clone(), Some("apps/web".to_string()))
            ]
        );
        // the project opened on its own: the same worktree, and only its own
        let alone = plan(&db, &base, &web, &web, &root_key, &Default::default()).unwrap();
        assert!(alone.exists);
        assert_eq!(canon(&alone.path), canon(&pw.path));
        let l = list(&db, &base, &web).unwrap();
        assert_eq!(
            l.iter().map(at).collect::<Vec<_>>(),
            [(root_key.clone(), None)]
        );
        // the root's issue records another branch: its worktree is still its own
        let op =
            serde_json::json!({"op": "update_issue", "key": root_key, "branch": "feature/renamed"});
        st.apply(&root, "Ana", 9, serde_json::from_value(op).unwrap())
            .unwrap();
        assert!(
            plan(&db, &base, &root, &root, &root_key, &Default::default())
                .unwrap()
                .exists
        );
        // ... and a branch another project's issue records never gets a worktree here
        let p = wt::remove_plan(Path::new(&root), &base, &pw.key).unwrap();
        remove(&db, &base, &root, &pw.key, &p.command, None).unwrap();
        let op =
            serde_json::json!({"op": "update_issue", "key": root_key, "branch": "feature/renamed"});
        st.apply(&web, "Ana", 10, serde_json::from_value(op).unwrap())
            .unwrap();
        assert!(
            plan(&db, &base, &root, &web, &root_key, &Default::default())
                .unwrap_err()
                .contains("outro projecto")
        );
    }

    /// The same key with the same title in two projects: two branches; and a worktree made under the plain
    /// key, before projects had their own name, is still its project's.
    /// ADR-0022 W1: the worktree says its issue by the id, its commits too, and another issue with the key does not
    /// get it.
    #[test]
    fn a_worktree_is_of_an_issue_by_its_id_and_its_commits_say_it() {
        let (_r, data, db, root) = setup();
        let i = store(&db).unwrap().load(&root, 2).unwrap().issues[0].clone();
        let base = data.path().join("worktrees");
        let p = plan(&db, &base, &root, &root, &i.key, &Default::default()).unwrap();
        let w = create(
            &db,
            &base,
            &root,
            &root,
            &i.key,
            &p.command,
            Some(5),
            &Default::default(),
        )
        .unwrap();
        let top = Path::new(&w.path);
        assert_eq!(wt::issue_of(top), Some((i.key.clone(), i.uid.clone())));
        assert!(
            w.dirty.is_empty(),
            "the mark is not a change of the project"
        );
        std::fs::write(top.join("a.txt"), "a\n").unwrap();
        commit(&db, &base, &root, &w.key, "feat: a").unwrap();
        let log = std::process::Command::new("git")
            .args(["-C", &w.path, "log", "-1", "--format=%B"])
            .output()
            .unwrap();
        let body = String::from_utf8_lossy(&log.stdout).trim().to_string();
        assert_eq!(body, format!("feat: a\n\nIssue: {} {}", i.key, i.uid));
        let mut st = store(&db).unwrap();
        let text = st
            .export_board(&root)
            .unwrap()
            .unwrap()
            .replace(&i.uid, "zzzzzzzzzz");
        st.import_board(&root, &text, &|_| Ok(())).unwrap();
        let e = plan(&db, &base, &root, &root, &i.key, &Default::default()).unwrap_err();
        assert!(e.contains(&i.uid), "{e}");
    }

    #[test]
    fn the_same_key_and_title_in_two_projects_never_share_a_branch() {
        let (r, data, db, root) = setup();
        let base = data.path().join("worktrees");
        let web = r.path().join("apps/web");
        std::fs::create_dir_all(&web).unwrap();
        let web = web.display().to_string();
        let mut st = store(&db).unwrap();
        let key = st.load(&root, 2).unwrap().issues[0].key.clone();
        for op in [
            serde_json::json!({"op": "settings", "key_prefix": key.rsplit_once('-').unwrap().0}),
            serde_json::json!({"op": "create_issue", "title": "Pagar com cartão", "kind": "story"}),
        ] {
            st.apply(&web, "Ana", 1, serde_json::from_value(op).unwrap())
                .unwrap();
        }
        let (top, sub) = (
            plan(&db, &base, &root, &root, &key, &Default::default()).unwrap(),
            plan(&db, &base, &root, &web, &key, &Default::default()).unwrap(),
        );
        assert_eq!(sub.branch, format!("{}-apps-web", top.branch));
        // the same name whichever folder is open
        assert_eq!(
            plan(&db, &base, &web, &web, &key, &Default::default())
                .unwrap()
                .branch,
            sub.branch
        );
        // the project's takes the plain name first: the root's gets another
        let op = serde_json::json!({"op": "update_issue", "key": key, "branch": top.branch});
        st.apply(&web, "Ana", 3, serde_json::from_value(op).unwrap())
            .unwrap();
        assert_eq!(
            plan(&db, &base, &root, &root, &key, &Default::default())
                .unwrap()
                .branch,
            format!("{}-root", top.branch)
        );
        // a worktree of before, under the plain key, on the branch the project's issue records
        let old = wt::plan(Path::new(&root), &base, &key, &top.branch).unwrap();
        wt::create(Path::new(&root), &base, &key, &top.branch, &old.command).unwrap();
        let p = plan(&db, &base, &root, &web, &key, &Default::default()).unwrap();
        assert!(p.exists);
        assert_eq!(p.key, key);
        let l = list(&db, &base, &root).unwrap();
        assert_eq!(
            (l[0].issue.as_str(), l[0].project.as_deref()),
            (key.as_str(), Some("apps/web"))
        );
        // never the root's
        let op = serde_json::json!({"op": "update_issue", "key": key, "branch": "feature/other"});
        st.apply(&root, "Ana", 4, serde_json::from_value(op).unwrap())
            .unwrap();
        let e = plan(&db, &base, &root, &root, &key, &Default::default());
        assert!(
            e.as_ref()
                .map_or(true, |p| !p.exists || p.branch != top.branch),
            "{e:?}"
        );
    }

    /// A worktree's uncommitted work, its open session and its folder are the same with the project opened
    /// alone; one whose folder is gone never blocks its issue; another checkout's is not listed.
    #[test]
    fn what_keeps_a_worktree_does_not_depend_on_the_open_folder() {
        let (r, data, db, root) = setup();
        let base = data.path().join("worktrees");
        let web = r.path().join("apps/web");
        std::fs::create_dir_all(&web).unwrap();
        let web = web.display().to_string();
        let mut st = store(&db).unwrap();
        let op = serde_json::json!({"op": "create_issue", "title": "Carrinho", "kind": "story"});
        let key = st
            .apply(&web, "Ana", 1, serde_json::from_value(op).unwrap())
            .unwrap()
            .issues[0]
            .key
            .clone();
        // one of before, under the plain key
        let branch = "feature/carrinho";
        let old = wt::plan(Path::new(&root), &base, &key, branch).unwrap();
        let info = wt::create(Path::new(&root), &base, &key, branch, &old.command).unwrap();
        let op = serde_json::json!({"op": "update_issue", "key": key, "branch": branch});
        st.apply(&web, "Ana", 2, serde_json::from_value(op).unwrap())
            .unwrap();
        let top = Path::new(&info.path);
        std::fs::write(top.join("outside.rs"), "\n").unwrap();
        for from in [&root, &web] {
            let l = list(&db, &base, from).unwrap();
            assert_eq!(l[0].info.dirty, ["outside.rs"], "{from}");
        }
        std::fs::remove_file(top.join("outside.rs")).unwrap();
        // a session is found by the worktree it is in, whichever folder of it
        let live = |dir: &Path| {
            [crate::codev_agent::LiveSession {
                id: "s1".into(),
                root: root.clone(),
                board: web.clone(),
                model: String::new(),
                issue: None,
                busy: false,
                opened: 0,
                worktree: Some(dir.display().to_string()),
                branch: None,
            }]
        };
        std::fs::create_dir_all(top.join("apps/web")).unwrap();
        for dir in [top.to_path_buf(), top.join("apps/web")] {
            assert_eq!(working_in(&live(&dir), &info.path).as_deref(), Some("s1"));
        }
        assert_eq!(working_in(&live(r.path()), &info.path), None);
        // the folder is gone: git still holds the branch there, and planning prunes it
        std::fs::remove_dir_all(top).unwrap();
        let p = plan(&db, &base, &root, &web, &key, &Default::default()).unwrap();
        assert!(p.available && !p.exists, "{:?}", p.reason);
        assert_eq!(p.key, key);
        assert!(p.command.contains("prune"), "{}", p.command);
        create(
            &db,
            &base,
            &root,
            &web,
            &key,
            &p.command,
            None,
            &Default::default(),
        )
        .unwrap();
        assert_eq!(list(&db, &base, &root).unwrap().len(), 1);
        // another checkout of the repository shares the folder of the worktrees: not its worktree
        let other = data.path().join("checkout");
        let o = other.display().to_string();
        g(r.path(), &["worktree", "add", "-q", "-b", "other", &o]);
        assert!(list(&db, &base, &o).unwrap().is_empty());
        let w = find_any(&base, &o, &key).unwrap().unwrap();
        assert_eq!(board_of(&db, &o, &w), web);
    }

    /// What a session of the workspace reserved is seen from a project opened on its own, and back.
    #[test]
    fn the_claims_of_a_repository_are_one_whichever_folder_is_open() {
        let (r, _data, db, root) = setup();
        let web = r.path().join("apps/web");
        std::fs::create_dir_all(&web).unwrap();
        let web = web.display().to_string();
        let mut st = store(&db).unwrap();
        // pid 1 is alive: a session of another app
        let who = tutor_board::project::claims::Claimant {
            session: "s1",
            issue: None,
            pid: 1,
        };
        for (from, path) in [(&root, "a.rs"), (&root, "apps/web/p.ts"), (&web, "q.ts")] {
            let (top, pre) = crate::codev_agent::claim_scope(Path::new(from));
            st.claim(&top, &format!("{pre}{path}"), &who, 1, &|_| false)
                .unwrap();
        }
        let seen = |from: &str| -> Vec<String> {
            let mut v: Vec<String> = claims(&db, from)
                .unwrap()
                .into_iter()
                .map(|c| c.path)
                .collect();
            v.sort();
            v
        };
        assert_eq!(seen(&root), ["a.rs", "apps/web/p.ts", "apps/web/q.ts"]);
        assert_eq!(seen(&web), ["p.ts", "q.ts"]);
    }

    #[cfg(unix)]
    #[test]
    fn the_owner_of_a_worktree_is_found_through_a_symbolic_link() {
        let (r, data, db, root) = setup();
        let real = data.path().join("real");
        std::fs::create_dir_all(&real).unwrap();
        let base = data.path().join("link");
        std::os::unix::fs::symlink(&real, &base).unwrap();
        let web = r.path().join("apps/web");
        std::fs::create_dir_all(&web).unwrap();
        let web = web.display().to_string();
        let mut st = store(&db).unwrap();
        let key = st.load(&root, 2).unwrap().issues[0].key.clone();
        for op in [
            serde_json::json!({"op": "settings", "key_prefix": key.rsplit_once('-').unwrap().0}),
            serde_json::json!({"op": "create_issue", "title": "Carrinho", "kind": "story"}),
        ] {
            st.apply(&web, "Ana", 1, serde_json::from_value(op).unwrap())
                .unwrap();
        }
        let p = plan(&db, &base, &root, &root, &key, &Default::default()).unwrap();
        create(
            &db,
            &base,
            &root,
            &root,
            &key,
            &p.command,
            None,
            &Default::default(),
        )
        .unwrap();
        let op = serde_json::json!({"op": "update_issue", "key": key, "branch": "feature/renamed"});
        st.apply(&root, "Ana", 9, serde_json::from_value(op).unwrap())
            .unwrap();
        let mine = plan(&db, &base, &root, &root, &key, &Default::default()).unwrap();
        assert!(mine.exists);
        let l = list(&db, &base, &root).unwrap();
        assert_eq!((l.len(), l[0].project.clone()), (1, None));
        let other = plan(&db, &base, &root, &web, &key, &Default::default()).unwrap();
        assert!(!other.exists && other.path != mine.path);
    }

    #[test]
    fn an_unknown_issue_or_a_folder_without_git_never_gets_a_worktree() {
        let (_r, data, db, root) = setup();
        let base = data.path().join("worktrees");
        assert!(
            plan(&db, &base, &root, &root, "NOPE-1", &Default::default())
                .unwrap_err()
                .contains("não existe")
        );
        let plain = tempfile::tempdir().unwrap();
        let proot = plain.path().display().to_string();
        let mut st = ProjectStore::open(&db).unwrap();
        let op = serde_json::from_value(
            serde_json::json!({"op": "create_issue", "title": "x", "kind": "story"}),
        )
        .unwrap();
        let p = st.apply(&proot, "Ana", 1, op).unwrap();
        let k = p.issues[0].key.clone();
        let pl = plan(&db, &base, &proot, &proot, &k, &Default::default()).unwrap();
        assert!(!pl.available);
        assert!(create(
            &db,
            &base,
            &proot,
            &proot,
            &k,
            "",
            None,
            &Default::default()
        )
        .is_err());
    }
}
