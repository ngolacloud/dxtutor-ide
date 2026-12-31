//! Comandos Tauri da revisão Co-Dev assistida e da porta de integração (Multi Co-Dev, fase 4) —
//! adaptadores finos sobre `crate::codev_review` (sem Tauri). A regra vive lá e no
//! `tutor_board::project::integration::gate`: integrar só com as três condições a valer para as
//! pontas de AGORA (verificações obrigatórias no candidato actual, o revisor Co-Dev com os critérios
//! actuais, a aprovação funcional dada para eles). Pedir a revisão e integrar correm só o comando
//! aprovado e vão ao registo de auditoria antes e com o resultado (no Rust).
//! `project`: o projecto do workspace `root` em que a issue está (H2; sem ele, o da raiz).
//! - `codev-review://event` `{root, project, key, review, stage, …}` — um passo de uma revisão a correr
//!   (`check`/`checked`/`rules`/`reviewer`/`reviewer-tool`/`done`).

use std::path::PathBuf;

use tauri::Emitter;
use tutor_agent::context::ReplyLang;

use crate::codev_review as uc;
use crate::place::Place;

/// A pasta das worktrees temporárias de integração (`app_local_data_dir/integration/<repo>/<issue>`).
pub(crate) fn ibase(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(crate::local_data_dir(app)
        .map_err(|e| crate::board::text::no_data_folder(&e))?
        .join("integration"))
}

fn db(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    crate::board::db_path(app)
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| crate::codev_review::text::review_task_failed(&e))?
}

/// O painel de revisão da issue: a porta agora (as três condições, com o porquê), a revisão mais
/// recente e o que cada botão correria. SÓ LEITURA.
#[tauri::command]
pub async fn codev_review_state(
    app: tauri::AppHandle,
    root: String,
    key: String,
    project: Option<String>,
    account: Option<String>,
) -> Result<uc::ReviewState, String> {
    let (db, ib, wb) = (db(&app)?, ibase(&app)?, super::codev_worktree::base(&app)?);
    blocking(move || {
        let at = Place::of(&root, project.as_deref())?;
        // ADR-0010 G2c: with the reviewer on an agent of the account, the request shows its exact command
        match account_of(account.as_deref()) {
            Ok(a) => uc::state_for(&db, &ib, &wb, &at, key.trim(), a.as_ref()),
            Err(e) => {
                let mut s = uc::state(&db, &ib, &wb, &at, key.trim())?;
                // ADR-0021 R3: with the reviewer off no agent runs, so one that cannot start stops nothing
                if s.reviewer.on && s.request.take().is_some() {
                    s.request_blocked = Some(e);
                }
                Ok(s)
            }
        }
    })
    .await
}

/// ADR-0010 G2c: the reviewer on an agent of the account, when one is named (`Err`: it cannot run now).
fn account_of(agent: Option<&str>) -> Result<Option<uc::account::Account>, String> {
    match agent.map(str::trim).filter(|a| !a.is_empty()) {
        None => Ok(None),
        Some(a) => uc::account::Account::of(a)
            .map(Some)
            .map_err(|e| crate::codev_review::text::reviewer_not_started(&e)),
    }
}

/// O percurso da issue — requisitos → arquitectura → implementação → testes → documentação → revisão —, cada passo
/// com o estado tirado do que o IDE gravou (a especificação, os change sets, os testes, a revisão e a porta de
/// agora). SÓ LEITURA.
#[tauri::command]
pub async fn project_issue_process(
    app: tauri::AppHandle,
    root: String,
    key: String,
    project: Option<String>,
) -> Result<tutor_board::project::process::Process, String> {
    let db = db(&app)?;
    blocking(move || {
        let at = Place::of(&root, project.as_deref())?;
        uc::process(&db, &at, key.trim())
    })
    .await
}

/// «Request review»: com o comando aprovado (`command`, tal como o painel o mostrou) faz o candidato
/// (o ramo da issue fundido na ponta do ramo por omissão) numa worktree temporária e corre lá as
/// verificações, as regras do arquitecto e — se tudo passar — o revisor Co-Dev (`provider`/`model`:
/// os do Co-Dev). Devolve o id da revisão; o resto chega por `codev-review://event`. Auditado.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn codev_review_request(
    app: tauri::AppHandle,
    root: String,
    key: String,
    command: String,
    decided_at: Option<i64>,
    provider: Option<String>,
    model: Option<String>,
    language: Option<String>,
    project: Option<String>,
    account: Option<String>,
) -> Result<i64, String> {
    let at = Place::of(&root, project.as_deref())?;
    let (db, ib) = (db(&app)?, ibase(&app)?);
    // ADR-0021 R3: with the reviewer off no agent runs, so one that cannot start stops nothing
    let account = {
        let (db, at, key) = (db.clone(), at.clone(), key.trim().to_string());
        blocking(move || match account_of(account.as_deref()) {
            Err(e) if uc::reviewer_on(&db, &at, &key)? => Err(e),
            a => Ok(a.unwrap_or(None)),
        })
        .await?
    };
    let config = crate::config_dir(&app).map_err(|e| e.to_string())?;
    let provider = provider
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty())
        .unwrap_or_else(|| "claude".into());
    let reviewer = reviewer_for(config, Some(PathBuf::from(root.trim())), provider, model);
    let lang = tutor_agent::context::ReplyLang::from_ui(language.as_deref());
    let env = Some(crate::shellenv::get().clone());
    let done = (at.clone(), key.trim().to_string());
    let started = blocking(move || match account {
        // ADR-0010 G2c: the reviewer on an agent of the account (only a person asks for it)
        Some(a) => uc::request_on_account(
            &db,
            &ib,
            &at,
            key.trim(),
            &command,
            decided_at,
            a,
            lang,
            env,
        ),
        None => uc::request(
            &db,
            &ib,
            &at,
            key.trim(),
            &command,
            decided_at,
            reviewer,
            lang,
            env,
        ),
    })
    .await?;
    if let Some(job) = started.job {
        let em = app.clone();
        std::thread::spawn(move || {
            job.run(std::sync::Arc::new(move |v| {
                let _ = em.emit("codev-review://event", v);
            }));
            // Multi Co-Dev, phase 5: with `integrate` (or `pr`) delegated, a review that met every
            // criterion goes on through the gate (nothing happens without a delegation)
            crate::codev_autonomy::review_done(&done.0, &done.1);
        });
    }
    Ok(started.id)
}

/// The reviewer of a review: the Co-Dev's provider and model, built only when it runs (after the
/// checks passed). Also the autonomy's (phase 5), with the delegation's provider and model.
pub(crate) fn reviewer_for(
    config: PathBuf,
    root: Option<PathBuf>,
    provider: String,
    model: Option<String>,
) -> uc::MakeReviewer {
    Box::new(move || {
        let model = crate::codev_agent::resolve_model(&provider, model.as_deref());
        let key = crate::keys::resolve(&config, &provider);
        let host = tutor_llm::chat::ollama_host();
        // the reviewer obeys the model-call policy like the Co-Dev it reviews
        let policy = crate::llm_policy::current(root.as_deref());
        policy.check(&provider, Some(&host))?;
        let p = crate::codev_agent::make_provider(
            &provider,
            key,
            Some(&host),
            crate::keys::anthropic_workspace_id(),
            policy.gateway.as_ref(),
        )?;
        Ok((p, model))
    })
}

/// S4: aceita um achado de segurança da revisão mais recente da issue (pela sua chave), com motivo, por
/// `days` dias (1–30). Só uma pessoa (a autonomia não tem caminho para aqui); com pessoas no `team.json`,
/// Tech Lead, Arquitecto ou Product Owner. Auditado antes e com o resultado.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn codev_review_accept_risk(
    app: tauri::AppHandle,
    root: String,
    key: String,
    finding: String,
    reason: String,
    days: i64,
    decided_at: Option<i64>,
    project: Option<String>,
) -> Result<tutor_board::project::risks::AcceptedRisk, String> {
    let db = db(&app)?;
    blocking(move || {
        let at = Place::of(&root, project.as_deref())?;
        uc::accept_risk(
            &db,
            &at,
            key.trim(),
            finding.trim(),
            &reason,
            days,
            decided_at,
        )
    })
    .await
}

/// S4: termina já um risco de segurança aceite (volta a bloquear a porta). Auditado.
#[tauri::command]
pub async fn codev_review_revoke_risk(
    app: tauri::AppHandle,
    root: String,
    key: String,
    id: i64,
    decided_at: Option<i64>,
    project: Option<String>,
) -> Result<bool, String> {
    let db = db(&app)?;
    blocking(move || {
        let at = Place::of(&root, project.as_deref())?;
        uc::revoke_risk(&db, &at, key.trim(), id, decided_at)
    })
    .await
}

/// R2 (ADR-0021): os achados graves da última revisão voltam ao Co-Dev da issue (no máximo duas voltas; depois a issue
/// fica bloqueada, à espera de uma pessoa). Devolve a sessão aberta da issue e o que lhe dizer: quem lho diz é a
/// interface. Auditado antes e com o resultado.
#[tauri::command]
pub async fn codev_review_return(
    app: tauri::AppHandle,
    root: String,
    key: String,
    decided_at: Option<i64>,
    language: Option<String>,
    project: Option<String>,
) -> Result<uc::SentBack, String> {
    let db = db(&app)?;
    blocking(move || {
        let at = Place::of(&root, project.as_deref())?;
        let lang = ReplyLang::from_ui(language.as_deref());
        uc::send_back(&db, &at, key.trim(), &uc::By::human(decided_at), lang)
    })
    .await
}

/// R2 (ADR-0021): abre uma issue por cada achado da última revisão que não bloqueia, ligada à de origem; o mesmo
/// achado nunca abre duas. Auditado antes e com o resultado.
#[tauri::command]
pub async fn codev_review_open_issues(
    app: tauri::AppHandle,
    root: String,
    key: String,
    decided_at: Option<i64>,
    project: Option<String>,
) -> Result<Vec<tutor_board::project::followup::FindingIssue>, String> {
    let db = db(&app)?;
    blocking(move || {
        let at = Place::of(&root, project.as_deref())?;
        uc::open_issues(&db, &at, key.trim(), &uc::By::human(decided_at))
    })
    .await
}

/// R3 (ADR-0021): liga ou desliga o revisor Co-Dev no projecto da issue ou na sprint dela (`on: null`: a sprint volta a
/// seguir o projecto). Só uma pessoa; com pessoas no `team.json`, Product Owner ou Tech Lead. Desligar pede um motivo.
/// Auditado antes e com o resultado.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn codev_reviewer_set(
    app: tauri::AppHandle,
    root: String,
    key: String,
    scope: String,
    on: Option<bool>,
    reason: String,
    decided_at: Option<i64>,
    project: Option<String>,
) -> Result<tutor_board::project::reviewer::ReviewerSwitch, String> {
    let db = db(&app)?;
    blocking(move || {
        let at = Place::of(&root, project.as_deref())?;
        let scope = uc::Scope::parse(&scope)?;
        uc::set_reviewer(&db, &at, key.trim(), scope, on, &reason, decided_at)
    })
    .await
}

/// R3 (ADR-0021): a revisão de uma pessoa, no lugar do revisor desligado, da revisão `review` (a que o painel mostrou):
/// aprovada, ou não, com o que está mal. Com pessoas no `team.json`, nunca o responsável da issue. Auditada antes e com
/// o resultado; aprovada, a autonomia delegada segue pela porta.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn codev_review_person(
    app: tauri::AppHandle,
    root: String,
    key: String,
    review: i64,
    approved: bool,
    note: String,
    decided_at: Option<i64>,
    project: Option<String>,
) -> Result<tutor_board::project::reviewer::PersonReview, String> {
    let db = db(&app)?;
    blocking(move || {
        let at = Place::of(&root, project.as_deref())?;
        let key = key.trim();
        let p = uc::person_review(&db, &at, key, review, approved, &note, decided_at)?;
        if p.approved {
            crate::codev_autonomy::person_reviewed(&at, key);
        }
        Ok(p)
    })
    .await
}

/// Pára a revisão a correr da issue (a verificação em curso é morta, o revisor pára).
#[tauri::command]
pub async fn codev_review_cancel(root: String, key: String, project: Option<String>) -> bool {
    Place::of(&root, project.as_deref()).is_ok_and(|at| uc::cancel(&at, key.trim()))
}

/// «Integrate»: com o comando aprovado, pergunta outra vez a porta com os factos de agora e só
/// com as três condições a valer avança o ramo por omissão para o commit revisto (fast-forward),
/// depois do undo e do secret scan; nunca push, nunca forçado. Auditado antes e com o resultado.
#[tauri::command]
pub async fn codev_review_integrate(
    app: tauri::AppHandle,
    root: String,
    key: String,
    command: String,
    decided_at: Option<i64>,
    project: Option<String>,
) -> Result<uc::Integrated, String> {
    let (db, wb) = (db(&app)?, super::codev_worktree::base(&app)?);
    blocking(move || {
        let at = Place::of(&root, project.as_deref())?;
        uc::integrate(&db, &wb, &at, key.trim(), &command, decided_at)
    })
    .await
}
