//! What the Co-Dev session says to the person (ADR-0023): the notices of its start and of each turn, its errors, and
//! the reasons of its own gates. The notes only the model reads are not here.

tutor_text::texts! {
    // ── the review of a change ──
    review_auto() {
        en: "Auto mode without automatic validation (a test or lint command and a git repository): you review each change in this turn",
        pt: "modo Auto sem validação automática (comando de testes ou lint e repositório git): revês cada alteração neste turno",
    }
    review_assist() { en: "Assisted mode: you accept each change in the editor", pt: "modo Assistido: aceitas cada alteração no editor" }
    review_manual() { en: "Manual mode: you accept each change in the editor", pt: "modo Manual: aceitas cada alteração no editor" }
    changed_by_mcp(tool) { en: "the MCP tool `{tool}` changed this file", pt: "a ferramenta MCP `{tool}` mudou este ficheiro" }
    changed_by_hook(cmd) { en: "the project hook `{cmd}` changed this file", pt: "o hook do projecto `{cmd}` mudou este ficheiro" }
    changed_by_command(cmd) { en: "the command `{cmd}` changed this file", pt: "o comando `{cmd}` mudou este ficheiro" }
    changes_not_recorded(why) { en: "the changes could not be recorded in the Project: {why}", pt: "não foi possível registar as alterações no Project: {why}" }
    no_review_waiting(call) { en: "no change waiting for review with the id {call}", pt: "nenhuma alteração à espera de revisão com o id {call}" }
    unknown_hunk(id) { en: "unknown block in this review: {id}", pt: "hunk desconhecido nesta revisão: {id}" }
    needs_override(what) {
        en: "this change breaks the architect's rules ({what}): accepting it needs the Architect's override with an accepted ADR",
        pt: "esta alteração viola as regras do arquitecto ({what}): aceitá-la pede o override do Arquitecto com um ADR aceite",
    }
    rejected_and_breaks(why, what) { en: "{why} — it breaks the architect's rules: {what}", pt: "{why} — viola as regras do arquitecto: {what}" }
    no_decision() { en: "no decision", pt: "sem decisão" }
    decision_too_late() { en: "the turn is no longer waiting for this decision", pt: "o turno já não está à espera desta decisão" }
    no_violation_waiting(call) { en: "no change that breaks the rules is waiting with the id {call}", pt: "nenhuma alteração que viole as regras à espera com o id {call}" }
    adr_not_accepted(adr) {
        en: "the ADR \"{adr}\" is not accepted (docs/adr, docs/architecture or docs/decisions, with Status: accepted / Estado: aceite)",
        pt: "o ADR «{adr}» não está aceite (docs/adr, docs/architecture ou docs/decisions, com Status: accepted / Estado: aceite)",
    }
    cancelled() { en: "cancelled by the person", pt: "cancelado pelo utilizador" }

    // ── the session's start ──
    sandbox_defaults(why) { en: "{why} — the sandbox keeps its default rules", pt: "{why} — a sandbox fica com as regras por omissão" }
    sandbox_untrusted(file) {
        en: "the project's {file} loosens the sandbox (network, turning it off or folders outside) and you have not trusted it yet — the default sandbox applies; see /commands",
        pt: "o {file} do projecto afrouxa a sandbox (rede, desligar ou pastas de fora) e ainda não o confiaste — vale a sandbox por omissão; vê /comandos",
    }
    sandbox_off(file) { en: "sandbox turned off by the project's {file} (trusted): the commands run without it", pt: "sandbox desligada pelo {file} do projecto (confiado): os comandos correm sem ela" }
    network_on(file) { en: "the network is on for this project's commands ({file})", pt: "a rede está ligada para os comandos deste projecto ({file})" }
    network_only(domains, file) { en: "the network of this project's commands only reaches: {domains} ({file})", pt: "a rede dos comandos deste projecto só chega a: {domains} ({file})" }
    network_list_failed(file, why) {
        en: "the domain list of {file} did not start ({why}): the network stays off",
        pt: "a lista de domínios do {file} não arrancou ({why}): a rede fica desligada",
    }
    no_sandbox(why) {
        en: "no system sandbox on this machine ({why}): Co-Dev's commands run without it",
        pt: "sem sandbox do sistema nesta máquina ({why}): os comandos do Co-Dev correm sem ela",
    }
    mcp_untrusted(file) { en: "the project defines MCP servers ({file}) you have not trusted yet — see /commands", pt: "o projecto define servidores MCP ({file}) que ainda não confiaste — vê /comandos" }
    hooks_untrusted(file) { en: "the project defines hooks ({file}) you have not trusted yet — see /commands", pt: "o projecto define hooks ({file}) que ainda não confiaste — vê /comandos" }
    hooks_differ(file) {
        en: "the hooks ({file}) in this session's worktree are not the ones you trusted: they stay off in it",
        pt: "os hooks ({file}) da worktree desta sessão não são os que confiaste: ficam desligados nela",
    }
    no_project_folder(path) { en: "the project folder does not exist: {path}", pt: "a pasta do projecto não existe: {path}" }
    no_sessions_folder() { en: "no sessions folder (HOME is not set)", pt: "sem pasta de sessões (HOME por definir)" }
    session_of_another(id, root) { en: "session {id} belongs to another project ({root})", pt: "a sessão {id} pertence a outro projecto ({root})" }
    unknown_session(id) { en: "unknown session: {id}", pt: "sessão desconhecida: {id}" }
    unknown_provider(name) { en: "unknown provider for the agent: {name}", pt: "provedor desconhecido para o agente: {name}" }
    choose_route() { en: "choose the gateway's route (the \"model\" of a conversation through the gateway)", pt: "escolhe a rota do gateway (o «modelo» de uma conversa pelo gateway)" }
    no_workspace_project(name) { en: "the project \"{name}\" does not exist in the workspace", pt: "o projecto «{name}» não existe no workspace" }
    not_workspace_folder(name) { en: "the project \"{name}\" is not a folder of the workspace", pt: "o projecto «{name}» não é uma pasta do workspace" }
    worktree_gone(path) { en: "this session's worktree no longer exists ({path}): start the issue again to create it", pt: "a worktree desta sessão já não existe ({path}): começa a issue de novo para a criar" }
    worktree_needs_issue() { en: "a worktree only serves a session that works on an issue", pt: "uma worktree só serve uma sessão que trabalha numa issue" }
    no_worktree(path) { en: "the worktree does not exist: {path}", pt: "a worktree não existe: {path}" }
    no_issue_worktree(key) { en: "the worktree of {key} does not exist: start the issue again to create it", pt: "a worktree de {key} não existe: começa a issue de novo para a criar" }
    worktree_of_another_issue(key, id) {
        en: "the worktree of {key} was made for another issue that had this key (id {id}): integrate or clean it up before starting this one",
        pt: "a worktree de {key} foi feita para outra issue que tinha esta chave (id {id}): integra-a ou limpa-a antes de começar esta",
    }
    not_a_worktree(path, repo) { en: "{path} is not a worktree of the repository of {repo}", pt: "{path} não é uma worktree do repositório de {repo}" }

    // ── the provider ──
    provider_lacks(provider, model, missing) {
        en: "{provider} ({model}): tools, permissions, checkpoints, hooks, MCP and sessions work as with Claude; it has no {missing} (Claude only). Very long conversations: start a new one.",
        pt: "{provider} ({model}): ferramentas, permissões, checkpoints, hooks, MCP e sessões funcionam como com o Claude; sem {missing} (só Claude). Conversas muito longas: começa uma nova.",
    }
    visible_thinking() { en: "visible reasoning", pt: "raciocínio visível" }
    server_fallback() { en: "server fallback", pt: "fallback do servidor" }
    effort_level() { en: "effort level", pt: "nível de esforço" }
    prompt_cache() { en: "prompt cache", pt: "cache de prompt" }
    organisation_gateway() { en: "Organisation gateway", pt: "Gateway da organização" }
    no_key(what, env) {
        en: "No API key for {what}: save it in Settings → Models & Providers, or set {env}",
        pt: "Sem chave para {what}: guarda-a em Definições → Modelos e provedores, ou define {env}",
    }
    the_gateway() { en: "the gateway", pt: "o gateway" }
    no_gateway() { en: "no organisation gateway configured", pt: "sem gateway da organização configurado" }

    // ── the turn ──
    turn_running() { en: "the session is already running a turn", pt: "a sessão já está a correr um turno" }
    refused_by_hook(why) { en: "a project hook refused this request: {why}", pt: "um hook do projecto recusou este pedido: {why}" }
    not_ready(key, missing) {
        en: "{key} is not Ready yet (missing: {missing}): the actions of this request are blocked.",
        pt: "{key} ainda não está Ready (falta: {missing}): as acções deste pedido ficam bloqueadas.",
    }
    not_started(key, why) {
        en: "{key} did not move to In progress ({why}): the actions of this request are blocked. Move it on the board — with a reason, if it is an exception — and ask again.",
        pt: "{key} não passou a Em curso ({why}): as acções deste pedido ficam bloqueadas. Move-a no quadro — com um motivo, se for uma excepção — e pede de novo.",
    }
    budget_spent(of, spent, limit) { en: "The budget of {of} is spent (${spent} of ${limit}): raise it for Co-Dev to go on.", pt: "O orçamento de {of} está esgotado (${spent} de ${limit}): aumenta-o para o Co-Dev continuar." }
    this_turn() { en: "each turn", pt: "cada volta" }
    budget_reached(of, spent, limit) {
        en: "Budget of {of} reached (${spent} of ${limit}): Co-Dev stopped before going over it. To go on, raise the budget and ask again.",
        pt: "Orçamento de {of} atingido (${spent} de ${limit}): o Co-Dev parou antes de o ultrapassar. Para continuar, aumenta o orçamento e pede de novo.",
    }
    budget_unpriced(of, limit, model) { en: "{of} has a budget of ${limit}, but dxtutor does not know the price of the model {model} and cannot keep to it: pick a model with a known price, or remove the budget.", pt: "{of} tem um orçamento de ${limit}, mas o dxtutor não sabe o preço do modelo {model} e não o consegue fazer cumprir: escolhe um modelo com preço conhecido ou tira o orçamento." }
    budget_warning(of, spent, limit) { en: "80% of the budget of {of}: ${spent} of ${limit}.", pt: "80% do orçamento de {of}: ${spent} de ${limit}." }
    waits_decision(tool, why) { en: "Co-Dev is waiting for your decision ({tool}): {why}", pt: "o Co-Dev espera pela tua decisão ({tool}): {why}" }
    waits_review(why) { en: "Co-Dev is waiting for your review: {why}", pt: "o Co-Dev espera que revejas: {why}" }
    asked(question) { en: "Co-Dev asked: {question}", pt: "o Co-Dev perguntou: {question}" }
    last_request_again() { en: "(the last request again)", pt: "(repetição do último pedido)" }
    command_withheld(name) {
        en: "the project's command /{name} has high findings in the integrity scan and was not used; it stays off until you trust it (the \"Co-Dev run\" tab or /commands)",
        pt: "o comando /{name} do projecto tem achados altos na análise de integridade e não foi usado até confiares nele (separador «Co-Dev run» ou /comandos)",
    }
    no_checks() { en: "No tests or lint found in this project: the changes were not verified.", pt: "Sem testes nem lint detectados neste projecto: as alterações ficaram por verificar." }
    did_not_run() { en: "it did not run", pt: "não correu" }
    message_too_late(said) { en: "the turn ended before reading: \"{said}\" — send it again", pt: "o turno acabou antes de ler: «{said}» — envia-o outra vez" }
    stopped(checkpoint) {
        en: "Stopped at your request: nothing else is written. What Co-Dev already changed in this turn stays in the files — review it in Source Control; to discard everything, \"Rewind to here\" at checkpoint {checkpoint} (the Co-Dev run tab) or /revert.",
        pt: "Parado a teu pedido: nada mais é escrito. O que o Co-Dev já alterou neste turno ficou nos ficheiros — revê no Source Control; para descartar tudo, «Rewind to here» no checkpoint {checkpoint} (separador Co-Dev run) ou /reverter.",
    }
    no_turn_diff(why) { en: "the changes of the turn could not be worked out: {why}", pt: "não foi possível calcular as alterações do turno: {why}" }
    report_not_saved(why) { en: "the turn's report could not be saved: {why}", pt: "não foi possível guardar o relatório do turno: {why}" }

    // ── Auto's validation ──
    stopped_while_fixing() {
        en: "Auto: you stopped while Co-Dev was fixing what the changes broke; they stay on disk and the tests or the lint may be failing (you can go back to the turn's checkpoint).",
        pt: "Auto: paraste enquanto o Co-Dev corrigia o que as alterações partiram; ficam no disco e os testes ou o lint podem estar a falhar (podes voltar ao checkpoint do turno).",
    }
    stopped_unvalidated() {
        en: "Auto: the validation did not run because you stopped the turn; the provisional changes stay on disk (you can go back to the turn's checkpoint).",
        pt: "Auto: a validação não correu porque paraste o turno; as alterações provisórias ficam no disco (podes voltar ao checkpoint do turno).",
    }
    after_attempts(what, n) { en: "{what}, after {n} attempt(s) to fix it", pt: "{what}, depois de {n} tentativa(s) de correcção" }
    no_turn_checkpoint() { en: "this turn has no checkpoint", pt: "este turno não tem checkpoint" }
    validation_failed(what) { en: "the validation failed: {what}", pt: "a validação falhou: {what}" }
    validation_undone(what) { en: "Auto: the validation failed ({what}); the files are back as they were before the turn.", pt: "Auto: a validação falhou ({what}); os ficheiros voltaram ao estado de antes do turno." }
    validation_kept(what, why) {
        en: "Auto: the validation failed ({what}) and the files could not be put back: {why}. Review the changes.",
        pt: "Auto: a validação falhou ({what}) e não foi possível repor os ficheiros: {why}. Revê as alterações.",
    }
    issue_not_done() { en: "The issue was not marked as finished: its work did not pass the validation.", pt: "A issue não foi dada como acabada: o trabalho dela não passou na validação." }

    // ── going back, closing ──
    only_in_git() { en: "checkpoints only exist in git repositories", pt: "checkpoints só existem em repositórios git" }
    rewind_busy() { en: "wait for the turn to end (or stop it) before going back", pt: "espera que o turno em curso termine (ou pára-o) antes de voltar atrás" }
    rewind_files_only() {
        en: "the conversation of this checkpoint cannot go back (the session was resumed): go back with the files only",
        pt: "a conversa deste checkpoint não pode voltar atrás (a sessão foi retomada): volta só os ficheiros",
    }
    rewound(files) { en: "{files}; the conversation is back to before that request", pt: "{files}; a conversa voltou a antes desse pedido" }
    worktree_shared() { en: "another open session works in this worktree", pt: "outra sessão aberta trabalha nesta worktree" }
    worktree_busy() { en: "a turn was still running when it closed", pt: "um turno ainda corria ao fechar" }
    uncommitted(files) { en: "uncommitted changes: {files}", pt: "alterações por commitar: {files}" }

    // ── the issue ──
    block_failed(key, why) { en: "{key} could not be marked as blocked: {why}", pt: "não foi possível marcar {key} como bloqueada: {why}" }
    /// Why the issue is blocked: Co-Dev asked and waits.
    question(q) { en: "question: {q}", pt: "dúvida: {q}" }
    stays_in(state) { en: "it stays in \"{state}\"", pt: "fica em «{state}»" }
    not_in_review(why) {
        en: "the issue did not move to Review ({why}); move it on the board, with a reason if it is an exception",
        pt: "a issue não passou a Review ({why}); move-a no quadro, com um motivo se for uma excepção",
    }
    in_review() { en: "the issue is in Review", pt: "a issue está em Review" }
    issue_green(key, place) { en: "{key}: criteria answered and tests green — {place}; Done is yours.", pt: "{key}: critérios respondidos e testes verdes — {place}; o Done é teu." }
    issue_red(key, summary) {
        en: "{key}: the tests failed ({summary}) — the issue goes back to In progress, with the error in the next request.",
        pt: "{key}: os testes falharam ({summary}) — a issue volta a Em curso, com o erro no próximo pedido.",
    }
    issue_unfinished(key, summary, place) {
        en: "{key}: criteria answered, but the tests did not reach the end ({summary}) — {place}; run them before giving the Done, which is yours.",
        pt: "{key}: critérios respondidos, mas os testes não chegaram ao fim ({summary}) — {place}; corre-os antes de dar o Done, que é teu.",
    }
    issue_untested(key, place) { en: "{key}: criteria answered — {place} (no tests found in the project); Done is yours.", pt: "{key}: critérios respondidos — {place} (sem testes detectados no projecto); o Done é teu." }
    suggestions(n) { en: "Co-Dev suggestions in the Project's inbox: {n}. You decide.", pt: "sugestões do Co-Dev na caixa de entrada do Project: {n}. Decides tu." }
    yes_makes_ready() { en: "(your yes approves it as Ready and moves it to In progress)", pt: "(o teu sim aprova-a como Ready e passa-a a Em curso)" }
    yes_starts() { en: "(your yes moves it to In progress)", pt: "(o teu sim passa-a a Em curso)" }
    already_started() { en: "(already In progress: Co-Dev goes on with it)", pt: "(já está Em curso: o Co-Dev continua-a)" }

    // ── files of another Co-Dev, the scope, the rules ──
    by_issue(key, session) { en: "by the Co-Dev of issue {key} (session {session})", pt: "pelo Co-Dev da issue {key} (sessão {session})" }
    by_session(session) { en: "by the Co-Dev session {session}", pt: "pela sessão Co-Dev {session}" }
    reserved(path, by) {
        en: "{path} is reserved {by}: another Co-Dev does not change it while that session is open. Work on other files, or ask the person (ask_human) whether to wait for it to close.",
        pt: "{path} está reservado {by}: outro Co-Dev não o muda enquanto essa sessão estiver aberta. Trabalha noutros ficheiros, ou pergunta ao humano (ask_human) se deves esperar que ela feche.",
    }
    no_project_base() { en: "no Project database", pt: "sem base do Project" }
    claims_unchecked(why, path) {
        en: "the Project's file reservations cannot be checked ({why}): writing to {path} is blocked",
        pt: "as reservas de ficheiros do Project não se verificam ({why}): a escrita em {path} fica bloqueada",
    }
    unchecked(path, why) { en: "{path} (not checked: {why})", pt: "{path} (sem verificação: {why})" }
    bash_changed_reserved(files) {
        en: "`bash` changed files reserved by another Co-Dev: {files}. Confirm that they stay, or undo with \"Rewind to here\".",
        pt: "O `bash` alterou ficheiros reservados por outro Co-Dev: {files}. Confirma que ficam, ou desfaz com «Rewind to here».",
    }
    bash_wrote_reserved() { en: "bash wrote files reserved by another session", pt: "o bash escreveu ficheiros reservados por outra sessão" }
    bash_changed_outside(scope, files) {
        en: "`bash` changed files outside the scope of the request ({scope}): {files}. Confirm that they stay, or undo with \"Rewind to here\".",
        pt: "O `bash` alterou ficheiros fora do âmbito do pedido ({scope}): {files}. Confirma que ficam, ou desfaz com «Rewind to here».",
    }
    bash_wrote_outside(scope) { en: "bash wrote outside the scope ({scope})", pt: "o bash escreveu fora do âmbito ({scope})" }
    changes_the_rules(path) { en: "{path}: a change to the rules, to an ADR or to the template — a person approves it", pt: "{path}: alteração às regras, a um ADR ou ao template — aprovação humana" }
    breaks_rules_denied(what, file) {
        en: "it breaks the architect's rules (RF-A03): {what} — an exception needs an accepted ADR in [[exceptions]] of {file} (ask for it with ask_human; you may draft the ADR, you do not approve it)",
        pt: "viola as regras do arquitecto (RF-A03): {what} — um desvio só com um ADR aceite em [[exceptions]] de {file} (pede-o com ask_human; podes redigir o ADR, não o aprovas)",
    }
    breaks_rules_ask(what) {
        en: "it breaks the architect's rules (RF-A03): {what} — it is only accepted with the Architect's override and an accepted ADR",
        pt: "viola as regras do arquitecto (RF-A03): {what} — só se aceita com o override do Arquitecto e um ADR aceite",
    }
    rules_unreadable(why) { en: "the architect's rules cannot be read ({why}): ask the person to fix them", pt: "as regras do arquitecto não se lêem ({why}): pede ao humano para as corrigir" }
    guided(files) {
        en: "the project's guided gate: {files} is production code, and this request is not from an issue nor linked to a requirement. First: `ide` spec.trace and spec.show (the requirement may already exist); if it does not, ask the person what they want (ask_human: the behaviour, the cases, what is left out), write the requirement in docs/spec/requirements.md (## RF-n — title, Criteria: in Given/When/Then) and link it with `ide` work.bind {{\"requirement\": \"RF-n\"}} — the person approves it. A truly trivial change (a typo, a name, a comment) is asked for with work.bind {{\"trivial\": \"<reason>\"}}. Tests and documents change without this.",
        pt: "porta guiada do projecto: {files} é código de produção, e este pedido não é de uma issue nem está ligado a um requisito. Primeiro: `ide` spec.trace e spec.show (talvez já exista o requisito); se não existe, pergunta à pessoa o que quer (ask_human: o comportamento, os casos, o que fica de fora), escreve o requisito em docs/spec/requirements.md (## RF-n — título, Critérios: em Dado/Quando/Então) e liga-o com `ide` work.bind {{\"requirement\": \"RF-n\"}} — a pessoa aprova-o. Uma mudança realmente trivial (gralha, nome, comentário) pede-se com work.bind {{\"trivial\": \"<motivo>\"}}. Testes e documentos mudam sem isto.",
    }
    big_rewrite(pct, path) {
        en: "write rewrites {pct}% of {path} (more than 60%): only for new or generated files, or justified rewrites — confirm, or ask for changes by lines",
        pt: "write reescreve {pct}% de {path} (mais de 60%): só para ficheiros novos, gerados ou reescritas justificadas — confirma, ou pede alterações por linhas",
    }
    rewrites_part(why, pct, path) { en: "{why} (write: {pct}% of {path})", pt: "{why} (write: {pct}% de {path})" }

    // ── what the person trusts ──
    invalid_rule(rule) {
        en: "invalid rule: \"{rule}\" (use a tool's name, e.g. edit, or bash:<start of the command>)",
        pt: "regra inválida: «{rule}» (usa o nome de uma ferramenta, ex. edit, ou bash:<prefixo do comando>)",
    }
    unknown_kind(kind) { en: "unknown kind: {kind}", pt: "tipo desconhecido: {kind}" }
    no_home() { en: "no HOME to keep the trust in", pt: "sem HOME para guardar a confiança" }
    not_in_project(key) { en: "{key}: it does not exist in this project", pt: "{key}: não existe neste projecto" }
    not_found(key) { en: "{key}: not found", pt: "{key}: não encontrado" }
    trust_changed(key) { en: "CHANGED: {key} changed since you reviewed it — review it again before trusting it", pt: "CHANGED: {key} mudou desde que o reviste — revê outra vez antes de confiar" }
    trust_reason(key, high) {
        en: "REASON_REQUIRED: {key} has {high} high finding(s) in the integrity scan: trusting it needs a reason",
        pt: "REASON_REQUIRED: {key} tem {high} achado(s) alto(s) na análise de integridade: confiar pede um motivo",
    }
    trust_unaudited(why) { en: "not trusted: the audit log did not record it ({why})", pt: "não confiado: o registo de auditoria não o gravou ({why})" }
    door_requirement(id, title, criteria) {
        en: "guided gate: this conversation implements {id} — {title}. Criteria:\n{criteria}",
        pt: "porta guiada: esta conversa implementa {id} — {title}. Critérios:\n{criteria}",
    }
    door_trivial(reason) {
        en: "guided gate: a trivial change, with no requirement, only in this request — the Co-Dev's reason: {reason}",
        pt: "porta guiada: mudança trivial, sem requisito, só neste pedido — motivo do Co-Dev: {reason}",
    }
    door_issue(key, summary) {
        en: "The Co-Dev proposes to work on {key} now. Do you accept?\n{summary}",
        pt: "O Co-Dev propõe trabalhar agora em {key}. Aceitas?\n{summary}",
    }
}
