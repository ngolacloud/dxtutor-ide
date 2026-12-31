use super::*;
use crate::project::integration::{Review, Tips};
use serde_json::json;

const ROOT: &str = "/p";

/// A project with issue `key` in sprint `sprint`.
fn store() -> (tempfile::TempDir, ProjectStore, String, String) {
    let d = tempfile::tempdir().unwrap();
    let mut st = ProjectStore::open(&d.path().join("b.sqlite3")).unwrap();
    let op = |v| serde_json::from_value(v).unwrap();
    let p = st
        .apply(
            ROOT,
            "Ana",
            1,
            op(json!({"op": "create_issue", "title": "Pay", "kind": "story"})),
        )
        .unwrap();
    let key = p.issues[0].key.clone();
    st.conn
        .execute_batch(
            "INSERT INTO sprints (root, id, name, goal, start, end, state) VALUES ('/p', 'S1', 'Sprint 1', '', 1, 2, 'active');
             UPDATE issues SET sprint = 'S1';",
        )
        .unwrap();
    (d, st, key, "S1".into())
}

fn review(key: &str, state: &str) -> Review {
    serde_json::from_value(json!({
        "key": key, "tips": Tips { target: "main".into(), base: "b".into(), branch: "f".into(), head: "h".into() },
        "candidate": "c", "tree": "t", "criteria": [], "required": [], "checks": [], "archRules": false, "arch": [],
        "conflicts": [], "scan": null, "verdict": null, "reviewer": null, "tokensIn": 0, "tokensOut": 0,
        "state": state, "error": null, "actor": "Ana", "created": 1, "updated": 1
    }))
    .unwrap()
}

#[test]
fn the_reviewer_is_on_until_someone_turns_it_off_and_the_sprint_has_the_last_word() {
    let (_d, mut st, key, sprint) = store();
    let s = st.reviewer_switch(ROOT, &key).unwrap();
    assert!(s.on && s.project.is_none());
    assert_eq!(s.sprint.unwrap().name, "Sprint 1");
    st.set_reviewer(ROOT, None, Some(false), "Rita", " few of us ", 5)
        .unwrap();
    let s = st.reviewer_switch(ROOT, &key).unwrap();
    assert!(!s.on);
    let p = s.project.unwrap();
    assert_eq!(
        (p.by.as_str(), p.at, p.reason.as_str()),
        ("Rita", 5, "few of us")
    );
    // the sprint's own choice wins, and dropped it follows the project again
    st.set_reviewer(ROOT, Some(&sprint), Some(true), "Rita", "", 6)
        .unwrap();
    assert!(st.reviewer_switch(ROOT, &key).unwrap().on);
    st.set_reviewer(ROOT, Some(&sprint), None, "Rita", "", 7)
        .unwrap();
    assert!(!st.reviewer_switch(ROOT, &key).unwrap().on);
    // another project is another switch; a sprint that does not exist has none
    assert!(st.reviewer_switch("/q", &key).unwrap().on);
    let e = st
        .set_reviewer(ROOT, Some("nope"), Some(false), "Rita", "", 8)
        .unwrap_err();
    assert_eq!(e.code, "not_found");
}

#[test]
fn a_person_reviews_only_the_newest_review_that_waited_for_one() {
    let (_d, mut st, key, _) = store();
    let p = |approved, note: &str| PersonReview {
        by: "Rui".into(),
        at: 9,
        approved,
        note: note.into(),
    };
    let model = st.review_insert(ROOT, &review(&key, "reviewed")).unwrap();
    let old = st
        .review_insert(ROOT, &review(&key, AWAITING_PERSON))
        .unwrap();
    let id = st
        .review_insert(ROOT, &review(&key, AWAITING_PERSON))
        .unwrap();
    for not in [model, old, id + 1] {
        assert_eq!(
            st.record_person_review(ROOT, &key, not, &p(true, ""))
                .unwrap_err()
                .code,
            "invalid"
        );
    }
    st.record_person_review(ROOT, &key, id, &p(false, "no test"))
        .unwrap();
    st.record_person_review(ROOT, &key, id, &p(true, ""))
        .unwrap();
    let r = st.review(ROOT, id).unwrap().unwrap();
    assert_eq!(r.state, "reviewed");
    assert_eq!(r.person, Some(p(true, "")));
    let said = st.detail(ROOT, &key).unwrap().activity;
    let mine: Vec<_> = said.iter().filter(|a| a.kind == "person_review").collect();
    assert_eq!(mine.len(), 2);
    assert!(mine
        .iter()
        .any(|a| a.actor == "Rui" && a.note.contains("no test")));
}
