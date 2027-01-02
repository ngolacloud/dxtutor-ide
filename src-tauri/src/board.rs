//! Comandos Tauri do Project (docs/v2/UI-AUDIT.md, item 5) — adaptadores finos sobre o
//! store SQLite [`tutor_board::project`]. Um projecto por *workspace* (a raiz aberta). A base
//! vive no directório de dados local da app (`app_local_data_dir/board.sqlite3`); a
//! migração 1 importa o Board antigo que lá estava. O quadro Tasks antigo
//! (`tasks.sqlite3`) só se lê, para passar as issues dele para o Project (fim deste módulo).
//!
//! As regras (um passo de cada vez, WIP, DoR, DoD, bloqueio) são verificadas no store, numa
//! transacção por operação; aqui só se abre a base, se identifica quem age e se devolve o
//! projecto (ou o erro com o código da regra, para a UI oferecer a excepção com motivo).

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use tauri::AppHandle;
use tutor_board::project::{
    reports::Reports,
    team::{SprintNow, Team},
    AuditEntry, ChangeSetGroup, IssueDetail, Op, Project, ProjectError, ProjectStore, TestResult,
};
use tutor_board::BoardStore;

mod audit;
mod commits;
mod plan;
mod prompt;
mod situation;
pub(crate) mod text;

use audit::audit_iac;
pub(crate) use audit::record_ide_audit_in;
pub use audit::{audit_backend, audit_for, audited, ide_audit_entry, record_ide_audit, IdeAudit};
pub use commits::link_commit;
use commits::{git_config, head_commit_ms, link_head};
pub use plan::{scope_overlap_from, sprint_plan_from, ScopeCheck};
pub use prompt::issue_prompt_from;
pub use situation::{
    find_saved, issue_gone_note, saved_issue, situation, with_issue_line, PLAN_HEAD,
};

/// Caminho do ficheiro SQLite do projecto, criando o directório se preciso.
pub fn db_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = crate::local_data_dir(app).map_err(text::no_data_folder)?;
    std::fs::create_dir_all(&dir).map_err(|e| text::cannot_create(dir.display(), e))?;
    Ok(dir.join("board.sqlite3"))
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn db_err(e: String) -> ProjectError {
    ProjectError {
        code: "db".into(),
        message: e,
        overridable: false,
    }
}

pub(crate) fn open(app: &AppHandle) -> Result<ProjectStore, ProjectError> {
    ProjectStore::open(&db_path(app).map_err(db_err)?).map_err(db_err)
}

pub(crate) fn root_of(root: &str) -> Result<String, ProjectError> {
    let r = root.trim();
    if r.is_empty() {
        return Err(ProjectError {
            code: "invalid".into(),
            message: text::needs_folder(),
            overridable: false,
        });
    }
    Ok(r.to_string())
}

/// H2: the folder the paths of a Project (scopes, change sets) are relative to — the workspace, which must
/// contain the Project's folder; without one, the Project's folder itself.
fn files_dir(root: &str, workspace: Option<&str>) -> Result<PathBuf, ProjectError> {
    match workspace.map(str::trim).filter(|w| !w.is_empty()) {
        Some(w) if Path::new(root).starts_with(w) => Ok(PathBuf::from(w)),
        Some(w) => Err(ProjectError {
            code: "invalid".into(),
            message: text::not_in_workspace(root, w),
            overridable: false,
        }),
        None => Ok(PathBuf::from(root)),
    }
}

/// Quem age: o `user.name` do git do projecto (em cache por raiz), ou o utilizador do SO.
pub fn actor(root: &str) -> String {
    static CACHE: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
    if let Some(a) = cache.lock().unwrap().get(root) {
        return a.clone();
    }
    let git = std::process::Command::new("git")
        .args(["config", "user.name"])
        .current_dir(Path::new(root))
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .filter(|s| !s.is_empty());
    let a = git
        .or_else(|| std::env::var("USER").ok())
        .or_else(|| std::env::var("USERNAME").ok())
        .unwrap_or_else(|| "me".into());
    cache.lock().unwrap().insert(root.to_string(), a.clone());
    a
}

/// O projecto da pasta `root` (criado vazio no primeiro uso).
#[tauri::command]
pub async fn project_load(app: AppHandle, root: String) -> Result<Project, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.load(&root, now_ms())
}

/// ADR-0014 P4b1: o Project da pasta, ou `null` se ela não tem nenhum — ao contrário do `project_load`, nunca o
/// cria. É a leitura do painel Tasks, que se abre em qualquer pasta.
#[tauri::command]
pub async fn project_peek(app: AppHandle, root: String) -> Result<Option<Project>, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.read(&root)
}

/// Aplica uma operação (`{op: "move", key, to, reason?}`, `{op: "create_issue", …}`, …) de
/// forma atómica e devolve o projecto depois dela. Uma regra violada devolve o erro com o
/// `code` da regra e `overridable`.
#[tauri::command]
pub async fn project_apply(
    app: AppHandle,
    root: String,
    op: serde_json::Value,
    workspace: Option<String>,
) -> Result<Project, ProjectError> {
    let root = root_of(&root)?;
    // H2: the open folder, when the Project is the one of a project inside it
    let at = match workspace
        .as_deref()
        .map(str::trim)
        .filter(|w| !w.is_empty())
    {
        Some(w) => crate::place::Place::within(w, &root).map_err(|message| ProjectError {
            code: "invalid".into(),
            message,
            overridable: false,
        })?,
        None => crate::place::Place::workspace(&root),
    };
    // RF-A06: the Ready (DoR) approval and Done are the Product Owner's or the Tech Lead's
    let need_role = match op.get("op").and_then(|v| v.as_str()) {
        Some("update_issue") if op.get("ready").and_then(|v| v.as_bool()) == Some(true) => {
            Some(text::act_ready())
        }
        Some("move") if op.get("to").and_then(|v| v.as_str()) == Some("done") => {
            Some(text::act_done())
        }
        _ => None,
    };
    if let Some(what) = need_role {
        crate::roles::require_on_issue(&at, &["product_owner", "tech_lead"], &what).map_err(
            |message| ProjectError {
                code: "role".into(),
                message,
                overridable: false,
            },
        )?;
    }
    // Multi Co-Dev (phase 2): the functional approval is the issue's responsible's (or a PO's / a
    // Tech Lead's); the store records who and when
    if let Some(k @ ("approve_functional" | "revoke_functional")) =
        op.get("op").and_then(|v| v.as_str())
    {
        let key = op.get("key").and_then(|v| v.as_str()).unwrap_or_default();
        let p = open(&app)?.load(&root, now_ms())?;
        let i = p
            .issues
            .iter()
            .find(|i| i.key == key)
            .ok_or_else(|| ProjectError {
                code: "not_found".into(),
                message: tutor_board::project::text::no_issue(key),
                overridable: false,
            })?;
        let also = (k == "revoke_functional")
            .then(|| i.functional.as_ref().map(|a| a.by.as_str()))
            .flatten();
        let dir = Path::new(&root);
        let email = git_config(dir, "user.email");
        let me = actor(&root);
        crate::roles::each_team(at.dir(), at.board_dir(), |people| {
            let roles = people.map(|p| crate::roles::roles_of(p, &email, &me));
            crate::roles::functional_check(
                roles.as_deref(),
                &i.assignee,
                also,
                &[me.as_str(), email.as_str()],
            )
        })
        .map_err(|message| ProjectError {
            code: "role".into(),
            message,
            overridable: false,
        })?;
    }
    let approved = match op.get("op").and_then(|v| v.as_str()) {
        Some("approve_functional") => op
            .get("key")
            .and_then(|v| v.as_str())
            .map(|k| k.trim().to_string()),
        _ => None,
    };
    let op: Op = serde_json::from_value(op).map_err(|e| ProjectError {
        code: "invalid".into(),
        message: text::invalid_operation(e),
        overridable: false,
    })?;
    // ADR-0024 N5: the store refuses an issue the project's start holds, by what this reading says; the first issues
    // of a project born from a request give it its start
    let (moves, creates) = (
        matches!(&op, Op::Move { .. }),
        matches!(&op, Op::CreateIssue { .. }),
    );
    let db = db_path(&app).map_err(db_err)?;
    if moves {
        crate::codev_project::kickoff::refusal(&db, &root, "").map_err(db_err)?;
    }
    let mut p = open(&app)?.apply(&root, &actor(&root), now_ms(), op)?;
    if creates && p.start.is_none() {
        crate::codev_project::kickoff::refusal(&db, &root, "").map_err(db_err)?;
        p = open(&app)?.load(&root, now_ms())?;
    }
    // Multi Co-Dev, phase 5: with `integrate` (or `pr`) delegated, the human's functional approval
    // lets the gate open — the autonomy asks it (nothing happens without a delegation)
    if let Some(k) = approved {
        crate::codev_autonomy::functional_approved(&at, &k);
    }
    Ok(p)
}

/// The tests of an issue that just entered Testing (`accept`): the project's mandatory checks — or the detected test
/// command — run where the issue's branch is checked out, and the issue gets its verdict: it stays, or goes back (see
/// [`crate::issue_tests`]). `workspace`: the open folder, when `root` is the one of a project inside it.
#[tauri::command]
pub async fn project_test_issue(
    app: AppHandle,
    root: String,
    key: String,
    workspace: Option<String>,
) -> Result<crate::issue_tests::Tested, ProjectError> {
    let root = root_of(&root)?;
    let db = db_path(&app).map_err(db_err)?;
    let refused = |message: String| ProjectError {
        code: "tests".into(),
        message,
        overridable: false,
    };
    tauri::async_runtime::spawn_blocking(move || {
        let at = match workspace
            .as_deref()
            .map(str::trim)
            .filter(|w| !w.is_empty())
        {
            Some(w) => crate::place::Place::within(w, &root)?,
            None => crate::place::Place::workspace(&root),
        };
        let env = crate::shellenv::get();
        crate::issue_tests::test_issue(&db, &at, key.trim(), &actor(&root), Some(env))
    })
    .await
    .map_err(|e| refused(text::tests_task_failed(e)))?
    .map_err(refused)
}

/// Q3 phase 2 (ADR-0014 P2): the app calls this after each commit it makes. The commit at `HEAD` is linked
/// to the issues its subject or its branch's name cites (`feature/DXT-12-…`) and to the issue that has the
/// branch recorded. Only when the folder already has a Project — a commit never creates one (`None`). The
/// page sends the folder, never a commit: the commit and the branch are read from git here. A lane commit
/// (P2b, made on another branch without a checkout) names its branch in `lane`: its tip is the commit.
#[tauri::command]
pub async fn project_link_head(
    app: AppHandle,
    root: String,
    lane: Option<String>,
) -> Result<Option<Project>, ProjectError> {
    let root = root_of(&root)?;
    link_head(&mut open(&app)?, &root, &actor(&root), lane.as_deref())
}

/// O que escolher o método `method` muda nas definições da pasta (Board B): o que passa aos valores
/// do método e o que fica porque o utilizador o definiu. Não escreve nada — o «settings» com
/// `method` aplica a mesma mudança. `lang`: a língua das sugestões de DoR/DoD (`pt`, senão inglês).
#[tauri::command]
pub async fn project_method_preview(
    app: AppHandle,
    root: String,
    method: String,
    lang: Option<String>,
) -> Result<tutor_board::project::methods::MethodChange, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.method_preview(&root, &method, lang.as_deref().unwrap_or("pt"), now_ms())
}

/// E2b: a especificação do projecto (`docs/spec`, `docs/adr` da pasta `root`) para a vista «Spec» do Project — os
/// itens, o que o `spec::check` acha, o que foi só inferido e as issues que implementam cada item (as ligadas à mão e
/// as que o nomeiam no texto). Só leitura: sem Project na pasta, sem issues (nunca o cria).
#[tauri::command]
pub async fn project_spec(
    app: AppHandle,
    root: String,
) -> Result<tutor_board::project::spec::View, ProjectError> {
    let root = root_of(&root)?;
    let st = open(&app)?;
    let exists = st
        .conn()
        .query_row("SELECT 1 FROM projects WHERE root = ?1", [&root], |_| {
            Ok(true)
        })
        .unwrap_or(false);
    let issues = if exists {
        st.load(&root, now_ms())?.issues
    } else {
        vec![]
    };
    let s = tutor_board::project::spec::load(Path::new(&root));
    Ok(tutor_board::project::spec::view(s, &issues))
}

/// As verificações obrigatórias do projecto (Multi Co-Dev: a porta de integração da fase 4 corre-as
/// no commit actual). Vazio: não foram definidas — vale o comando de testes detectado.
#[tauri::command]
pub async fn project_checks(
    app: AppHandle,
    root: String,
) -> Result<Vec<tutor_board::project::Check>, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.checks(&root)
}

/// A actividade e os change sets do Co-Dev de uma issue (o painel da issue).
#[tauri::command]
pub async fn project_issue(
    app: AppHandle,
    root: String,
    key: String,
) -> Result<IssueDetail, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.detail(&root, &key)
}

/// Os change sets do Co-Dev ainda por commitar, agrupados por issue (RF-E08): os aceites depois
/// do último commit do `HEAD` (sem `HEAD` — repositório novo ou sem git — todos). O painel
/// Source Control cruza-os com os ficheiros alterados e oferece Stage/Discard por conjunto. Com os dos
/// projectos do workspace (os caminhos são sempre relativos à pasta aberta).
#[tauri::command]
pub async fn project_change_sets(
    app: AppHandle,
    root: String,
) -> Result<Vec<ChangeSetGroup>, ProjectError> {
    let root = root_of(&root)?;
    let st = open(&app)?;
    let roots = workspace_roots(&st, &root)?;
    st.change_sets_of(&root, &roots, head_commit_ms(Path::new(&root)))
}

/// Os relatórios calculados do histórico (vazios sem histórico).
#[tauri::command]
pub async fn project_reports(app: AppHandle, root: String) -> Result<Reports, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.reports(&root, now_ms())
}

/// A sprint a decorrer numa linha, para a barra de estado (ADR-0018 G5a). Sem Project, ou em Kanban: `null`; nunca cria um.
#[tauri::command]
pub async fn project_sprint(
    app: AppHandle,
    root: String,
) -> Result<Option<SprintNow>, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.sprint_now(&root, now_ms())
}

/// O que cada pessoa fez desde `since` (ms), o que tem agora e quem trabalha com quem (ADR-0018 G5a). Só leitura.
#[tauri::command]
pub async fn project_team(
    app: AppHandle,
    root: String,
    since: i64,
) -> Result<Option<Team>, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.team(&root, since, now_ms())
}

/// O registo de auditoria do Co-Dev (RF-T01): de uma issue (`issue`) ou da pasta toda (com os projectos
/// do workspace que tem dentro), por ordem, com os segredos já mascarados. É o que «Exportar registo» grava em JSON.
#[tauri::command]
pub async fn project_audit(
    app: AppHandle,
    root: String,
    issue: Option<String>,
) -> Result<Vec<AuditEntry>, ProjectError> {
    let root = root_of(&root)?;
    let st = open(&app)?;
    match issue.as_deref().filter(|k| !k.trim().is_empty()) {
        Some(k) => st.audit(&root, Some(k)),
        None => st.audit_of(&root, &workspace_roots(&st, &root)?),
    }
}

/// The folders of the workspace `root` that have a Project or an audit log: the folder itself, the
/// projects it declares or detects, and the other folders of its git repository (a project that is not
/// detected any more keeps its rows). Never a folder of another repository, unless the workspace declares it.
pub fn workspace_roots(st: &ProjectStore, root: &str) -> Result<Vec<String>, ProjectError> {
    let dir = Path::new(root);
    let ws = tutor_agent::workspace::detect(dir);
    let in_repo = crate::place::git_top(dir).is_some();
    let mine = |r: &str| {
        let Ok(rel) = Path::new(r).strip_prefix(dir) else {
            return false;
        };
        if rel.as_os_str().is_empty() {
            return true;
        }
        let listed = ws.projects.iter().find(|p| Path::new(&p.path) == rel);
        let other_repo = rel
            .ancestors()
            .filter(|a| !a.as_os_str().is_empty())
            .any(|a| crate::place::is_repo(&dir.join(a)));
        match listed {
            Some(p) if p.declared => true,
            _ if other_repo => false,
            Some(_) => true,
            None => in_repo,
        }
    };
    let mut v = st.roots_under(root)?;
    v.retain(|r| mine(r));
    Ok(v)
}

pub(crate) fn invalid(message: String) -> ProjectError {
    ProjectError {
        code: "invalid".into(),
        message,
        overridable: false,
    }
}

/// `/project`: creates the folder's Project from `.dxtutor/backlog.json` and the plan Co-Dev proposed
/// (`project_propose`), after the person confirmed it in the chat. Only if the file is still the
/// one the plan was made from (`hash`); with `ready`, the issues that lack nothing else are approved
/// as Ready (the PO's or the Tech Lead's, like the `ready` of `project_apply`). The rules and the one
/// transaction are the store's; recorded in the audit log before and with the result.
#[tauri::command]
pub async fn project_create_from_backlog(
    app: AppHandle,
    root: String,
    hash: String,
    plan: serde_json::Value,
    ready: bool,
    lang: Option<String>,
    draft_root: Option<String>,
    done: Option<bool>,
) -> Result<tutor_board::project::backlog::Created, ProjectError> {
    use tutor_board::project::backlog::{Plan, DRAFT_PATH};
    let root = root_of(&root)?;
    // H2: the draft is the workspace's (where the backlog session wrote it); the Project may be one of its
    // projects — a folder inside it
    let draft_dir = match draft_root
        .as_deref()
        .map(str::trim)
        .filter(|d| !d.is_empty())
    {
        Some(d) if Path::new(&root).starts_with(d) => d.to_string(),
        Some(d) => return Err(invalid(text::draft_elsewhere(d, &root))),
        None => root.clone(),
    };
    let (draft, now_hash) = crate::backlog::read_draft(Path::new(&draft_dir)).map_err(invalid)?;
    if now_hash != hash.trim() {
        return Err(ProjectError {
            code: "stale".into(),
            message: text::draft_changed(DRAFT_PATH),
            overridable: false,
        });
    }
    let plan: Plan = serde_json::from_value(plan).map_err(|e| invalid(text::invalid_plan(e)))?;
    // what is already built goes to Done only when the person confirmed it (the evidence was checked
    // again in the folder by `read_draft`); Done, like Ready, is a PO's or a Tech Lead's (RF-A06)
    let import_done = done.unwrap_or(false) && draft.issues.iter().any(|i| i.done.is_some());
    for (needed, what) in [(ready, text::act_ready()), (import_done, text::act_done())] {
        if !needed {
            continue;
        }
        let at = crate::place::Place::within(&draft_dir, &root).map_err(invalid)?;
        crate::roles::require_on_issue(&at, &["product_owner", "tech_lead"], &what).map_err(
            |message| ProjectError {
                code: "role".into(),
                message,
                overridable: false,
            },
        )?;
    }
    let built = draft.issues.iter().filter(|i| i.done.is_some()).count();
    let label = format!(
        "create the Project from {DRAFT_PATH}: {} issues, {} sprints, method {}{}{}",
        draft.issues.len(),
        plan.sprints.len(),
        plan.method.as_deref().unwrap_or("(unchanged)"),
        if ready { ", approve Ready" } else { "" },
        if import_done && built > 0 {
            format!(", {built} already built straight to Done")
        } else {
            String::new()
        }
    );
    let entry = |outcome: &str, reason: Option<String>| IdeAudit {
        feature: "project".into(),
        action: "create-from-backlog".into(),
        command: label.clone(),
        scope: Some(DRAFT_PATH.into()),
        approved: true,
        reason,
        outcome: (!outcome.is_empty()).then(|| outcome.to_string()),
        decided_at: None,
    };
    // an operation that cannot be recorded does not run
    record_ide_audit(&app, &root, &entry("", None))?;
    let lang = if lang.as_deref().is_some_and(|l| l.starts_with("pt")) {
        "pt"
    } else {
        "en"
    };
    let mut r = open(&app)?.create_from_backlog(
        &root,
        &actor(&root),
        now_ms(),
        &draft,
        &plan,
        lang,
        ready,
        import_done,
    );
    if let Ok(c) = &mut r {
        // ADR-0024 N5: from here on the project has a start to go through, when it was born from a request
        let db = db_path(&app).map_err(db_err)?;
        crate::codev_project::kickoff::refusal(&db, &root, "").map_err(db_err)?;
        c.project = open(&app)?.load(&root, now_ms())?;
    }
    let result = match &r {
        Ok(c) => entry(
            "ok",
            Some(format!(
                "{} created, {} already there, {} Ready, {} already built in Done",
                c.created.len(),
                c.existing.len(),
                c.ready.len(),
                c.done.len()
            )),
        ),
        Err(e) => entry("failed", Some(e.message.clone())),
    };
    let _ = record_ide_audit(&app, &root, &result);
    r
}

/// Records an IDE operation in the project's audit log (r23 F1: every operation that changes
/// something outside the editor goes there — who, when, command, approval, result). The same
/// table and export as the Co-Dev's (`project_audit`), with origin `ide`.
#[tauri::command]
pub async fn audit_record(
    app: AppHandle,
    root: String,
    entry: IdeAudit,
    project: Option<String>,
) -> Result<(), ProjectError> {
    let root = root_of(&root)?;
    record_ide_audit_in(&mut open(&app)?, &root, project.as_deref(), &entry)
}

/// A test run as the Testing pane reports it (r23 F3, UI-SCM-09); the commit is decided here.
#[derive(serde::Deserialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct NewTestRun {
    pub runner: String,
    pub command: String,
    pub passed: i64,
    pub failed: i64,
    #[serde(default)]
    pub ignored: i64,
}

/// Records a test run on the folder's current commit (HEAD), and whether the working tree had
/// uncommitted changes. Without a commit (not a repository, no commit yet) nothing is recorded.
#[tauri::command]
pub async fn test_results_record(
    app: AppHandle,
    root: String,
    run: NewTestRun,
) -> Result<bool, ProjectError> {
    let root = root_of(&root)?;
    let git = |args: &[&str]| {
        std::process::Command::new("git")
            .args(args)
            .current_dir(Path::new(&root))
            .output()
            .ok()
            .filter(|o| o.status.success())
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
    };
    let Some(sha) = git(&["rev-parse", "--verify", "HEAD"]).filter(|s| !s.is_empty()) else {
        return Ok(false);
    };
    let dirty = git(&["status", "--porcelain", "--untracked-files=no"])
        .map(|s| !s.is_empty())
        .unwrap_or(false);
    let clip = |s: &str| s.chars().take(500).collect::<String>();
    let r = TestResult {
        sha,
        dirty,
        at: now_ms(),
        runner: clip(&run.runner),
        command: clip(&run.command),
        passed: run.passed.max(0),
        failed: run.failed.max(0),
        ignored: run.ignored.max(0),
        ok: run.failed == 0,
    };
    open(&app)?.record_test_result(&root, &r)?;
    Ok(true)
}

/// The test runs on these commits (hashes or 7+ prefixes), newest first.
#[tauri::command]
pub async fn test_results_for(
    app: AppHandle,
    root: String,
    shas: Vec<String>,
) -> Result<Vec<TestResult>, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.test_results_for(&root, &shas)
}

/// O prompt exacto com que a issue vai ao Co-Dev (RF-B03/B04): o template do projecto
/// (`.dxtutor/prompts/issue.{pt,en}.md`) ou o embutido, com a story, os critérios, as regras do
/// arquitecto, o âmbito e o código com números de linha; a versão do template e uma estimativa
/// de tokens. É o que «Ver prompt» mostra e o que «Work on it with Co-Dev» envia.
#[tauri::command]
pub async fn project_issue_prompt(
    app: AppHandle,
    root: String,
    key: String,
    lang: Option<String>,
    workspace: Option<String>,
) -> Result<tutor_agent::issue_prompt::Rendered, ProjectError> {
    let root = root_of(&root)?;
    let dir = files_dir(&root, workspace.as_deref())?;
    let st = open(&app)?;
    issue_prompt_from(&st, &root, &dir, &key, lang.as_deref())
}

// ── O plano paralelo da sprint (Multi Co-Dev, fase 1) ─────────────────────────────────────────

/// O plano paralelo da sprint (Multi Co-Dev, fase 1): como as issues Ready da sprint se repartem por
/// N Co-Devs a trabalhar ao mesmo tempo, sem dois nos mesmos ficheiros. SÓ LEITURA: lê a pasta (o
/// `.gitignore` respeitado), os ficheiros dos change sets, dos commits ligados e do ramo de cada
/// issue, e prevê os conflitos dos ramos com o HEAD (`merge-tree`, nada muda). `sprint`: sem ela,
/// a activa ou a próxima planeada; `codevs`: sem ele, o da sprint (ou 1).
#[tauri::command]
pub async fn project_sprint_plan(
    app: AppHandle,
    root: String,
    sprint: Option<String>,
    codevs: Option<u32>,
    workspace: Option<String>,
) -> Result<tutor_board::project::plan::SprintPlan, ProjectError> {
    let root = root_of(&root)?;
    let dir = files_dir(&root, workspace.as_deref())?;
    tauri::async_runtime::spawn_blocking(move || {
        let st = open(&app)?;
        sprint_plan_from(&st, &root, &dir, sprint.as_deref(), codevs, now_ms())
    })
    .await
    .map_err(|e| db_err(text::plan_failed(e)))?
}

// ── A verificação de âmbito antes de outro Co-Dev (Multi Co-Dev, fase 2) ─────────────────────

/// Pode outra sessão Co-Dev começar `key` enquanto as de `running` correm na MESMA árvore de
/// trabalho (fase 2; as worktrees são a fase 3)? SÓ LEITURA: a regra das sobreposições do plano
/// paralelo (`plan::overlaps_with`) — um ficheiro que as duas podem mudar, pelo âmbito de cada uma
/// ou por ser conhecido de cada uma (change sets, commits ligados, o ramo). Vazio: pode. `root` é a
/// pasta aberta; `project` e `running_projects` (um por cada `running`) dizem o projecto do
/// workspace de cada issue (H2; vazio: o da raiz).
#[tauri::command]
pub async fn project_scope_overlap(
    app: AppHandle,
    root: String,
    key: String,
    running: Vec<String>,
    project: Option<String>,
    running_projects: Option<Vec<String>>,
) -> Result<ScopeCheck, ProjectError> {
    let root = root_of(&root)?;
    let board = |p: Option<&str>| {
        crate::codev_agent::board_folder(Path::new(&root), p)
            .map(|b| b.display().to_string())
            .map_err(|message| ProjectError {
                code: "invalid".into(),
                message,
                overridable: false,
            })
    };
    let me = (board(project.as_deref())?, key);
    let projects = running_projects.unwrap_or_default();
    let others = running
        .into_iter()
        .enumerate()
        .map(|(n, k)| Ok((board(projects.get(n).map(String::as_str))?, k)))
        .collect::<Result<Vec<_>, ProjectError>>()?;
    tauri::async_runtime::spawn_blocking(move || {
        let st = open(&app)?;
        scope_overlap_from(&st, Path::new(&root), &me, &others, now_ms())
    })
    .await
    .map_err(|e| db_err(text::scope_failed(e)))?
}

// ── O quadro Tasks antigo (ADR-0014 P4b3 e P4b4) ───────────────────────────────────────────
// Até à P4b o quadro da actividade Tasks gravava um backlog por pasta num ficheiro próprio (`tasks.sqlite3`). As issues
// são agora do Project: ao abrir uma pasta, as que lá estejam passam uma vez. O ficheiro só se lê, e fica no disco.

/// Caminho do SQLite do quadro Tasks, criando o directório se preciso.
fn tasks_db_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(db_path(app)?.with_file_name("tasks.sqlite3"))
}

/// ADR-0014 P4b3: passa as issues do quadro antigo da pasta `root` para o Project — o dela, ou o de `project` (H2: um
/// projecto dentro dela). Lê-as do disco, nunca da página. `null`: não havia nada, ou já tinham passado.
#[tauri::command]
pub async fn board_move_to_project(
    app: AppHandle,
    root: String,
    project: Option<String>,
    lang: String,
) -> Result<Option<tutor_board::project::legacy::Moved>, ProjectError> {
    let from = root_of(&root)?;
    let to = match project.as_deref().map(str::trim).filter(|p| !p.is_empty()) {
        Some(p) => root_of(p)?,
        None => from.clone(),
    };
    crate::place::Place::within(&from, &to).map_err(|message| ProjectError {
        code: "invalid".into(),
        message,
        overridable: false,
    })?;
    let failed = |message: String| ProjectError {
        code: "db".into(),
        message,
        overridable: false,
    };
    // the old board is kept under the folder as the page gave it
    let old = BoardStore::open(&tasks_db_path(&app).map_err(failed)?)
        .and_then(|s| s.load_board(&root))
        .map_err(|e| failed(e.to_string()))?;
    let Some(old) = old else {
        return Ok(None);
    };
    open(&app)?.move_legacy_board(&root, &to, &actor(&to), now_ms(), &old, &lang)
}

#[cfg(test)]
mod tests;

// ───── r23 F4b: accepted IaC risks and ignored drift (P03/P04) ─────

/// The keys of the accepted IaC risks still in force in this folder (what the pipeline does not
/// block on). An unreadable base accepts nothing.
pub fn accepted_keys(app: &AppHandle, root: &str) -> std::collections::HashSet<String> {
    open(app)
        .and_then(|s| s.accepted_risks(root.trim(), now_ms()))
        .map(|v| v.into_iter().map(|r| r.key).collect())
        .unwrap_or_default()
}

/// Accepts an IaC finding (`kind: finding`) or ignores a drift (`kind: drift`) with a reason, for 30
/// days; who and when are decided here, and the acceptance goes to the audit log first — one that
/// cannot be audited is not kept.
#[tauri::command]
pub async fn iac_risk_accept(
    app: AppHandle,
    root: String,
    key: String,
    kind: String,
    label: String,
    reason: String,
) -> Result<tutor_board::project::risks::AcceptedRisk, ProjectError> {
    let root = root_of(&root)?;
    if reason.trim().chars().count() < 3 {
        return Err(invalid(tutor_board::project::text::risk_needs_reason()));
    }
    let action = if kind == "drift" {
        "drift.ignore"
    } else {
        "risk.accept"
    };
    audit_iac(
        &app,
        &root,
        action,
        &format!("{label} · 30 days"),
        Some(&reason),
    )?;
    open(&app)?.accept_risk(
        &root,
        &key,
        &kind,
        &label,
        &reason,
        &actor(&root),
        now_ms(),
        tutor_board::project::risks::MAX_DAYS,
    )
}

/// The accepted IaC risks still in force.
#[tauri::command]
pub async fn iac_risks(
    app: AppHandle,
    root: String,
) -> Result<Vec<tutor_board::project::risks::AcceptedRisk>, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.accepted_risks(&root, now_ms())
}

/// Ends an accepted risk now (audited): the pipeline blocks on it again.
#[tauri::command]
pub async fn iac_risk_revoke(app: AppHandle, root: String, id: i64) -> Result<bool, ProjectError> {
    let root = root_of(&root)?;
    let gone = open(&app)?.revoke_risk(&root, id, now_ms())?;
    if let Some(r) = &gone {
        audit_iac(&app, &root, "risk.revoke", &r.label, None)?;
    }
    Ok(gone.is_some())
}

// ───── r23 F4c2: deploy records (D04) ─────

/// Keeps a rollout of the guided deploy; who deployed is decided here.
pub fn record_deploy(
    app: &AppHandle,
    root: &str,
    mut r: tutor_board::project::deploys::DeployRecord,
) -> Result<i64, ProjectError> {
    let root = root_of(root)?;
    r.actor = actor(&root);
    r.at = now_ms();
    open(app)?.record_deploy(&root, &r)
}

/// The deploys of these commits (hashes or 7+ prefixes), or all of them, newest first.
#[tauri::command]
pub async fn deploy_records(
    app: AppHandle,
    root: String,
    shas: Option<Vec<String>>,
) -> Result<Vec<tutor_board::project::deploys::DeployRecord>, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.deploys(&root, shas.as_deref())
}

// ───── r23 F5a: runbook runs and the evidence export (RF-BK-R02, A03) ─────

/// Keeps a runbook step that ran (or was decided); who and when are decided here.
pub fn record_runbook_step(
    app: &AppHandle,
    root: &str,
    mut r: tutor_board::project::runbooks::RunbookStepRun,
) -> Result<tutor_board::project::runbooks::RunbookStepRun, ProjectError> {
    let root = root_of(root)?;
    r.actor = actor(&root);
    r.at = now_ms();
    let id = open(app)?.record_runbook_step(&root, &r)?;
    Ok(tutor_board::project::runbooks::RunbookStepRun { id, ..r })
}

/// A person's judgement of a step's result (a prose expectation), with a note.
#[tauri::command]
pub async fn runbook_judge(
    app: AppHandle,
    root: String,
    id: i64,
    matched: bool,
    note: String,
) -> Result<bool, ProjectError> {
    let root = root_of(&root)?;
    open(&app)?.judge_runbook_step(&root, id, matched, note.trim())
}

/// The runbook steps run in the last 90 days (of one runbook, or all), oldest first.
#[tauri::command]
pub async fn runbook_runs(
    app: AppHandle,
    root: String,
    path: Option<String>,
) -> Result<Vec<tutor_board::project::runbooks::RunbookStepRun>, ProjectError> {
    let root = root_of(&root)?;
    let now = now_ms();
    open(&app)?.runbook_runs(&root, path.as_deref(), now - 90 * 86_400_000, now + 1)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EvidenceFile {
    /// relative to the project (`docs/audit/evidence-YYYY-MM.md`)
    pub path: String,
    pub content: String,
}

/// Writes the evidence of a period (`from`..`to`, ms; default: this month so far) to
/// `docs/audit/evidence-YYYY-MM.md` INSIDE the project, grouped by ISO/IEC 27001:2022 control from the
/// real audit rows, deploy records and runbook runs; the export itself goes to the audit log.
#[tauri::command]
pub async fn audit_export_evidence(
    app: AppHandle,
    root: String,
    from: Option<i64>,
    to: Option<i64>,
) -> Result<EvidenceFile, ProjectError> {
    let root = root_of(&root)?;
    let now = now_ms();
    let to = to.unwrap_or(now + 1);
    let from = from.unwrap_or_else(|| {
        // the first day of `to`'s month (UTC)
        let d = tutor_board::project::evidence::day(to - 1);
        let (y, m) = (
            d[..4].parse::<i64>().unwrap_or(1970),
            d[5..7].parse::<i64>().unwrap_or(1),
        );
        let days_from_civil = |y: i64, m: i64| {
            let y = if m <= 2 { y - 1 } else { y };
            let era = y.div_euclid(400);
            let yoe = y - era * 400;
            let mp = (m + 9) % 12;
            let doy = (153 * mp + 2) / 5;
            let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
            era * 146_097 + doe - 719_468
        };
        days_from_civil(y, m) * 86_400_000
    });
    if from >= to {
        return Err(invalid(text::empty_period()));
    }
    let store = open(&app)?;
    let audit = store.audit_of(&root, &workspace_roots(&store, &root)?)?;
    let deploys = store.deploys(&root, None)?;
    let runs = store.runbook_runs(&root, None, from, to)?;
    drop(store);
    let name = Path::new(&root)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "project".into());
    let content =
        tutor_board::project::evidence::markdown(&name, from, to, now, &audit, &deploys, &runs);
    let rel = format!(
        "docs/audit/evidence-{}.md",
        &tutor_board::project::evidence::day(from)[..7]
    );
    crate::workspace::write(Path::new(&root), &rel, &content).map_err(invalid)?;
    audit_backend(
        &app,
        &root,
        "audit",
        "export-evidence",
        &format!(
            "{rel} ({} to {})",
            tutor_board::project::evidence::day(from),
            tutor_board::project::evidence::day(to - 1)
        ),
        None,
    )?;
    Ok(EvidenceFile { path: rel, content })
}

// ───── r23 F5b: the queue, the PR review and incidents read and write the project base through this ─────

/// Runs `f` on the project base of `root` (a trimmed, non-empty root).
pub fn with_store<T>(
    app: &AppHandle,
    root: &str,
    f: impl FnOnce(&mut ProjectStore, &str) -> Result<T, ProjectError>,
) -> Result<T, ProjectError> {
    let root = root_of(root)?;
    let mut s = open(app)?;
    f(&mut s, &root)
}

/// Who acts in `root` and now (for the records the backend writes).
pub fn who_and_when(root: &str) -> (String, i64) {
    (actor(root.trim()), now_ms())
}
