//! The gate decides on facts only: every branch of it, the verdict's checks, the reviews kept in the
//! base, and the integration walking the issue towards Done by the normal rules.

use super::*;
use crate::project::{Op, ProjectStore};
use serde_json::json;

fn tips() -> Tips {
    Tips {
        target: "main".into(),
        base: "b1".into(),
        branch: "feature/dx-1".into(),
        head: "h1".into(),
    }
}

fn check(name: &str, command: &str) -> Check {
    Check {
        name: name.into(),
        command: command.into(),
    }
}

fn run(name: &str, command: &str, exit: i32) -> CheckRun {
    CheckRun {
        name: name.into(),
        command: command.into(),
        exit: Some(exit),
        passed: exit == 0,
        tail: String::new(),
        ms: 1,
        timed_out: false,
    }
}

fn met(i: u32, text: &str) -> CriterionVerdict {
    CriterionVerdict {
        index: i,
        text: text.into(),
        status: "met".into(),
        evidence: vec![Evidence {
            kind: "file".into(),
            reference: "src/pay.rs".into(),
            lines: Some("1-3".into()),
            detail: None,
        }],
        note: String::new(),
    }
}

const CRITERIA: [&str; 2] = [
    "Dado um carrinho, quando pago, então fica pago",
    "Dado X, quando Y, então Z",
];

fn criteria() -> Vec<String> {
    CRITERIA.iter().map(|s| s.to_string()).collect()
}

/// A review that holds: both checks green, no finding, every criterion met.
fn reviewed() -> Review {
    Review {
        id: 1,
        key: "DX-1".into(),
        tips: tips(),
        candidate: "c1".into(),
        tree: "t1".into(),
        criteria: criteria(),
        required: vec![check("tests", "cargo test"), check("lint", "cargo clippy")],
        checks: vec![
            run("tests", "cargo test", 0),
            run("lint", "cargo clippy", 0),
        ],
        arch_rules: true,
        arch: vec![],
        spec: vec![],
        security: Some(SecurityScan::default()),
        conflicts: vec![],
        scan: None,
        verdict: Some(Verdict {
            overall: "met".into(),
            summary: "ok".into(),
            criteria: vec![met(1, CRITERIA[0]), met(2, CRITERIA[1])],
            security: vec![],
            findings: None,
        }),
        person: None,
        reviewer: Some("m".into()),
        tokens_in: 1,
        tokens_out: 1,
        state: "reviewed".into(),
        error: None,
        actor: "Ana".into(),
        created: 1,
        updated: 1,
    }
}

fn approval() -> FunctionalApproval {
    FunctionalApproval {
        by: "Rita".into(),
        at: 5,
        note: String::new(),
    }
}

struct World {
    review: Option<Review>,
    running: bool,
    now: Tips,
    candidate_ok: bool,
    checks: Vec<Check>,
    criteria: Vec<String>,
    functional: Option<FunctionalApproval>,
    functional_criteria: Option<Vec<String>>,
    accepted: Vec<String>,
    reviewer_on: bool,
}

impl World {
    fn good() -> Self {
        World {
            review: Some(reviewed()),
            running: false,
            now: tips(),
            candidate_ok: true,
            checks: vec![check("tests", "cargo test"), check("lint", "cargo clippy")],
            criteria: criteria(),
            functional: Some(approval()),
            functional_criteria: Some(criteria()),
            accepted: vec![],
            reviewer_on: true,
        }
    }
    fn gate(&self) -> Gate {
        gate(&GateFacts {
            review: self.review.as_ref(),
            running: self.running,
            now: Ok(&self.now),
            candidate_ok: self.candidate_ok,
            checks: &self.checks,
            criteria: &self.criteria,
            functional: self.functional.as_ref(),
            functional_criteria: self.functional_criteria.as_deref(),
            accepted: &self.accepted,
            reviewer_on: self.reviewer_on,
        })
    }
}

#[test]
fn all_three_conditions_hold_for_the_tips_as_they_are() {
    let g = World::good().gate();
    assert!(
        g.checks.ok && g.reviewer.ok && g.functional.ok && g.ok,
        "{g:?}"
    );
    assert_eq!(g.functional.items, ["Rita"]);
}

#[test]
fn a_failed_check_closes_the_gate_and_names_it() {
    let mut w = World::good();
    let r = w.review.as_mut().unwrap();
    r.checks[1] = run("lint", "cargo clippy", 1);
    let g = w.gate();
    assert!(!g.ok && !g.checks.ok);
    assert_eq!(
        (g.checks.code.as_str(), g.checks.items.clone()),
        ("failed", vec!["lint".to_string()])
    );
    // a check with no run at all is not a pass; neither is `passed` without exit 0
    let mut w = World::good();
    w.review.as_mut().unwrap().checks.pop();
    assert_eq!(w.gate().checks.code, "failed");
    let mut w = World::good();
    w.review.as_mut().unwrap().checks[0].exit = None;
    assert_eq!(w.gate().checks.code, "failed");
}

#[test]
fn no_mandatory_check_never_opens_the_gate() {
    let mut w = World::good();
    w.checks.clear();
    let g = w.gate();
    assert_eq!(g.checks.code, "none_set");
    assert!(!g.ok);
}

#[test]
fn a_tip_that_moved_after_a_green_run_makes_the_review_stale() {
    let mut w = World::good();
    w.now.head = "h2".into();
    let g = w.gate();
    assert_eq!(
        (g.checks.code.as_str(), g.reviewer.code.as_str()),
        ("stale_head", "stale")
    );
    assert!(!g.ok);
    let mut w = World::good();
    w.now.base = "b2".into();
    assert_eq!(w.gate().checks.code, "stale_base");
    assert!(!w.gate().ok);
    let mut w = World::good();
    w.now.target = "develop".into();
    assert_eq!(w.gate().checks.code, "stale_target");
    let mut w = World::good();
    w.candidate_ok = false;
    assert_eq!(w.gate().checks.code, "candidate");
    assert!(!w.gate().ok);
    let w = World::good();
    let g = gate(&GateFacts {
        now: Err("not a git repository"),
        ..GateFacts {
            review: w.review.as_ref(),
            running: false,
            now: Ok(&w.now),
            candidate_ok: true,
            checks: &w.checks,
            criteria: &w.criteria,
            functional: w.functional.as_ref(),
            functional_criteria: w.functional_criteria.as_deref(),
            accepted: &w.accepted,
            reviewer_on: true,
        }
    });
    assert_eq!(g.checks.code, "tips");
    assert!(!g.ok);
}

#[test]
fn checks_that_changed_after_the_review_must_run_again() {
    let mut w = World::good();
    w.checks.push(check("e2e", "npm run e2e"));
    assert_eq!(w.gate().checks.code, "stale_checks");
    let mut w = World::good();
    w.checks[0].command = "cargo test --all".into();
    assert_eq!(w.gate().checks.code, "stale_checks");
    assert!(!w.gate().ok);
    // the same checks in another order are the same checks
    let mut w = World::good();
    w.checks.reverse();
    assert!(w.gate().ok);
}

#[test]
fn a_broken_architecture_rule_closes_the_gate() {
    let mut w = World::good();
    w.review.as_mut().unwrap().arch.push(ArchFinding {
        rule: "layer:domain->infra".into(),
        message: "m".into(),
        path: "src/domain/a.rs".into(),
        line: Some(3),
    });
    let g = w.gate();
    assert_eq!(g.checks.code, "arch");
    assert_eq!(g.checks.items, ["src/domain/a.rs:3 layer:domain->infra"]);
    assert!(!g.ok);
}

#[test]
fn a_specification_that_did_not_follow_the_change_closes_the_gate() {
    let mut w = World::good();
    assert!(w.gate().ok);
    w.review
        .as_mut()
        .unwrap()
        .spec
        .push(crate::project::spec::Follow {
            code: "CODE_NOT_RECORDED".into(),
            subject: "RF-2".into(),
            detail: "d".into(),
        });
    let g = w.gate();
    assert_eq!(g.checks.code, "spec");
    assert_eq!(g.checks.items, ["RF-2 CODE_NOT_RECORDED"]);
    assert!(!g.ok);
}

#[test]
fn the_reviewer_must_say_met_for_every_criterion_with_evidence() {
    let mut w = World::good();
    let v = w.review.as_mut().unwrap().verdict.as_mut().unwrap();
    v.criteria[1].status = "not_met".into();
    v.overall = "not_met".into();
    let g = w.gate();
    assert_eq!(
        (g.reviewer.code.as_str(), g.reviewer.items.clone()),
        ("not_met", vec!["2".to_string()])
    );
    assert!(!g.ok);
    let mut w = World::good();
    let v = w.review.as_mut().unwrap().verdict.as_mut().unwrap();
    v.criteria[0].status = "unclear".into();
    v.overall = "unclear".into();
    assert_eq!(w.gate().reviewer.code, "unclear");
    assert!(!w.gate().ok);
    // an overall `met` does not cover a criterion left out, nor one without evidence
    let mut w = World::good();
    w.review
        .as_mut()
        .unwrap()
        .verdict
        .as_mut()
        .unwrap()
        .criteria
        .pop();
    assert_eq!(
        (
            w.gate().reviewer.code.as_str(),
            w.gate().reviewer.items.clone()
        ),
        ("unclear", vec!["2".to_string()])
    );
    let mut w = World::good();
    w.review
        .as_mut()
        .unwrap()
        .verdict
        .as_mut()
        .unwrap()
        .criteria[0]
        .evidence
        .clear();
    assert_eq!(w.gate().reviewer.code, "unclear");
    assert!(!w.gate().ok);
}

#[test]
fn criteria_that_changed_after_the_review_or_the_approval_close_the_gate() {
    let mut w = World::good();
    w.criteria[1] = "Dado X, quando Y, então W".into();
    let g = w.gate();
    assert_eq!(g.reviewer.code, "stale_criteria");
    assert_eq!(g.functional.code, "criteria_changed");
    assert!(!g.ok);
    // an approval with no recorded criteria is not trusted
    let mut w = World::good();
    w.functional_criteria = None;
    assert_eq!(w.gate().functional.code, "criteria_changed");
    assert!(!w.gate().ok);
    let mut w = World::good();
    w.functional = None;
    assert_eq!(w.gate().functional.code, "not_recorded");
    assert!(!w.gate().ok);
}

#[test]
fn a_review_that_is_running_conflicted_or_stopped_never_opens_the_gate() {
    let mut w = World::good();
    let r = w.review.as_mut().unwrap();
    r.state = "reviewing".into();
    r.verdict = None;
    w.running = true;
    assert_eq!(
        (
            w.gate().checks.code.as_str(),
            w.gate().reviewer.code.as_str()
        ),
        ("running", "running")
    );
    w.running = false;
    assert_eq!(w.gate().reviewer.code, "interrupted");
    assert!(!w.gate().ok);
    let mut w = World::good();
    let r = w.review.as_mut().unwrap();
    r.state = "conflict".into();
    r.conflicts = vec!["src/cart.rs".into()];
    r.checks.clear();
    r.verdict = None;
    let g = w.gate();
    assert_eq!(
        (g.checks.code.as_str(), g.checks.items.clone()),
        ("conflict", vec!["src/cart.rs".to_string()])
    );
    assert!(!g.ok);
    // checks failed: the reviewer was not asked
    let mut w = World::good();
    let r = w.review.as_mut().unwrap();
    r.state = "checked".into();
    r.checks[0] = run("tests", "cargo test", 101);
    r.verdict = None;
    assert_eq!(w.gate().reviewer.code, "skipped");
    // the reviewer failed to answer
    let mut w = World::good();
    let r = w.review.as_mut().unwrap();
    r.state = "failed".into();
    r.verdict = None;
    r.error = Some("the reviewer ended without a verdict".into());
    let g = w.gate();
    assert!(g.checks.ok);
    assert_eq!(g.reviewer.code, "no_verdict");
    assert!(!g.ok);
    // an integrated review is history, not a ticket to integrate again
    let mut w = World::good();
    w.review.as_mut().unwrap().state = "integrated".into();
    assert!(!w.gate().ok);
    let mut w = World::good();
    w.review = None;
    assert_eq!(w.gate().checks.code, "no_review");
    assert!(!w.gate().ok);
}

fn files_exist(e: &Evidence) -> Result<(), String> {
    match (e.kind.as_str(), e.reference.as_str()) {
        ("file", "src/pay.rs") | ("test", "pays_a_cart") | ("output", "tests") => Ok(()),
        (k, r) => Err(format!("{k} {r} does not exist")),
    }
}

#[test]
fn a_verdict_is_kept_only_when_every_criterion_is_answered_with_real_evidence() {
    let c = criteria();
    let good = json!({
        "overall": "met",
        "summary": "Both criteria hold.",
        "criteria": [
            {"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "src/pay.rs", "lines": "1-4"}, {"kind": "test", "ref": "pays_a_cart"}]},
            {"index": 2, "status": "met", "evidence": [{"kind": "output", "ref": "tests", "detail": "test result: ok"}]}
        ],
        "security": [], "findings": []
    });
    let v = validate_verdict(&good, &c, &files_exist).unwrap();
    assert_eq!(v.overall, "met");
    assert_eq!(
        v.criteria[0].text, CRITERIA[0],
        "the criterion is ours, not the model's"
    );
    assert_eq!(v.criteria[0].evidence[0].lines.as_deref(), Some("1-4"));
    // a missing criterion, a duplicate, an unknown index
    let e = validate_verdict(
        &json!({"overall": "met", "summary": "s", "criteria": [
            {"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "src/pay.rs"}]},
            {"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "src/pay.rs"}]},
            {"index": 3, "status": "met", "evidence": [{"kind": "file", "ref": "src/pay.rs"}]}
        ]}),
        &c,
        &files_exist,
    )
    .unwrap_err();
    assert!(e.iter().any(|p| p.contains("answered twice")), "{e:?}");
    assert!(
        e.iter().any(|p| p.contains("criterion 3 does not exist")),
        "{e:?}"
    );
    assert!(
        e.iter()
            .any(|p| p.contains("criterion 2") && p.contains("no answer")),
        "{e:?}"
    );
    // invented evidence, met without evidence, bad lines, a not_met with no reason
    let e = validate_verdict(
        &json!({"overall": "not_met", "summary": "s", "criteria": [
            {"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "src/ghost.rs"}]},
            {"index": 2, "status": "not_met", "evidence": []}
        ]}),
        &c,
        &files_exist,
    )
    .unwrap_err();
    assert!(
        e.iter().any(|p| p.contains("src/ghost.rs does not exist")),
        "{e:?}"
    );
    assert!(
        e.iter()
            .any(|p| p.contains("criterion 1 is met: give the evidence")),
        "{e:?}"
    );
    assert!(
        e.iter()
            .any(|p| p.contains("criterion 2 is not_met: say why")),
        "{e:?}"
    );
    let e = validate_verdict(&json!({"overall": "met", "summary": "s", "criteria": [
        {"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "src/pay.rs", "lines": "9-2"}]},
        {"index": 2, "status": "maybe", "evidence": []}
    ]}), &c, &files_exist).unwrap_err();
    assert!(e.iter().any(|p| p.contains("`lines`")), "{e:?}");
    assert!(
        e.iter().any(|p| p.contains("criterion 2: `status`")),
        "{e:?}"
    );
    // the overall verdict follows the criteria
    let e = validate_verdict(
        &json!({"overall": "met", "summary": "s", "criteria": [
            {"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "src/pay.rs"}]},
            {"index": 2, "status": "unclear", "note": "no test covers it"}
        ], "security": [], "findings": []}),
        &c,
        &files_exist,
    )
    .unwrap_err();
    assert!(
        e.iter().any(|p| p.contains("the criteria say unclear")),
        "{e:?}"
    );
    let v = validate_verdict(
        &json!({"overall": "not_met", "summary": "s", "criteria": [
            {"index": 1, "status": "not_met", "note": "it charges twice"},
            {"index": 2, "status": "unclear", "note": "no test covers it"}
        ], "security": [], "findings": []}),
        &c,
        &files_exist,
    )
    .unwrap();
    assert_eq!(v.overall, "not_met");
    assert!(validate_verdict(&json!({}), &c, &files_exist).is_err());
}

#[test]
fn the_reviewer_must_look_at_security_and_a_high_finding_shuts_the_gate() {
    let c = criteria();
    let criteria_json = json!([
        {"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "src/pay.rs", "lines": "1-4"}]},
        {"index": 2, "status": "met", "evidence": [{"kind": "output", "ref": "tests"}]}
    ]);
    // forgetting the list is not «nothing found»
    let e = validate_verdict(
        &json!({"overall": "met", "summary": "s", "criteria": criteria_json}),
        &c,
        &files_exist,
    )
    .unwrap_err();
    assert!(
        e.iter().any(|p| p.contains("`security` is missing")),
        "{e:?}"
    );
    // each finding is checked: severity, OWASP category, a real file and lines, what is wrong
    let e = validate_verdict(
        &json!({"overall": "met", "summary": "s", "criteria": criteria_json, "security": [
            {"severity": "critical", "category": "A05", "file": "src/pay.rs", "lines": "2", "issue": "x"},
            {"severity": "high", "category": "A11", "file": "src/pay.rs", "lines": "2", "issue": "x"},
            {"severity": "high", "category": "A05", "file": "src/ghost.rs", "lines": "2", "issue": "x"},
            {"severity": "low", "category": "A09", "file": "src/pay.rs", "lines": "", "issue": "x"}
        ]}),
        &c,
        &files_exist,
    )
    .unwrap_err();
    assert!(
        e.iter().any(|p| p.contains("finding 1: `severity`")),
        "{e:?}"
    );
    assert!(
        e.iter().any(|p| p.contains("finding 2: `category`")),
        "{e:?}"
    );
    assert!(
        e.iter()
            .any(|p| p.contains("finding 3: file src/ghost.rs does not exist")),
        "{e:?}"
    );
    assert!(e.iter().any(|p| p.contains("finding 4: it needs")), "{e:?}");
    // a real high finding is kept with the criteria all met …
    let v = validate_verdict(
        &json!({"overall": "met", "summary": "s", "criteria": criteria_json, "security": [
            {"severity": "high", "category": "a05", "file": "src/pay.rs", "lines": "2-3",
             "issue": "the cart id is formatted into the SQL", "fix": "bind it as a parameter"},
            {"severity": "low", "category": "A09", "file": "src/pay.rs", "lines": 4, "issue": "no audit line"}
        ], "findings": []}),
        &c,
        &files_exist,
    )
    .unwrap();
    assert_eq!(v.security.len(), 2);
    assert_eq!(v.security[0].category, "A05");
    assert_eq!(v.security[1].lines, "4");
    // … and the gate stays shut on it; a medium or low one does not shut it
    let mut w = World::good();
    w.review
        .as_mut()
        .unwrap()
        .verdict
        .as_mut()
        .unwrap()
        .security = v.security.clone();
    let g = w.gate();
    assert_eq!(g.reviewer.code, "security");
    assert_eq!(g.reviewer.items, vec!["A05 src/pay.rs:2-3".to_string()]);
    assert!(!g.ok);
    let mut w = World::good();
    w.review
        .as_mut()
        .unwrap()
        .verdict
        .as_mut()
        .unwrap()
        .security = v.security[1..].to_vec();
    assert!(w.gate().ok);
    // a verdict kept before S3 (no `security`) still reads, and serializes as before
    let old: Verdict =
        serde_json::from_value(json!({"overall": "met", "summary": "s", "criteria": []})).unwrap();
    assert!(old.security.is_empty());
    assert!(serde_json::to_value(&old)
        .unwrap()
        .get("security")
        .is_none());
}

/// R1 (ADR-0021): the reviewer looks for defects too, each one checked, and a high one shuts the gate.
#[test]
fn the_reviewer_must_look_for_defects_and_a_high_one_shuts_the_gate() {
    let c = criteria();
    let verdict = |findings: Value| {
        let mut v = json!({"overall": "met", "summary": "s", "security": [], "criteria": [
            {"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "src/pay.rs", "lines": "1-4"}]},
            {"index": 2, "status": "met", "evidence": [{"kind": "output", "ref": "tests"}]}
        ]});
        if !findings.is_null() {
            v["findings"] = findings;
        }
        validate_verdict(&v, &c, &files_exist)
    };
    // forgetting the list is not «nothing found»
    let e = verdict(Value::Null).unwrap_err();
    assert!(
        e.iter().any(|p| p.contains("`findings` is missing")),
        "{e:?}"
    );
    // each one is checked: severity, kind, a real file and lines, and how a high one fails
    let e = verdict(json!([
        {"severity": "critical", "kind": "bug", "file": "src/pay.rs", "lines": "2", "issue": "x"},
        {"severity": "low", "kind": "style", "file": "src/pay.rs", "lines": "2", "issue": "x"},
        {"severity": "low", "kind": "bug", "file": "src/pay.rs", "lines": "", "issue": "x"},
        {"severity": "high", "kind": "design", "file": "src/pay.rs", "lines": "2", "issue": "x", "scenario": "y"},
        {"severity": "high", "kind": "bug", "file": "src/pay.rs", "lines": "2", "issue": "x"},
        {"severity": "low", "kind": "bug", "file": "src/ghost.rs", "lines": "2", "issue": "x"}
    ]))
    .unwrap_err();
    for (n, why) in [
        (1, "`severity`"),
        (2, "`kind`"),
        (3, "it needs `file`"),
        (4, "medium or low"),
        (5, "`scenario`"),
        (6, "src/ghost.rs does not exist"),
    ] {
        assert!(
            e.iter()
                .any(|p| p.starts_with(&format!("finding {n}: ")) && p.contains(why)),
            "{n} {why}: {e:?}"
        );
    }
    let low =
        json!({"severity": "low", "kind": "test", "file": "src/pay.rs", "lines": 4, "issue": "x"});
    let e = verdict(json!(vec![low.clone(); MAX_FINDINGS + 1])).unwrap_err();
    assert!(e.iter().any(|p| p.contains("most serious")), "{e:?}");
    // a high bug shuts the gate with every criterion met; the others do not
    let v = verdict(json!([
        {"severity": "high", "kind": "bug", "file": "src/pay.rs", "lines": "2-3", "issue": "it charges twice",
         "scenario": "two clicks before the first answer: two charges", "fix": "an idempotency key"},
        low
    ]))
    .unwrap();
    assert_eq!(v.high_findings(), vec!["bug src/pay.rs:2-3".to_string()]);
    assert!(v.blocks());
    let gate = |f: Option<Vec<ReviewFinding>>| {
        let mut w = World::good();
        let kept = w.review.as_mut().unwrap().verdict.as_mut().unwrap();
        kept.findings = f;
        w.gate()
    };
    let all = v.findings.clone().unwrap();
    let g = gate(Some(all.clone()));
    assert_eq!(
        (g.reviewer.code.as_str(), g.reviewer.items.clone(), g.ok),
        ("defects", v.high_findings(), false)
    );
    assert!(gate(Some(all[1..].to_vec())).ok);
    // a verdict kept before R1 still reads, and says that nobody looked
    let old: Verdict =
        serde_json::from_value(json!({"overall": "met", "summary": "s", "criteria": []})).unwrap();
    assert!(old.findings.is_none() && !old.blocks() && gate(None).ok);
    assert!(serde_json::to_value(&old)
        .unwrap()
        .get("findings")
        .is_none());
}

fn sec(key: &str, severity: &str) -> SecFinding {
    SecFinding {
        key: key.into(),
        source: "dxtutor".into(),
        rule: "py-sql".into(),
        category: "A05".into(),
        severity: severity.into(),
        file: "app/db.py".into(),
        line: Some(2),
        message: "SQL built from values".into(),
        fix: String::new(),
    }
}

#[test]
fn the_security_analysis_must_run_and_a_high_finding_blocks_until_a_risk_is_accepted() {
    // a review of before S4 (or one that stopped before the analysis): review again
    let mut w = World::good();
    w.review.as_mut().unwrap().security = None;
    let g = w.gate();
    assert_eq!(g.checks.code, "security_missing");
    assert!(!g.ok);
    // a high finding blocks, a medium one does not
    let mut w = World::good();
    w.review.as_mut().unwrap().security = Some(SecurityScan {
        findings: vec![sec("sec:a", "high"), sec("sec:b", "medium")],
        tools: vec![],
        files: 1,
        lines: 2,
    });
    let g = w.gate();
    assert_eq!(
        (g.checks.code.as_str(), g.checks.items.clone()),
        ("security", vec!["A05 app/db.py:2 py-sql".to_string()])
    );
    assert!(!g.ok);
    // accepted (by its key, still in force): the gate opens; another key does not count
    w.accepted = vec!["sec:other".into()];
    assert!(!w.gate().ok);
    w.accepted = vec!["sec:a".into()];
    let g = w.gate();
    assert!(g.checks.ok && g.ok, "{g:?}");
    // the conditions before it still come first (a failed check is said before security)
    let mut w = World::good();
    w.review.as_mut().unwrap().checks[0].passed = false;
    w.review.as_mut().unwrap().security = None;
    assert_eq!(w.gate().checks.code, "failed");
}

#[test]
fn a_review_keeps_its_security_analysis() {
    let (_d, mut st, root, _) = store();
    let mut r = reviewed();
    r.security = Some(SecurityScan {
        findings: vec![sec("sec:a", "high")],
        tools: vec![SecTool {
            name: "ruff".into(),
            status: "not_installed".into(),
            required: false,
            detail: "pipx install ruff".into(),
        }],
        files: 1,
        lines: 2,
    });
    let id = st.review_insert(&root, &r).unwrap();
    let back = st.review(&root, id).unwrap().unwrap();
    assert_eq!(back.security, r.security);
    r.id = id;
    r.security = None;
    st.review_update(&root, &r, 9).unwrap();
    assert_eq!(st.review(&root, id).unwrap().unwrap().security, None);
}

/// A project with one issue (two criteria) on a branch.
fn store() -> (tempfile::TempDir, ProjectStore, String, String) {
    let d = tempfile::tempdir().unwrap();
    let mut st = ProjectStore::open(&d.path().join("b.sqlite3")).unwrap();
    let root = "/p".to_string();
    let p = st
        .apply(
            &root,
            "Ana",
            1,
            serde_json::from_value(
                json!({"op": "create_issue", "title": "Pagar", "kind": "story"}),
            )
            .unwrap(),
        )
        .unwrap();
    let key = p.issues[0].key.clone();
    let items: Vec<_> = CRITERIA
        .iter()
        .map(|t| json!({"text": t, "done": false}))
        .collect();
    st.apply(
        &root,
        "Ana",
        2,
        serde_json::from_value(json!({"op": "set_acceptance", "key": key, "items": items}))
            .unwrap(),
    )
    .unwrap();
    st.apply(
        &root,
        "Ana",
        3,
        serde_json::from_value(json!({"op": "update_issue", "key": key, "branch": "feature/dx-1"}))
            .unwrap(),
    )
    .unwrap();
    (d, st, root, key)
}

#[test]
fn the_approval_keeps_the_criteria_it_was_given_for_and_drops_with_them() {
    let (_d, mut st, root, key) = store();
    let f = st.gate_facts(&root, &key).unwrap();
    assert_eq!(
        (f.functional.clone(), f.functional_criteria.clone()),
        (None, None)
    );
    assert_eq!(f.branch.as_deref(), Some("feature/dx-1"));
    st.apply(
        &root,
        "Rita",
        4,
        Op::ApproveFunctional {
            key: key.clone(),
            note: None,
        },
    )
    .unwrap();
    let f = st.gate_facts(&root, &key).unwrap();
    assert_eq!(f.functional.as_ref().map(|a| a.by.as_str()), Some("Rita"));
    assert_eq!(
        f.functional_criteria.as_deref(),
        Some(criteria().as_slice())
    );
    let items = vec![json!({"text": "Dado A, quando B, então C", "done": false})];
    st.apply(
        &root,
        "Ana",
        5,
        serde_json::from_value(json!({"op": "set_acceptance", "key": key, "items": items}))
            .unwrap(),
    )
    .unwrap();
    let f = st.gate_facts(&root, &key).unwrap();
    assert_eq!((f.functional, f.functional_criteria), (None, None));
}

#[test]
fn a_review_round_trips_and_the_newest_one_counts() {
    let (_d, mut st, root, key) = store();
    let mut r = reviewed();
    r.key = key.clone();
    r.state = "checking".into();
    r.verdict = None;
    r.scan = Some(json!({"tool": "built-in", "findings": []}));
    let id = st.review_insert(&root, &r).unwrap();
    r.id = id;
    assert_eq!(st.review_latest(&root, &key).unwrap(), Some(r.clone()));
    r.state = "reviewed".into();
    r.verdict = reviewed().verdict;
    r.tokens_in = 900;
    st.review_update(&root, &r, 9).unwrap();
    let back = st.review(&root, id).unwrap().unwrap();
    assert_eq!(
        (back.state.as_str(), back.tokens_in, back.updated),
        ("reviewed", 900, 9)
    );
    assert_eq!(back.verdict, reviewed().verdict);
    let mut r2 = r.clone();
    r2.state = "checking".into();
    let id2 = st.review_insert(&root, &r2).unwrap();
    assert_eq!(st.review_latest(&root, &key).unwrap().unwrap().id, id2);
    assert!(st.review_latest(&root, "NOPE-1").unwrap().is_none());
}

#[test]
fn an_integration_walks_the_issue_towards_done_by_the_normal_rules() {
    let (_d, mut st, root, key) = store();
    // the issue is in Review; the DoD has one item not ticked: it stops in Accept, with why
    st.apply(
        &root,
        "Ana",
        4,
        serde_json::from_value(json!({"op": "settings", "dod": ["Docs updated"], "dor": []}))
            .unwrap(),
    )
    .unwrap();
    st.conn()
        .execute(
            "UPDATE issues SET state = 'review', ready = 1 WHERE root = ?1 AND key = ?2",
            rusqlite::params![root, key],
        )
        .unwrap();
    let mut r = reviewed();
    r.key = key.clone();
    let id = st.review_insert(&root, &r).unwrap();
    // a review that is not `reviewed` cannot be recorded as integrated
    let mut r2 = r.clone();
    r2.state = "checked".into();
    let id2 = st.review_insert(&root, &r2).unwrap();
    assert!(st
        .record_integration(&root, "Ana", 6, &key, id2, "c1", "main")
        .is_err());
    let end = st
        .record_integration(&root, "Ana", 7, &key, id, "c1", "main")
        .unwrap();
    assert_eq!(end, "accept");
    let back = st.review(&root, id).unwrap().unwrap();
    assert_eq!(back.state, "integrated");
    // twice is refused: it is no longer `reviewed`
    assert!(st
        .record_integration(&root, "Ana", 8, &key, id, "c1", "main")
        .is_err());
    let d = st.detail(&root, &key).unwrap();
    let kinds: Vec<String> = d.activity.iter().map(|a| a.kind.clone()).collect();
    assert!(
        kinds.contains(&"integrated".to_string()) && kinds.contains(&"held".to_string()),
        "{kinds:?}"
    );
    let p = st.load(&root, 9).unwrap();
    let i = p.issues.iter().find(|i| i.key == key).unwrap();
    assert!(i
        .links
        .iter()
        .any(|l| l.kind == "commit" && l.reference == "c1"));
}

/* ───── ADR-0021 R3: with the reviewer off, a person's review ───── */

fn by_person(approved: Option<bool>) -> World {
    let mut w = World::good();
    w.reviewer_on = false;
    let r = w.review.as_mut().unwrap();
    r.verdict = None;
    r.reviewer = None;
    r.state = if approved.is_some() {
        "reviewed"
    } else {
        "awaiting_person"
    }
    .into();
    r.person = approved.map(|approved| crate::project::reviewer::PersonReview {
        by: "Rui".into(),
        at: 6,
        approved,
        note: "why".into(),
    });
    w
}

#[test]
fn with_the_reviewer_off_only_a_persons_approval_opens_the_gate() {
    let g = by_person(None).gate();
    assert!(g.checks.ok && !g.ok);
    assert_eq!(g.reviewer.code, "awaiting_person");
    let g = by_person(Some(false)).gate();
    assert!(!g.ok);
    assert_eq!(g.reviewer.code, "person_refused");
    assert_eq!(g.reviewer.items, ["Rui", "why"]);
    let g = by_person(Some(true)).gate();
    assert!(g.ok);
    assert_eq!(g.reviewer.items, ["Rui"]);
}

#[test]
fn a_persons_review_is_of_that_commit_and_those_criteria() {
    let mut w = by_person(Some(true));
    w.now.head = "h2".into();
    assert_eq!(w.gate().reviewer.code, "stale");
    let mut w = by_person(Some(true));
    w.criteria[0].push('!');
    assert_eq!(w.gate().reviewer.code, "stale_criteria");
    let mut w = by_person(Some(true));
    w.review.as_mut().unwrap().checks[0].exit = Some(1);
    assert!(!w.gate().ok, "a person never replaces the checks");
}

#[test]
fn a_review_counts_only_for_the_switch_it_was_made_with() {
    let mut w = by_person(Some(true));
    w.reviewer_on = true;
    assert_eq!(w.gate().reviewer.code, "turned_on");
    assert!(!w.gate().ok);
    let mut w = World::good();
    w.reviewer_on = false;
    assert_eq!(w.gate().reviewer.code, "turned_off");
    assert!(!w.gate().ok);
    // what was integrated stays as it was
    w.review.as_mut().unwrap().state = "integrated".into();
    assert_eq!(w.gate().reviewer.code, "ok");
}
