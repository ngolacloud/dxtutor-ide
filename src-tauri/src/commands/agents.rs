//! Comandos Tauri dos agentes externos (`crate::agents`): detectar as CLIs, lançar uma num terminal e a
//! worktree de cada uma. A UI nomeia o agente pelo id; o programa e o ramo decidem-se aqui. A aprovação
//! (com o comando exacto) e a auditoria antes e com o resultado são do diálogo partilhado e do
//! `audit_record`, como o RUN.

use std::path::{Path, PathBuf};

use tauri::ipc::Channel;
use tauri::{AppHandle, State};

use crate::agents;
use crate::pty::PtyState;
use tutor_eval::gitwork::codev::{self, Removal, WorktreeInfo, WorktreePlan};

/// As worktrees dos agentes externos, à parte das do Co-Dev.
pub fn base(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(crate::local_data_dir(app)
        .map_err(|e| crate::board::text::no_data_folder(&e))?
        .join("agent-worktrees"))
}

async fn blocking<T: Send + 'static>(
    f: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| crate::agents::text::task_failed(&e))?
}

/// As CLIs de agentes do catálogo e onde estão no PATH da shell de login. SÓ LEITURA.
#[tauri::command]
pub async fn agents_detect() -> Result<Vec<agents::AgentCli>, String> {
    blocking(|| {
        let mut list = agents::detect(&agents::search_path());
        for a in &mut list {
            a.chosen = crate::agents_setup::chosen(&a.id);
        }
        Ok(list)
    })
    .await
}

/// Lança o agente `agent` no terminal `id`, na pasta `cwd` (a aberta ou uma worktree de agente dela). A saída vai
/// pelo `on_data`, um canal só deste terminal (em lotes de poucos milissegundos), nunca pelo `pty://data` global; o
/// código de saída vem no fim do mesmo canal. Com `login` (ADR-0010 A1), corre a ENTRADA NA CONTA do programa do
/// fabricante (os argumentos do catálogo, `agents::login_command`) e só se `login` for a linha que a pessoa aprovou:
/// a pessoa entra no fluxo do próprio fabricante; o dxtutor não lê nem guarda nada da conta.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn agents_spawn(
    app: AppHandle,
    state: State<'_, PtyState>,
    id: String,
    rows: u16,
    cols: u16,
    agent: String,
    cwd: String,
    login: Option<String>,
    on_data: Channel<crate::pty::ChannelMsg>,
) -> Result<String, String> {
    let s = agents::spec(&agent)?;
    let (program, args) = match login {
        None => (
            agents::find_on(&agents::search_path(), s.program)
                .ok_or_else(|| crate::agents::text::not_installed(s.label, s.install))?,
            vec![],
        ),
        Some(approved) => {
            let (program, args, shown) = agents::login_command(&agent, &agents::search_path())?;
            if shown != approved.trim() {
                return Err(crate::agents::text::command_changed(&shown));
            }
            (program, args)
        }
    };
    let dir = Path::new(cwd.trim());
    if !dir.is_absolute() || !dir.is_dir() {
        return Err(crate::agents::text::not_a_folder(&cwd));
    }
    crate::pty::spawn_agent(
        app, state, id, rows, cols, &program, &args, s.label, dir, on_data,
    )?;
    Ok(program.display().to_string())
}

/// ADR-0010 C1: corre num terminal à vista a instalação do programa do agente `agent` (`part`: `cli`, o programa do
/// fabricante, ou `acp`, o adaptador que fala o protocolo), a pedido da pessoa. O comando é o do catálogo
/// (`agents::Recipe`, da documentação do fabricante) e só corre se `command` for a linha que ela aprovou; corre na pasta
/// pessoal, nunca na do projecto (um `.npmrc` do projecto mudaria de onde o pacote vem). O código de saída vem no fim
/// do canal; quem confirma que ficou instalado é o `agents_detect` seguinte.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn agents_install(
    app: AppHandle,
    state: State<'_, PtyState>,
    id: String,
    rows: u16,
    cols: u16,
    agent: String,
    part: String,
    command: String,
    on_data: Channel<crate::pty::ChannelMsg>,
) -> Result<(), String> {
    let i = crate::agents_setup::installer(&agent, &part, &command, &agents::env())?;
    crate::pty::spawn_agent(
        app, state, id, rows, cols, &i.program, &i.args, &i.label, &i.dir, on_data,
    )
}

/// ADR-0010 C1: a versão do programa do agente e se a pessoa entrou na conta, ditos pelo próprio programa (`--version`
/// e o comando de estado que o fabricante documenta: só o código de saída, nunca o que escreve). Sem rede nossa e sem
/// falar com o modelo.
#[tauri::command]
pub async fn agents_check(agent: String) -> Result<crate::agents_setup::Check, String> {
    blocking(move || crate::agents_setup::check(&agent)).await
}

/// ADR-0010 C1: experimenta a ligação ao agente `agent`: arranca o ponto de entrada ACP (só a linha que a UI mostrou,
/// `command`), faz o `initialize`, abre uma sessão vazia numa pasta temporária e fecha. NENHUM pedido vai ao modelo.
#[tauri::command]
pub async fn agents_acp_test(
    agent: String,
    command: String,
) -> Result<crate::agents_setup::Tested, String> {
    blocking(move || crate::agents_setup::test(&agent, &command)).await
}

/// ADR-0010 C1: guarda o que a pessoa escolheu para o agente (`opção → valor`: o modelo…); vazio = o do agente.
/// Aplica-se às sessões novas. O modo não se escolhe aqui: fica sempre o que pergunta antes de cada edição.
#[tauri::command]
pub async fn agents_options_save(
    agent: String,
    options: std::collections::BTreeMap<String, String>,
) -> Result<(), String> {
    blocking(move || crate::agents_setup::choose(&agent, options)).await
}

/// ADR-0010 C3: um agente ACP da própria pessoa. Sem `command` só diz a linha exacta que passará a correr (o plano, para
/// a aprovação); com ele guarda o agente, se a linha ainda for essa. Fica na configuração da pessoa, nunca num projecto.
#[tauri::command]
pub async fn agents_own_save(
    label: String,
    program: String,
    args: Vec<String>,
    command: Option<String>,
) -> Result<crate::agents_setup::OwnPlan, String> {
    blocking(move || crate::agents_setup::own_save(&label, &program, args, command.as_deref()))
        .await
}

/// ADR-0010 C3: esquece um agente que a pessoa acrescentou (o programa fica onde está).
#[tauri::command]
pub async fn agents_own_remove(agent: String) -> Result<(), String> {
    blocking(move || crate::agents_setup::own_remove(&agent)).await
}

/// A worktree nova para o agente `agent` no repositório `root`: o nome, o ramo novo `agent/<nome>` e os
/// comandos exactos. SÓ LEITURA.
#[tauri::command]
pub async fn agents_worktree_plan(
    app: AppHandle,
    root: String,
    agent: String,
    from: Option<String>,
) -> Result<WorktreePlan, String> {
    let (base, file) = (base(&app)?, super::codev_worktree::setup_file(&app)?);
    blocking(move || {
        let r = Path::new(root.trim());
        agents::worktree_plan(
            r,
            &base,
            &agent,
            &crate::worktree_setup::options(&file, r, from),
        )
    })
    .await
}

/// Cria a worktree `key` com o comando aprovado (o do plano; se o repositório mudou, recusa).
#[tauri::command]
pub async fn agents_worktree_create(
    app: AppHandle,
    root: String,
    key: String,
    command: String,
    from: Option<String>,
) -> Result<WorktreeInfo, String> {
    let (base, file) = (base(&app)?, super::codev_worktree::setup_file(&app)?);
    let mut on = super::codev_worktree::progress(&app, "agent", &root, &key, None);
    blocking(move || {
        agents::check_agent_key(&key)?;
        let r = Path::new(root.trim());
        codev::create_with_progress(
            r,
            &base,
            &key,
            &agents::branch_of(&key),
            &command,
            &crate::worktree_setup::options(&file, r, from),
            &mut on,
        )
    })
    .await
}

/// As worktrees de agentes deste repositório. SÓ LEITURA.
#[tauri::command]
pub async fn agents_worktrees(app: AppHandle, root: String) -> Result<Vec<WorktreeInfo>, String> {
    let base = base(&app)?;
    blocking(move || {
        let r = Path::new(root.trim());
        if codev::repo_dir(r, &base).is_err() {
            return Ok(vec![]);
        }
        Ok(codev::list(r, &base)
            .unwrap_or_default()
            .into_iter()
            .filter(|w| agents::check_agent_key(&w.key).is_ok())
            .collect())
    })
    .await
}

/// Remove a worktree `key` (nunca forçado: alterações por commitar mantêm-na; o ramo fica). Sem
/// `command`, só diz o comando (o plano); com ele, corre-o se ainda for esse.
#[tauri::command]
pub async fn agents_worktree_remove(
    app: AppHandle,
    root: String,
    key: String,
    command: Option<String>,
) -> Result<Removal, String> {
    let base = base(&app)?;
    blocking(move || {
        agents::check_agent_key(&key)?;
        let r = Path::new(root.trim());
        match command {
            None => codev::remove_plan(r, &base, &key),
            Some(c) => codev::remove(r, &base, &key, Some(&c)),
        }
    })
    .await
}

/// W4: lança o ponto de entrada ACP do agente `agent` na pasta `root` (a aberta) e abre uma sessão. Só corre
/// se `command` for a linha que a pessoa aprovou (o `agents_detect` mostra-a); cada escrita do agente vem
/// depois ao editor como hunks, no evento `acp://event`. Com `issue` (ADR-0010 G2a: o Co-Dev de uma issue na própria
/// pasta), os blocos aceites ficam ligados a ela no Project e os ficheiros que muda ficam reservados. Com
/// `worktree` (G2b), o agente corre na worktree da issue — a que a app criou, nunca um caminho da interface. Com `resume`
/// (A7: o `id` de `agents_acp_sessions`), retoma essa conversa; só uma desta pasta e deste agente.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn agents_acp_start(
    app: AppHandle,
    root: String,
    agent: String,
    command: String,
    issue: Option<String>,
    worktree: Option<bool>,
    project: Option<String>,
    resume: Option<String>,
    tools: Option<Vec<String>>,
) -> Result<crate::acp_host::Started, String> {
    let tree = super::codev_agent::issue_worktree(
        &app,
        root.trim(),
        project.as_deref(),
        worktree,
        issue.as_deref(),
    )
    .await?;
    blocking(move || {
        // ADR-0024 N5: no agent starts an issue the project's start holds
        if let (Some(k), Ok(db)) = (issue.as_deref(), crate::board::db_path(&app)) {
            let at = crate::place::Place::of(root.trim(), project.as_deref())?;
            crate::codev_project::kickoff::allow(&db, &at.board, k.trim())?;
        }
        let (_, _, shown) = crate::acp_host::command_line(&agent, &agents::search_path())?;
        if shown != command.trim() {
            return Err(crate::agents::text::command_changed(&shown));
        }
        let resume = resume
            .map(|id| crate::acp_sessions::find(&id, &agent, Path::new(root.trim())))
            .transpose()?;
        let db = crate::board::db_path(&app).ok();
        let data = db.as_ref().and_then(|p| p.parent().map(Path::to_path_buf));
        // A9: a conversation taken up again keeps the tools it had, whatever the page says
        let scopes = match &resume {
            Some(saved) => saved.scopes.clone(),
            None => tools.unwrap_or_default(),
        };
        let show_app = app.clone();
        let show: crate::acp_tools::Show = std::sync::Arc::new(move |event, v| {
            use tauri::Emitter;
            let _ = show_app.emit(event, v);
        });
        let tools = crate::acp_tools::Toolbox::new(
            crate::acp_tools::scopes(scopes)?,
            &show,
            Path::new(root.trim()),
            &db.unwrap_or_default(),
        )?;
        let ask_app = app.clone();
        let emit: crate::acp_host::Emit = std::sync::Arc::new(move |v| {
            use tauri::Emitter;
            let _ = app.emit("acp://event", v);
        });
        // the agent's questions take the path of an MCP server's form: shown here, answered and audited there
        let asks: crate::codev_elicit::Show = std::sync::Arc::new(move |v| {
            use tauri::Emitter;
            let _ = ask_app.emit("codev-agent://elicit", v);
        });
        crate::acp_host::start(
            &agent,
            Path::new(root.trim()),
            tree.as_deref(),
            emit,
            Some(asks),
            data.as_deref(),
            issue.as_deref(),
            resume.map(|s| s.session),
            tools,
        )
    })
    .await
}

/// ADR-0010 A7: as conversas com os agentes da conta nesta pasta que se podem retomar, a mais recente primeiro. O texto
/// delas fica no programa do agente; aqui só o agente, o início do 1.º pedido (sem segredos) e as datas.
#[tauri::command]
pub async fn agents_acp_sessions(root: String) -> Result<Vec<crate::acp_sessions::Listed>, String> {
    blocking(move || crate::acp_sessions::list(Path::new(root.trim()))).await
}

/// W4: um pedido ao agente ACP `run`; acaba com o turno (`end_turn`, `cancelled`, `refusal`…).
/// A7: `images`, as anexadas à mensagem (só a um agente que as aceita); `checks`, os testes e o lint do projecto e o
/// modo: com eles, um turno em que a pessoa aceitou alterações acaba com a verificação final.
#[tauri::command]
pub async fn agents_acp_prompt(
    run: String,
    text: String,
    images: Option<Vec<super::codev_agent::ImageIn>>,
    checks: Option<crate::acp_verify::Commands>,
    planning: Option<bool>,
) -> Result<String, String> {
    let _work = crate::awake::hold();
    blocking(move || {
        let images = super::codev_agent::images_in(images.unwrap_or_default())?;
        crate::acp_host::turn(
            &run,
            &text,
            &images,
            checks.as_ref(),
            planning.unwrap_or(false),
        )
    })
    .await
}

/// ADR-0010 C4: o que a sessão do agente ACP `run` deixa escolher agora (o modelo, o esforço) e os comandos dele,
/// depois de lhe pôr `options` (`opção → valor`; vazio: só pergunta). Vale a partir do pedido seguinte. O modo não se
/// escolhe: fica o que pergunta antes de cada edição.
#[tauri::command]
pub async fn agents_acp_options(
    run: String,
    options: std::collections::BTreeMap<String, String>,
) -> Result<crate::acp_host::Offer, String> {
    blocking(move || crate::acp_host::options(&run, &options)).await
}

/// W4: cancela o turno do agente ACP `run` (o que esperava pela pessoa é recusado).
#[tauri::command]
pub async fn agents_acp_cancel(run: String) -> Result<(), String> {
    blocking(move || crate::acp_host::cancel(&run)).await
}

/// W4: a decisão da pessoa sobre os blocos de uma escrita do agente ACP `run`; só os aceites vão ao disco.
#[tauri::command]
pub async fn agents_acp_review(
    run: String,
    call: String,
    decisions: Vec<crate::codev_agent::HunkVerdict>,
) -> Result<(), String> {
    blocking(move || crate::acp_host::review(&run, &call, &decisions)).await
}

/// W4: a resposta da pessoa a um pedido de permissão do agente ACP `run` (`option` omisso = recusado).
#[tauri::command]
pub async fn agents_acp_permission(
    run: String,
    request: String,
    option: Option<String>,
) -> Result<(), String> {
    blocking(move || crate::acp_host::permission(&run, &request, option)).await
}

/// W4: pára o agente ACP `run` (o processo sai; o que esperava é recusado).
#[tauri::command]
pub async fn agents_acp_stop(run: String, keep_worktree: Option<bool>) -> Result<(), String> {
    // ADR-0010 G2b: a run in a worktree removes it when clean, unless the same issue starts again in it
    blocking(move || crate::acp_host::stop_keeping(&run, keep_worktree.unwrap_or(false))).await
}

/// ADR-0010 A2e: what the turn that just ended in the ACP run `run` changed (given once; `None`: no file, or no
/// git) — asked by the Co-Dev when `agents_acp_prompt` answers.
#[tauri::command]
pub async fn agents_acp_turn_diff(
    run: String,
) -> Result<Option<tutor_agent::checkpoint::TurnDiff>, String> {
    blocking(move || crate::acp_host::turn_diff(&run)).await
}

/// ADR-0010 A2e: one file of a turn's diff in the ACP run `run`, from its start (`checkpoint`) to the `tree` its diff
/// named (only a tree, only a path inside the folder).
#[tauri::command]
pub async fn agents_acp_turn_file(
    run: String,
    checkpoint: u32,
    tree: String,
    path: String,
) -> Result<tutor_agent::checkpoint::FileDiff, String> {
    blocking(move || crate::acp_host::turn_file(&run, checkpoint, &tree, &path)).await
}
