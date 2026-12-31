//! What the agents of the account (ACP and the CLIs), the MCP servers, the plugins and the schedules say to the person
//! (ADR-0023). What only the agent reads back is not here.

tutor_text::texts! {
    /// What a run that only reads answers a write or a permission (the agent and the audit read it).
    only_reads() {
        en: "the independent reviewer only reads: it does not change files or run commands",
        pt: "o revisor independente só lê: não muda ficheiros nem corre comandos",
    }
    unknown_agent(id) { en: "unknown agent: {id}", pt: "agente desconhecido: {id}" }
    no_login(agent) { en: "{agent} has no sign-in that dxtutor can open", pt: "{agent} não tem um início de sessão que o dxtutor possa abrir" }
    not_installed(agent, how) { en: "{agent} is not installed: {how}", pt: "{agent} não está instalado: {how}" }
    not_agent_worktree(key) { en: "not an agent worktree: {key}", pt: "não é uma worktree de um agente: {key}" }
    task_failed(why) { en: "agent task failed: {why}", pt: "a operação do agente falhou: {why}" }
    command_changed(command) { en: "the command changed since it was approved: {command}", pt: "o comando mudou desde a aprovação: {command}" }
    not_a_folder(path) { en: "not a folder: {path}", pt: "não é uma pasta: {path}" }
    no_acp(agent) { en: "{agent} does not speak the Agent Client Protocol", pt: "{agent} não fala o Agent Client Protocol" }
    unknown_part(part) { en: "unknown part to install: {part}", pt: "parte desconhecida para instalar: {part}" }
    installed_by_you(agent) { en: "{agent} is installed by you, not by dxtutor", pt: "{agent} é instalado por ti, não pelo dxtutor" }
    needed_to_run(program, command) { en: "{program} is needed to run: {command}", pt: "é preciso o {program} para correr: {command}" }
    no_home() { en: "no home folder to install from", pt: "sem pasta pessoal a partir da qual instalar" }
    needs_bash() { en: "bash is needed to install", pt: "é preciso o bash para instalar" }
    shown_changed(command) { en: "the command changed since it was shown: {command}", pt: "o comando mudou desde que foi mostrado: {command}" }
    no_answer_in(secs) { en: "it did not answer in {secs} s", pt: "não respondeu em {secs} s" }
    no_settings() { en: "the app has no settings folder", pt: "a app não tem pasta de definições" }
    not_an_option() { en: "not an option of an agent", pt: "não é uma opção de um agente" }
    own_name_length() { en: "the name has 1 to 40 characters", pt: "o nome tem de 1 a 40 caracteres" }
    own_program() {
        en: "the program is a name on your PATH or an absolute path, without spaces",
        pt: "o programa é um nome no teu PATH ou um caminho absoluto, sem espaços",
    }
    own_arguments() { en: "up to 20 arguments, each without spaces", pt: "até 20 argumentos, cada um sem espaços" }
    own_secret() {
        en: "an argument looks like a key: the agent keeps its own credentials",
        pt: "um argumento parece uma chave: o agente guarda as suas próprias credenciais",
    }
    own_name_letter() { en: "the name needs a letter from a to z or a digit", pt: "o nome precisa de uma letra de a a z ou de um algarismo" }
    own_not_found(program) { en: "{program} was not found, or is not a program", pt: "{program} não foi encontrado, ou não é um programa" }
    own_exists(name) { en: "there is already an agent named {name}", pt: "já há um agente com o nome {name}" }
    own_too_many(max) { en: "up to {max} agents of your own", pt: "até {max} agentes teus" }
    own_unknown(id) { en: "not an agent you added: {id}", pt: "não é um agente que tenhas acrescentado: {id}" }
    conversation_gone() { en: "this conversation is no longer in this folder's list", pt: "esta conversa já não está na lista desta pasta" }
    no_project_base() { en: "there is no Project database", pt: "sem base do Project" }
    claimed_by_issue(issue, session) { en: "by the Co-Dev of issue {issue} (session {session})", pt: "pelo Co-Dev da issue {issue} (sessão {session})" }
    claimed_by_session(session) { en: "by the Co-Dev session {session}", pt: "pela sessão Co-Dev {session}" }
    claimed(path, who) {
        en: "{path} is claimed {who}: another Co-Dev does not change it while that session is open",
        pt: "{path} está reservado {who}: outro Co-Dev não o muda enquanto essa sessão estiver aberta",
    }
    failed_before() { en: "failed in the last check", pt: "falhou na última verificação" }
    refused() { en: "refused", pt: "recusado" }
    a_shell_command() { en: "a shell command", pt: "um comando da shell" }
    wants_to_change(agent, path) { en: "{agent} (ACP) wants to change {path}", pt: "{agent} (ACP) quer mudar {path}" }
    changed_unasked(agent, path, title) { en: "{agent} (ACP) changed {path} without asking ({title})", pt: "{agent} (ACP) mudou {path} sem perguntar ({title})" }
    changed_by_shell(agent, path, title) { en: "{agent} (ACP) changed {path} through the shell ({title})", pt: "{agent} (ACP) mudou {path} pela shell ({title})" }
    no_change_waiting(id) { en: "no change waiting for review with the id {id}", pt: "nenhuma alteração à espera de revisão com o id {id}" }
    unknown_block(id) { en: "unknown block in this review: {id}", pt: "bloco desconhecido nesta revisão: {id}" }
    decision_late() { en: "the agent no longer waits for this decision", pt: "o agente já não está à espera desta decisão" }
    no_request_waiting(id) { en: "no permission request waiting with the id {id}", pt: "nenhum pedido de permissão à espera com o id {id}" }
    answer_late() { en: "the agent no longer waits for this answer", pt: "o agente já não está à espera desta resposta" }
    conversation_open() { en: "this conversation is already open in another panel", pt: "esta conversa já está aberta noutro painel" }
    worktree_needs_issue() { en: "a worktree only serves a session that works on an issue", pt: "uma worktree só serve uma sessão que trabalha numa issue" }
    no_tools_server() {
        en: "the dxtutor tools of this conversation have no server to reach the agent",
        pt: "as ferramentas do dxtutor desta conversa não têm servidor para chegar ao agente",
    }
    not_running(id) { en: "no ACP agent running with the id {id}", pt: "nenhum agente ACP a correr com o id {id}" }
    no_images(agent) { en: "{agent} does not take images", pt: "{agent} não aceita imagens" }
    diffs_gone() { en: "this conversation has ended and its diffs with it: see Source Control", pt: "esta conversa acabou e os seus diffs com ela: vê o Source Control" }
    unknown_action(action) { en: "unknown action {action}", pt: "acção desconhecida: {action}" }
    mcp_untrusted(name, file) {
        en: "\"{name}\" is a server of the project's {file} that you have not trusted yet",
        pt: "«{name}» é um servidor do {file} do projecto que ainda não confiaste",
    }
    mcp_unknown(name) { en: "no MCP server named \"{name}\"", pt: "nenhum servidor MCP com o nome «{name}»" }
    mcp_local(name) { en: "\"{name}\" is a local server: it has no sign-in", pt: "«{name}» é um servidor local: não tem início de sessão" }
    mcp_own_header(name) {
        en: "\"{name}\" sends its own Authorization header: remove it to sign in with OAuth",
        pt: "«{name}» envia o seu próprio cabeçalho Authorization: tira-o para iniciares sessão com OAuth",
    }
    mcp_no_home() { en: "no HOME to keep the approval", pt: "sem HOME onde guardar a aprovação" }
    plugin_source() { en: "a plugin comes from an https:// git URL or owner/repo", pt: "um plugin vem de um URL git https:// ou de dono/repositório" }
    plugin_url() { en: "the URL may not carry credentials, a query or a fragment", pt: "o URL não pode levar credenciais, uma query ou um fragmento" }
    plugin_folder(path) { en: "not a folder of the repository: {path}", pt: "não é uma pasta do repositório: {path}" }
    plugin_clone_failed(why) { en: "git clone failed: {why}", pt: "o git clone falhou: {why}" }
    plugin_ref(name) { en: "not a branch or tag: {name}", pt: "não é um ramo nem uma etiqueta: {name}" }
    plugin_missing(source, file) { en: "{source}: not a plugin ({file} is missing)", pt: "{source}: não é um plugin (falta o {file})" }
    plugin_gone() { en: "that plugin is no longer fetched: fetch it again", pt: "esse plugin já não está obtido: obtém-no outra vez" }
    when_hhmm(time) { en: "\"{time}\" is not HH:MM", pt: "«{time}» não é HH:MM" }
    when_time(time) { en: "\"{time}\" is not a time of day", pt: "«{time}» não é uma hora do dia" }
    when_forms(when) { en: "\"{when}\": use hourly, daily@HH:MM or weekly@Mon@HH:MM (Mon…Sun)", pt: "«{when}»: usa hourly, daily@HH:MM ou weekly@Mon@HH:MM (Mon…Sun)" }
    needs_systemd(program, why) {
        en: "{program}: {why} — scheduled agents need systemd --user",
        pt: "{program}: {why} — os agentes agendados precisam do systemd --user",
    }
    bad_exe_path(path) {
        en: "the IDE's path \"{path}\" has characters a unit file cannot hold",
        pt: "o caminho do IDE «{path}» tem caracteres que um ficheiro de unidade não aceita",
    }
    schedule_name() { en: "--name: letters, digits, - and _ (at most 40)", pt: "--name: letras, algarismos, - e _ (no máximo 40)" }
    schedule_no_request() { en: "a schedule needs a request (-p)", pt: "um agendamento precisa de um pedido (-p)" }
    schedule_too_long(max) { en: "the request is longer than {max} characters", pt: "o pedido tem mais de {max} caracteres" }
    schedule_exists(name) { en: "a schedule named {name} exists: remove it first", pt: "já existe um agendamento com o nome {name}: remove-o primeiro" }
    no_own_binary() { en: "the IDE cannot find its own binary", pt: "o IDE não encontra o seu próprio programa" }
    no_schedule(key) { en: "no schedule {key}", pt: "não há nenhum agendamento {key}" }
    schedule_failed(why) { en: "schedule task failed: {why}", pt: "a operação do agendamento falhou: {why}" }
    schedules_unread() { en: "the schedules could not be read", pt: "não foi possível ler os agendamentos" }
}

#[cfg(test)]
mod tests {
    #[test]
    fn both_languages_say_the_same() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
