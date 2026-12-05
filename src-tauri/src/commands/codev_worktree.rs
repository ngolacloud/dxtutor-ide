//! Comandos Tauri das worktrees e das reservas de ficheiros do Co-Dev (Multi Co-Dev, fase 3) —
//! adaptadores finos sobre `crate::codev_worktree` (sem Tauri). As worktrees vivem na pasta de
//! dados local da app (`app_local_data_dir/worktrees/<repo>/<issue>`): fora da pasta do projecto,
//! nunca no `git status` nem nas ferramentas dele. Criar e limpar correm só o comando aprovado e vão
//! ao registo de auditoria antes e com o resultado (no Rust).

use std::path::PathBuf;

use tauri::{Emitter, Manager};

use crate::codev_worktree as uc;

/// A pasta das worktrees do Co-Dev (criada quando preciso).
pub fn base(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_local_data_dir()
        .map_err(|e| format!("sem directório de dados: {e}"))?
        .join("worktrees"))
}

/// O ficheiro da pessoa com o que cada worktree nova de um repositório recebe (`worktree_setup`).
pub fn setup_file(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(crate::worktree_setup::file(
        &app.path()
            .app_config_dir()
            .map_err(|e| format!("sem directório de configuração: {e}"))?,
    ))
}

fn db(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    crate::board::db_path(app)
}

/// A pasta do Project da issue: a do projecto do workspace (H2), ou a própria pasta aberta.
fn board(root: &str, project: Option<&str>) -> Result<String, String> {
    crate::codev_agent::board_folder(std::path::Path::new(root.trim()), project)
        .map(|b| b.display().to_string())
}

/// Tells the page each step of a worktree being created (`worktree://progress`): who it is for (`codev` or `agent`),
/// the repository, the key the page asked for (and the project, for a Co-Dev issue), then the step itself. The
/// lines are the approved command's, which the page has already shown.
pub fn progress(
    app: &tauri::AppHandle,
    owner: &'static str,
    root: &str,
    key: &str,
    project: Option<&str>,
) -> impl FnMut(tutor_eval::gitwork::codev::Progress) {
    let (app, root, key) = (app.clone(), root.trim().to_string(), key.trim().to_string());
    let project = project.map(str::to_string);
    move |p| {
        let _ = app.emit(
            "worktree://progress",
            serde_json::json!({
                "owner": owner, "root": root, "key": key, "project": project,
                "step": p.step, "total": p.total, "line": p.line, "state": p.state, "error": p.error,
            }),
        );
    }
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("worktree task failed: {e}"))?
}

/// O que começar uma sessão Co-Dev na issue `key` faz ao repositório: nada (a worktree existe, ou a
/// pasta não tem git — `available: false`) ou os comandos exactos que a criam. SÓ LEITURA.
#[tauri::command]
pub async fn codev_worktree_plan(
    app: tauri::AppHandle,
    root: String,
    key: String,
    project: Option<String>,
    from: Option<String>,
) -> Result<tutor_eval::gitwork::codev::WorktreePlan, String> {
    let (db, base, file) = (db(&app)?, base(&app)?, setup_file(&app)?);
    let board = board(&root, project.as_deref())?;
    blocking(move || {
        let opts = crate::worktree_setup::options(&file, std::path::Path::new(root.trim()), from);
        uc::plan(&db, &base, root.trim(), &board, key.trim(), &opts)
    })
    .await
}

/// Cria a worktree da issue com o comando aprovado (`command`, tal como o plano o mostrou); auditado
/// antes e com o resultado. O ramo fica registado na issue.
#[tauri::command]
pub async fn codev_worktree_create(
    app: tauri::AppHandle,
    root: String,
    key: String,
    command: String,
    decided_at: Option<i64>,
    project: Option<String>,
    from: Option<String>,
) -> Result<tutor_eval::gitwork::codev::WorktreeInfo, String> {
    let (db, base, file) = (db(&app)?, base(&app)?, setup_file(&app)?);
    let board = board(&root, project.as_deref())?;
    let mut on = progress(&app, "codev", &root, &key, project.as_deref());
    blocking(move || {
        let opts = crate::worktree_setup::options(&file, std::path::Path::new(root.trim()), from);
        uc::create_reporting(
            &db,
            &base,
            root.trim(),
            &board,
            key.trim(),
            &command,
            decided_at,
            &opts,
            &mut on,
        )
    })
    .await
}

/// O que cada worktree nova do repositório de `root` recebe da árvore principal (ligações e cópias, a
/// configuração da pessoa) e o que receberia agora. SÓ LEITURA.
#[tauri::command]
pub async fn worktree_setup_get(
    app: tauri::AppHandle,
    root: String,
) -> Result<crate::worktree_setup::SetupState, String> {
    let file = setup_file(&app)?;
    blocking(move || crate::worktree_setup::state(&file, std::path::Path::new(root.trim()))).await
}

/// Grava o que cada worktree nova do repositório de `root` recebe (validado no Rust: caminhos dentro do
/// repositório, fora do `.git`). Só escreve o ficheiro da pessoa na configuração da app.
#[tauri::command]
pub async fn worktree_setup_save(
    app: tauri::AppHandle,
    root: String,
    link: Vec<String>,
    copy: Vec<String>,
) -> Result<crate::worktree_setup::SetupState, String> {
    let file = setup_file(&app)?;
    blocking(move || {
        crate::worktree_setup::save(
            &file,
            std::path::Path::new(root.trim()),
            &tutor_eval::gitwork::setup::Setup { link, copy },
        )
    })
    .await
}

/// As worktrees do Co-Dev do repositório, cada uma com a sessão aberta que lá trabalha (nenhuma:
/// guardada com alterações, ou deixada por um crash). SÓ LEITURA.
#[tauri::command]
pub async fn codev_worktrees(
    app: tauri::AppHandle,
    root: String,
) -> Result<Vec<uc::Listed>, String> {
    let (db, base) = (db(&app)?, base(&app)?);
    blocking(move || uc::list(&db, &base, root.trim())).await
}

/// Limpa a worktree de uma issue sem sessão aberta, com o comando aprovado: sai se não tiver
/// alterações por commitar (o ramo fica), senão fica. Auditado antes e com o resultado.
#[tauri::command]
pub async fn codev_worktree_remove(
    app: tauri::AppHandle,
    root: String,
    key: String,
    command: String,
    decided_at: Option<i64>,
) -> Result<tutor_eval::gitwork::codev::Removal, String> {
    let (db, base) = (db(&app)?, base(&app)?);
    blocking(move || uc::remove(&db, &base, root.trim(), key.trim(), &command, decided_at)).await
}

/// Um ficheiro da worktree de uma issue, só para ler: como estava onde o ramo saiu e como está.
#[tauri::command]
pub async fn codev_worktree_file(
    app: tauri::AppHandle,
    root: String,
    key: String,
    path: String,
) -> Result<tutor_eval::gitwork::codev::FilePair, String> {
    let base = base(&app)?;
    blocking(move || uc::file(&base, root.trim(), key.trim(), &path)).await
}

/// Commita tudo o que a worktree de uma issue tem, no ramo dela (o «Commit» da faixa), depois do
/// secret scan. Auditado.
#[tauri::command]
pub async fn codev_worktree_commit(
    app: tauri::AppHandle,
    root: String,
    key: String,
    message: String,
) -> Result<String, String> {
    let (db, base) = (db(&app)?, base(&app)?);
    let r = root.trim().to_string();
    let (sha, board, issue) =
        blocking(move || uc::commit(&db, &base, root.trim(), key.trim(), &message)).await?;
    // Multi Co-Dev, phase 5: the autonomy that stopped only for uncommitted work asks again (once)
    if let Ok(at) = crate::place::Place::within(&r, &board) {
        crate::codev_autonomy::committed(&at, &issue);
    }
    Ok(sha)
}

/// As reservas de ficheiros do projecto (as abandonadas saem). SÓ LEITURA para a interface.
#[tauri::command]
pub async fn codev_claims(
    app: tauri::AppHandle,
    root: String,
) -> Result<Vec<tutor_board::project::claims::Claim>, String> {
    let db = db(&app)?;
    blocking(move || uc::claims(&db, root.trim())).await
}
