//! What the activity of an issue says (ADR-0023 T4): kept as a code and its parameters, said in the interface's
//! language when it is read. What a person wrote (a comment, a reason) and what has no language (a sprint's id, a
//! commit's subject) stay plain text in the note.
//!
//! The note of the row also keeps the sentence in English, for what does not know the codes: an older app that
//! imports the board's file. Rows of before the codes have the note only, and it is shown as it was written.

use serde::{Deserialize, Serialize};
use tutor_text::Lang;

use super::backlog::Evidence;
use super::lack::{listed, Lack};
use super::{rule, ProjectError};

/// One thing the activity says. The names are stored: a variant is never renamed, and a new one is only added.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(
    tag = "code",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Said {
    // the work
    Integrated {
        target: String,
        commit: String,
    },
    IntegratedIn {
        target: String,
    },
    PullRequest {
        number: u64,
        branch: String,
        target: String,
        url: String,
    },
    CriteriaAnswered,
    CriteriaDone,
    TestsPassed,
    TestsFailed {
        summary: String,
    },
    TestsSentBack,
    NeedsHelp {
        attempts: u32,
        summary: String,
    },
    /// The review returned the issue to its Co-Dev (ADR-0021 R2).
    ReviewReturned {
        review: i64,
        round: u32,
        limit: u32,
        findings: String,
    },
    /// The same, past the last round.
    ReviewStillFinds {
        review: i64,
        findings: String,
    },
    ReviewSentBack,
    ReviewNeedsHelp {
        limit: u32,
    },
    /// The review a person gave in the reviewer's place (ADR-0021 R3).
    PersonApproved {
        review: i64,
    },
    PersonRefused {
        review: i64,
        why: String,
    },
    /// An issue opened from a finding.
    FromReview {
        review: i64,
        origin: String,
    },
    /// It did not move on, and why.
    StaysIn {
        state: String,
        why: Vec<Said>,
    },
    // the issue
    Edited {
        fields: Vec<Field>,
    },
    ApprovalFell,
    ReadyFromBacklog,
    FromInbox {
        source: String,
    },
    ImportedDone {
        evidence: Evidence,
    },
    OldBoard {
        id: String,
    },
    /// `to`: the sprint, or the backlog.
    CarriedOver {
        from: String,
        to: Option<String>,
    },
    // the rules of the flow
    Exception {
        rules: Vec<String>,
        reason: String,
    },
    OneStep {
        key: String,
        from: String,
        to: String,
    },
    BlockedBy {
        key: String,
        why: String,
    },
    WipFull {
        state: String,
        limit: u32,
        count: u32,
    },
    Expedite {
        state: String,
        limit: u32,
        count: u32,
    },
    NotReady {
        key: String,
        missing: Vec<Lack>,
    },
    NotDone {
        key: String,
        criteria: u32,
        items: u32,
    },
    /// `red`: a test run failed, but its tests are not in the accepted changes.
    NoTestFirst {
        key: String,
        red: bool,
    },
    OverCapacity {
        sprint: String,
        capacity: u32,
        total: u32,
    },
    DodUnanswered {
        items: Vec<String>,
    },
}

/// What an edit changed.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum Field {
    Title,
    Kind,
    Priority,
    Estimate { from: Option<u32>, to: Option<u32> },
    Assignee,
    Pair,
    Epic,
    Component,
    Cos,
    StoryAs,
    StoryWant,
    StorySo,
    Scope,
    Requirements,
    Budget,
    Deps,
    Dor,
    Ready,
    NotReady,
    Description,
    Dod,
    Acceptance,
}

impl Field {
    fn text(&self) -> String {
        let pts = |v: &Option<u32>| v.map_or("–".to_string(), |n| n.to_string());
        match self {
            Field::Title => text::title(),
            Field::Kind => text::kind(),
            Field::Priority => text::priority(),
            Field::Estimate { from, to } => text::estimate(pts(from), pts(to)),
            Field::Assignee => text::assignee(),
            Field::Pair => text::pair(),
            Field::Epic => text::epic(),
            Field::Component => text::component(),
            Field::Cos => text::cos(),
            Field::StoryAs => text::story_as(),
            Field::StoryWant => text::story_want(),
            Field::StorySo => text::story_so(),
            Field::Scope => text::scope(),
            Field::Requirements => text::requirements(),
            Field::Budget => text::budget(),
            Field::Deps => text::deps(),
            Field::Dor => "DoR".into(),
            Field::Ready => text::ready(),
            Field::NotReady => text::not_ready_any_more(),
            Field::Description => text::description(),
            Field::Dod => "DoD".into(),
            Field::Acceptance => text::acceptance(),
        }
    }
}

impl Said {
    /// The sentence, in the interface's language.
    pub fn text(&self) -> String {
        match self {
            Said::Integrated { target, commit } => text::integrated(target, commit),
            Said::IntegratedIn { target } => text::integrated_in(target),
            Said::PullRequest {
                number,
                branch,
                target,
                url,
            } => text::pull_request(number, branch, target, url),
            Said::CriteriaAnswered => text::criteria_answered(),
            Said::CriteriaDone => text::criteria_done(),
            Said::TestsPassed => text::tests_passed(),
            Said::TestsFailed { summary } => text::tests_failed(summary),
            Said::TestsSentBack => text::tests_sent_back(),
            Said::NeedsHelp { attempts, summary } => text::needs_help(attempts, summary),
            Said::ReviewReturned {
                review,
                round,
                limit,
                findings,
            } => text::review_returned(review, round, limit, findings),
            Said::ReviewStillFinds { review, findings } => {
                text::review_still_finds(review, findings)
            }
            Said::ReviewSentBack => text::review_sent_back(),
            Said::ReviewNeedsHelp { limit } => text::review_needs_help(limit),
            Said::PersonApproved { review } => text::person_approved(review),
            Said::PersonRefused { review, why } => text::person_refused(review, why),
            Said::FromReview { review, origin } => text::from_review(review, origin),
            Said::StaysIn { state, why } => text::stays_in(state, say(why)),
            Said::Edited { fields } => {
                let f: Vec<String> = fields.iter().map(Field::text).collect();
                f.join(", ")
            }
            Said::ApprovalFell => text::approval_fell(),
            Said::FromInbox { source } => text::from_inbox(source),
            Said::ReadyFromBacklog => text::ready_from_backlog(),
            Said::ImportedDone { evidence } => {
                let lang = match tutor_text::current() {
                    Lang::PtAo => "pt",
                    Lang::En => "en",
                };
                text::imported_done(super::backlog::evidence_text(evidence, lang))
            }
            Said::OldBoard { id } => text::old_board(id),
            Said::CarriedOver { from, to } => {
                text::carried_over(from, to.as_deref().unwrap_or("backlog"))
            }
            Said::Exception { rules, reason } => text::exception(rules.join(", "), reason),
            Said::OneStep { key, from, to } => text::one_step(key, from, to),
            Said::BlockedBy { key, why } => text::blocked_by(key, why),
            Said::WipFull {
                state,
                limit,
                count,
            } => text::wip_full(state, limit, count),
            Said::Expedite {
                state,
                limit,
                count,
            } => text::expedite(state, count, limit),
            Said::NotReady { key, missing } if missing.is_empty() => text::not_ready(key),
            Said::NotReady { key, missing } => text::not_ready_missing(key, listed(missing)),
            Said::NotDone {
                key,
                criteria,
                items,
            } => text::not_done(key, criteria, items),
            Said::NoTestFirst { key, red: false } => text::no_red_run(key),
            Said::NoTestFirst { key, red: true } => text::red_run_elsewhere(key),
            Said::OverCapacity {
                sprint,
                capacity,
                total,
            } => text::over_capacity(sprint, capacity, total),
            Said::DodUnanswered { items } => text::dod_unanswered(items.join(", ")),
        }
    }
}

fn say(said: &[Said]) -> String {
    let v: Vec<String> = said.iter().map(Said::text).collect();
    v.join("; ")
}

/// A rule a change breaks: `code` is the [`ProjectError`]'s, and `said` the sentence, for the error and the activity.
#[derive(Clone, Debug)]
pub(super) struct Broken {
    pub code: &'static str,
    pub said: Said,
}

impl Broken {
    pub fn error(&self) -> ProjectError {
        rule(self.code, self.said.text())
    }
}

/// The note of an activity row: plain text, or what is said by code.
pub(super) struct Note {
    text: String,
    said: Vec<Said>,
}

impl Note {
    /// The columns `note` and `said` (`None`: plain text).
    pub fn columns(&self) -> (String, Option<String>) {
        if self.said.is_empty() {
            return (self.text.clone(), None);
        }
        (
            tutor_text::with(Lang::En, || say(&self.said)),
            serde_json::to_string(&self.said).ok(),
        )
    }
}

impl From<&str> for Note {
    fn from(t: &str) -> Self {
        Note {
            text: t.into(),
            said: vec![],
        }
    }
}
impl From<Vec<Said>> for Note {
    fn from(said: Vec<Said>) -> Self {
        Note {
            text: String::new(),
            said,
        }
    }
}
impl From<Said> for Note {
    fn from(s: Said) -> Self {
        vec![s].into()
    }
}

/// The codes of a row. Empty for a row of before them, and for what this version cannot read: the note is shown.
pub(super) fn read(said: Option<&str>) -> Vec<Said> {
    said.and_then(|s| serde_json::from_str(s).ok())
        .unwrap_or_default()
}

/// What to show for a row.
pub(super) fn shown(said: &[Said], note: String) -> String {
    if said.is_empty() {
        note
    } else {
        say(said)
    }
}

/// The summary of a `tests` row that failed. The rows of before the codes say it in the note, in Portuguese.
pub(super) fn failed_tests(said: &[Said], note: &str) -> Option<String> {
    if said.is_empty() {
        let rest = note.strip_prefix("os testes falharam")?;
        return Some(rest.trim_start_matches(": ").to_string());
    }
    said.iter().find_map(|s| match s {
        Said::TestsFailed { summary } => Some(summary.clone()),
        _ => None,
    })
}

mod text {
    tutor_text::texts! {
        // ── the work ──
        integrated(target, commit) { en: "integrated into {target} ({commit})", pt: "integrada em {target} ({commit})" }
        integrated_in(target) { en: "integrated into {target}", pt: "integrada em {target}" }
        pull_request(number, branch, target, url) {
            en: "pull request #{number} opened: {branch} → {target} ({url})",
            pt: "pull request #{number} aberto: {branch} → {target} ({url})",
        }
        criteria_answered() { en: "Co-Dev answered the criteria", pt: "o Co-Dev respondeu aos critérios" }
        criteria_done() { en: "criteria answered (RF-B06)", pt: "critérios respondidos (RF-B06)" }
        tests_passed() { en: "the tests passed", pt: "os testes passaram" }
        tests_failed(summary) { en: "the tests failed: {summary}", pt: "os testes falharam: {summary}" }
        tests_sent_back() { en: "tests failed (RF-B07)", pt: "testes falharam (RF-B07)" }
        needs_help(attempts, summary) {
            en: "needs help: the tests failed {attempts} times — {summary}",
            pt: "precisa de ajuda: os testes falharam {attempts} vezes — {summary}",
        }
        review_returned(review, round, limit, findings) {
            en: "review {review} returned the issue to the Co-Dev (round {round} of {limit}):\n{findings}",
            pt: "a revisão {review} devolveu a issue ao Co-Dev (volta {round} de {limit}):\n{findings}",
        }
        review_still_finds(review, findings) {
            en: "review {review} found serious defects again:\n{findings}",
            pt: "a revisão {review} encontrou defeitos graves outra vez:\n{findings}",
        }
        review_sent_back() { en: "serious defects in the review", pt: "defeitos graves na revisão" }
        review_needs_help(limit) {
            en: "needs help: the reviewer still finds serious defects after {limit} rounds",
            pt: "precisa de ajuda: o revisor ainda encontra defeitos graves depois de {limit} voltas",
        }
        person_approved(review) { en: "reviewed review {review} in the reviewer's place: approved", pt: "reviu a revisão {review} no lugar do revisor: aprovada" }
        person_refused(review, why) { en: "reviewed review {review} in the reviewer's place: not approved ({why})", pt: "reviu a revisão {review} no lugar do revisor: não aprovada ({why})" }
        from_review(review, origin) { en: "found by review {review} of {origin}", pt: "achado da revisão {review} de {origin}" }
        stays_in(state, why) { en: "stays in \"{state}\": {why}", pt: "fica em «{state}»: {why}" }

        // ── the issue ──
        approval_fell() {
            en: "the acceptance criteria changed: the functional approval no longer stands",
            pt: "os critérios de aceitação mudaram: a aprovação funcional caiu",
        }
        from_inbox(source) { en: "accepted from the inbox ({source})", pt: "aceite da caixa de entrada ({source})" }
        ready_from_backlog() {
            en: "ready (DoR) — approved when the Project was created from the backlog",
            pt: "pronta (DoR) — aprovada ao criar o Project a partir do backlog",
        }
        imported_done(evidence) {
            en: "imported as already done, from the backlog — {evidence}",
            pt: "importada como já feita, a partir do backlog — {evidence}",
        }
        old_board(id) { en: "old Tasks board ({id})", pt: "quadro Tasks antigo ({id})" }
        carried_over(from, to) { en: "carried over from {from} to {to}", pt: "transitou da {from} para {to}" }

        // ── what an edit changed ──
        title() { en: "title", pt: "título" }
        kind() { en: "type", pt: "tipo" }
        priority() { en: "priority", pt: "prioridade" }
        estimate(from, to) { en: "estimate {from} → {to}", pt: "estimativa {from} → {to}" }
        assignee() { en: "assignee", pt: "responsável" }
        pair() { en: "pair", pt: "par" }
        epic() { en: "epic", pt: "épico" }
        component() { en: "component", pt: "componente" }
        cos() { en: "class of service", pt: "classe de serviço" }
        story_as() { en: "as a", pt: "como" }
        story_want() { en: "I want", pt: "quero" }
        story_so() { en: "so that", pt: "para" }
        scope() { en: "scope", pt: "âmbito" }
        requirements() { en: "requirements", pt: "requisitos" }
        budget() { en: "budget", pt: "orçamento" }
        deps() { en: "dependencies", pt: "dependências" }
        ready() { en: "ready (DoR)", pt: "pronta (DoR)" }
        not_ready_any_more() { en: "not ready", pt: "não pronta" }
        description() { en: "description", pt: "descrição" }
        acceptance() { en: "acceptance criteria", pt: "critérios de aceitação" }

        // ── the rules of the flow ──
        exception(rules, reason) { en: "override ({rules}): {reason}", pt: "excepção ({rules}): {reason}" }
        one_step(key, from, to) {
            en: "{key} only moves one step at a time ({from} → {to})",
            pt: "{key} só anda um passo de cada vez ({from} → {to})",
        }
        blocked_by(key, why) { en: "{key} is blocked: {why}", pt: "{key} está bloqueada: {why}" }
        wip_full(state, limit, count) {
            en: "the WIP limit of \"{state}\" is {limit} and it already has {count}",
            pt: "o limite de WIP de «{state}» é {limit} e já há {count}",
        }
        expedite(state, count, limit) {
            en: "expedite over the WIP limit of \"{state}\" ({count}/{limit})",
            pt: "expedite acima do limite de WIP de «{state}» ({count}/{limit})",
        }
        not_ready(key) {
            en: "{key} does not meet the Definition of Ready yet",
            pt: "{key} ainda não cumpre a Definition of Ready",
        }
        not_ready_missing(key, missing) {
            en: "{key} does not meet the Definition of Ready yet (missing: {missing})",
            pt: "{key} ainda não cumpre a Definition of Ready (falta: {missing})",
        }
        not_done(key, criteria, items) {
            en: "{key} does not meet the Definition of Done (criteria not met: {criteria}, DoD items not ticked: {items})",
            pt: "{key} não cumpre a Definition of Done ({criteria} critério(s) por cumprir, {items} item(ns) da DoD por marcar)",
        }
        no_red_run(key) {
            en: "{key}: no proof of test-first: no run_tests failed before the implementation (with only tests changed)",
            pt: "{key}: sem prova de test-first: nenhum run_tests falhou antes da implementação (com só testes alterados)",
        }
        red_run_elsewhere(key) {
            en: "{key}: no proof of test-first: the tests of the red run_tests are not in the accepted changes",
            pt: "{key}: sem prova de test-first: os testes do run_tests vermelho não estão nas alterações aceites",
        }
        over_capacity(sprint, capacity, total) {
            en: "the capacity of \"{sprint}\" is {capacity} points and it would have {total}",
            pt: "a capacidade de «{sprint}» é {capacity} pontos e ficaria com {total}",
        }
        dod_unanswered(items) { en: "the DoD was left unanswered: {items}", pt: "a DoD ficou por responder: {items}" }
    }
}

#[cfg(test)]
mod tests;
