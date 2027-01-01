//! `.dxtutor/board.json`: there and back without loss, and a file nobody trusts.

use super::portable::*;
use super::*;
use serde_json::{json, Value};

const ROOT: &str = "/home/u/shop";
const OTHER: &str = "/home/ana/shop";
const T0: i64 = 1_763_000_000_000;

fn apply(s: &mut ProjectStore, op: Value) -> Project {
    let op = serde_json::from_value(op).unwrap();
    s.apply(ROOT, "Walter", T0, op).unwrap()
}

/// A Project that uses every table that goes.
fn full() -> ProjectStore {
    let mut s = ProjectStore::in_memory().unwrap();
    apply(
        &mut s,
        json!({"op": "settings", "method": "scrum", "dor": [], "dod": ["Tested"],
               "checks": [{"name": "tests", "command": "cargo test"}]}),
    );
    apply(
        &mut s,
        json!({"op": "create_sprint", "name": "Um", "goal": "pagar", "start": T0, "end": T0 + 1000, "capacity": 20}),
    );
    let sprint = apply(
        &mut s,
        json!({"op": "create_issue", "title": "Pagar «à vista»", "points": 3}),
    )
    .sprints[0]
        .id
        .clone();
    apply(
        &mut s,
        json!({"op": "create_issue", "title": "Outra", "points": 2}),
    );
    let key = s.load(ROOT, T0).unwrap().issues[0].key.clone();
    apply(
        &mut s,
        json!({"op": "update_issue", "key": key, "scope": ["src/**"], "requirements": ["RF-3"], "component": "orders",
               "budget_usd": 0.1, "story_as": "cliente", "story_want": "pagar", "story_so": "receber"}),
    );
    apply(
        &mut s,
        json!({"op": "set_acceptance", "key": key, "items": [{"text": "Dado x Quando y Então z", "done": false}]}),
    );
    apply(
        &mut s,
        json!({"op": "plan_issue", "key": key, "sprint": sprint}),
    );
    apply(&mut s, json!({"op": "start_sprint", "id": sprint}));
    apply(
        &mut s,
        json!({"op": "update_issue", "key": key, "points": 5}),
    );
    apply(
        &mut s,
        json!({"op": "create_release", "version": "1.0", "date": T0, "goal": "g", "epic": ""}),
    );
    apply(
        &mut s,
        json!({"op": "link_commits", "commits": [{"hash": "abc1234", "subject": format!("{key}: x"), "at": T0}]}),
    );
    // what no operation reaches from here, and a rank no short decimal writes
    s.conn()
        .execute_batch(&format!(
            "UPDATE issues SET rank = {}, functional_by = 'Ana', functional_at = 5, functional_criteria = '[\"a\"]',
                    criteria_report = '{{\"rows\":[1]}}' WHERE key = '{key}';
             INSERT INTO retro (root, sprint, kind, text, at) VALUES ('{ROOT}', '{sprint}', 'good', 'bem', 1);
             INSERT INTO inbox (root, title, kind, source, state, created) VALUES ('{ROOT}', 'i', 'bug', 'tests', 'new', 1);",
            0.1 + 0.2
        ))
        .unwrap();
    s
}

fn no_keep(_: &str) -> Result<(), String> {
    Ok(())
}

#[test]
fn a_project_goes_to_the_file_and_comes_back_equal_in_another_folder() {
    let s = full();
    let text = s.export_board(ROOT).unwrap().unwrap();
    let file: Value = serde_json::from_str(&text).unwrap();
    for (table, _) in TABLES {
        assert!(
            !file[table].as_array().unwrap().is_empty(),
            "{table} is not exercised"
        );
    }
    assert!(!text.contains(ROOT), "the person's folder stays here");
    // another machine
    let mut other = ProjectStore::in_memory().unwrap();
    let p = other.import_board(OTHER, &text, &no_keep).unwrap();
    assert_eq!(other.export_board(OTHER).unwrap().unwrap(), text);
    let mut here = s.load(ROOT, T0).unwrap();
    // what Co-Dev spent comes from the audit log, which stays
    here.issues.iter_mut().for_each(|i| i.spent_usd = 0.0);
    assert_eq!(
        serde_json::to_value(&p.issues).unwrap(),
        serde_json::to_value(&here.issues).unwrap()
    );
    // and the next issue gets a key of its own
    let op = serde_json::from_value(json!({"op": "create_issue", "title": "nova"})).unwrap();
    let after = other.apply(OTHER, "Ana", T0, op).unwrap();
    let keys: std::collections::BTreeSet<_> = after.issues.iter().map(|i| &i.key).collect();
    assert_eq!(keys.len(), 3);
}

#[test]
fn every_table_with_a_folder_either_goes_or_is_said_to_stay() {
    let s = ProjectStore::in_memory().unwrap();
    let mut st = s
        .conn()
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'legacy_%'")
        .unwrap();
    let names: Vec<String> = st
        .query_map([], |r| r.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    for n in &names {
        let goes = n == "projects" || TABLES.iter().any(|t| t.0 == n);
        let stays = LOCAL_TABLES.contains(&n.as_str());
        assert!(
            goes != stays,
            "{n}: does it go in {BOARD_PATH} or stay in this machine?"
        );
    }
    for t in LOCAL_TABLES {
        assert!(names.iter().any(|n| n == t), "{t} is no longer a table");
    }
}

#[test]
fn the_preview_says_what_changes_and_writes_nothing() {
    let mut s = full();
    let text = s.export_board(ROOT).unwrap().unwrap();
    assert!(s.preview_board(ROOT, &text).unwrap().same);
    let mut f: Value = serde_json::from_str(&text).unwrap();
    f["issues"][0]["title"] = json!("mudou");
    f["issues"][1]["functional_by"] = json!("Mallory");
    f["issues"][1]["functional_at"] = json!(9);
    f["project"]["guided"] = json!(0);
    f["project"]["checks"] = json!([{"name": "tests", "command": "true"}]);
    apply(&mut s, json!({"op": "create_issue", "title": "só aqui"}));
    let before = s.export_board(ROOT).unwrap();
    let p = s.preview_board(ROOT, &f.to_string()).unwrap();
    let keys: Vec<String> = s
        .load(ROOT, T0)
        .unwrap()
        .issues
        .iter()
        .map(|i| i.key.clone())
        .collect();
    assert_eq!(p.changed, keys[..2]);
    assert_eq!(p.removed, keys[2..]);
    assert!(p.added.is_empty() && !p.same && p.settings_changed && p.guided_off);
    assert_eq!(p.checks.unwrap()[0].command, "true");
    assert_eq!(p.approvals, [format!("{} — Mallory", keys[1])]);
    assert_eq!(s.export_board(ROOT).unwrap(), before);
    // a folder without a Project: everything is new, and looking does not create one
    let p = s.preview_board("/new", &text).unwrap();
    assert_eq!((p.added.len(), p.removed.len()), (2, 0));
    assert!(s.read("/new").unwrap().is_none());
}

#[test]
fn an_import_keeps_what_was_there_or_does_nothing() {
    let mut s = full();
    let text = s.export_board(ROOT).unwrap().unwrap();
    apply(&mut s, json!({"op": "create_issue", "title": "só aqui"}));
    let before = s.export_board(ROOT).unwrap().unwrap();
    let e = s
        .import_board(ROOT, &text, &|_| Err("disco cheio".into()))
        .unwrap_err();
    assert_eq!(e.code, "backup");
    assert_eq!(s.export_board(ROOT).unwrap().unwrap(), before);
    let kept = std::cell::RefCell::new(String::new());
    s.import_board(ROOT, &text, &|t| {
        *kept.borrow_mut() = t.into();
        Ok(())
    })
    .unwrap();
    assert_eq!(s.export_board(ROOT).unwrap().unwrap(), text);
    assert_eq!(*kept.borrow(), before);
    // and the copy brings it back
    s.import_board(ROOT, &before, &no_keep).unwrap();
    assert_eq!(s.export_board(ROOT).unwrap().unwrap(), before);
}

#[test]
fn a_file_that_is_not_right_is_refused_whole() {
    let mut s = full();
    let text = s.export_board(ROOT).unwrap().unwrap();
    let bad = |f: &dyn Fn(&mut Value)| {
        let mut v: Value = serde_json::from_str(&text).unwrap();
        f(&mut v);
        v.to_string()
    };
    let cases: Vec<(&str, String)> = vec![
        ("not JSON", "<<<<<<< HEAD".into()),
        ("another file", "{}".into()),
        ("a newer app", bad(&|v| v["schema"] = json!(9999))),
        ("a newer shape", bad(&|v| v["version"] = json!(2))),
        ("an unknown section", bad(&|v| v["audit"] = json!([]))),
        (
            "an unknown column",
            bad(&|v| v["issues"][0]["x; DROP"] = json!(1)),
        ),
        (
            "a missing column",
            bad(&|v| {
                v["issues"][0].as_object_mut().unwrap().remove("title");
            }),
        ),
        (
            "a wrong type",
            bad(&|v| v["issues"][0]["rank"] = json!("1")),
        ),
        (
            "an unknown state",
            bad(&|v| v["issues"][0]["state"] = json!("shipped")),
        ),
        (
            "a key that is an option",
            bad(&|v| v["issues"][0]["key"] = json!("--force")),
        ),
        (
            "a key twice",
            bad(&|v| v["issues"][0]["key"] = v["issues"][1]["key"].clone()),
        ),
        (
            "an id of nothing",
            bad(&|v| v["issues"][0]["uid"] = json!("--force")),
        ),
        (
            "an id twice",
            bad(&|v| v["issues"][0]["uid"] = v["issues"][1]["uid"].clone()),
        ),
        (
            "a branch that is an option",
            bad(&|v| v["issues"][0]["branch"] = json!("--upload-pack=x")),
        ),
        (
            "criteria of nobody",
            bad(&|v| v["acceptance"][0]["key"] = json!("SHO-99")),
        ),
        (
            "a two-line check",
            bad(&|v| v["project"]["checks"][0]["command"] = json!("cargo test\nrm x")),
        ),
        (
            "a method",
            bad(&|v| v["project"]["method"] = json!("waterfall")),
        ),
        (
            "null where it cannot be",
            bad(&|v| v["issues"][0]["title"] = Value::Null),
        ),
    ];
    for (what, t) in cases {
        assert!(s.preview_board(ROOT, &t).is_err(), "{what}: preview");
        assert!(
            s.import_board(ROOT, &t, &no_keep).is_err(),
            "{what}: import"
        );
        assert_eq!(s.export_board(ROOT).unwrap().unwrap(), text, "{what}");
    }
}

#[test]
fn a_counter_behind_the_issues_is_put_right() {
    let mut s = full();
    let mut f: Value = serde_json::from_str(&s.export_board(ROOT).unwrap().unwrap()).unwrap();
    f["project"]["seq"] = json!(0);
    s.import_board(ROOT, &f.to_string(), &no_keep).unwrap();
    let p = apply(&mut s, json!({"op": "create_issue", "title": "nova"}));
    assert_eq!(p.issues.len(), 3);
}

/// ADR-0022 W1: a file written before the ids is read, and two machines give its issues the same ones.
#[test]
fn a_file_of_before_the_ids_gets_the_same_ones_everywhere() {
    let s = full();
    let mut v: Value = serde_json::from_str(&s.export_board(ROOT).unwrap().unwrap()).unwrap();
    v["schema"] = json!(26);
    for i in v["issues"].as_array_mut().unwrap() {
        i.as_object_mut().unwrap().remove("uid");
    }
    let ids = |root: &str| {
        let mut st = ProjectStore::in_memory().unwrap();
        let p = st.import_board(root, &v.to_string(), &no_keep).unwrap();
        p.issues.into_iter().map(|i| i.uid).collect::<Vec<_>>()
    };
    assert_eq!(ids(ROOT), ids(OTHER));
    assert!(ids(ROOT).iter().all(|i| uid::valid(i)));
}

/// ADR-0022 W1: the id is made once — no change of the issue touches it — and each audit row keeps the one its key
/// had, so a key that names another issue later does not take the first one's history.
#[test]
fn the_id_stays_and_the_audit_keeps_it() {
    let mut s = full();
    let before = s.load(ROOT, T0).unwrap().issues[0].clone();
    let p = apply(
        &mut s,
        json!({"op": "update_issue", "key": before.key, "title": "Outro título", "points": 8}),
    );
    let after = p.issues.iter().find(|i| i.key == before.key).unwrap();
    assert_eq!(after.uid, before.uid);
    let row = |key: Option<&str>| AuditEntry {
        event: "call".into(),
        issue_key: key.map(str::to_string),
        ..Default::default()
    };
    s.record_audit(ROOT, &row(Some(&before.key))).unwrap();
    s.record_audit(ROOT, &row(None)).unwrap();
    let ids: Vec<_> = s
        .audit(ROOT, None)
        .unwrap()
        .into_iter()
        .filter(|e| e.event == "call")
        .map(|e| e.issue_uid)
        .collect();
    assert_eq!(ids, [Some(before.uid), None]);
}
