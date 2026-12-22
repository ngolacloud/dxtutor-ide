//! Multi Co-Dev, phase 3: the files a session claims (`tutor_board::project::claims`) — claiming before a
//! write, giving a claim back, what a `bash` changed, and when a claim is abandoned (ADR-0012 B2: out of
//! `codev_agent.rs`; only the visibility of the functions the parent calls changed).

use super::*;

// ───── Multi Co-Dev, phase 3: file claims ─────
// Each session claims the files it writes (the Project database, `tutor_board::project::claims`):
// with a worktree per session nothing collides on disk, but two branches that change one file clash
// when they are integrated. The first writer owns the path until its session closes; another open
// session's write to it is refused here, in the tool layer, naming the owner. Claims of a session
// that is gone (closed, or its app process died) are abandoned and taken over.

/// The tools that write the file named in their `path`.
pub(super) const WRITERS: [&str; 3] = ["write", "edit", "edit_lines"];

/// Is the process `pid` still running?
fn pid_alive(pid: u32) -> bool {
    #[cfg(unix)]
    {
        // signal 0 only asks; EPERM means it exists under another user
        let r = unsafe { libc::kill(pid as libc::pid_t, 0) };
        r == 0 || std::io::Error::last_os_error().raw_os_error() == Some(libc::EPERM)
    }
    #[cfg(not(unix))]
    {
        let _ = pid;
        true
    }
}

/// A claim whose holder is gone: a session of this app that is no longer open, or a session of an
/// app process that no longer runs.
pub(crate) fn claim_abandoned(c: &tutor_board::project::claims::Claim) -> bool {
    if c.pid == std::process::id() {
        // ADR-0010 G2b: an open run of an agent of the person's account holds its claims too
        !sessions().lock().unwrap().contains_key(&c.session)
            && !crate::acp_host::live_claimant(&c.session)
    } else {
        !pid_alive(c.pid)
    }
}

/// The refusal a write to a claimed file gets (the model reads it; the audit log keeps it).
fn held_text(path: &str, c: &tutor_board::project::claims::Claim) -> String {
    let by = match &c.issue {
        Some(k) => format!("pelo Co-Dev da issue {k} (sessão {})", c.session),
        None => format!("pela sessão Co-Dev {}", c.session),
    };
    format!(
        "{path} está reservado {by}: outro Co-Dev não o muda enquanto essa sessão estiver aberta. Trabalha noutros ficheiros, ou pergunta ao humano (ask_human) se deves esperar que ela feche."
    )
}

/// Where the claims of a session of `root` are kept, and what its paths start with there: the top of its
/// repository, so that a project opened on its own and the workspace see each other's.
pub(crate) fn claim_scope(root: &Path) -> (String, String) {
    let top = crate::place::git_top(root).unwrap_or_else(|| root.to_path_buf());
    let sub = root
        .strip_prefix(&top)
        .map(|p| p.display().to_string())
        .unwrap_or_default();
    let pre = if sub.is_empty() {
        sub
    } else {
        format!("{sub}/")
    };
    (top.display().to_string(), pre)
}

/// Claims `path` (project-relative) for the session.
fn claim_path(s: &Session, path: &str) -> Result<tutor_board::project::claims::Outcome, String> {
    let db = s.change_log.as_ref().ok_or("sem base do Project")?;
    let issue = s.issue_key.lock().unwrap().clone();
    let who = tutor_board::project::claims::Claimant {
        session: &s.id,
        issue: issue.as_deref(),
        pid: std::process::id(),
    };
    let (top, pre) = claim_scope(&s.project_root);
    tutor_board::project::ProjectStore::open(db)?
        .claim(
            &top,
            &format!("{pre}{path}"),
            &who,
            now_ms(),
            &claim_abandoned,
        )
        .map_err(|e| e.message)
}

/// Gives back one path the session claimed for a write that did not happen.
pub(super) fn release_claim(s: &Session, path: &str) {
    if let Some(db) = &s.change_log {
        if let Ok(mut st) = tutor_board::project::ProjectStore::open(db) {
            let (top, pre) = claim_scope(&s.project_root);
            let _ = st.release_claim(&top, &s.id, &format!("{pre}{path}"));
        }
    }
}

/// Before a write: the file must not be claimed by another open session; the session claims it.
/// Returns the verdict and the path when this call claimed it now (released if the write is refused).
/// Without a Project database (tests, CLI) nothing is claimed.
pub(super) fn claim_gate(
    s: &Session,
    call: &PendingCall,
    verdict: Verdict,
) -> (Verdict, Option<String>) {
    if matches!(verdict, Verdict::Deny { .. })
        || !WRITERS.contains(&call.name.as_str())
        || s.change_log.is_none()
    {
        return (verdict, None);
    }
    let Some(given) = call.input.get("path").and_then(|p| p.as_str()) else {
        return (verdict, None);
    };
    // a path that leaves the folder is the tool's own refusal
    let Ok(abs) = tutor_agent::sandbox::resolve(&s.agent.ctx.root, given) else {
        return (verdict, None);
    };
    let rel = tutor_agent::sandbox::rel(&s.agent.ctx.root, &abs);
    match claim_path(s, &rel) {
        Ok(tutor_board::project::claims::Outcome::Claimed { new }) => (verdict, new.then_some(rel)),
        Ok(tutor_board::project::claims::Outcome::Held(c)) => (
            Verdict::Deny {
                reason: held_text(&rel, &c),
            },
            None,
        ),
        Err(e) => (
            Verdict::Deny {
                reason: format!(
                    "as reservas de ficheiros do Project não se verificam ({e}): a escrita em {rel} fica bloqueada"
                ),
            },
            None,
        ),
    }
}

/// The project folder inside its repository (`sub/`), to make `git status` paths project-relative.
fn repo_prefix(dir: &Path) -> String {
    std::process::Command::new("git")
        .args(["rev-parse", "--show-prefix"])
        .current_dir(dir)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_default()
}

/// After a `bash`: the files it changed become the session's; one another open session holds goes
/// to the chat, to the model and to the audit log (the command already ran — the human keeps or
/// undoes it).
pub(super) fn bash_claims(
    s: &Session,
    call: &str,
    changed: &[String],
    emit: &mut dyn FnMut(AgentEvent),
) {
    if s.change_log.is_none() || changed.is_empty() {
        return;
    }
    let pre = repo_prefix(&s.agent.ctx.root);
    let mut held: Vec<String> = vec![];
    for p in changed {
        let Some(rel) = p.strip_prefix(pre.as_str()) else {
            continue; // outside the project folder
        };
        match claim_path(s, rel) {
            Ok(tutor_board::project::claims::Outcome::Held(c)) => held.push(match &c.issue {
                Some(k) => format!("{rel} ({k})"),
                None => format!("{rel} ({})", c.session),
            }),
            Ok(_) => {}
            Err(e) => held.push(format!("{rel} (sem verificação: {e})")),
        }
    }
    if held.is_empty() {
        return;
    }
    let files = held.join(", ");
    emit(AgentEvent::Notice {
        text: format!(
            "O `bash` alterou ficheiros reservados por outro Co-Dev: {files}. Confirma que ficam, ou desfaz com «Rewind to here»."
        ),
    });
    s.notes.lock().unwrap().push(format!(
        "O teu último comando bash alterou ficheiros que outro Co-Dev reservou: {files}. Não mexas neles enquanto essa sessão estiver aberta."
    ));
    let mut e = audit_entry(s, "claim");
    e.tool = Some("bash".into());
    e.call = Some(call.to_string());
    e.path = Some(files);
    e.verdict = Some("warn".into());
    e.outcome = Some("held".into());
    e.reason = Some("o bash escreveu ficheiros reservados por outra sessão".into());
    audit(s, e);
}
