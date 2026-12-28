//! The audit rows of what the IDE does outside the editor: who and when are decided here, secrets masked, and an
//! operation that cannot be recorded does not run (r23 F1, F4b, F4c).

use super::*;

/// What the IDE (outside the Co-Dev) asks to record (r23 F1, RF-BK-L01): an operation that changed
/// something outside the editor, the exact command, where it ran, the human's decision and what
/// happened. Who and when are decided HERE, not by the UI.
#[derive(serde::Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct IdeAudit {
    /// the feature that asked (`ops`, `scm`, `debug`, …)
    pub feature: String,
    /// what it did (`kube.undo`, `iac.apply`, `git.push`, …)
    pub action: String,
    /// the exact command shown in the approval dialog
    pub command: String,
    /// where it ran (`context kind-dev · namespace shop`, `folder infra · tofu`, `branch main`)
    #[serde(default)]
    pub scope: Option<String>,
    pub approved: bool,
    #[serde(default)]
    pub reason: Option<String>,
    /// `sent` (to a terminal), `ok`, `failed`; ignored when refused (`denied`)
    #[serde(default)]
    pub outcome: Option<String>,
    /// when the human decided (ms); the backend's clock when absent
    #[serde(default)]
    pub decided_at: Option<i64>,
}

/// The audit rows of one action the person approved: `sent` before (refused when it cannot be written: nothing
/// runs), then `ok`/`failed` with the result. `feature`/`action` as in [`IdeAudit`].
pub fn audited<T>(
    audit: &dyn Fn(&IdeAudit) -> Result<(), String>,
    feature: &str,
    action: &str,
    command: String,
    scope: &str,
    run: impl FnOnce() -> Result<T, String>,
) -> Result<T, String> {
    let row = |outcome: &str, command: String| IdeAudit {
        feature: feature.into(),
        action: action.into(),
        command,
        scope: Some(scope.to_string()),
        approved: true,
        reason: None,
        outcome: Some(outcome.into()),
        decided_at: None,
    };
    audit(&row("sent", command.clone()))
        .map_err(|e| format!("not done: the audit log could not record it ({e})"))?;
    let r = run();
    let _ = audit(&row(
        if r.is_ok() { "ok" } else { "failed" },
        match &r {
            Ok(_) => command,
            Err(e) => format!("{command} — {e}"),
        },
    ));
    r
}

/// [`record_ide_audit`] as the writer [`audited`] takes, for the folder `root`.
pub fn audit_for(app: &AppHandle, root: &str) -> impl Fn(&IdeAudit) -> Result<(), String> {
    let (app, root) = (app.clone(), root.to_string());
    move |row| record_ide_audit(&app, &root, row).map_err(|e| e.message)
}

const IDE_OUTCOMES: [&str; 3] = ["sent", "ok", "failed"];

pub(super) const IDE_MAX_COMMAND: usize = 8 * 1024;

/// The audit row of an IDE operation: origin `ide`, the secrets masked (the `.env` values and the
/// well-known patterns), the actor and the time from the backend. Pure (tests).
pub fn ide_audit_entry(
    a: &IdeAudit,
    actor: &str,
    now: i64,
    redactor: &tutor_agent::redact::Redactor,
) -> Result<AuditEntry, ProjectError> {
    let slug = |v: &str| {
        !v.is_empty()
            && v.len() <= 64
            && v.chars().all(|c| {
                c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '.' | '_' | '-')
            })
    };
    if !slug(&a.feature) || !slug(&a.action) {
        return Err(invalid(format!(
            "feature/action inválidos: {:?}/{:?}",
            a.feature, a.action
        )));
    }
    if a.command.trim().is_empty() || a.command.len() > IDE_MAX_COMMAND {
        return Err(invalid(
            "o comando auditado tem de ter entre 1 e 8 KiB".into(),
        ));
    }
    let outcome = if !a.approved {
        "denied".to_string()
    } else {
        match a.outcome.as_deref() {
            Some(o) if IDE_OUTCOMES.contains(&o) => o.to_string(),
            None => "sent".to_string(),
            Some(o) => return Err(invalid(format!("resultado desconhecido: {o:?}"))),
        }
    };
    let clip = |s: &str| s.chars().take(2000).collect::<String>();
    Ok(AuditEntry {
        at: now,
        session: "ide".into(),
        event: "approval".into(),
        origin: "ide".into(),
        actor: actor.to_string(),
        mode: "manual".into(),
        tool: Some(a.feature.clone()),
        call: Some(a.action.clone()),
        path: a.scope.as_deref().map(|s| redactor.mask(&clip(s))),
        command: Some(redactor.mask(&a.command)),
        verdict: Some("ask".into()),
        outcome: Some(outcome),
        decided_by: Some(format!("human:{actor}")),
        decided_at: Some(a.decided_at.unwrap_or(now)),
        reason: a
            .reason
            .as_deref()
            .map(str::trim)
            .filter(|r| !r.is_empty())
            .map(|r| redactor.mask(&clip(r))),
        ..AuditEntry::default()
    })
}

/// The body of `audit_record`, for the backend code that records an approval the UI decided (blocking:
/// call it off the UI thread).
pub fn record_ide_audit(app: &AppHandle, root: &str, entry: &IdeAudit) -> Result<(), ProjectError> {
    let root = root_of(root)?;
    record_ide_audit_in(&mut open(app)?, &root, None, entry)
}

/// The row of an operation asked in the workspace `root`: in the log of `project` (H2: a project of the
/// workspace) or of the workspace's own — also when the project is no folder (it was moved meanwhile), so
/// that the row is not lost. Who acts and the secrets to mask are always the workspace's, as in the rows the
/// backend writes for the same operation (`codev_worktree::record`).
pub(crate) fn record_ide_audit_in(
    st: &mut ProjectStore,
    root: &str,
    project: Option<&str>,
    entry: &IdeAudit,
) -> Result<(), ProjectError> {
    let board = crate::codev_agent::board_folder(Path::new(root), project)
        .unwrap_or_else(|_| Path::new(root).to_path_buf());
    let redactor = crate::place::Place {
        root: root.to_string(),
        board: board.display().to_string(),
    }
    .redactor();
    let e = ide_audit_entry(entry, &actor(root), now_ms(), &redactor)?;
    st.record_audit(&board.display().to_string(), &e)
}

pub(super) fn audit_iac(
    app: &AppHandle,
    root: &str,
    action: &str,
    label: &str,
    reason: Option<&str>,
) -> Result<(), ProjectError> {
    audit_backend(app, root, "iac", action, label, reason)
}

/// An operation the backend itself records in the audit log before it runs (r23 F4b/F4c: accepted
/// risks, a Vault value revealed, dynamic credentials issued): who and when from here, secrets
/// masked. An operation that cannot be recorded does not run.
pub fn audit_backend(
    app: &AppHandle,
    root: &str,
    feature: &str,
    action: &str,
    label: &str,
    reason: Option<&str>,
) -> Result<(), ProjectError> {
    let root = root_of(root)?;
    let root = root.as_str();
    let redactor = crate::place::Place::workspace(root).redactor();
    let e = ide_audit_entry(
        &IdeAudit {
            feature: feature.into(),
            action: action.into(),
            command: label.into(),
            scope: None,
            approved: true,
            reason: reason.map(String::from),
            outcome: Some("ok".into()),
            decided_at: None,
        },
        &actor(root),
        now_ms(),
        &redactor,
    )?;
    open(app)?.record_audit(root, &e)
}
