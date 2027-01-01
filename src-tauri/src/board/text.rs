//! What the Project's commands say to the person (ADR-0023 T5): the board and its file, who may do what (RF-A06), the
//! tests of an issue and the architect's files. The store's own messages are in `tutor_board::project::text`.

tutor_text::texts! {
    // ── the board ──
    no_data_folder(why) { en: "no data folder: {why}", pt: "sem directório de dados: {why}" }
    cannot_create(dir, why) { en: "could not create {dir}: {why}", pt: "não consegui criar {dir}: {why}" }
    needs_folder() { en: "the Project needs an open folder", pt: "o Project precisa de uma pasta aberta" }
    not_in_workspace(root, workspace) { en: "the project ({root}) is not in this workspace ({workspace})", pt: "o projecto ({root}) não é deste workspace ({workspace})" }
    invalid_operation(why) { en: "invalid operation: {why}", pt: "operação inválida: {why}" }
    draft_elsewhere(draft, root) {
        en: "the draft ({draft}) is not in the workspace of this project ({root})",
        pt: "o rascunho ({draft}) não é do workspace deste projecto ({root})",
    }
    draft_changed(file) { en: "{file} changed after this plan: run /project again", pt: "{file} mudou depois deste plano: corre /project outra vez" }
    invalid_plan(why) { en: "the plan is not valid: {why}", pt: "o plano não é válido: {why}" }
    plan_failed(why) { en: "the sprint's plan failed: {why}", pt: "o plano da sprint falhou: {why}" }
    scope_failed(why) { en: "the scope check failed: {why}", pt: "a verificação de âmbito falhou: {why}" }
    tests_task_failed(why) { en: "the tests could not be run: {why}", pt: "não foi possível correr os testes: {why}" }
    empty_period() { en: "the period is empty", pt: "o período está vazio" }
    not_a_branch(name) { en: "not a branch: {name}", pt: "não é um ramo: {name}" }

    // ── the audit log ──
    audit_bad_names(feature, action) { en: "invalid feature/action: {feature}/{action}", pt: "feature/action inválidos: {feature}/{action}" }
    audit_bad_command() { en: "the audited command must have between 1 byte and 8 KiB", pt: "o comando auditado tem de ter entre 1 byte e 8 KiB" }
    audit_bad_outcome(outcome) { en: "unknown outcome: {outcome}", pt: "resultado desconhecido: {outcome}" }
    audit_failed(why) { en: "not done: the audit log could not record it ({why})", pt: "não foi feito: o registo de auditoria não o conseguiu gravar ({why})" }

    // ── the board's file ──
    file_gone(file) { en: "{file} no longer exists", pt: "{file} já não existe" }
    file_changed(file) { en: "{file} changed after you saw it: import it again", pt: "{file} mudou depois de o veres: importa outra vez" }
    backup_failed(why) {
        en: "not imported: the copy of the current Project failed ({why})",
        pt: "não importei: a cópia do Project de agora falhou ({why})",
    }
    folder_not_created(why) { en: "could not create .dxtutor: {why}", pt: "não consegui criar .dxtutor: {why}" }
    folder_is_link() { en: ".dxtutor is a link out of the project", pt: ".dxtutor é uma ligação para fora do projecto" }
    not_regular(file) { en: "{file} is not a regular file", pt: "{file} não é um ficheiro normal" }
    too_big(file, mb) { en: "{file} has more than {mb} MB", pt: "{file} tem mais de {mb} MB" }
    not_text(file) { en: "{file} is not text", pt: "{file} não é texto" }
    not_written(file, why) { en: "could not write {file}: {why}", pt: "não consegui escrever {file}: {why}" }

    // ── who may do it: the refusals ──
    is_for(what, who) { en: "{what} is for the {who} (.dxtutor/team.json, RF-A06)", pt: "{what} é de {who} (.dxtutor/team.json, RF-A06)" }
    or_the_assignee(refusal, assignee) { en: "{refusal} — or for the issue's assignee ({assignee})", pt: "{refusal} — ou do responsável da issue ({assignee})" }
    is_the_assignees(what, assignee, me) {
        en: "{what} is for the issue's assignee ({assignee}): you are {me}",
        pt: "{what} é do responsável da issue ({assignee}): és {me}",
    }
    someone_else() { en: "someone else", pt: "outra pessoa" }
    unknown_scope(scope) { en: "unknown scope: {scope}", pt: "âmbito desconhecido: {scope}" }
    or() { en: "or", pt: "ou" }
    architect() { en: "Architect", pt: "Arquitecto" }

    // ── ADR-0021 R3: the reviewer's switch, and a person's review ──
    reviewer_off_reason() { en: "turning the reviewer off needs a reason", pt: "desligar o revisor precisa de um motivo" }
    reviewer_project_choice() { en: "the project has the reviewer either on or off", pt: "o projecto tem o revisor ligado ou desligado" }
    issue_without_sprint(key) { en: "{key} is in no sprint", pt: "{key} não está em nenhuma sprint" }
    not_done_unaudited(why) { en: "not done: the audit log did not record it ({why})", pt: "não foi feito: o registo de auditoria não o gravou ({why})" }
    own_review(assignee) {
        en: "the issue is yours ({assignee}): someone else on the team reviews it, or the Co-Dev reviewer is turned on",
        pt: "a issue é tua ({assignee}): revê-a outra pessoa da equipa, ou liga-se o revisor Co-Dev",
    }
    refusal_needs_why() { en: "say what is wrong with the change", pt: "diz o que está mal na alteração" }
    review_moved_on(key) { en: "{key} has a newer review: look at it first", pt: "{key} tem uma revisão mais recente: vê-a primeiro" }
    nothing_waits_for_a_person(key, why) { en: "no change of {key} waits for a person's review now: {why}", pt: "nenhuma alteração de {key} espera agora pela revisão de uma pessoa: {why}" }

    // ── who may do it: the acts (each starts a refusal) ──
    act_ready() { en: "approving Ready (the Definition of Ready)", pt: "aprovar o Ready (a Definition of Ready)" }
    act_done() { en: "marking an issue as Done", pt: "marcar uma issue como Done" }
    act_import() { en: "importing the Project", pt: "importar o Project" }
    act_functional() { en: "the functional approval", pt: "a aprovação funcional" }
    act_delegate_issue() { en: "delegating the autonomy of this issue", pt: "delegar a autonomia desta issue" }
    act_delegate_sprint() { en: "delegating the autonomy of a sprint", pt: "delegar a autonomia de uma sprint" }
    act_accept_risk() { en: "accepting a security risk", pt: "aceitar um risco de segurança" }
    act_reviewer_switch() { en: "turning the Co-Dev reviewer on or off", pt: "ligar ou desligar o revisor Co-Dev" }
    act_person_review() { en: "reviewing in the reviewer's place", pt: "rever no lugar do revisor" }
    act_deviation() { en: "approving a deviation from the architect's rules", pt: "aprovar um desvio às regras do arquitecto" }
    act_change(file) { en: "approving a change to {file}", pt: "aprovar uma alteração a {file}" }
    act_change_rules() { en: "changing the architect's rules", pt: "alterar as regras do arquitecto" }
    act_accept_adr() { en: "accepting an ADR", pt: "aceitar um ADR" }
    act_commit_template() { en: "committing the prompt template", pt: "commitar o template de prompt" }
    act_commit_rules() { en: "committing the rules and the ADRs", pt: "commitar as regras e os ADR" }

    // ── the architect's files ──
    anyone_may_change_rules() {
        en: "No people in .dxtutor/team.json: anyone here may change the rules (advisory — the real guard is CODEOWNERS on the git server).",
        pt: "Sem pessoas em .dxtutor/team.json: qualquer pessoa aqui pode mudar as regras (indicativo — a guarda a sério é o CODEOWNERS no servidor git).",
    }
    only_the_architect() {
        en: "Only the architect changes the rules and accepts ADRs (.dxtutor/team.json).",
        pt: "Só o arquitecto muda as regras e aceita ADRs (.dxtutor/team.json).",
    }
    outside_project(file) { en: "{file}: outside the project folder", pt: "{file}: fora da pasta do projecto" }
    not_architects(file) {
        en: "{file}: not the rules file, an ADR or a prompt template",
        pt: "{file}: não é o ficheiro de regras, um ADR nem um template de prompt",
    }
    not_an_adr(file) { en: "{file}: not an ADR", pt: "{file}: não é um ADR" }
    adr_needs_identity() {
        en: "no git identity (git config user.name): who accepts the ADR is written in it",
        pt: "sem identidade git (git config user.name): quem aceita o ADR fica escrito nele",
    }
    nothing_to_commit() { en: "nothing to commit", pt: "nada para commitar" }
    empty_commit_message() { en: "the commit message is empty", pt: "a mensagem do commit está vazia" }
    git_not_started(why) { en: "could not start git: {why}", pt: "não consegui arrancar o git: {why}" }

    // ── the tests of an issue ──
    branch_not_open(branch) {
        en: "the issue's branch \"{branch}\" is not open in any folder: switch to it and move the issue again",
        pt: "o ramo «{branch}» da issue não está aberto em nenhuma pasta: muda para ele e volta a movê-la",
    }
    no_tests() {
        en: "the project has no tests: no test command detected and no mandatory check",
        pt: "o projecto não tem testes: nenhum comando de testes detectado nem verificação obrigatória",
    }
    test_timed_out(command) { en: "`{command}`: timed out", pt: "`{command}`: passou o tempo limite" }
    no_test_ran(command) { en: "no test ran (`{command}`)", pt: "nenhum teste correu (`{command}`)" }
    tests_running(key) { en: "the tests of {key} are already running", pt: "os testes de {key} já estão a correr" }
    not_in_testing(key) { en: "{key} is not in Testing", pt: "{key} não está em Testing" }
}

#[cfg(test)]
mod tests {
    #[test]
    fn both_languages_say_the_same() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
