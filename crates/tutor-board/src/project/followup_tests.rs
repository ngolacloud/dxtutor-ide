//! R2 (ADR-0021): the rounds, the block for a person, and one issue per finding.

use serde_json::json;

use super::followup::*;
use super::*;

const ROOT: &str = "/p";

fn apply(s: &mut ProjectStore, op: serde_json::Value) -> Project {
    s.apply(ROOT, "Ana", 1, serde_json::from_value(op).unwrap())
        .unwrap()
}

/// A project with one issue in Review.
fn in_review() -> (ProjectStore, String) {
    let mut s = ProjectStore::in_memory().unwrap();
    let p = apply(
        &mut s,
        json!({"op": "create_issue", "title": "Pay", "epic": "Shop"}),
    );
    let key = p.issues[0].key.clone();
    s.conn()
        .execute("UPDATE issues SET state = 'review', ready = 1", [])
        .unwrap();
    (s, key)
}

fn issue(s: &ProjectStore, key: &str) -> Issue {
    let p = s.load(ROOT, 1).unwrap();
    p.issues.into_iter().find(|i| i.key == key).unwrap()
}

fn f(severity: &str, kind: &str, file: &str, issue: &str) -> Found {
    Found {
        severity: severity.into(),
        kind: kind.into(),
        file: file.into(),
        lines: "3-4".into(),
        issue: issue.into(),
        scenario: String::new(),
        fix: "do it".into(),
    }
}

#[test]
fn two_rounds_then_the_issue_waits_for_a_person_who_starts_them_again() {
    let (mut s, key) = in_review();
    let back =
        |s: &mut ProjectStore, review| s.return_to_codev(ROOT, "R", 5, &key, review, "- bug");
    let r = back(&mut s, 1).unwrap();
    assert_eq!(
        (r.round, r.blocked, r.state.as_str()),
        (1, false, "progress")
    );
    // the same review never returns it twice
    assert_eq!(back(&mut s, 1).unwrap_err().code, "returned");
    assert!(!back(&mut s, 2).unwrap().blocked);
    let r = back(&mut s, 3).unwrap();
    assert!(r.blocked);
    assert!(issue(&s, &key).blocked.is_some());
    assert_eq!(back(&mut s, 4).unwrap_err().code, "blocked");
    // the person unblocks it: the rounds start again, for the same review too
    apply(
        &mut s,
        json!({"op": "update_issue", "key": key, "blocked": null}),
    );
    assert!(issue(&s, &key).blocked.is_none());
    assert_eq!(back(&mut s, 3).unwrap().round, 1);
}

#[test]
fn a_finished_issue_is_not_returned() {
    let (mut s, key) = in_review();
    s.conn()
        .execute("UPDATE issues SET state = 'done'", [])
        .unwrap();
    assert!(s.return_to_codev(ROOT, "R", 5, &key, 1, "x").is_err());
    assert_eq!(issue(&s, &key).state, "done");
}

#[test]
fn a_finding_opens_one_issue_even_reworded_deleted_or_seen_from_another_issue() {
    let (mut s, key) = in_review();
    let bug = f(
        "medium",
        "bug",
        "src/pay.rs",
        "The total is rounded before the tax is added to it",
    );
    let test = f("low", "test", "src/pay.rs", "No test for an empty cart");
    let v = s
        .open_finding_issues(ROOT, "R", 5, &key, 1, &[bug.clone(), test.clone()])
        .unwrap();
    assert!(v.iter().all(|x| x.created) && v[0].key != v[1].key);
    let new = issue(&s, &v[0].key);
    assert_eq!(
        (new.kind.as_str(), new.epic.as_str(), new.state.as_str()),
        ("bug", "Shop", "todo")
    );
    assert!(!new.ready);
    assert!(new
        .links
        .iter()
        .any(|l| l.kind == LINK_KIND && l.reference == key));
    assert_eq!(issue(&s, &v[1].key).kind, "task");
    // said another way, on other lines, by a later review of the other issue
    let again = Found {
        lines: "40".into(),
        ..f(
            "medium",
            "bug",
            "src/pay.rs",
            "The total is rounded before the tax is added.",
        )
    };
    let w = s
        .open_finding_issues(ROOT, "R", 6, &v[1].key, 2, std::slice::from_ref(&again))
        .unwrap();
    assert_eq!((w[0].created, &w[0].key), (false, &v[0].key));
    // a person deleted it: that was their decision
    apply(&mut s, json!({"op": "delete_issue", "key": v[0].key}));
    assert!(
        !s.open_finding_issues(ROOT, "R", 7, &key, 3, &[again])
            .unwrap()[0]
            .created
    );
    // another file, or another problem, is another finding
    let other = [
        f("medium", "bug", "src/cart.rs", &bug.issue),
        f("medium", "bug", "src/pay.rs", "The currency is ignored"),
    ];
    assert!(s
        .open_finding_issues(ROOT, "R", 8, &key, 3, &other)
        .unwrap()
        .iter()
        .all(|x| x.created));
    let left = s
        .follow_up(ROOT, &key, 3, &[test, f("high", "bug", "a", "b")])
        .unwrap();
    assert_eq!((left.serious, left.returned), (1, false));
    assert_eq!(left.others[0].1.as_ref(), Some(&v[1].key));
}
