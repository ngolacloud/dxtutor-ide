//! The process of one issue: requirements → architecture → implementation → tests → documentation → review, each
//! step with a state read from what the IDE recorded — the specification (`docs/spec`, `docs/adr`), the Co-Dev change
//! sets, the test runs on the linked commits, the `tdd`/`red` rows of the audit log, the newest integration review and
//! the gate asked now. Pure: the caller reads the facts. Nothing is estimated: a step with nothing recorded says so.
//!
//! Each step has a state — `done`, `doing`, `attention` (something to fix or to decide) or `todo` (nothing yet) —
//! and its items: a code the UI turns into a sentence, whether it is good (`Some(true)`), bad (`Some(false)`) or only
//! said (`None`), the subject (an id, a path, a check, a commit) and the arguments of the sentence.

use serde::Serialize;

use super::integration::{Gate, Review};
use super::spec::{self, Spec};
use super::{issue_requirements, methods, reverse, Issue, TestResult};

/// The steps, in order.
pub const STEPS: [&str; 6] = [
    "requirements",
    "architecture",
    "implementation",
    "tests",
    "documentation",
    "review",
];

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub code: String,
    pub ok: Option<bool>,
    pub subject: String,
    pub args: Vec<String>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    pub id: String,
    /// `done`, `doing`, `attention` or `todo`
    pub state: String,
    pub items: Vec<Item>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Process {
    pub key: String,
    pub steps: Vec<Step>,
}

/// What the process is read from.
pub struct Facts<'a> {
    pub issue: &'a Issue,
    /// the specification of the issue's project folder
    pub spec: &'a Spec,
    /// the paths of the issue's accepted Co-Dev change sets, as the store keeps them (relative to the open folder)
    pub changed: &'a [String],
    /// the project's folder relative to the open folder (`""`: the same), to read the change sets against the
    /// specification, whose `Code:` is relative to the project
    pub project: &'a str,
    /// the project's method asks for test-first (XP, Scrum + XP)
    pub test_first: bool,
    /// the test files of each `tdd`/`red` row of the issue (same frame as `changed`)
    pub reds: &'a [Vec<String>],
    /// the test runs on the issue's linked commits, newest first
    pub runs: &'a [TestResult],
    /// the newest integration review
    pub review: Option<&'a Review>,
    /// the integration gate asked now (`None`: not asked — no branch, or no repository)
    pub gate: Option<&'a Gate>,
    /// a review of the issue is running now
    pub running: bool,
}

fn item(code: &str, ok: Option<bool>, subject: impl Into<String>, args: Vec<String>) -> Item {
    Item {
        code: code.into(),
        ok,
        subject: subject.into(),
        args,
    }
}

fn step(id: &str, state: &str, items: Vec<Item>) -> Step {
    Step {
        id: id.into(),
        state: state.into(),
        items,
    }
}

/// `attention` when an item is bad, else `fallback`.
fn judged(items: &[Item], fallback: &str) -> String {
    if items.iter().any(|i| i.ok == Some(false)) {
        "attention".into()
    } else {
        fallback.into()
    }
}

fn norm(p: &str) -> String {
    p.trim().trim_start_matches("./").replace('\\', "/")
}

/// The distinct change-set paths, in order.
fn distinct(changed: &[String]) -> Vec<String> {
    let mut out: Vec<String> = vec![];
    for p in changed {
        let p = norm(p);
        if !p.is_empty() && !out.contains(&p) {
            out.push(p);
        }
    }
    out
}

/// The paths relative to the project folder (the ones outside it are left out).
fn in_project(changed: &[String], project: &str) -> Vec<String> {
    let pre = norm(project).trim_end_matches('/').to_string();
    changed
        .iter()
        .filter_map(|p| {
            if pre.is_empty() {
                Some(p.clone())
            } else {
                p.strip_prefix(&format!("{pre}/")).map(str::to_string)
            }
        })
        .collect()
}

fn is_doc(p: &str) -> bool {
    let l = p.to_ascii_lowercase();
    l.starts_with("docs/")
        || l.contains("/docs/")
        || l.ends_with(".md")
        || l.ends_with(".mdx")
        || l.ends_with(".rst")
        || l.ends_with(".adoc")
}

/// Past `progress`: the issue left the work column.
fn delivered(state: &str) -> bool {
    matches!(state, "review" | "accept" | "done")
}

/// The review got far enough to have run the architect's rules and the checks it records.
fn reached_checks(r: &Review) -> bool {
    matches!(
        r.state.as_str(),
        "reviewing" | "reviewed" | "checked" | "integrated"
    )
}

fn requirements(f: &Facts, ids: &[String]) -> Step {
    let mut items = vec![];
    if ids.is_empty() {
        items.push(item("NO_REQUIREMENT", None, "", vec![]));
        if !f.spec.exists {
            items.push(item("NO_SPEC", None, "docs/spec", vec![]));
        }
        return step("requirements", "todo", items);
    }
    for id in ids {
        match f.spec.item(id) {
            None => items.push(item("REQ_MISSING", Some(false), id.clone(), vec![])),
            Some(it) if spec::inferred(it) => items.push(item(
                "REQ_INFERRED",
                Some(false),
                id.clone(),
                vec![it.title.clone()],
            )),
            Some(it) if id.starts_with("RF-") && it.criteria.is_empty() => items.push(item(
                "REQ_NO_CRITERIA",
                Some(false),
                id.clone(),
                vec![it.title.clone()],
            )),
            Some(it) => items.push(item(
                "REQ_OK",
                Some(true),
                id.clone(),
                vec![
                    it.title.clone(),
                    it.criteria.len().to_string(),
                    spec::priority(it).unwrap_or_default().to_string(),
                ],
            )),
        }
    }
    let state = judged(&items, "done");
    step("requirements", &state, items)
}

fn architecture(f: &Facts, ids: &[String]) -> Step {
    let mut items = vec![];
    // the decisions: the ADRs the issue names, the ones its requirements name, and the ones naming them
    let mut named: Vec<String> = ids.to_vec();
    for id in ids {
        if let Some(it) = f.spec.item(id) {
            named.extend(it.refs.iter().cloned());
        }
    }
    let i = f.issue;
    let mut text = format!("{}\n{}", i.title, i.description);
    for c in &i.acceptance {
        text.push('\n');
        text.push_str(&c.text);
    }
    named.extend(spec::ids_in(&text));
    for a in &f.spec.adrs {
        if named.contains(&a.id) || a.refs.iter().any(|r| ids.contains(r)) {
            let ok = match a.status.as_str() {
                "accepted" => Some(true),
                "rejected" | "deprecated" | "superseded" => Some(false),
                _ => None,
            };
            items.push(item(
                "ADR",
                ok,
                a.id.clone(),
                vec![a.title.clone(), a.status_text.clone(), a.file.clone()],
            ));
        }
    }
    if let Some(r) = f.review.filter(|r| reached_checks(r)) {
        if !r.arch_rules {
            items.push(item("NO_ARCH_RULES", None, "", vec![]));
        } else if r.arch.is_empty() {
            items.push(item("ARCH_RULES_OK", Some(true), "", vec![]));
        } else {
            for a in r.arch.iter().take(10) {
                let at = match a.line {
                    Some(l) => format!("{}:{l}", a.path),
                    None => a.path.clone(),
                };
                items.push(item(
                    "ARCH_BROKEN",
                    Some(false),
                    at,
                    vec![a.rule.clone(), a.message.clone()],
                ));
            }
        }
    }
    let good = items.iter().any(|i| i.ok == Some(true));
    let state = judged(&items, if good { "done" } else { "todo" });
    if items.is_empty() {
        items.push(item("ARCH_NOT_RECORDED", None, "", vec![]));
    }
    step("architecture", &state, items)
}

fn implementation(f: &Facts, files: &[String]) -> Step {
    let i = f.issue;
    let mut items = vec![];
    if let Some(b) = i.branch.as_deref().filter(|b| !b.is_empty()) {
        items.push(item("BRANCH", None, b, vec![]));
    }
    let prod = files.iter().filter(|p| reverse::is_production(p)).count();
    if !files.is_empty() {
        items.push(item(
            "CHANGES",
            Some(true),
            "",
            vec![files.len().to_string(), prod.to_string()],
        ));
    }
    let commits: Vec<&super::Link> = i.links.iter().filter(|l| l.kind == "commit").collect();
    if !commits.is_empty() {
        items.push(item(
            "COMMITS",
            Some(true),
            commits[0].reference.chars().take(7).collect::<String>(),
            vec![commits.len().to_string(), commits[0].title.clone()],
        ));
    }
    let worked = !files.is_empty() || !commits.is_empty();
    let state = if delivered(&i.state) {
        if !worked {
            // the work happened outside what the IDE records (a person's own commits that cite nothing)
            items.push(item("NOT_RECORDED", None, "", vec![i.state.clone()]));
        }
        "done"
    } else if worked || i.state == "progress" {
        "doing"
    } else {
        "todo"
    };
    if items.is_empty() {
        items.push(item("NOT_STARTED", None, "", vec![]));
    }
    step("implementation", state, items)
}

fn tests(f: &Facts, files: &[String]) -> Step {
    let mut items = vec![];
    let tests: Vec<&String> = files
        .iter()
        .filter(|p| methods::is_test_change(p, ""))
        .collect();
    if !tests.is_empty() {
        items.push(item(
            "TEST_FILES",
            Some(true),
            tests[0].clone(),
            vec![tests.len().to_string()],
        ));
    }
    let prod = files.iter().any(|p| reverse::is_production(p));
    if f.test_first && prod {
        let proven = f.reds.iter().flatten().any(|t| files.contains(&norm(t)));
        if proven {
            items.push(item("TDD_RED", Some(true), "", vec![]));
        } else if f.reds.is_empty() {
            items.push(item("TDD_MISSING", Some(false), "", vec![]));
        } else {
            items.push(item("TDD_NOT_ACCEPTED", Some(false), "", vec![]));
        }
    }
    let mut passing = false;
    if let Some(r) = f.runs.first() {
        passing = r.ok;
        items.push(item(
            "RUN",
            Some(r.ok),
            r.sha.chars().take(7).collect::<String>(),
            vec![
                r.passed.to_string(),
                r.failed.to_string(),
                r.dirty.to_string(),
                r.command.clone(),
            ],
        ));
    }
    if let Some(r) = f.review.filter(|r| !r.checks.is_empty()) {
        for c in &r.checks {
            items.push(item(
                "CHECK",
                Some(c.passed),
                c.name.clone(),
                vec![c.command.clone(), c.timed_out.to_string()],
            ));
        }
        passing |= r.checks.len() == r.required.len() && r.checks.iter().all(|c| c.passed);
    }
    let fallback = if passing {
        "done"
    } else if !tests.is_empty() || !f.runs.is_empty() {
        "doing"
    } else {
        "todo"
    };
    let state = judged(&items, fallback);
    if items.is_empty() {
        items.push(item("NO_TESTS", None, "", vec![]));
    }
    step("tests", &state, items)
}

fn documentation(f: &Facts, files: &[String], ids: &[String]) -> Step {
    let mut items = vec![];
    let docs: Vec<&String> = files.iter().filter(|p| is_doc(p)).collect();
    if !docs.is_empty() {
        items.push(item(
            "DOCS_CHANGED",
            Some(true),
            docs[0].clone(),
            vec![docs.len().to_string()],
        ));
    }
    if !f.spec.exists {
        items.push(item("NO_SPEC", None, "docs/spec", vec![]));
        let state = if docs.is_empty() { "todo" } else { "done" };
        return step("documentation", state, items);
    }
    let rel = in_project(files, f.project);
    let prod = rel.iter().any(|p| reverse::is_production(p));
    let found = spec::follow(f.spec, &rel, ids);
    for x in found.iter().take(10) {
        items.push(item(
            "FOLLOW",
            Some(false),
            x.subject.clone(),
            vec![x.code.clone(), x.detail.clone()],
        ));
    }
    if found.is_empty() && prod {
        items.push(item("SPEC_FOLLOWS", Some(true), "", vec![]));
    }
    let fallback = if found.is_empty() && prod {
        "done"
    } else {
        "todo"
    };
    let state = judged(&items, fallback);
    if items.is_empty() {
        items.push(item("NOTHING_TO_DOCUMENT", None, "", vec![]));
    }
    step("documentation", &state, items)
}

fn review(f: &Facts) -> Step {
    let i = f.issue;
    let mut items = vec![];
    let Some(r) = f.review else {
        if f.running {
            items.push(item("REVIEW_RUNNING", None, "", vec![]));
            return step("review", "doing", items);
        }
        items.push(item(
            if i.branch.is_some() {
                "NO_REVIEW"
            } else {
                "NO_BRANCH"
            },
            None,
            "",
            vec![],
        ));
        if let Some(a) = &i.functional {
            items.push(item(
                "FUNCTIONAL",
                Some(true),
                a.by.clone(),
                vec![a.at.to_string()],
            ));
        }
        return step("review", "todo", items);
    };
    let bad = matches!(
        r.state.as_str(),
        "conflict" | "failed" | "cancelled" | "checked"
    );
    items.push(item(
        "REVIEW",
        if bad { Some(false) } else { None },
        r.state.clone(),
        vec![
            r.updated.to_string(),
            r.tips.branch.clone(),
            r.reviewer.clone().unwrap_or_default(),
        ],
    ));
    // ADR-0021 R3: a person's review, in the reviewer's place
    if let Some(p) = &r.person {
        items.push(item(
            "PERSON_REVIEW",
            Some(p.approved),
            p.by.clone(),
            vec![p.at.to_string()],
        ));
    }
    if let Some(v) = &r.verdict {
        let met = v.criteria.iter().filter(|c| c.status == "met").count();
        items.push(item(
            "VERDICT",
            Some(v.overall == "met"),
            v.overall.clone(),
            vec![met.to_string(), v.criteria.len().to_string()],
        ));
        for s in v.high_security().into_iter().take(5) {
            items.push(item("SECURITY_HIGH", Some(false), s, vec![]));
        }
        for s in v.high_findings().into_iter().take(5) {
            items.push(item("DEFECT_HIGH", Some(false), s, vec![]));
        }
    }
    match &i.functional {
        Some(a) => items.push(item(
            "FUNCTIONAL",
            Some(true),
            a.by.clone(),
            vec![a.at.to_string()],
        )),
        None => items.push(item("FUNCTIONAL_MISSING", None, "", vec![])),
    }
    if let Some(g) = f.gate {
        for (part, c) in [
            ("checks", &g.checks),
            ("reviewer", &g.reviewer),
            ("functional", &g.functional),
        ] {
            items.push(item(
                "GATE",
                Some(c.ok),
                part,
                vec![c.code.clone(), c.items.join(", ")],
            ));
        }
    }
    let state = if r.state == "integrated" {
        "done".to_string()
    } else if f.running || matches!(r.state.as_str(), "checking" | "reviewing") {
        "doing".into()
    } else if f.gate.is_some_and(|g| g.ok) {
        "done".into()
    } else {
        judged(&items, "doing")
    };
    step("review", &state, items)
}

/// The issue's process, step by step.
pub fn process(f: &Facts) -> Process {
    let ids = issue_requirements(f.issue);
    let files = distinct(f.changed);
    Process {
        key: f.issue.key.clone(),
        steps: vec![
            requirements(f, &ids),
            architecture(f, &ids),
            implementation(f, &files),
            tests(f, &files),
            documentation(f, &files, &ids),
            review(f),
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::super::integration::{
        ArchFinding, CheckRun, Condition, CriterionVerdict, Tips, Verdict,
    };
    use super::super::{Criterion, FunctionalApproval, Link};
    use super::*;

    fn issue() -> Issue {
        Issue {
            uid: String::new(),
            key: "PRJ-1".into(),
            title: "Checkout".into(),
            kind: "story".into(),
            priority: "medium".into(),
            points: None,
            assignee: String::new(),
            pair: String::new(),
            epic: String::new(),
            component: String::new(),
            cos: "standard".into(),
            blocked: None,
            rank: 1.0,
            state: "todo".into(),
            sprint: None,
            ready: false,
            description: String::new(),
            branch: None,
            acceptance: vec![],
            dod_done: vec![],
            dor_done: vec![],
            links: vec![],
            change_sets: 0,
            created: 0,
            updated: 0,
            since: 0,
            story_as: String::new(),
            story_want: String::new(),
            story_so: String::new(),
            scope: vec![],
            requirements: vec![],
            deps: vec![],
            ready_by: None,
            attempts: 0,
            criteria_report: None,
            template_version: None,
            missing: vec![],
            budget_usd: None,
            spent_usd: 0.0,
            functional: None,
        }
    }

    fn spec_in(files: &[(&str, &str)]) -> (tempfile::TempDir, Spec) {
        let d = tempfile::tempdir().unwrap();
        for (p, body) in files {
            let path = d.path().join(p);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, body).unwrap();
        }
        let s = spec::load(d.path());
        (d, s)
    }

    const REQS: &str = "# Requirements\n\n## RF-1 — Pay by card\nPrioridade: Must\nEstado: proposto\nCódigo: src/pay.rs\nRegras: RN-1\nCritérios:\n- Dado um carrinho, quando pago, então recebo o recibo\n\n## RF-2 — Guess\nPrioridade: Should\nConfiança: inferida\nCritérios:\n- Dado x, quando y, então z\n\n## RF-3 — Empty\nPrioridade: Could\n";
    const RULES: &str = "# Business rules\n\n## RN-1 — A paid cart has a receipt\nEvery paid cart gets a receipt.\n";
    const ADR: &str = "# ADR 1: Card provider\n\nEstado: Aceite\n\n## Contexto\nRF-1 needs a provider.\n\n## Decisão\nX.\n\n## Consequências\nY.\n";

    fn facts<'a>(i: &'a Issue, s: &'a Spec) -> Facts<'a> {
        Facts {
            issue: i,
            spec: s,
            changed: &[],
            project: "",
            test_first: false,
            reds: &[],
            runs: &[],
            review: None,
            gate: None,
            running: false,
        }
    }

    fn by<'a>(p: &'a Process, id: &str) -> &'a Step {
        p.steps.iter().find(|s| s.id == id).unwrap()
    }

    fn codes(s: &Step) -> Vec<&str> {
        s.items.iter().map(|i| i.code.as_str()).collect()
    }

    fn review_of(state: &str) -> Review {
        Review {
            id: 1,
            key: "PRJ-1".into(),
            tips: Tips {
                target: "main".into(),
                base: "b".into(),
                branch: "feature/prj-1".into(),
                head: "h".into(),
            },
            candidate: "c".into(),
            tree: "t".into(),
            criteria: vec![],
            required: vec![],
            checks: vec![],
            arch_rules: false,
            arch: vec![],
            spec: vec![],
            security: None,
            conflicts: vec![],
            scan: None,
            verdict: None,
            person: None,
            reviewer: None,
            tokens_in: 0,
            tokens_out: 0,
            state: state.into(),
            error: None,
            actor: "ana".into(),
            created: 1,
            updated: 2,
        }
    }

    #[test]
    fn a_new_issue_without_a_specification_has_every_step_to_do_and_says_why() {
        let i = issue();
        let s = Spec::default();
        let p = process(&facts(&i, &s));
        assert_eq!(
            p.steps.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
            STEPS.to_vec()
        );
        assert!(p.steps.iter().all(|s| s.state == "todo"), "{p:?}");
        assert_eq!(codes(by(&p, "requirements")), ["NO_REQUIREMENT", "NO_SPEC"]);
        assert_eq!(codes(by(&p, "architecture")), ["ARCH_NOT_RECORDED"]);
        assert_eq!(codes(by(&p, "implementation")), ["NOT_STARTED"]);
        assert_eq!(codes(by(&p, "tests")), ["NO_TESTS"]);
        assert_eq!(codes(by(&p, "documentation")), ["NO_SPEC"]);
        assert_eq!(codes(by(&p, "review")), ["NO_BRANCH"]);
    }

    #[test]
    fn the_requirements_are_read_from_the_specification_and_the_gaps_are_named() {
        let (_d, s) = spec_in(&[("docs/spec/requirements.md", REQS)]);
        let mut i = issue();
        i.requirements = vec!["RF-1".into()];
        i.description = "Also RF-2, RF-3 and RF-9.".into();
        let p = process(&facts(&i, &s));
        let r = by(&p, "requirements");
        assert_eq!(r.state, "attention");
        assert_eq!(
            r.items
                .iter()
                .map(|i| (i.code.as_str(), i.subject.as_str(), i.ok))
                .collect::<Vec<_>>(),
            [
                ("REQ_OK", "RF-1", Some(true)),
                ("REQ_INFERRED", "RF-2", Some(false)),
                ("REQ_NO_CRITERIA", "RF-3", Some(false)),
                ("REQ_MISSING", "RF-9", Some(false)),
            ]
        );
        assert_eq!(r.items[0].args, ["Pay by card", "1", "must"]);
        i.description.clear();
        assert_eq!(by(&process(&facts(&i, &s)), "requirements").state, "done");
    }

    #[test]
    fn the_architecture_is_the_decisions_naming_the_requirements_and_the_architects_rules() {
        let (_d, s) = spec_in(&[
            ("docs/spec/requirements.md", REQS),
            ("docs/adr/0001-card-provider.md", ADR),
        ]);
        let mut i = issue();
        i.requirements = vec!["RF-1".into()];
        let p = process(&facts(&i, &s));
        let a = by(&p, "architecture");
        assert_eq!(a.state, "done", "{a:?}");
        assert_eq!(a.items[0].code, "ADR");
        assert_eq!(a.items[0].subject, "ADR-1");
        assert_eq!(a.items[0].ok, Some(true));

        // a broken rule of the review comes first in what to fix
        let mut r = review_of("checked");
        r.arch_rules = true;
        r.arch = vec![ArchFinding {
            rule: "layers".into(),
            message: "domain imports ui".into(),
            path: "src/domain/x.rs".into(),
            line: Some(3),
        }];
        let f = Facts {
            review: Some(&r),
            ..facts(&i, &s)
        };
        let a = by(&process(&f), "architecture").clone();
        assert_eq!(a.state, "attention");
        assert!(a
            .items
            .iter()
            .any(|x| x.code == "ARCH_BROKEN" && x.subject == "src/domain/x.rs:3"));

        // a review still running the checks says nothing about the rules yet
        let r = review_of("checking");
        let f = Facts {
            review: Some(&r),
            ..facts(&i, &s)
        };
        assert_eq!(codes(by(&process(&f), "architecture")), ["ADR"]);
    }

    #[test]
    fn the_implementation_follows_the_change_sets_the_commits_and_the_column() {
        let s = Spec::default();
        let mut i = issue();
        i.state = "progress".into();
        i.branch = Some("feature/prj-1".into());
        let changed = vec![
            "src/pay.rs".to_string(),
            "src/pay.rs".to_string(),
            "tests/pay_test.rs".to_string(),
        ];
        let f = Facts {
            changed: &changed,
            ..facts(&i, &s)
        };
        let st = by(&process(&f), "implementation").clone();
        assert_eq!(st.state, "doing");
        assert_eq!(codes(&st), ["BRANCH", "CHANGES"]);
        assert_eq!(st.items[1].args, ["2", "1"]);

        i.state = "review".into();
        i.links = vec![Link {
            kind: "commit".into(),
            reference: "abcdef1234".into(),
            title: "feat: pay".into(),
            at: 1,
        }];
        let f = Facts {
            changed: &changed,
            ..facts(&i, &s)
        };
        let st = by(&process(&f), "implementation").clone();
        assert_eq!(st.state, "done");
        assert_eq!(st.items[2].subject, "abcdef1");

        // done in the board with nothing the IDE saw: said, never invented
        let mut j = issue();
        j.state = "done".into();
        let st = by(&process(&facts(&j, &s)), "implementation").clone();
        assert_eq!(
            (st.state.as_str(), codes(&st)),
            ("done", vec!["NOT_RECORDED"])
        );
    }

    #[test]
    fn the_tests_are_the_test_files_the_red_step_the_runs_and_the_checks() {
        let s = Spec::default();
        let i = issue();
        let changed = vec!["src/pay.rs".to_string(), "tests/pay_test.rs".to_string()];
        // test-first asked and never proven
        let f = Facts {
            changed: &changed,
            test_first: true,
            ..facts(&i, &s)
        };
        let t = by(&process(&f), "tests").clone();
        assert_eq!(t.state, "attention");
        assert_eq!(codes(&t), ["TEST_FILES", "TDD_MISSING"]);

        // proven by a red run of a test that was accepted, and a passing run on the commit
        let reds = vec![vec!["tests/pay_test.rs".to_string()]];
        let runs = vec![TestResult {
            sha: "abcdef1234".into(),
            dirty: false,
            at: 1,
            runner: "cargo".into(),
            command: "cargo test".into(),
            passed: 12,
            failed: 0,
            ignored: 0,
            ok: true,
        }];
        let f = Facts {
            changed: &changed,
            test_first: true,
            reds: &reds,
            runs: &runs,
            ..facts(&i, &s)
        };
        let t = by(&process(&f), "tests").clone();
        assert_eq!(t.state, "done", "{t:?}");
        assert_eq!(codes(&t), ["TEST_FILES", "TDD_RED", "RUN"]);
        assert_eq!(t.items[2].args[..2], ["12".to_string(), "0".to_string()]);

        // a red row whose tests the person rejected proves nothing
        let other = vec![vec!["tests/other_test.rs".to_string()]];
        let f = Facts {
            changed: &changed,
            test_first: true,
            reds: &other,
            ..facts(&i, &s)
        };
        assert!(codes(by(&process(&f), "tests")).contains(&"TDD_NOT_ACCEPTED"));

        // a failed mandatory check of the review
        let mut r = review_of("checked");
        r.required = vec![super::super::Check {
            name: "tests".into(),
            command: "cargo test".into(),
        }];
        r.checks = vec![CheckRun {
            name: "tests".into(),
            command: "cargo test".into(),
            exit: Some(101),
            passed: false,
            tail: String::new(),
            ms: 10,
            timed_out: false,
        }];
        let f = Facts {
            review: Some(&r),
            ..facts(&i, &s)
        };
        let t = by(&process(&f), "tests").clone();
        assert_eq!(t.state, "attention");
        assert_eq!(t.items[0].code, "CHECK");
        assert_eq!(t.items[0].ok, Some(false));
    }

    #[test]
    fn the_documentation_is_whether_the_specification_follows_the_change() {
        let (_d, s) = spec_in(&[
            ("docs/spec/requirements.md", REQS),
            ("docs/spec/business-rules.md", RULES),
        ]);
        let mut i = issue();
        i.requirements = vec!["RF-1".into()];
        // the code RF-1 records
        let ok = vec!["src/pay.rs".to_string()];
        let f = Facts {
            changed: &ok,
            ..facts(&i, &s)
        };
        let d = by(&process(&f), "documentation").clone();
        assert_eq!(
            (d.state.as_str(), codes(&d)),
            ("done", vec!["SPEC_FOLLOWS"]),
            "{d:?}"
        );

        // production code RF-1 does not record
        let off = vec!["src/other.rs".to_string()];
        let f = Facts {
            changed: &off,
            ..facts(&i, &s)
        };
        let d = by(&process(&f), "documentation").clone();
        assert_eq!(d.state, "attention");
        assert!(d
            .items
            .iter()
            .any(|x| x.code == "FOLLOW" && x.args[0] == "CODE_NOT_RECORDED"));

        // in a workspace the change sets are relative to the open folder: the project's prefix goes
        let ws = vec!["apps/web/src/pay.rs".to_string()];
        let f = Facts {
            changed: &ws,
            project: "apps/web",
            ..facts(&i, &s)
        };
        assert_eq!(by(&process(&f), "documentation").state, "done");
    }

    #[test]
    fn the_review_is_the_newest_review_the_functional_approval_and_the_gate_now() {
        let s = Spec::default();
        let mut i = issue();
        i.branch = Some("feature/prj-1".into());
        i.acceptance = vec![Criterion {
            text: "Given a, when b, then c".into(),
            done: false,
        }];
        assert_eq!(codes(by(&process(&facts(&i, &s)), "review")), ["NO_REVIEW"]);

        let mut r = review_of("reviewed");
        r.verdict = Some(Verdict {
            overall: "met".into(),
            summary: String::new(),
            criteria: vec![CriterionVerdict {
                index: 1,
                text: "Given a, when b, then c".into(),
                status: "met".into(),
                evidence: vec![],
                note: String::new(),
            }],
            security: vec![],
            findings: None,
        });
        let cond = |ok: bool, code: &str| Condition {
            ok,
            code: code.into(),
            items: vec![],
        };
        let shut = Gate {
            checks: cond(true, "ok"),
            reviewer: cond(true, "ok"),
            functional: cond(false, "not_recorded"),
            ok: false,
        };
        let f = Facts {
            review: Some(&r),
            gate: Some(&shut),
            ..facts(&i, &s)
        };
        let v = by(&process(&f), "review").clone();
        assert_eq!(v.state, "attention", "{v:?}");
        assert_eq!(
            codes(&v),
            [
                "REVIEW",
                "VERDICT",
                "FUNCTIONAL_MISSING",
                "GATE",
                "GATE",
                "GATE"
            ]
        );
        assert_eq!(v.items[1].args, ["1", "1"]);
        assert_eq!(v.items[5].args[0], "not_recorded");

        i.functional = Some(FunctionalApproval {
            by: "po".into(),
            at: 5,
            note: String::new(),
        });
        let open = Gate {
            functional: cond(true, "ok"),
            ok: true,
            ..shut.clone()
        };
        let f = Facts {
            review: Some(&r),
            gate: Some(&open),
            ..facts(&i, &s)
        };
        assert_eq!(by(&process(&f), "review").state, "done");

        let r = review_of("integrated");
        let f = Facts {
            review: Some(&r),
            ..facts(&i, &s)
        };
        assert_eq!(by(&process(&f), "review").state, "done");

        let r = review_of("conflict");
        let f = Facts {
            review: Some(&r),
            ..facts(&i, &s)
        };
        assert_eq!(by(&process(&f), "review").state, "attention");

        let f = Facts {
            running: true,
            ..facts(&i, &s)
        };
        assert_eq!(by(&process(&f), "review").state, "doing");
    }

    #[test]
    fn the_paths_of_a_workspace_project_are_cut_to_the_project() {
        let v = vec!["apps/web/src/a.rs".to_string(), "README.md".to_string()];
        assert_eq!(in_project(&v, "apps/web/"), ["src/a.rs"]);
        assert_eq!(in_project(&v, ""), v);
    }
}
