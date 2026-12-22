//! What the host checks around a writing call (ADR-0012 B2): the files a `bash` changed against the scope, the
//! guided gate (E4) and the rewrite of a whole file (E1). Moved from `codev_agent.rs` unchanged.

use super::*;

/// The working tree's changed files (path relative to the project → size and modification time;
/// a deleted file has none). What `git status` lists, untracked files one by one.
pub(super) type DirtyState = HashMap<String, Option<(u64, i128)>>;

/// RF-G03 (sessão de fecho dos RF, bloco 5): the dirty files of the working tree now, or `None`
/// without git (then a `bash` command cannot be checked against the scope).
pub(super) fn dirty_state(root: &Path) -> Option<DirtyState> {
    let out = std::process::Command::new("git")
        .args(["status", "--porcelain=v1", "-z", "-uall"])
        .current_dir(root)
        .output()
        .ok()
        .filter(|o| o.status.success())?;
    let text = String::from_utf8_lossy(&out.stdout);
    let mut parts = text.split('\0');
    let mut state = DirtyState::new();
    while let Some(entry) = parts.next() {
        if entry.len() < 4 {
            continue;
        }
        let (xy, path) = (&entry[..2], &entry[3..]);
        if xy.starts_with('R') || xy.starts_with('C') {
            parts.next(); // the old path of a rename or copy
        }
        let meta = std::fs::metadata(root.join(path)).ok().map(|m| {
            let t = m
                .modified()
                .ok()
                .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                .map_or(0, |d| d.as_nanos() as i128);
            (m.len(), t)
        });
        state.insert(path.to_string(), meta);
    }
    Some(state)
}

/// The files a command changed: dirty now and not before, dirty before and changed again, or dirty
/// before and clean now (reverting a file is writing it too). Sorted.
pub(super) fn changed_files(before: &DirtyState, after: &DirtyState) -> Vec<String> {
    let mut out: Vec<String> = after
        .iter()
        .filter(|(p, m)| before.get(*p) != Some(m))
        .map(|(p, _)| p.clone())
        .chain(before.keys().filter(|p| !after.contains_key(*p)).cloned())
        .collect();
    out.sort();
    out.dedup();
    out
}

/// Before a `bash` of a request with a scope, or of a session that claims files (phase 3): the
/// working tree as it is.
pub(super) fn bash_scope_start(s: &Session, call: &str) {
    let scoped = s
        .origin
        .lock()
        .unwrap()
        .as_ref()
        .is_some_and(|o| !o.scope.is_empty());
    if !scoped && s.change_log.is_none() {
        return;
    }
    if let Some(snap) = dirty_state(&s.agent.ctx.root) {
        s.bash_snaps.lock().unwrap().insert(call.to_string(), snap);
    }
}

/// After it: what it changed outside the scope goes to the chat (a notice), to the model (a note in
/// the next request) and to the audit log. The command already ran — this cannot refuse it; the
/// human keeps or undoes it («Rewind to here»), and the model is told not to do it again.
pub(super) fn bash_scope_end(s: &Session, call: &str, emit: &mut dyn FnMut(AgentEvent)) {
    let Some(before) = s.bash_snaps.lock().unwrap().remove(call) else {
        return;
    };
    let Some(after) = dirty_state(&s.agent.ctx.root) else {
        return;
    };
    let changed = changed_files(&before, &after);
    bash_claims(s, call, &changed, emit);
    let Some(origin) = s.origin.lock().unwrap().clone() else {
        return;
    };
    if origin.scope.is_empty() {
        return;
    }
    let outside: Vec<String> = changed
        .into_iter()
        .filter(|p| !origin.in_scope(p))
        .collect();
    if outside.is_empty() {
        return;
    }
    let scope = origin.scope.join(", ");
    let files = outside.join(", ");
    emit(AgentEvent::Notice {
        text: format!(
            "O `bash` alterou ficheiros fora do âmbito do pedido ({scope}): {files}. Confirma que ficam, ou desfaz com «Rewind to here»."
        ),
    });
    s.notes.lock().unwrap().push(format!(
        "O teu último comando bash alterou ficheiros fora do âmbito do pedido ({scope}): {files}. Não escrevas fora do âmbito: se for preciso, pede autorização com ask_human ou sugere-o com suggest."
    ));
    let mut e = audit_entry(s, "scope");
    e.tool = Some("bash".into());
    e.call = Some(call.to_string());
    e.path = Some(files);
    e.verdict = Some("warn".into());
    e.outcome = Some("outside_scope".into());
    e.reason = Some(format!("o bash escreveu fora do âmbito ({scope})"));
    audit(s, e);
}

/// E4: the folder the session reads the specification of — the Project's folder, inside the worktree the session
/// works in (Multi Co-Dev).
pub(super) fn spec_folder(s: &Session) -> PathBuf {
    match s.board_root.strip_prefix(&s.project_root) {
        Ok(rel) => s.agent.ctx.root.join(rel),
        Err(_) => s.board_root.clone(),
    }
}

/// E4: whether the guided gate holds for this session now: a session of toolset 21 or later (an older one cannot
/// answer it), not unguided, and the project's setting (on when the project has none, or its store does not open).
pub(super) fn guided_on(s: &Session) -> bool {
    if s.unguided || s.toolset < 21 {
        return false;
    }
    let Some(db) = &s.change_log else {
        return true;
    };
    tutor_board::project::ProjectStore::open(db)
        .and_then(|st| {
            st.guided(&s.board_root.display().to_string())
                .map_err(|e| e.to_string())
        })
        .unwrap_or(true)
}

/// Toolset 26: the issue to work on that the person must say yes to, with its story — the harness asks it, not the
/// model (a small model forgets the step after «yes»):
/// - `ide project.next` when there is an issue to start or resume (not the one this session already works on);
/// - `ide project.start` with its key: in the session's Project, To do or In progress, Ready but for the yes.
/// `None`: nothing to ask (another call, or `project.next` only reads). `Err`: why it cannot start.
pub(super) fn issue_asked(
    s: &Session,
    call: &PendingCall,
) -> Option<Result<crate::ide_tool::WorkBinding, String>> {
    use tutor_board::project::next::{missing_but_the_yes, next, summary, Next};
    let action = call.input["action"].as_str().unwrap_or_default();
    if s.toolset < 26
        || call.name != crate::ide_tool::IDE_TOOL
        || !matches!(action, "project.start" | "project.next")
    {
        return None;
    }
    // the issue of this session was answered in this turn (finish_issue): it goes to Review when the turn ends, and
    // until then the board still shows it In progress — `project.next` would give it back again (a loop)
    if s.flow.finished.lock().unwrap().is_some() {
        let k = s.issue_key.lock().unwrap().clone().unwrap_or_default();
        return Some(Err(format!(
            "{k} is done for this turn: you answered its criteria (finish_issue), and it goes to Review when your \
             turn ends. Do not call project.next, project.start or finish_issue again now: end your turn with a \
             written answer to the person — what you did for {k}. The next issue starts in the person's next turn."
        )));
    }
    let p = super::issue_flow::project_of(s).filter(|p| !p.issues.is_empty());
    let binding = |i: &tutor_board::project::Issue| {
        let note = match (i.state.as_str(), i.ready) {
            ("todo", false) => "(o teu sim aprova-a como Ready e passa-a a Em curso)",
            ("todo", true) => "(o teu sim passa-a a Em curso)",
            _ => "(já está Em curso: o Co-Dev continua-a)",
        };
        crate::ide_tool::WorkBinding::Issue {
            key: i.key.clone(),
            summary: format!("{}\n{note}", summary(i)),
        }
    };
    if action == "project.next" {
        let p = p?;
        let current = s.issue_key.lock().unwrap().clone();
        return match next(&p) {
            Next::Start(i) | Next::Resume(i) if current.as_deref() != Some(i.key.as_str()) => {
                Some(Ok(binding(i)))
            }
            _ => None,
        };
    }
    let key = call.input["args"]["key"]
        .as_str()
        .map(str::trim)
        .unwrap_or_default();
    if key.is_empty() {
        return Some(Err("project.start needs `key`".into()));
    }
    let Some(p) = p else {
        return Some(Err(
            "this folder has no Project issues yet: /backlog, then /project".into(),
        ));
    };
    Some(match p.issues.iter().find(|i| i.key == key) {
        None => Err(format!(
            "{key} is not an issue of this Project: call project.next"
        )),
        Some(i) if !matches!(i.state.as_str(), "todo" | "progress") => Err(format!(
            "{key} is in «{}», not To do: call project.next",
            i.state
        )),
        Some(i) if i.state == "todo" && !missing_but_the_yes(i).is_empty() => Err(format!(
            "{key} is not Ready: {} — tell the person (they complete it on the board)",
            missing_but_the_yes(i).join("; ")
        )),
        Some(i) => Ok(binding(i)),
    })
}

/// The binding an `ide work.bind` call asks for (or, from toolset 26, the issue of a `project.start`), when the
/// call is one and its arguments hold.
pub(super) fn binding_asked(
    s: &Session,
    call: &PendingCall,
) -> Option<crate::ide_tool::WorkBinding> {
    if let Some(r) = issue_asked(s, call) {
        return r.ok();
    }
    (call.name == crate::ide_tool::IDE_TOOL && call.input["action"].as_str() == Some("work.bind"))
        .then(|| {
            crate::ide_tool::work_binding(
                &spec_folder(s),
                call.input.get("args").unwrap_or(&serde_json::Value::Null),
            )
            .ok()
        })
        .flatten()
}

/// E4 — the guided gate (decision of the owner, 2026-12-04). With it on, Co-Dev changes production code
/// (`reverse::is_production`: source that is not a test, a document or vendored) only for an issue (the request's)
/// or a requirement the person tied the conversation to (`work.bind`); a trivial change asks with its reason.
/// Documents, the specification and tests change as before, so the questions and the mini-requirement come first.
/// It also asks the person a `work.bind` in words they can judge (the requirement's title and criteria), and
/// refuses one whose requirement does not hold. Explain and the Learning Track never come here.
pub(super) fn guided_gate(
    s: &Session,
    call: &PendingCall,
    verdict: Verdict,
    metas: &HashMap<String, HunkMeta>,
) -> Verdict {
    if matches!(verdict, Verdict::Deny { .. }) || s.toolset < 21 {
        return verdict;
    }
    // toolset 26: starting an issue always asks the person, with its story (the human accepts what Co-Dev picked)
    if let Some(r) = issue_asked(s, call) {
        return match r {
            Err(reason) => Verdict::Deny { reason },
            Ok(b) => Verdict::Ask {
                reason: b.question(),
                dangerous: false,
                suggested_rule: None,
            },
        };
    }
    if call.name == crate::ide_tool::IDE_TOOL && call.input["action"].as_str() == Some("work.bind")
    {
        let args = call.input.get("args").unwrap_or(&serde_json::Value::Null);
        return match crate::ide_tool::work_binding(&spec_folder(s), args) {
            Err(reason) => Verdict::Deny { reason },
            Ok(b) => Verdict::Ask {
                reason: b.question(),
                dangerous: false,
                suggested_rule: None,
            },
        };
    }
    // the files this call changes: a writer's path, or the files of its hunks (what a `bash` changed)
    let mut paths: Vec<String> = call
        .hunks
        .iter()
        .filter_map(|h| metas.get(h).map(|m| m.path.clone()))
        .collect();
    if WRITERS.contains(&call.name.as_str()) {
        if let Some(given) = call.input.get("path").and_then(|p| p.as_str()) {
            if let Ok(abs) = tutor_agent::sandbox::resolve(&s.agent.ctx.root, given) {
                paths.push(tutor_agent::sandbox::rel(&s.agent.ctx.root, &abs));
            }
        }
    }
    let production: Vec<String> = paths
        .into_iter()
        .filter(|p| tutor_board::project::reverse::is_production(p))
        .collect();
    if production.is_empty() {
        return verdict;
    }
    let for_issue = s
        .policy
        .lock()
        .unwrap()
        .origin
        .as_ref()
        .is_some_and(|o| o.issue.is_some());
    if for_issue || s.bound.lock().unwrap().is_some() || !guided_on(s) {
        return verdict;
    }
    Verdict::Deny {
        reason: format!(
            "porta guiada do projecto: {} é código de produção, e este pedido não é de uma issue nem está ligado a um \
             requisito. Primeiro: `ide` spec.trace e spec.show (talvez já exista o requisito); se não existe, pergunta \
             à pessoa o que quer (ask_human: o comportamento, os casos, o que fica de fora), escreve o requisito em \
             docs/spec/requirements.md (## RF-n — título, Critérios: em Dado/Quando/Então) e liga-o com `ide` \
             work.bind {{\"requirement\": \"RF-n\"}} — a pessoa aprova-o. Uma mudança realmente trivial (gralha, \
             nome, comentário) pede-se com work.bind {{\"trivial\": \"<motivo>\"}}. Testes e documentos mudam sem isto.",
            production.join(", ")
        ),
    }
}

/// RF-E05 (docs/v2/RF-DELONIX-PLANO.md F2.4): a `write` over an existing file is turned into
/// line hunks (RF-CODEV-STREAM I2); when they replace more than 60% of the file it is a rewrite,
/// which always asks — in Auto too — with the percentage. Otherwise the percentage goes into
/// the reason of an approval that was asked anyway.
pub(super) fn rewrite_gate(
    verdict: Verdict,
    call: &PendingCall,
    root: &Path,
    metas: &HashMap<String, HunkMeta>,
) -> Verdict {
    if call.name != "write" || call.hunks.is_empty() || matches!(verdict, Verdict::Deny { .. }) {
        return verdict;
    }
    let Some(path) = call.input.get("path").and_then(|p| p.as_str()) else {
        return verdict;
    };
    let Ok(text) = std::fs::read_to_string(root.join(path)) else {
        return verdict; // a new file: writing it whole is what `write` is for
    };
    let total = text.lines().count().max(1);
    let removed: usize = call
        .hunks
        .iter()
        .filter_map(|h| metas.get(h))
        .map(|m| m.removed as usize)
        .sum();
    let pct = (removed * 100 / total).min(100);
    if pct > 60 {
        return Verdict::Ask {
            reason: format!(
                "write reescreve {pct}% de {path} (mais de 60%): só para ficheiros novos, gerados \
                 ou reescritas justificadas — confirma, ou pede alterações por linhas"
            ),
            dangerous: true,
            suggested_rule: None,
        };
    }
    match verdict {
        Verdict::Ask {
            reason,
            dangerous,
            suggested_rule,
        } => Verdict::Ask {
            reason: format!("{reason} (write: {pct}% de {path})"),
            dangerous,
            suggested_rule,
        },
        v => v,
    }
}
