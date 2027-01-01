//! The project's workflows (ADR-0022, W7): `.dxtutor/workflow.json`, the drawing the agents follow. A project may have
//! several, each for some kinds of issue, and one is the usual one. Everything here is pure: reading, checking,
//! choosing the workflow of an issue, simulating it, and the text an agent gets.
//!
//! A drawing opens no gate: [`problems`] refuses a way from «code» to «integrate» without the checks and the review, a
//! loop without a limit and a step without a way out; and no step carries a command.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

pub const FILE: &str = ".dxtutor/workflow.json";
pub const VERSION: u32 = 1;
const MAX_WORKFLOWS: usize = 12;
const MAX_STEPS: usize = 24;
const MAX_TEXT: usize = 600;
/// A review or a check sends the work back at most this many times.
pub const MAX_RETURNS: u8 = 2;
pub const MAX_AGENTS: u8 = 8;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct File {
    pub version: u32,
    /// the id of the usual workflow: a request without an issue, and the kinds no other one takes
    pub default: String,
    pub workflows: Vec<Workflow>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Workflow {
    pub id: String,
    pub name: String,
    /// when to use it, for the person
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub description: String,
    /// the kinds of issue it is for (`story`, `task`, `bug`, `spike`); empty: only when it is the usual one
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub kinds: Vec<String>,
    pub steps: Vec<Step>,
    pub links: Vec<Link>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    Specify,
    Sprint,
    Code,
    Pair,
    Verify,
    Review,
    Integrate,
    Person,
    End,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Step {
    pub id: String,
    pub kind: Kind,
    pub title: String,
    /// what is particular to this project in this step (text for the agent and the person; never a command to run)
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub note: String,
    /// `code`: agents at the same time; `sprint`: how many issues enter
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub count: Option<u8>,
    /// `verify`, `review`: how many times the work may go back
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub returns: Option<u8>,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum On {
    #[default]
    Success,
    Rejected,
    Blocked,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Link {
    pub from: String,
    pub to: String,
    #[serde(default)]
    pub on: On,
}

pub mod text {
    tutor_text::texts! {
        version(v) { en: "version must be {v}", pt: "a versão tem de ser {v}" }
        how_many(n) { en: "there must be 1 to {n} workflows", pt: "tem de haver entre 1 e {n} workflows" }
        no_default(id) { en: "default \"{id}\" is not one of the workflows", pt: "o habitual «{id}» não é um dos workflows" }
        same_id(id) { en: "two workflows have the id \"{id}\"", pt: "dois workflows têm o id «{id}»" }
        no_kind(w, k, all) { en: "{w}: \"{k}\" is not a kind of issue ({all})", pt: "{w}: «{k}» não é um tipo de issue ({all})" }
        two_for(a, b, k) { en: "{a} and {b} are both for \"{k}\": only one can be", pt: "{a} e {b} são os dois para «{k}»: só um pode ser" }
        bad_id() { en: "an id has lower-case letters, digits and hyphens", pt: "um id leva letras minúsculas, algarismos e hífenes" }
        no_name() { en: "it needs a name", pt: "falta-lhe o nome" }
        steps(n) { en: "it must have 1 to {n} steps", pt: "tem de ter entre 1 e {n} passos" }
        long(n) { en: "a text passes {n} characters", pt: "um texto passa os {n} caracteres" }
        step_id(id) { en: "step id \"{id}\" is repeated or not valid", pt: "o id de passo «{id}» está repetido ou não é válido" }
        no_title(id) { en: "step \"{id}\" needs a title", pt: "falta o título do passo «{id}»" }
        step_long(id, n) { en: "a text of \"{id}\" passes {n} characters", pt: "um texto de «{id}» passa os {n} caracteres" }
        no_count(s) { en: "\"{s}\" takes no count (only code and sprint do)", pt: "«{s}» não leva quantidade (só o código e a sprint levam)" }
        count(s, n) { en: "the count of \"{s}\" goes from 1 to {n}", pt: "a quantidade de «{s}» vai de 1 a {n}" }
        returns(s, n) { en: "returns of \"{s}\": only verify and review have it, up to {n}", pt: "voltas de «{s}»: só a verificação e a revisão as têm, até {n}" }
        lost_link(a, b) { en: "a link goes from \"{a}\" to \"{b}\", and one of them does not exist", pt: "uma ligação vai de «{a}» para «{b}», e um deles não existe" }
        two_links(s) { en: "\"{s}\" has two links for the same result", pt: "«{s}» tem duas ligações para o mesmo resultado" }
        after_end(s) { en: "\"{s}\" is an end: nothing follows it", pt: "«{s}» é um fim: nada vem depois" }
        rejects(s) { en: "\"{s}\" rejects nothing: only verify, review, integrate and person do", pt: "«{s}» não recusa nada: só a verificação, a revisão, a integração e a pessoa recusam" }
        one_start() { en: "it must begin in one step that reaches all the others, and only a rejection may go back to it", pt: "tem de começar num passo que chegue a todos os outros, e só uma recusa pode voltar a ele" }
        no_exit(s) { en: "\"{s}\" has no way out by success", pt: "«{s}» não tem saída quando corre bem" }
        endless(s) { en: "there is a loop without a limit through \"{s}\": only a rejection may go back", pt: "há um ciclo sem limite que passa por «{s}»: só uma recusa pode voltar atrás" }
        unguarded(a, b) { en: "\"{a}\" gets to \"{b}\" without a verify and a review in between", pt: "«{a}» chega a «{b}» sem uma verificação e uma revisão pelo meio" }
    }
}

impl Workflow {
    fn step(&self, id: &str) -> Option<&Step> {
        self.steps.iter().find(|s| s.id == id)
    }

    fn next(&self, id: &str, on: On) -> Option<&str> {
        self.links
            .iter()
            .find(|l| l.from == id && l.on == on)
            .map(|l| l.to.as_str())
    }

    /// Where the work begins: only a rejection may come back to it, and every step is reached from it.
    fn start(&self) -> Option<&Step> {
        self.steps.iter().find(|s| {
            !self
                .links
                .iter()
                .any(|l| l.to == s.id && l.on != On::Rejected)
                && self.reached(&s.id) == self.steps.len()
        })
    }

    fn reached(&self, from: &str) -> usize {
        let mut seen = BTreeSet::from([from]);
        let mut todo = vec![from];
        while let Some(at) = todo.pop() {
            for l in self.links.iter().filter(|l| l.from == at) {
                if seen.insert(&l.to) {
                    todo.push(&l.to);
                }
            }
        }
        seen.len()
    }

    /// The steps from the start, by success.
    pub fn path(&self) -> Vec<&Step> {
        let mut out: Vec<&Step> = vec![];
        let mut at = self.start();
        while let Some(s) = at {
            if out.iter().any(|x| x.id == s.id) {
                break;
            }
            out.push(s);
            at = self.next(&s.id, On::Success).and_then(|n| self.step(n));
        }
        out
    }
}

fn id_ok(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 40
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}

/// What is wrong with the file, in words a model or a person can act on. Empty: it can be used.
pub fn problems(f: &File) -> Vec<String> {
    let mut out = vec![];
    if f.version != VERSION {
        out.push(text::version(VERSION));
    }
    if f.workflows.is_empty() || f.workflows.len() > MAX_WORKFLOWS {
        out.push(text::how_many(MAX_WORKFLOWS));
    }
    if !f.workflows.iter().any(|w| w.id == f.default) {
        out.push(text::no_default(&f.default));
    }
    let mut ids = BTreeSet::new();
    let mut taken: BTreeMap<&str, &str> = BTreeMap::new();
    for w in &f.workflows {
        if !ids.insert(&w.id) {
            out.push(text::same_id(&w.id));
        }
        for k in &w.kinds {
            if !super::KINDS.contains(&k.as_str()) {
                out.push(text::no_kind(&w.id, k, super::KINDS.join(", ")));
            } else if let Some(other) = taken.insert(k, &w.id).filter(|o| *o != w.id) {
                out.push(text::two_for(&w.id, other, k));
            }
        }
        out.extend(
            workflow_problems(w)
                .into_iter()
                .map(|p| format!("{}: {p}", w.id)),
        );
    }
    out
}

fn workflow_problems(w: &Workflow) -> Vec<String> {
    let mut out = vec![];
    if !id_ok(&w.id) {
        out.push(text::bad_id());
    }
    if w.name.trim().is_empty() {
        out.push(text::no_name());
    }
    if w.steps.is_empty() || w.steps.len() > MAX_STEPS {
        out.push(text::steps(MAX_STEPS));
        return out;
    }
    let long = |t: &str| t.chars().count() > MAX_TEXT;
    if long(&w.name) || long(&w.description) {
        out.push(text::long(MAX_TEXT));
    }
    let mut ids = BTreeSet::new();
    for s in &w.steps {
        if !id_ok(&s.id) || !ids.insert(s.id.as_str()) {
            out.push(text::step_id(&s.id));
        }
        if s.title.trim().is_empty() {
            out.push(text::no_title(&s.id));
        }
        if long(&s.title) || long(&s.note) {
            out.push(text::step_long(&s.id, MAX_TEXT));
        }
        let max = match s.kind {
            Kind::Code => MAX_AGENTS,
            Kind::Sprint => 50,
            _ => 0,
        };
        if s.count.is_some_and(|n| n == 0 || n > max) {
            out.push(match max {
                0 => text::no_count(&s.title),
                _ => text::count(&s.title, max),
            });
        }
        let returns = matches!(s.kind, Kind::Verify | Kind::Review);
        if s.returns.is_some_and(|n| !returns || n > MAX_RETURNS) {
            out.push(text::returns(&s.title, MAX_RETURNS));
        }
    }
    let mut pairs = BTreeSet::new();
    for l in &w.links {
        let (Some(from), Some(_)) = (w.step(&l.from), w.step(&l.to)) else {
            out.push(text::lost_link(&l.from, &l.to));
            continue;
        };
        if !pairs.insert((l.from.as_str(), l.on)) {
            out.push(text::two_links(&from.title));
        }
        if from.kind == Kind::End {
            out.push(text::after_end(&from.title));
        }
        let judges = matches!(
            from.kind,
            Kind::Verify | Kind::Review | Kind::Person | Kind::Integrate
        );
        if l.on == On::Rejected && !judges {
            out.push(text::rejects(&from.title));
        }
    }
    if !out.is_empty() {
        return out; // what follows walks the drawing
    }
    if w.start().is_none() {
        out.push(text::one_start());
        return out;
    }
    for s in &w.steps {
        if s.kind != Kind::End && w.next(&s.id, On::Success).is_none() {
            out.push(text::no_exit(&s.title));
        }
    }
    // a loop is only allowed through a rejection, which has a limit (or a person)
    let mut done = BTreeSet::new();
    for s in &w.steps {
        let mut seen = vec![s.id.as_str()];
        if loops(w, &mut seen, &mut done) {
            out.push(text::endless(&s.title));
            break;
        }
    }
    for s in w
        .steps
        .iter()
        .filter(|s| matches!(s.kind, Kind::Code | Kind::Pair))
    {
        if let Some(i) = unguarded(w, s) {
            out.push(text::unguarded(&s.title, i));
        }
    }
    out
}

fn loops<'a>(w: &'a Workflow, seen: &mut Vec<&'a str>, done: &mut BTreeSet<&'a str>) -> bool {
    let at = seen[seen.len() - 1];
    if done.contains(at) {
        return false;
    }
    for l in w
        .links
        .iter()
        .filter(|l| l.from == at && l.on != On::Rejected)
    {
        if seen.contains(&l.to.as_str()) {
            return true;
        }
        seen.push(&l.to);
        if loops(w, seen, done) {
            return true;
        }
        seen.pop();
    }
    done.insert(at);
    false
}

/// The integration step some way reaches from `code` without the checks and the review after the last code.
fn unguarded<'a>(w: &'a Workflow, code: &'a Step) -> Option<&'a str> {
    let mut todo = vec![(code.id.as_str(), false, false)];
    let mut seen = BTreeSet::new();
    while let Some((id, verified, reviewed)) = todo.pop() {
        for l in w.links.iter().filter(|l| l.from == id) {
            let to = w.step(&l.to)?;
            // only a success says that the check passed
            let from = w.step(id)?.kind;
            let ok = l.on == On::Success;
            let v = verified || (ok && from == Kind::Verify);
            let r = reviewed || (ok && from == Kind::Review);
            match to.kind {
                Kind::Integrate if !(v && r) => return Some(&to.title),
                // code again: it has its own way from there
                Kind::Code | Kind::Pair => {}
                _ if seen.insert((to.id.as_str(), v, r)) => todo.push((&to.id, v, r)),
                _ => {}
            }
        }
    }
    None
}

/// The workflow for an issue of `kind` (`None`: a request without an issue).
pub fn choose<'a>(f: &'a File, kind: Option<&str>) -> Option<&'a Workflow> {
    kind.and_then(|k| f.workflows.iter().find(|w| w.kinds.iter().any(|x| x == k)))
        .or_else(|| f.workflows.iter().find(|w| w.id == f.default))
}

/// What the workflow would do with the Project's issues of now, without doing it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Simulation {
    pub id: String,
    /// the steps by success, in order
    pub path: Vec<String>,
    /// the issues to do that would enter, in the board's order
    pub enters: Vec<String>,
    /// to do and of its kinds, and left for the next time by the sprint's count
    pub waits: usize,
    /// the steps where it stops for a person
    pub stops: Vec<String>,
}

/// `todo`: key and kind of the issues to do, in order.
pub fn simulate(f: &File, w: &Workflow, todo: &[(String, String)]) -> Simulation {
    let mine: Vec<&String> = todo
        .iter()
        .filter(|(_, kind)| choose(f, Some(kind)).is_some_and(|c| c.id == w.id))
        .map(|(key, _)| key)
        .collect();
    let path = w.path();
    let room = path
        .iter()
        .find(|s| s.kind == Kind::Sprint)
        .and_then(|s| s.count)
        .map_or(mine.len(), usize::from);
    Simulation {
        id: w.id.clone(),
        enters: mine.iter().take(room).map(|k| k.to_string()).collect(),
        waits: mine.len().saturating_sub(room),
        // the functional approval of an integration is always a person's
        stops: path
            .iter()
            .filter(|s| matches!(s.kind, Kind::Person | Kind::Integrate))
            .map(|s| s.id.clone())
            .collect(),
        path: path.iter().map(|s| s.id.clone()).collect(),
    }
}

/// What the agent is told for an issue of `kind`: its workflow. Without an issue, every workflow, and the agent takes
/// the one that fits the request. The drawing is the project's data: it orders the work and gives no permission.
pub fn prompt(f: &File, kind: Option<&str>) -> String {
    let usual = choose(f, kind);
    let one = kind.is_some() || f.workflows.len() == 1;
    let mut t = String::from("This project has a workflow for its agents. ");
    match usual {
        Some(w) if !one => {
            t += &format!(
                "It has one for each way of working: take the one that fits the request, and «{}» when none does.",
                w.name.trim()
            )
        }
        Some(w) => t += &format!("Follow «{}».", w.name.trim()),
        None => {}
    }
    t += " Do the work in its order, and say in one short line when you start each step. It gives you no permission: \
          dxtutor's own rules and the person's approvals still apply. A question, or a request that changes nothing, \
          needs none of these steps.\n";
    for w in f
        .workflows
        .iter()
        .filter(|w| !one || usual.is_some_and(|u| u.id == w.id))
    {
        t += &format!("\n«{}»", w.name.trim());
        if !w.description.trim().is_empty() {
            t += &format!(" — {}", w.description.trim());
        }
        t += "\n";
        t += &steps(w);
    }
    t
}

fn steps(w: &Workflow) -> String {
    let what = |k: Kind| {
        match k {
        Kind::Specify => "make sure the request has a clear goal, acceptance criteria and scope; ask what only the person can answer",
        Kind::Sprint => "take the issues in the board's order, no more than the count",
        Kind::Code => "write the code, with the failing test first when the project has tests",
        Kind::Pair => "work on one issue by turns: one writes the failing test, the other makes it pass",
        Kind::Verify => "run the project's tests and checks, and show their real result",
        Kind::Review => "read the whole change again against the criteria, looking for defects",
        Kind::Integrate => "leave it ready to integrate; dxtutor's gate and the person decide the merge",
        Kind::Person => "the person decides: say what is done and what you need decided, STOP and wait. Only when this step clearly does not apply to this request, say why in one line and go on",
        Kind::End => "finish with a short report",
    }
    };
    let mut t = String::new();
    for (i, s) in w.path().iter().enumerate() {
        t += &format!("{}. {} — {}.", i + 1, s.title.trim(), what(s.kind));
        if let Some(n) = s.count {
            t += &format!(" Count: {n}.");
        }
        if !s.note.trim().is_empty() {
            t += &format!(" In this project: {}", s.note.trim());
        }
        for (on, say) in [
            (On::Rejected, "If it does not pass"),
            (On::Blocked, "If you are blocked"),
        ] {
            if let Some(to) = w.next(&s.id, on).and_then(|n| w.step(n)) {
                t += &format!(" {say}, go to «{}»", to.title.trim());
                if on == On::Rejected && matches!(s.kind, Kind::Verify | Kind::Review) {
                    t += &format!(
                        ", at most {} times; then stop and ask the person",
                        s.returns.unwrap_or(MAX_RETURNS)
                    );
                }
                t += ".";
            }
        }
        t += "\n";
    }
    t
}

/// Three to start from: a feature, a bug, and a change to the infrastructure.
pub fn templates(pt: bool) -> File {
    let l = |en: &'static str, p: &'static str| if pt { p } else { en };
    let step = |id: &str, kind, title: &str, note: &str| Step {
        id: id.into(),
        kind,
        title: title.into(),
        note: note.into(),
        count: None,
        returns: matches!(kind, Kind::Verify | Kind::Review).then_some(MAX_RETURNS),
    };
    let link = |from: &str, to: &str, on| Link {
        from: from.into(),
        to: to.into(),
        on,
    };
    let make = |id: &str,
                name: &str,
                description: &str,
                kinds: &[&str],
                steps: Vec<Step>,
                back: &[(&str, &str)]| {
        let mut links: Vec<Link> = steps
            .windows(2)
            .map(|p| link(&p[0].id, &p[1].id, On::Success))
            .collect();
        links.extend(back.iter().map(|(a, b)| link(a, b, On::Rejected)));
        Workflow {
            id: id.into(),
            name: name.into(),
            description: description.into(),
            kinds: kinds.iter().map(|k| k.to_string()).collect(),
            steps,
            links,
        }
    };
    use Kind::*;
    File {
        version: VERSION,
        default: "feature".into(),
        workflows: vec![
            make(
                "feature",
                l("Feature", "Funcionalidade"),
                l("New behaviour, from the requirement to the delivery.", "Comportamento novo, do requisito à entrega."),
                &["story", "task"],
                vec![
                    step("specify", Specify, l("Specify", "Especificar"), ""),
                    step("code", Code, l("Write the code", "Escrever o código"), ""),
                    step("verify", Verify, l("Run the checks", "Correr as verificações"), ""),
                    step("review", Review, l("Review", "Rever"), ""),
                    step("integrate", Integrate, l("Integrate", "Integrar"), ""),
                    step("end", End, l("Done", "Feito"), ""),
                ],
                &[("verify", "code"), ("review", "code")],
            ),
            make(
                "bug",
                l("Bug fix", "Correcção de um bug"),
                l("Reproduce first, then fix the cause.", "Reproduzir primeiro, corrigir a causa depois."),
                &["bug"],
                vec![
                    step("reproduce", Specify, l("Reproduce", "Reproduzir"), l("Write a test that fails because of the bug, before changing the code.", "Escrever um teste que falha por causa do bug, antes de mexer no código.")),
                    step("fix", Code, l("Fix the cause", "Corrigir a causa"), l("The smallest change that fixes the cause, not the symptom.", "A menor mudança que corrige a causa, não o sintoma.")),
                    step("verify", Verify, l("Run the checks", "Correr as verificações"), l("The new test passes, and so do the others.", "O teste novo passa, e os outros também.")),
                    step("review", Review, l("Review", "Rever"), ""),
                    step("integrate", Integrate, l("Integrate", "Integrar"), ""),
                    step("end", End, l("Done", "Feito"), ""),
                ],
                &[("verify", "fix"), ("review", "fix")],
            ),
            make(
                "infrastructure",
                l("Infrastructure change", "Mudança de infra-estrutura"),
                l("Terraform, Kubernetes, pipelines: a person sees the plan before anything is applied.", "Terraform, Kubernetes, pipelines: uma pessoa vê o plano antes de se aplicar seja o que for."),
                &[],
                vec![
                    step("specify", Specify, l("Say what changes", "Dizer o que muda"), l("Name the environments, the risk and how to go back.", "Dizer os ambientes, o risco e como voltar atrás.")),
                    step("code", Code, l("Change the definitions", "Mudar as definições"), l("Only files: apply nothing.", "Só ficheiros: não aplicar nada.")),
                    step("verify", Verify, l("Validate and plan", "Validar e planear"), l("Validation and the plan or the diff, without applying.", "A validação e o plano ou o diff, sem aplicar.")),
                    step("review", Review, l("Review the plan", "Rever o plano"), l("What is destroyed or replaced, the open ports, the secrets, the cost.", "O que é destruído ou substituído, as portas abertas, os segredos, o custo.")),
                    step("approve", Person, l("A person approves the plan", "Uma pessoa aprova o plano"), ""),
                    step("integrate", Integrate, l("Integrate", "Integrar"), l("The deployment has its own approval.", "O deploy tem a sua própria aprovação.")),
                    step("end", End, l("Done", "Feito"), ""),
                ],
                &[("verify", "code"), ("review", "code"), ("approve", "code")],
            ),
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn one(change: impl FnOnce(&mut Workflow)) -> Vec<String> {
        let mut f = templates(false);
        change(&mut f.workflows[0]);
        problems(&f)
    }

    #[test]
    fn the_templates_can_be_used_and_survive_the_file() {
        let f = templates(false);
        assert_eq!(problems(&f), Vec::<String>::new());
        assert_eq!(problems(&templates(true)), Vec::<String>::new());
        assert_eq!(tutor_text::check(text::ALL), Vec::<String>::new());
        let text = serde_json::to_string(&f).unwrap();
        assert_eq!(serde_json::from_str::<File>(&text).unwrap(), f);
        // nothing the format does not know is accepted in silence, a command least of all
        let bad = text.replacen("\"title\"", "\"run\":\"rm -rf /\",\"title\"", 1);
        assert!(serde_json::from_str::<File>(&bad).is_err());
    }

    #[test]
    fn a_drawing_cannot_skip_the_checks_or_the_review() {
        let skip = |at: &'static str| {
            one(move |w| {
                let to = w.next(at, On::Success).unwrap().to_string();
                w.links
                    .retain(|l| l.from != at && !(l.to == at && l.on != On::Success));
                for l in w.links.iter_mut().filter(|l| l.to == at) {
                    l.to = to.clone();
                }
                w.steps.retain(|s| s.id != at);
            })
        };
        for at in ["verify", "review"] {
            let p = skip(at);
            assert!(
                p[0].contains("without a verify and a review"),
                "{at}: {p:?}"
            );
        }
        // a failed check is not a way in either
        let p = one(|w| {
            let l = w
                .links
                .iter_mut()
                .find(|l| l.from == "review" && l.on == On::Rejected);
            l.unwrap().to = "integrate".into();
        });
        assert!(p[0].contains("without a verify"), "{p:?}");
    }

    #[test]
    fn a_loop_needs_a_limit_and_every_step_a_way_out() {
        let p = one(|w| {
            for l in w
                .links
                .iter_mut()
                .filter(|l| l.from == "review" && l.on == On::Success)
            {
                l.to = "code".into();
            }
        });
        assert!(
            p.iter().any(|x| x.contains("loop") || x.contains("begin")),
            "{p:?}"
        );
        let p = one(|w| {
            w.links
                .retain(|l| !(l.from == "verify" && l.on == On::Success))
        });
        assert!(!p.is_empty());
        let p = one(|w| w.steps[3].returns = Some(9));
        assert!(p[0].contains("up to 2"), "{p:?}");
        let p = one(|w| w.steps[1].count = Some(9));
        assert!(p[0].contains("1 to 8"), "{p:?}");
    }

    #[test]
    fn it_may_begin_with_the_code_and_no_step_is_left_alone() {
        let mut f = templates(false);
        f.workflows[0].steps.remove(0);
        f.workflows[0].links.retain(|l| l.from != "specify");
        assert_eq!(problems(&f), Vec::<String>::new());
        assert_eq!(f.workflows[0].path()[0].id, "code");
        f.workflows[0].links.retain(|l| l.to != "end");
        assert!(!problems(&f).is_empty());
    }

    #[test]
    fn each_kind_of_issue_has_one_workflow_and_the_rest_the_usual_one() {
        let mut f = templates(false);
        let id = |f: &File, k| choose(f, k).unwrap().id.clone();
        assert_eq!(id(&f, Some("bug")), "bug");
        assert_eq!(id(&f, Some("spike")), "feature");
        f.default = "infrastructure".into();
        assert_eq!(
            (id(&f, None), id(&f, Some("story"))),
            ("infrastructure".into(), "feature".into())
        );
        f.workflows[2].kinds = vec!["bug".into(), "epic".into()];
        let p = problems(&f).join("\n");
        assert!(
            p.contains("both for \"bug\"") && p.contains("\"epic\" is not a kind"),
            "{p}"
        );
    }

    #[test]
    fn the_simulation_says_what_enters_what_waits_and_where_it_stops() {
        let mut f = templates(false);
        let sprint = Step {
            id: "sprint".into(),
            kind: Kind::Sprint,
            title: "Sprint".into(),
            note: String::new(),
            count: Some(1),
            returns: None,
        };
        f.workflows[0].steps.insert(0, sprint);
        f.workflows[0].links.push(Link {
            from: "sprint".into(),
            to: "specify".into(),
            on: On::Success,
        });
        assert_eq!(problems(&f), Vec::<String>::new());
        let todo = [("A-1", "story"), ("A-2", "bug"), ("A-3", "task")]
            .map(|(a, b)| (a.to_string(), b.to_string()));
        let s = simulate(&f, &f.workflows[0], &todo);
        assert_eq!(
            (s.enters, s.waits, s.stops),
            (vec!["A-1".to_string()], 1, vec!["integrate".to_string()])
        );
        assert_eq!(s.path.first().map(String::as_str), Some("sprint"));
    }

    #[test]
    fn the_agent_gets_the_order_the_returns_and_no_permission() {
        let mut f = templates(false);
        f.workflows[2].kinds = vec!["spike".into()];
        let t = prompt(&f, Some("spike"));
        let at = |x: &str| t.find(x).unwrap_or_else(|| panic!("{x} in {t}"));
        assert!(
            at("1. Say what changes") < at("3. Validate and plan")
                && at("3. Validate") < at("STOP and wait")
        );
        assert!(t.contains("go to «Change the definitions», at most 2 times"));
        assert!(t.contains("gives you no permission") && !t.contains("«Bug fix»"));
        // without an issue the agent chooses by the request
        let all = prompt(&f, None);
        assert!(all.contains("«Feature» when none does"));
        assert!(all.contains("«Bug fix»") && all.contains("1. Say what changes"));
    }
}
