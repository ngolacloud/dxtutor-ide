//! What the Project's store says to the person (ADR-0023 T5): why a change is refused, and what an issue lacks to be
//! Ready. The rules of the flow and the activity are in [`super::said`].

tutor_text::texts! {
    // ── what an issue lacks to be Ready ──
    lack_criteria() { en: "acceptance criteria", pt: "critérios de aceitação" }
    lack_gwt(criterion) { en: "a criterion in Given/When/Then: \"{criterion}\"", pt: "critério em Dado/Quando/Então: «{criterion}»" }
    lack_story() { en: "As a / I want / So that", pt: "Como / Quero / Para" }
    lack_scope() { en: "file scope", pt: "âmbito de ficheiros" }
    lack_dep(key) { en: "dependency {key} Done", pt: "dependência {key} em Done" }
    lack_dep_gone(key) { en: "dependency {key} does not exist", pt: "dependência {key} não existe" }
    lack_blocked(why) { en: "open blocker: {why}", pt: "bloqueio em aberto: {why}" }
    lack_approval() { en: "a person's approval (Ready)", pt: "aprovação humana (Ready)" }
    not_ready_yet(missing) { en: "not Ready yet — missing: {missing}", pt: "ainda não está Ready — falta: {missing}" }

    // ── the start of a project born from a request (ADR-0024 N5) ──
    start_first(key, missing) {
        en: "{key} does not start yet: the project's start is not finished. Missing: {missing}. The card in the Co-Dev chat says how to solve each one",
        pt: "{key} ainda não começa: o arranque do projecto não está acabado. Falta: {missing}. O cartão na conversa do Co-Dev diz como resolver cada uma",
    }
    start_hold(missing) {
        en: "the project's start is not finished; missing: {missing}",
        pt: "o arranque do projecto não está acabado; falta: {missing}",
    }
    start_stack() { en: "the stack, in an ADR a person accepted", pt: "a stack, num ADR aceite por uma pessoa" }
    start_skeleton() { en: "a skeleton that builds", pt: "um esqueleto que compila" }
    start_checks() { en: "the mandatory checks saved in the Project", pt: "as verificações obrigatórias gravadas no Project" }
    start_commit() { en: "a commit with the skeleton and the decision", pt: "um commit com o esqueleto e a decisão" }
    start_passed() { en: "the checks passing on that commit", pt: "as verificações a passar nesse commit" }
    start_none() { en: "this project has no start to go through", pt: "este projecto não tem um arranque por fazer" }
    skeleton_title() { en: "Create the project's skeleton", pt: "Criar o esqueleto do projecto" }
    skeleton_what() {
        en: "Only the minimum that builds in the accepted stack, and one test. No product requirement is built here: this issue exists so that the mandatory checks have something to run on.",
        pt: "Só o mínimo que compila na stack aceite, e um teste. Nenhum requisito do produto se constrói aqui: esta issue existe para as verificações obrigatórias terem onde correr.",
    }
    skeleton_builds() {
        en: "Given a clean checkout, When the project is built, Then it builds with no errors",
        pt: "Dado um checkout limpo, Quando o projecto é compilado, Então compila sem erros",
    }
    skeleton_tests() {
        en: "Given a clean checkout, When the tests run, Then one test runs and passes",
        pt: "Dado um checkout limpo, Quando os testes correm, Então um teste corre e passa",
    }

    // ── a value the store does not know ──
    unknown_value(what, value, valid) { en: "unknown {what}: {value} (valid: {valid})", pt: "{what}: valor desconhecido {value} (válidos: {valid})" }
    what_kind() { en: "type", pt: "tipo" }
    what_method() { en: "method", pt: "método" }
    what_priority() { en: "priority", pt: "prioridade" }
    what_state() { en: "state", pt: "estado" }
    what_cos() { en: "class of service", pt: "classe de serviço" }
    what_sprint_state() { en: "sprint state", pt: "estado de sprint" }
    what_note() { en: "kind of note", pt: "tipo de nota" }
    unknown_wip_state(state) { en: "unknown state in the WIP limits: {state}", pt: "estado desconhecido no WIP: {state}" }

    // ── what does not exist ──
    no_issue(key) { en: "issue {key} does not exist", pt: "a issue {key} não existe" }
    no_sprint(id) { en: "sprint {id} does not exist", pt: "a sprint {id} não existe" }
    no_sprint_to_plan() { en: "there is no active or planned sprint", pt: "não há uma sprint activa nem planeada" }
    no_proposal() { en: "the proposal is no longer in the inbox", pt: "a proposta já não está na caixa de entrada" }
    review_not_reviewed(review, key) { en: "review {review} of {key} is not in the reviewed state", pt: "a revisão {review} de {key} não está revista" }

    review_not_waiting(review, key) { en: "review {review} of {key} is not waiting for a person's review", pt: "a revisão {review} de {key} não está à espera da revisão de uma pessoa" }
    no_such_sprint(id) { en: "there is no sprint {id}", pt: "não há a sprint {id}" }

    already_done(key) { en: "{key} is already done", pt: "{key} já está concluída" }
    already_returned(review, key) { en: "review {review} already returned {key}", pt: "a revisão {review} já devolveu {key}" }

    // ── the settings ──
    not_a_requirement(id) {
        en: "\"{id}\" is not a requirement of the specification (RF-n, RNF-n, RN-n or RT-n)",
        pt: "«{id}» não é um requisito da especificação (RF-n, RNF-n, RN-n ou RT-n)",
    }
    check_needs_both() { en: "each mandatory check has a name and a command", pt: "cada verificação obrigatória tem um nome e um comando" }
    check_too_long() {
        en: "a check's name has up to 60 characters and its command is one line of up to 500",
        pt: "o nome de uma verificação tem até 60 caracteres e o comando é uma linha até 500",
    }
    check_twice(name) { en: "there are two checks named \"{name}\"", pt: "há duas verificações com o nome «{name}»" }
    too_many_checks(max) { en: "at most {max} mandatory checks", pt: "no máximo {max} verificações obrigatórias" }
    bad_iteration() { en: "the iteration must have between 1 and 60 days", pt: "a iteração tem de ter entre 1 e 60 dias" }
    bad_key_prefix() { en: "the key prefix must have 1 to 8 letters or digits", pt: "o prefixo das chaves tem de ter 1 a 8 letras ou dígitos" }
    bad_budget() { en: "the budget is an amount in dollars, 0 or more", pt: "o orçamento é um valor em dólares, 0 ou mais" }
    bad_codevs(max) { en: "a sprint has 1 to {max} Co-Devs", pt: "uma sprint tem de 1 a {max} Co-Devs" }

    // ── issues, sprints, releases, notes ──
    issue_needs_title() { en: "the issue needs a title", pt: "a issue precisa de um título" }
    depends_on_itself() { en: "an issue does not depend on itself", pt: "uma issue não depende de si própria" }
    functional_needs_criteria(key) {
        en: "{key} has no acceptance criteria: the functional approval confirms them",
        pt: "{key} não tem critérios de aceitação: a aprovação funcional confirma-os",
    }
    functional_already(key, by) { en: "{key} already has the functional approval of {by}", pt: "{key} já tem a aprovação funcional de {by}" }
    revoke_needs_reason() { en: "withdrawing the functional approval needs a reason", pt: "retirar a aprovação funcional pede um motivo" }
    no_functional(key) { en: "{key} has no functional approval", pt: "{key} não tem aprovação funcional" }
    empty_comment() { en: "empty comment", pt: "comentário vazio" }
    empty_note() { en: "empty note", pt: "nota vazia" }
    sprint_needs() { en: "the sprint needs a name and an end after its start", pt: "a sprint precisa de nome e de um fim depois do início" }
    sprint_still_active(id) { en: "sprint {id} is still active: close it first", pt: "a sprint {id} ainda está activa: fecha-a primeiro" }
    release_needs_version() { en: "the release needs a version", pt: "a release precisa de uma versão" }
    release_exists(version) { en: "release {version} already exists", pt: "a release {version} já existe" }
    proposal_needs_title() { en: "the proposal needs a title", pt: "a proposta precisa de um título" }
    old_board_differs(what) {
        en: "the issues of the old board did not come out the same in the Project ({what}): nothing changed",
        pt: "as issues do quadro antigo não ficaram iguais no Project ({what}): nada mudou",
    }
    number_of_issues() { en: "number of issues", pt: "número de issues" }

    // ── delegating autonomy ──
    delegation_scope() { en: "a delegation is for an issue or a sprint", pt: "a delegação é de uma issue ou de uma sprint" }
    delegation_target() { en: "the delegation needs its issue or sprint", pt: "falta a issue ou a sprint da delegação" }
    unknown_action(action) { en: "unknown action: {action}", pt: "acção desconhecida: {action}" }
    action_twice(action) { en: "the action {action} is repeated", pt: "a acção {action} está repetida" }
    no_action() { en: "choose at least one action to delegate", pt: "escolhe pelo menos uma acção a delegar" }
    integrate_or_pr() {
        en: "integrating locally and opening a pull request exclude each other: choose one",
        pt: "integrar localmente e abrir um pull request excluem-se: escolhe um",
    }
    delegation_hours(max) { en: "a delegation lasts 1 to {max} hours (7 days)", pt: "uma delegação dura de 1 a {max} horas (7 dias)" }
    review_needs_provider() {
        en: "asking for the review on its own needs the reviewer's provider (Co-Dev's)",
        pt: "pedir a revisão sozinho precisa do provedor do revisor (o do Co-Dev)",
    }
    no_delegation(id) { en: "delegation #{id} does not exist", pt: "a delegação #{id} não existe" }
    delegation_over(id) { en: "delegation #{id} is no longer active", pt: "a delegação #{id} já não está activa" }

    // ── the board's file ──
    file_wrong_type(field) { en: "{field} is not of the expected type", pt: "{field} não tem o tipo esperado" }
    file_row_not_object(table) { en: "a row of {table} is not an object", pt: "uma linha de {table} não é um objecto" }
    file_unknown_field(table, field) { en: "{table} has an unknown field: {field}", pt: "{table} tem um campo desconhecido: {field}" }
    file_no_field(field, table) { en: "{field} is missing in a row of {table}", pt: "falta {field} numa linha de {table}" }
    file_not_ours() { en: "it is not a Project exported by dxtutor", pt: "não é um Project exportado pelo dxtutor" }
    file_newer() { en: "it was written by a newer version of dxtutor: update the app", pt: "foi escrito por uma versão mais nova do dxtutor: actualiza a app" }
    file_unknown_section(name) { en: "unknown section: {name}", pt: "secção desconhecida: {name}" }
    file_not_a_list(table) { en: "{table} is not a list", pt: "{table} não é uma lista" }
    file_bad_prefix(prefix) { en: "invalid prefix: {prefix}", pt: "prefixo inválido: {prefix}" }
    file_bad_checks() { en: "the mandatory checks are not well written", pt: "as verificações obrigatórias não estão bem escritas" }
    file_active_sprints() { en: "it has more than one active sprint", pt: "tem mais do que uma sprint activa" }
    file_bad_key(key) { en: "invalid issue key: {key}", pt: "chave de issue inválida: {key}" }
    file_bad_branch(key) { en: "{key}: invalid branch", pt: "{key}: ramo inválido" }
    file_bad_id(key) { en: "{key}: invalid id", pt: "{key}: id inválido" }
    file_id_twice(key, id) { en: "{key}: the id {id} belongs to another issue", pt: "{key}: o id {id} é o de outra issue" }
    file_bad_requirements(key) { en: "{key}: requirements not well written", pt: "{key}: requisitos mal escritos" }
    file_key_twice(key) { en: "{key} appears twice", pt: "{key} aparece duas vezes" }
    file_no_such_key(table, key) { en: "{table} mentions {key}, which does not exist", pt: "{table} fala de {key}, que não existe" }

    // ── incidents and accepted risks ──
    incident_needs_title() { en: "an incident needs a title", pt: "um incidente precisa de um título" }
    incident_severity() { en: "severity is SEV-1 to SEV-4", pt: "a severidade é de SEV-1 a SEV-4" }
    not_an_event() { en: "not an incident event", pt: "não é um evento de incidente" }
    say_what() { en: "say what", pt: "diz o quê" }
    check_not_run_reason() { en: "a check not run needs the reason it was not run", pt: "uma verificação que não correu precisa do motivo" }
    no_incident() { en: "no such incident", pt: "esse incidente não existe" }
    incident_resolved() { en: "the incident is resolved: add a note", pt: "o incidente está resolvido: acrescenta uma nota" }
    incident_cannot_go(from, to) { en: "{from} cannot go to {to}", pt: "{from} não pode passar a {to}" }
    resolving_needs_summary() { en: "resolving needs a summary of what happened", pt: "resolver precisa de um resumo do que aconteceu" }
    judge_after_mitigated() { en: "judge the top cause once the incident is mitigated", pt: "avalia a causa principal quando o incidente estiver mitigado" }
    cause_judged() { en: "the top cause was already judged", pt: "a causa principal já foi avaliada" }
    handover_recipient() { en: "handing over needs a recipient", pt: "passar o incidente precisa de um destinatário" }
    handover_reason() { en: "handing over needs a reason", pt: "passar o incidente precisa de um motivo" }
    risk_needs_reason() { en: "an accepted risk needs a reason", pt: "um risco aceite precisa de um motivo" }
    not_a_risk() { en: "not a finding, a drift or a security finding", pt: "não é um achado, um desvio nem um achado de segurança" }
}

#[cfg(test)]
mod tests {
    use super::super::lack::{listed, with_text, Lack};
    use tutor_text::{looks_portuguese, with, Lang};

    #[test]
    fn both_languages_say_the_same() {
        assert_eq!(tutor_text::check(super::ALL), Vec::<String>::new());
    }

    #[test]
    fn what_is_missing_keeps_its_code_and_changes_its_sentence() {
        let k = || "P-1".to_string();
        let all = [
            Lack::Criteria,
            Lack::Gwt("x".into()),
            Lack::Story,
            Lack::Scope,
            Lack::Dep(k()),
            Lack::DepGone(k()),
            Lack::Blocked("x".into()),
            Lack::DorItem("x".into()),
            Lack::Approval,
        ];
        let page = |lang| {
            with(lang, || {
                with_text(&all, serde_json::value::Serializer).unwrap()
            })
        };
        let (en, pt) = (page(Lang::En), page(Lang::PtAo));
        assert!(!looks_portuguese(&with(Lang::En, || listed(&all))));
        assert_eq!(en[4]["text"], "dependency P-1 Done");
        assert_eq!(pt[4]["text"], "dependência P-1 em Done");
        for (n, lack) in all.iter().enumerate() {
            assert_eq!(en[n]["code"], pt[n]["code"]);
            assert_eq!(en[n]["what"], pt[n]["what"]);
            // the activity keeps the code alone, and reads it back
            let kept = serde_json::to_value(lack).unwrap();
            assert!(kept.get("text").is_none());
            assert_eq!(&serde_json::from_value::<Lack>(kept).unwrap(), lack);
        }
    }
}
