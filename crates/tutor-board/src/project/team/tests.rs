use super::super::{Op, ProjectStore};
use super::*;
use serde_json::json;

const ROOT: &str = "/w";
const D: i64 = DAY_MS;
const T0: i64 = 1_763_000_000_000;

fn op(s: &mut ProjectStore, at: i64, v: serde_json::Value) -> Project {
    let o: Op = serde_json::from_value(v).unwrap();
    s.apply(ROOT, "Ana", at, o).unwrap()
}

/// An issue with its people, planned in `sprint` if given.
fn issue(
    s: &mut ProjectStore,
    at: i64,
    title: &str,
    who: (&str, &str),
    sprint: Option<&str>,
) -> String {
    let p = op(
        s,
        at,
        json!({"op": "create_issue", "title": title, "points": 3, "sprint": sprint}),
    );
    let key = p
        .issues
        .iter()
        .find(|i| i.title == title)
        .unwrap()
        .key
        .clone();
    op(
        s,
        at,
        json!({"op": "update_issue", "key": key, "assignee": who.0, "pair": who.1}),
    );
    key
}

fn mv(s: &mut ProjectStore, at: i64, key: &str, to: &[&str]) {
    for t in to {
        op(
            s,
            at,
            json!({"op": "move", "key": key, "to": t, "reason": "test"}),
        );
    }
}

/// A Scrum project with a running sprint of ten days.
fn scrum() -> (ProjectStore, String) {
    let mut s = ProjectStore::in_memory().unwrap();
    op(
        &mut s,
        T0,
        json!({"op": "settings", "method": "scrum", "dor": [], "dod": []}),
    );
    let p = op(
        &mut s,
        T0,
        json!({"op": "create_sprint", "name": "Sprint 1", "goal": "Pay", "start": T0, "end": T0 + 10 * D, "capacity": null}),
    );
    let id = p.sprints[0].id.clone();
    op(&mut s, T0, json!({"op": "start_sprint", "id": id}));
    (s, id)
}

fn keys(v: &[Item]) -> Vec<&str> {
    v.iter().map(|i| i.key.as_str()).collect()
}

#[test]
fn nothing_is_created_for_a_folder_without_a_project() {
    let s = ProjectStore::in_memory().unwrap();
    assert_eq!(s.sprint_now(ROOT, T0).unwrap(), None);
    assert_eq!(s.team(ROOT, T0, T0).unwrap(), None);
    assert!(s.read(ROOT).unwrap().is_none());
}

#[test]
fn the_sprint_in_one_line() {
    let (mut s, id) = scrum();
    let a = issue(&mut s, T0, "a", ("Ana", ""), Some(&id));
    issue(&mut s, T0, "b", ("Rui", ""), Some(&id));
    issue(&mut s, T0, "outside", ("Rui", ""), None);
    mv(
        &mut s,
        T0 + D,
        &a,
        &["progress", "review", "accept", "done"],
    );
    let n = s.sprint_now(ROOT, T0 + 3 * D + 1).unwrap().unwrap();
    assert_eq!(
        (n.name.as_str(), n.goal.as_str(), n.days_left),
        ("Sprint 1", "Pay", 7)
    );
    assert_eq!(
        (n.points, n.done_points, n.issues, n.done_issues),
        (6, 3, 2, 1)
    );
    // late and still open
    assert_eq!(
        s.sprint_now(ROOT, T0 + 12 * D).unwrap().unwrap().days_left,
        0
    );
    // continuous flow has no sprint, even if one was left active
    op(
        &mut s,
        T0 + D,
        json!({"op": "settings", "method": "kanban"}),
    );
    assert_eq!(s.sprint_now(ROOT, T0 + D).unwrap(), None);
}

#[test]
fn the_daily_says_what_changed_and_what_each_one_has() {
    let (mut s, id) = scrum();
    let old = issue(&mut s, T0, "old", ("Ana", ""), Some(&id));
    let fin = issue(&mut s, T0, "finished", ("Ana", ""), Some(&id));
    let cur = issue(&mut s, T0, "current", ("Ana", "Rui"), Some(&id));
    let back = issue(&mut s, T0, "went and came back", ("Rui", ""), Some(&id));
    let next: Vec<String> = (0..5)
        .map(|n| issue(&mut s, T0, &format!("next {n}"), ("Rui", ""), Some(&id)))
        .collect();
    let free = issue(&mut s, T0, "nobody's", ("", " "), Some(&id));
    mv(
        &mut s,
        T0 + D,
        &old,
        &["progress", "review", "accept", "done"],
    );
    mv(&mut s, T0 + D, &fin, &["progress"]);
    let since = T0 + 2 * D;
    mv(&mut s, since, &fin, &["review", "accept", "done"]);
    mv(&mut s, since + 1, &cur, &["progress", "review"]);
    mv(&mut s, since + 1, &back, &["progress", "todo"]);
    op(
        &mut s,
        since + 2,
        json!({"op": "update_issue", "key": cur, "blocked": "waiting for the bank"}),
    );

    let t = s.team(ROOT, since, since + D).unwrap().unwrap();
    let names: Vec<&str> = t.people.iter().map(|p| p.name.as_str()).collect();
    assert_eq!(names, ["Ana", "Rui", ""]);
    let [ana, rui, none] = &t.people[..] else {
        panic!()
    };
    assert_eq!(
        keys(&ana.done),
        [fin.as_str()],
        "not the one of the day before"
    );
    assert_eq!(ana.done[0].from.as_deref(), Some("progress"));
    assert_eq!(keys(&ana.moved), [cur.as_str()]);
    assert_eq!(ana.moved[0].from.as_deref(), Some("todo"));
    assert_eq!(ana.now[0].blocked.as_deref(), Some("waiting for the bank"));
    assert_eq!(
        (ana.now[0].with.as_str(), rui.now[0].with.as_str()),
        ("Rui", "Ana")
    );
    assert_eq!(
        keys(&rui.moved),
        [cur.as_str()],
        "back where it was: it did not move"
    );
    assert_eq!(rui.next.len(), 3);
    assert_eq!(rui.next[0].key, back);
    assert_eq!(rui.next[1].key, next[0]);
    assert_eq!(keys(&none.next), [free.as_str()]);
    assert_eq!((ana.points, ana.done_points), (9, 6));
}

#[test]
fn commits_count_as_work_even_when_the_card_did_not_move() {
    let (mut s, id) = scrum();
    let k = issue(&mut s, T0, "a", ("Ana", ""), Some(&id));
    mv(&mut s, T0, &k, &["progress"]);
    let since = T0 + D;
    op(
        &mut s,
        since,
        json!({"op": "link_commits", "commits": [{"hash": "abc1234", "subject": format!("{k} pay"), "at": since + 5}]}),
    );
    let t = s.team(ROOT, since, since + D).unwrap().unwrap();
    assert_eq!(keys(&t.people[0].moved), [k.as_str()]);
    assert_eq!(
        (t.people[0].moved[0].commits, &t.people[0].moved[0].from),
        (1, &None)
    );
    let t = s.team(ROOT, since + D, since + D).unwrap().unwrap();
    assert!(t.people[0].moved.is_empty());
}

#[test]
fn pairs_count_shared_issues_and_who_never_shared_one() {
    let (mut s, id) = scrum();
    let a = issue(&mut s, T0, "a", ("Ana", "Rui"), Some(&id));
    issue(&mut s, T0, "b", ("Rui", "Ana"), Some(&id));
    issue(&mut s, T0, "c", ("Eva", ""), Some(&id));
    // the same name twice is one person working alone
    issue(&mut s, T0, "d", ("Eva", "Eva"), Some(&id));
    let old = issue(&mut s, T0, "long ago", ("Ana", "Eva"), None);
    mv(&mut s, T0, &old, &["progress", "review", "accept", "done"]);
    mv(&mut s, T0 + 30 * D, &a, &["progress"]);
    let t = s.team(ROOT, T0 + 29 * D, T0 + 30 * D).unwrap().unwrap();
    assert_eq!(t.pairs.len(), 1, "{:?}", t.pairs);
    assert_eq!(
        (t.pairs[0].a.as_str(), t.pairs[0].b.as_str()),
        ("Ana", "Rui")
    );
    assert_eq!((t.pairs[0].keys.len(), t.pairs[0].active), (2, true));
    let apart: Vec<(&str, &str)> = t
        .apart
        .iter()
        .map(|(a, b)| (a.as_str(), b.as_str()))
        .collect();
    assert_eq!(apart, [("Ana", "Eva"), ("Eva", "Rui")]);
}
