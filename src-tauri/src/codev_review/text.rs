//! What the worktrees, the autonomy, the integration review, its pull request and the security analysis say to the
//! person (ADR-0023). What a review or the autonomy's log keeps, and the audit log's reasons, are not here: a record
//! stays in English and the page says its code.

tutor_text::texts! {
    sec_high() { en: "high", pt: "alto" }
    sec_medium() { en: "medium", pt: "médio" }
    sec_low() { en: "low", pt: "baixo" }
    wt_of_another_project(branch, key, project) {
        en: "the worktree and the branch {branch} belong to {key} of another project of the workspace ({project}): give the issue another branch, or integrate and clean up that worktree first",
        pt: "a worktree e o ramo {branch} são da {key} de outro projecto do workspace ({project}): dá à issue outro ramo, ou integra e limpa essa worktree primeiro",
    }
    wt_none_here() { en: "no worktrees in this folder", pt: "sem worktrees nesta pasta" }
    wt_gone(key) { en: "the worktree of {key} is gone", pt: "a worktree de {key} sumiu" }
    wt_repo_changed(commands) {
        en: "the repository changed since the approval: the commands are now\n{commands}",
        pt: "o repositório mudou desde a aprovação: os comandos são agora\n{commands}",
    }
    wt_session_open(key, session) {
        en: "the worktree of {key} is the one of the Co-Dev session {session}, which is open: close it first",
        pt: "a worktree de {key} é a da sessão Co-Dev {session}, que está aberta: fecha-a primeiro",
    }
    wt_state_file(path) {
        en: "{path} is a state file: it holds secrets and does not open in the IDE",
        pt: "{path} é um ficheiro de estado: guarda segredos, não se abre no IDE",
    }
    no_config_folder(why) { en: "no settings folder: {why}", pt: "sem directório de configuração: {why}" }
    wt_task_failed(why) { en: "worktree task failed: {why}", pt: "a operação na worktree falhou: {why}" }
    autonomy_task_failed(why) { en: "autonomy task failed: {why}", pt: "a operação da autonomia falhou: {why}" }
    review_task_failed(why) { en: "review task failed: {why}", pt: "a operação da revisão falhou: {why}" }
    reviewer_not_started(why) { en: "the reviewer's agent cannot start: {why}", pt: "o agente do revisor não pode arrancar: {why}" }
    no_branch_yet(key) {
        en: "{key} has no branch yet: start it with Co-Dev, or create its branch",
        pt: "{key} ainda não tem ramo: começa-a com o Co-Dev, ou cria o ramo dela",
    }
    no_mandatory_checks() {
        en: "the project has no mandatory checks: set them in the Project's settings",
        pt: "o projecto não tem verificações obrigatórias: define-as nas definições do Project",
    }
    no_criteria(key) { en: "{key} has no acceptance criteria: the reviewer confirms them", pt: "{key} não tem critérios de aceitação: o revisor confirma-os" }
    nothing_to_review(branch, target) {
        en: "{branch} has no commit that {target} does not have: nothing to review",
        pt: "{branch} não tem nenhum commit que falte em {target}: nada para rever",
    }
    review_running() { en: "a review of this issue is running", pt: "uma revisão desta issue está a decorrer" }
    reviewer_of_account() { en: "the reviewer is an agent of the account", pt: "o revisor é um agente da conta" }
    review_already() { en: "a review of this issue is already running", pt: "uma revisão desta issue já está a decorrer" }
    request_changed(plan) {
        en: "the repository or the checks changed since the approval: the request is now\n{plan}",
        pt: "o repositório ou as verificações mudaram desde a aprovação: o pedido é agora\n{plan}",
    }
    gate_shut(why) { en: "the gate does not hold: {why}", pt: "a porta não está aberta: {why}" }
    integration_changed(plan) { en: "the integration changed since the approval: it is now\n{plan}", pt: "a integração mudou desde a aprovação: é agora\n{plan}" }
    no_undo(why) { en: "no undo snapshot, nothing done: {why}", pt: "sem undo snapshot, nada foi feito: {why}" }
    integrated_unrecorded(commit, why) {
        en: "integrated as {commit}, but the Project did not record it: {why}",
        pt: "integrado como {commit}, mas o Project não o registou: {why}",
    }
    risk_needs_reason() { en: "accepting a security risk needs a reason", pt: "aceitar um risco de segurança pede um motivo" }
    no_review(key) { en: "{key} has no review", pt: "{key} não tem nenhuma revisão" }
    no_verdict_of(key) { en: "{key} has no verdict of the reviewer", pt: "{key} não tem veredicto do revisor" }
    review_of_running(key) { en: "a review of {key} is running", pt: "uma revisão de {key} está a decorrer" }
    review_unfinished(key, state) {
        en: "the newest review of {key} did not end with a verdict ({state})",
        pt: "a última revisão de {key} não acabou com um veredicto ({state})",
    }
    no_serious_finding(key) {
        en: "the newest review of {key} has no serious finding",
        pt: "a última revisão de {key} não tem nenhum achado grave",
    }
    branch_moved_on(key) {
        en: "the branch of {key} moved since the review: review it again",
        pt: "o ramo de {key} mudou desde a revisão: corre a revisão outra vez",
    }
    no_such_finding(key, finding) {
        en: "the newest review of {key} has no security finding {finding}",
        pt: "a última revisão de {key} não tem o achado de segurança {finding}",
    }
    pr_already(number, url) {
        en: "pull request #{number} is already open for exactly this review: {url}",
        pt: "o pull request #{number} já está aberto para esta mesma revisão: {url}",
    }
    gh_signed_out() {
        en: "gh is not signed in: run `gh auth login` yourself (dxtutor never logs in for you)",
        pt: "o gh não tem sessão iniciada: corre tu `gh auth login` (o dxtutor nunca inicia sessão por ti)",
    }
    pr_changed(plan) { en: "the pull request changed since the approval: it is now\n{plan}", pt: "o pull request mudou desde a aprovação: é agora\n{plan}" }
    pushed_no_pr(branch, remote, why) {
        en: "{branch} was pushed to {remote}, but the pull request was not opened: {why}",
        pt: "{branch} foi enviado para {remote}, mas o pull request não foi aberto: {why}",
    }
    sec_line(line) { en: "line {line}", pt: "linha {line}" }
    sec_fix(fix) { en: " Fix: {fix}", pt: " Correcção: {fix}" }
    sec_more(n) { en: "- … and {n} more", pt: "- … e mais {n}" }
    sec_written(file, n, list) {
        en: "[security — OWASP Top 10:2025] {file}: {n} finding(s) in the lines you wrote:\n{list}\nFix them now with the secure idiom (skill `secure-coding`): a high finding holds finish_issue and closes the integration gate.",
        pt: "[segurança — OWASP Top 10:2025] {file}: {n} achado(s) nas linhas que escreveste:\n{list}\nCorrige agora com o idioma seguro (skill `secure-coding`): um achado alto retém o finish_issue e fecha a porta de integração.",
    }
    sec_not_run(why) {
        en: "[security] the analysis of your work did not run ({why}); the integration review runs it.",
        pt: "[segurança] a análise do teu trabalho não correu ({why}); a revisão de integração corre-a.",
    }
    sec_held(n, list) {
        en: "Held: the security analysis found {n} high finding(s) in your work (OWASP Top 10:2025):\n{list}\nFix them with the secure idiom (skill `secure-coding`) and call finish_issue again. If one is a false positive, do not hide it: tell the person why (ask_human) — only a person accepts a risk, in the integration review.",
        pt: "Retido: a análise de segurança encontrou {n} achado(s) alto(s) no teu trabalho (OWASP Top 10:2025):\n{list}\nCorrige-os com o idioma seguro (skill `secure-coding`) e chama o finish_issue outra vez. Se um for um falso positivo, não o escondas: diz ao humano porquê (ask_human) — só uma pessoa aceita um risco, na revisão de integração.",
    }
    sec_rest(n, list) {
        en: "[security] {n} medium/low finding(s) do not hold the issue, but say in the summary what you did with them:\n{list}",
        pt: "[segurança] {n} achado(s) médio(s)/baixo(s) não retêm a issue, mas diz no resumo o que fizeste com eles:\n{list}",
    }
    sec_missing(tools) { en: "[security] did not run: {tools} (dxtutor's own rules ran).", pt: "[segurança] não correram: {tools} (as regras do dxtutor correram)." }
}

#[cfg(test)]
mod tests {
    #[test]
    fn both_languages_say_the_same() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }
}
