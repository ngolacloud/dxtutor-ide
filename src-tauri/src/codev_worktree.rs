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

fn store(db: &Path) -> Result<ProjectStore, String> {
    ProjectStore::open(db)
}

/// The branch of issue `key`, and whether it is recorded on the issue already.
fn issue_branch(db: &Path, root: &str, key: &str) -> Result<(String, bool), String> {
    let p = store(db)?.load(root, now_ms()).map_err(|e| e.message)?;
    let i = p
        .issues
        .iter()
        .find(|i| i.key == key)
        .ok_or_else(|| format!("a issue {key} não existe"))?;
    Ok(
        match i.branch.as_deref().map(str::trim).filter(|b| !b.is_empty()) {
            Some(b) => (b.to_string(), true),
            None => (
                tutor_board::project::branches::branch_name(&i.key, &i.title, &i.kind),
                false,
            ),
        },
    )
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
    let redactor = tutor_agent::redact::Redactor::for_root(Path::new(root));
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
    made.into_iter().find(|r| roots.contains(r))
}

/// The Project (its folder) a worktree's operations belong to, among the workspace's: the one it was made
/// for, else the one whose issue `key` records its branch, else the workspace's own.
fn board_of(db: &Path, root: &str, w: &WorktreeInfo) -> String {
    let found = || -> Option<String> {
        let st = store(db).ok()?;
        let roots = crate::board::workspace_roots(&st, root).ok()?;
        owner_by_log(&st, &roots, &w.path).or_else(|| {
            let branch = w.branch.as_deref()?;
            let is = |r: &String| {
                st.read(r).ok().flatten().is_some_and(|p| {
                    let on = |b: &Option<String>| b.as_deref().map(str::trim) == Some(branch);
                    p.issues.iter().any(|i| i.key == w.key && on(&i.branch))
                })
            };
            roots.iter().find(|r| is(r)).cloned()
        })
    };
    found().unwrap_or_else(|| root.to_string())
}

/// Is the worktree of `key` one of the workspace's own issues (not of a project of it)?
pub fn of_the_workspace(db: &Path, base: &Path, root: &str, key: &str) -> bool {
    match wt::find(Path::new(root), base, key) {
        Ok(Some(w)) => Path::new(&board_of(db, root, &w)) == Path::new(root),
        _ => false,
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
) -> Result<WorktreePlan, String> {
    let (branch, recorded) = issue_branch(db, board, key)?;
    let p = wt::plan(Path::new(root), base, key, &branch)?;
    not_of_another_project(db, root, board, key, recorded, &p)?;
    Ok(p)
}

/// A worktree is named by its issue's key, and two Projects of a workspace may have the same key: the
/// branch another Project recorded on its own `key` is never this issue's, nor is a worktree made for it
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
    let roots = crate::board::workspace_roots(&st, root).map_err(|e| e.message)?;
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

/// Creates the worktree of `key` with the approved `command`; an existing one is returned as it is.
pub fn create(
    db: &Path,
    base: &Path,
    root: &str,
    board: &str,
    key: &str,
    command: &str,
    decided_at: Option<i64>,
) -> Result<WorktreeInfo, String> {
    let (branch, recorded) = issue_branch(db, board, key)?;
    let dir = Path::new(root);
    let p = wt::plan(dir, base, key, &branch)?;
    not_of_another_project(db, root, board, key, recorded, &p)?;
    if !p.available {
        return Err(p
            .reason
            .unwrap_or_else(|| "sem worktrees nesta pasta".into()));
    }
    if p.exists {
        return wt::find(dir, base, key)?.ok_or_else(|| format!("a worktree de {key} sumiu"));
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
    let r = wt::create(dir, base, key, &branch, command);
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
    /// the project of the workspace its issue is in (absent: the workspace's own)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    /// the exact command that cleans it up (for the approval dialog)
    pub remove: String,
}

fn canon(p: &str) -> std::path::PathBuf {
    std::fs::canonicalize(p).unwrap_or_else(|_| Path::new(p).to_path_buf())
}

/// The Co-Dev worktrees of the project's repository, each with the open session working in it.
pub fn list(db: &Path, base: &Path, root: &str) -> Result<Vec<Listed>, String> {
    let live = crate::codev_agent::live_sessions();
    Ok(wt::list(Path::new(root), base)?
        .into_iter()
        .map(|info| {
            let here = canon(&info.dir);
            let session = live
                .iter()
                .find(|s| s.worktree.as_deref().map(canon).as_ref() == Some(&here))
                .map(|s| s.id.clone());
            let remove = wt::remove_command(Path::new(root), &info);
            let board = board_of(db, root, &info);
            let project = Path::new(&board)
                .strip_prefix(root)
                .map(|p| p.display().to_string())
                .ok()
                .filter(|p| !p.is_empty());
            Listed {
                info,
                session,
                project,
                remove,
            }
        })
        .collect())
}

/// The open session that works in `dir` (a worktree's project folder).
pub(crate) fn session_in(dir: &str) -> Option<String> {
    let here = canon(dir);
    crate::codev_agent::live_sessions()
        .into_iter()
        .find(|s| s.worktree.as_deref().map(canon).as_ref() == Some(&here))
        .map(|s| s.id)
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
    if let Some(l) = list(db, base, root)?
        .into_iter()
        .find(|l| l.info.key == key)
    {
        board = board_of(db, root, &l.info);
        if let Some(s) = l.session {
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

/// Commits everything the worktree of `key` has on its branch (the human's «Commit»).
pub fn commit(
    db: &Path,
    base: &Path,
    root: &str,
    key: &str,
    message: &str,
) -> Result<String, String> {
    let board = match wt::find(Path::new(root), base, key) {
        Ok(Some(w)) => board_of(db, root, &w),
        _ => root.to_string(),
    };
    let r = wt::commit(Path::new(root), base, key, message);
    let shown = format!("git commit -m {:?} (worktree of {key})", message.trim());
    let _ = record(
        db,
        root,
        &board,
        "worktree.commit",
        &shown,
        &format!("worktree of {key}"),
        if r.is_ok() { "ok" } else { "failed" },
        r.as_ref().err().map(|e| tutor_protect::scan::summary(e)),
        None,
    );
    r
}

/// The project's file claims, without the abandoned ones (dropped on the way).
pub fn claims(db: &Path, root: &str) -> Result<Vec<Claim>, String> {
    let mut st = store(db)?;
    st.release_abandoned_claims(root, &crate::codev_agent::claim_abandoned)
        .map_err(|e| e.message)?;
    st.claims(root).map_err(|e| e.message)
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
    fn creating_a_worktree_is_audited_before_and_after_and_records_the_branch() {
        let (_r, data, db, root) = setup();
        let key = store(&db).unwrap().load(&root, 2).unwrap().issues[0]
            .key
            .clone();
        let base = data.path().join("worktrees");
        let p = plan(&db, &base, &root, &root, &key).unwrap();
        let want = format!("feature/{}-pagar-com-cartao", key.to_lowercase());
        assert_eq!(p.branch, want);
        assert!(p.available && !p.exists);
        // a command that is not the plan runs nothing
        assert!(create(&db, &base, &root, &root, &key, "git worktree add x", None).is_err());
        let info = create(&db, &base, &root, &root, &key, &p.command, Some(5)).unwrap();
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
        let sha = commit(&db, &base, &root, &key, &format!("{key}: pay")).unwrap();
        assert_eq!(g(Path::new(&root), &["rev-parse", "--short", &want]), sha);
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
        assert!(!plan(&db, &base, &root, &root, &key).unwrap().new_branch);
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
        assert!(plan(&db, &base, &root, &root, &own).is_err());
        let p = plan(&db, &base, &root, &web, &own).unwrap();
        assert_eq!(
            p.branch,
            format!("feature/{}-so-no-web", own.to_lowercase())
        );
        create(&db, &base, &root, &web, &own, &p.command, None).unwrap();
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
        assert_eq!(l[0].project.as_deref(), Some("apps/web"));
        assert!(!of_the_workspace(&db, &base, &root, &own));
        // a commit in it masks the workspace's secrets, in the log of the project
        std::fs::write(r.path().join(".env"), "DB_PASSWORD=hunter2-of-the-root\n").unwrap();
        std::fs::write(Path::new(&l[0].info.dir).join("w.txt"), "w\n").unwrap();
        commit(&db, &base, &root, &own, "uses hunter2-of-the-root").unwrap();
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
        let rm = wt::remove_plan(Path::new(&root), &base, &own).unwrap();
        assert!(
            remove(&db, &base, &root, &own, &rm.command, None)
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
        std::fs::create_dir_all(sub.join(".git")).unwrap();
        let (sub, gone) = (sub.display().to_string(), format!("{root}/old"));
        for at in [&sub, &gone] {
            st.record_audit(at, &Default::default()).unwrap();
        }
        assert_eq!(roots(), [root.clone(), web.clone(), gone.clone()]);
        plan(&db, &base, &root, &root, &root_key).unwrap();
        assert_eq!(st.read(&gone).unwrap().map(|p| p.issues.len()), None);
        let file = r.path().join(".dxtutor/workspace.json");
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        std::fs::write(&file, r#"{"projects": [{"path": "vendor/lib"}]}"#).unwrap();
        assert!(roots().contains(&sub));
        std::fs::remove_file(&file).unwrap();
        // the same key in both: the worktree of the root's issue is not the one of apps/web's
        let p = plan(&db, &base, &root, &root, &root_key).unwrap();
        create(&db, &base, &root, &root, &root_key, &p.command, None).unwrap();
        let e = plan(&db, &base, &root, &web, &root_key).unwrap_err();
        assert!(e.contains("outro projecto"), "{e}");
        assert!(create(&db, &base, &root, &web, &root_key, "", None).is_err());
        // the root's issue records another branch: its worktree is still not apps/web's
        let op =
            serde_json::json!({"op": "update_issue", "key": root_key, "branch": "feature/renamed"});
        st.apply(&root, "Ana", 9, serde_json::from_value(op).unwrap())
            .unwrap();
        assert!(plan(&db, &base, &root, &web, &root_key)
            .unwrap_err()
            .contains("outro projecto"));
        // and still its own: the log says who it was made for
        assert!(
            plan(&db, &base, &root, &root, &root_key).unwrap().exists,
            "its own worktree"
        );
        assert!(of_the_workspace(&db, &base, &root, &root_key));
        assert_eq!(list(&db, &base, &root).unwrap()[0].project, None);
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
        let p = plan(&db, &base, &root, &root, &key).unwrap();
        create(&db, &base, &root, &root, &key, &p.command, None).unwrap();
        let op = serde_json::json!({"op": "update_issue", "key": key, "branch": "feature/renamed"});
        st.apply(&root, "Ana", 9, serde_json::from_value(op).unwrap())
            .unwrap();
        assert!(plan(&db, &base, &root, &root, &key).unwrap().exists);
        assert!(plan(&db, &base, &root, &web, &key)
            .unwrap_err()
            .contains("outro projecto"));
    }

    #[test]
    fn an_unknown_issue_or_a_folder_without_git_never_gets_a_worktree() {
        let (_r, data, db, root) = setup();
        let base = data.path().join("worktrees");
        assert!(plan(&db, &base, &root, &root, "NOPE-1")
            .unwrap_err()
            .contains("não existe"));
        let plain = tempfile::tempdir().unwrap();
        let proot = plain.path().display().to_string();
        let mut st = ProjectStore::open(&db).unwrap();
        let op = serde_json::from_value(
            serde_json::json!({"op": "create_issue", "title": "x", "kind": "story"}),
        )
        .unwrap();
        let p = st.apply(&proot, "Ana", 1, op).unwrap();
        let k = p.issues[0].key.clone();
        let pl = plan(&db, &base, &proot, &proot, &k).unwrap();
        assert!(!pl.available);
        assert!(create(&db, &base, &proot, &proot, &k, "", None).is_err());
    }
}
