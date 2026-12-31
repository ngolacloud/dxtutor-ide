//! What the permission policy says: the reason of each question and refusal (ADR-0023).

tutor_text::texts! {
    // ── the policy ──
    /// The reason recorded and returned for an action with no human request (RF-G01).
    no_request() { en: "blocked: no request", pt: "bloqueada: sem pedido" }
    ide_action(call) { en: "{call}: changes a project record (approved and audited)", pt: "{call}: muda um registo do projecto (aprovação e auditoria)" }
    deny_rule(rule) { en: "deny rule: {rule}", pt: "regra deny: {rule}" }
    web_only_http() { en: "web_fetch only reads http(s) URLs, with no credentials in the address", pt: "web_fetch lê só URLs http(s), sem credenciais no endereço" }
    web_private(url) { en: "read {url}: an address of this machine or of the internal network", pt: "ler {url}: um endereço desta máquina ou da rede interna" }
    web_unlisted(url, host) { en: "read {url} — {host} is not in the project's domain list", pt: "ler {url} — {host} não está na lista de domínios do projecto" }
    hook(reason) { en: "project hook: {reason}", pt: "hook do projecto: {reason}" }
    outside_plan(path) { en: "{path} is not in the plan you approved", pt: "{path} não está no plano que aprovaste" }
    approve_plan() { en: "approve the proposed plan", pt: "aprovar o plano proposto" }
    plan_mode() {
        en: "plan mode: investigation only (reading). Propose the plan with exit_plan before changing anything",
        pt: "modo plano: só investigação (leitura). Propõe o plano com exit_plan antes de alterar alguma coisa",
    }
    issue_finished() { en: "the issue is finished (finish_issue): the rest is the human's", pt: "a issue terminou (finish_issue): o resto é do humano" }
    question_open() {
        en: "you asked the human (ask_human): wait for the answer before changing anything",
        pt: "perguntaste ao humano (ask_human): espera pela resposta antes de alterar alguma coisa",
    }
    plan_first_manual() {
        en: "Manual mode: before changing files, present the plan with exit_plan (each file with its line range) and wait for the approval",
        pt: "modo Manual: antes de alterar ficheiros apresenta o plano com exit_plan (cada ficheiro com o intervalo de linhas) e espera a aprovação",
    }
    plan_first_assist() {
        en: "Assisted mode: before changing files, present the plan with exit_plan (each file with its line range) and wait for the approval",
        pt: "modo Assistido: antes de alterar ficheiros apresenta o plano com exit_plan (cada ficheiro com o intervalo de linhas) e espera a aprovação",
    }
    outside_earlier_plan(path) {
        en: "{path} is not in the plan the person approved in an earlier request: present a new plan with exit_plan before changing it",
        pt: "{path} não está no plano que a pessoa aprovou num pedido anterior: apresenta um plano novo com exit_plan antes de o alterar",
    }
    memory_delete(name) { en: "delete your memory \"{name}\" (it applies to every project)", pt: "apagar a tua memória «{name}» (vale para todos os projectos)" }
    memory_save(name, text) {
        en: "save to your memory \"{name}\" (it enters every conversation, in every project):\n{text}",
        pt: "guardar na tua memória «{name}» (entra em todas as conversas, em todos os projectos):\n{text}",
    }
    debug_test(name) { en: "the test {name}", pt: "o teste {name}" }
    debug_target(name) { en: "the target {name}", pt: "o alvo {name}" }
    debug_program() { en: "the project's program", pt: "o programa do projecto" }
    debug_start(what) {
        en: "Co-Dev launches {what} in the IDE's debugger (F5), outside the sandbox: it runs with your environment",
        pt: "o Co-Dev lança {what} no depurador do IDE (F5), fora da sandbox: corre com o teu ambiente",
    }
    unsandboxed() { en: "runs outside the sandbox: with network access and the whole disk", pt: "corre fora da sandbox: com rede e com o disco inteiro" }
    rewrite(path, why) { en: "rewrites the whole of {path} — Co-Dev's reason: {why}", pt: "reescreve {path} inteiro — motivo do Co-Dev: {why}" }
    protected(path) { en: "{path} is a protected file (permissions, git, secrets or CI)", pt: "{path} é um ficheiro protegido (permissões, git, segredos ou CI)" }
    out_of_scope(path, scope) { en: "{path} is outside the scope of the request ({scope})", pt: "{path} está fora do âmbito do pedido ({scope})" }
    reads_outside(paths) { en: "without the system sandbox, it reads outside the project: {paths}", pt: "sem a sandbox do sistema, lê fora do projecto: {paths}" }
    manual_mode() { en: "Manual mode: you approve each edit and command", pt: "modo Manual: cada edição e comando é aprovado por ti" }
    mcp_tool() { en: "a tool of an external MCP server", pt: "ferramenta de um servidor MCP externo" }

    // ── the shell classifier ──
    elevated(name) { en: "{name}: runs with elevated privileges", pt: "{name}: corre com privilégios elevados" }
    environment() { en: "the environment (variables)", pt: "o ambiente (variáveis)" }
    deploys() { en: "deploys", pt: "faz deploy" }
    infra_change(name) { en: "{name}: deploys or changes infrastructure", pt: "{name}: deploy/alteração de infraestrutura" }
    cluster_change(cmd) { en: "{cmd}: changes the cluster", pt: "{cmd}: altera o cluster" }
    gh_merge() { en: "gh pr merge: merges into the shared branch", pt: "gh pr merge: funde no ramo partilhado" }
    gh_release() { en: "gh release: publishes a version", pt: "gh release: publica uma versão" }
    gh_repo() { en: "gh repo: changes the remote repository", pt: "gh repo: altera o repositório remoto" }
    migration() { en: "migrates or writes to a database", pt: "migração/escrita numa base de dados" }
    writes_control(path) { en: "writes to {path} (permissions/hooks)", pt: "escreve em {path} (permissões/hooks)" }
    writes_outside(path) { en: "writes outside the project: {path}", pt: "escreve fora do projecto: {path}" }
    writes_file(path) { en: "writes to the file {path}", pt: "escreve no ficheiro {path}" }
    dynamic_name() { en: "the command's name is dynamic", pt: "o nome do comando é dinâmico" }
    touches_control() { en: "touches the agent's permissions or git hooks", pt: "mexe em permissões do agente ou hooks do git" }
    drops_data() { en: "deletes data from a database", pt: "apaga dados de uma base de dados" }
    runs_script(name) { en: "runs a script with {name}", pt: "corre um script com {name}" }
    publishes(cmd) { en: "{cmd}: publishes to the outside", pt: "{cmd}: publica para fora" }
    with_force(name) { en: "{name} with --force", pt: "{name} com --force" }
    touches_outside(name, path) { en: "{name} touches files outside the project: {path}", pt: "{name} mexe fora do projecto: {path}" }
    rm_recursive() { en: "recursive or forced rm", pt: "rm recursivo/forçado" }
    rm_all() { en: "rm of everything in the folder", pt: "rm de tudo na pasta" }
    deletes_files() { en: "deletes files", pt: "apaga ficheiros" }
    deletes_file() { en: "deletes a file", pt: "apaga um ficheiro" }
    find_deletes() { en: "find that deletes or writes files", pt: "find que apaga/escreve ficheiros" }
    find_exec() { en: "find -exec runs a command per file", pt: "find -exec corre um comando por ficheiro" }
    chmod_wide(name) { en: "{name}: recursive or permissive", pt: "{name} recursivo/permissivo" }
    chmod(name) { en: "{name} changes permissions", pt: "{name} muda permissões" }
    system_action(name) { en: "{name}: a system or irreversible action", pt: "{name}: acção de sistema/irreversível" }
    formats_disk() { en: "formats a disk", pt: "formata um disco" }
    container_delete(cmd) { en: "{cmd}: deletes containers, images or volumes", pt: "{cmd}: apaga contentores/imagens/volumes" }
    terragrunt() { en: "terragrunt apply/destroy: changes the infrastructure", pt: "terragrunt apply/destroy: muda a infra-estrutura" }
    downloads() { en: "downloads to a file", pt: "descarrega para um ficheiro" }
    sends_data() { en: "sends data to the network", pt: "envia dados para a rede" }
    network() { en: "accesses the network", pt: "acede à rede" }
    sed_in_place() { en: "sed -i changes files", pt: "sed -i altera ficheiros" }
    not_safe_listed(name) { en: "{name} is not in the list of safe commands", pt: "{name} não está na lista de comandos seguros" }
    empty_command() { en: "empty command", pt: "comando vazio" }
    unbalanced() { en: "unclosed quotes or parentheses", pt: "aspas ou parênteses por fechar" }
    heredoc() { en: "heredoc (content not checked)", pt: "heredoc (conteúdo não verificado)" }
    download_and_run(cmd) { en: "downloads and runs ({cmd})", pt: "descarrega e executa ({cmd})" }

    // ── git ──
    git_danger(sub, why) { en: "git {sub}: {why}", pt: "git {sub}: {why}" }
    git_push() { en: "publishes to the remote", pt: "publica no remoto" }
    git_merge(branch) { en: "merges into {branch} (a shared branch)", pt: "funde em {branch} (ramo partilhado)" }
    git_rm() { en: "deletes files from the repository", pt: "apaga ficheiros do repositório" }
    git_discard() { en: "discards changes", pt: "descarta alterações" }
    git_clean() { en: "deletes untracked files", pt: "apaga ficheiros por seguir" }
    git_branch_delete() { en: "deletes a branch", pt: "apaga um ramo" }
    git_rewrite() { en: "rewrites history", pt: "reescreve o histórico" }
    git_stash_drop() { en: "deletes stashes", pt: "apaga stashes" }
    git_ref_delete() { en: "deletes a reference", pt: "apaga uma referência" }
    git_reflog() { en: "deletes the reflog", pt: "apaga o reflog" }
    git_gc() { en: "deletes objects", pt: "apaga objectos" }
    git_commit() { en: "commits are the human's (the IDE commits, with the trailers)", pt: "os commits são do humano (a IDE faz o commit com os trailers)" }
    git_changes(sub) { en: "git {sub} changes the repository", pt: "git {sub} altera o repositório" }
}

/// Is `reason` the one of an action with no human request, in either language?
pub fn is_no_request(reason: &str) -> bool {
    ALL.iter()
        .any(|(name, en, pt)| *name == "no_request" && (reason == *en || reason == *pt))
}
