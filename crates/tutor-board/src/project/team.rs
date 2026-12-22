//! Who did what and who works with whom (ADR-0018 G5a): the sprint for the status bar, the Daily and «Team & pairs».
//!
//! Read-only and only from what the store recorded: the state changes in the activity log, the linked commits, and
//! each issue's owner and pair. An issue belongs to its owner and to its pair as they are NOW — the store does not
//! keep who paired before a change of pair, so the pairs count issues, not hours, and the screen says so. Work with
//! no owner stays in a nameless group instead of being given to whoever moved the card.

use std::collections::{BTreeMap, BTreeSet};

use rusqlite::{params, Connection};
use serde::Serialize;

use super::{Issue, Project, ProjectError, DAY_MS};

/// How far back a finished issue still counts for the pairs.
pub const PAIR_DAYS: i64 = 28;
/// «Next» lists at most this many issues per person.
const NEXT: usize = 3;
/// With more people than this, «have not paired yet» is a long list nobody reads.
const APART_PEOPLE: usize = 8;

/// The running sprint in one line.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SprintNow {
    pub id: String,
    pub name: String,
    pub goal: String,
    pub start: i64,
    pub end: i64,
    /// Whole days until the end, today included; 0: it is over and still open.
    pub days_left: i64,
    pub points: u32,
    pub done_points: u32,
    pub issues: u32,
    pub done_issues: u32,
}

/// An issue in someone's day.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub key: String,
    pub title: String,
    pub state: String,
    /// The state it had when the period began, when it moved in it.
    pub from: Option<String>,
    /// Commits linked in the period.
    pub commits: u32,
    /// When it entered its current state.
    pub entered: i64,
    pub blocked: Option<String>,
    /// The other person on it; empty: nobody.
    pub with: String,
}

#[derive(Serialize, Clone, Debug, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct Person {
    /// Empty: issues with no owner.
    pub name: String,
    /// Finished in the period.
    pub done: Vec<Item>,
    /// Moved or got commits in the period, and not finished.
    pub moved: Vec<Item>,
    /// In progress, in review or in testing.
    pub now: Vec<Item>,
    /// To do in the running sprint, the first ones by rank.
    pub next: Vec<Item>,
    /// Their points in the running sprint, and how many are done.
    pub points: u32,
    pub done_points: u32,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Pair {
    pub a: String,
    pub b: String,
    /// The issues they share: open ones, and finished in the last [`PAIR_DAYS`].
    pub keys: Vec<String>,
    /// At least one of them is being worked on now.
    pub active: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Team {
    pub since: i64,
    pub pair_days: i64,
    /// By name; the nameless group last.
    pub people: Vec<Person>,
    /// Most shared issues first.
    pub pairs: Vec<Pair>,
    /// People who share no issue; empty with more than a handful of people.
    pub apart: Vec<(String, String)>,
}

pub fn sprint_now(p: &Project, now: i64) -> Option<SprintNow> {
    let s = (p.method != "kanban")
        .then(|| p.sprints.iter().find(|s| s.state == "active"))
        .flatten()?;
    let of: Vec<&Issue> = p
        .issues
        .iter()
        .filter(|i| i.sprint.as_deref() == Some(s.id.as_str()))
        .collect();
    let done: Vec<&&Issue> = of.iter().filter(|i| i.state == "done").collect();
    Some(SprintNow {
        id: s.id.clone(),
        name: s.name.clone(),
        goal: s.goal.clone(),
        start: s.start,
        end: s.end,
        days_left: ((s.end - now) as f64 / DAY_MS as f64).ceil().max(0.0) as i64,
        points: of.iter().filter_map(|i| i.points).sum(),
        done_points: done.iter().filter_map(|i| i.points).sum(),
        issues: of.len() as u32,
        done_issues: done.len() as u32,
    })
}

/// Each issue that changed state in the period → the state it had before.
fn moved_since(
    c: &Connection,
    root: &str,
    since: i64,
) -> Result<BTreeMap<String, String>, ProjectError> {
    // `imported`: already built when the Project was created — nobody finished it in the period
    let mut q = c.prepare(
        "SELECT key, from_state FROM activity
         WHERE root = ?1 AND at >= ?2 AND from_state IS NOT NULL AND to_state IS NOT NULL AND kind <> 'imported'
         ORDER BY at, id",
    )?;
    let rows = q.query_map(params![root, since], |r| Ok((r.get(0)?, r.get(1)?)))?;
    let mut out = BTreeMap::new();
    for r in rows {
        let (key, from): (String, String) = r?;
        out.entry(key).or_insert(from);
    }
    Ok(out)
}

/// The owner and the pair, without blanks or the same person twice; nobody: the nameless one.
fn people_of(i: &Issue) -> Vec<(String, String)> {
    let (a, b) = (i.assignee.trim(), i.pair.trim());
    match (a.is_empty(), b.is_empty() || a == b) {
        (true, true) => vec![(String::new(), String::new())],
        (true, false) => vec![(b.into(), String::new())],
        (false, true) => vec![(a.into(), String::new())],
        (false, false) => vec![(a.into(), b.into()), (b.into(), a.into())],
    }
}

pub fn compute(c: &Connection, p: &Project, since: i64, now: i64) -> Result<Team, ProjectError> {
    let moved = moved_since(c, &p.root, since)?;
    let sprint = (p.method != "kanban")
        .then(|| p.sprints.iter().find(|s| s.state == "active"))
        .flatten()
        .map(|s| s.id.as_str());
    let mut people: BTreeMap<String, Person> = BTreeMap::new();
    let mut pairs: BTreeMap<(String, String), Pair> = BTreeMap::new();
    let mut issues: Vec<&Issue> = p.issues.iter().collect();
    issues.sort_by(|a, b| a.rank.total_cmp(&b.rank));
    for i in issues {
        // a card that went and came back did not move
        let from = moved.get(&i.key).filter(|f| **f != i.state).cloned();
        let commits = i
            .links
            .iter()
            .filter(|l| l.kind == "commit" && l.at >= since)
            .count() as u32;
        let in_sprint = sprint.is_some() && i.sprint.as_deref() == sprint;
        let working = matches!(i.state.as_str(), "progress" | "review" | "accept");
        let who = people_of(i);
        if let [(a, b), _] = &who[..] {
            if i.state != "done" || i.since >= now - PAIR_DAYS * DAY_MS {
                let k = if a <= b { (a, b) } else { (b, a) };
                let pair = pairs
                    .entry((k.0.clone(), k.1.clone()))
                    .or_insert_with(|| Pair {
                        a: k.0.clone(),
                        b: k.1.clone(),
                        keys: vec![],
                        active: false,
                    });
                pair.keys.push(i.key.clone());
                pair.active |= working;
            }
        }
        for (name, with) in who {
            let item = Item {
                key: i.key.clone(),
                title: i.title.clone(),
                state: i.state.clone(),
                from: from.clone(),
                commits,
                entered: i.since,
                blocked: i.blocked.clone(),
                with,
            };
            let x = people.entry(name.clone()).or_insert_with(|| Person {
                name,
                ..Person::default()
            });
            if in_sprint {
                let pts = i.points.unwrap_or(0);
                x.points += pts;
                x.done_points += if i.state == "done" { pts } else { 0 };
            }
            if i.state == "done" {
                if item.from.is_some() {
                    x.done.push(item);
                }
                continue;
            }
            if item.from.is_some() || commits > 0 {
                x.moved.push(item.clone());
            }
            if working {
                x.now.push(item);
            } else if in_sprint && x.next.len() < NEXT {
                x.next.push(item);
            }
        }
    }
    let shared: BTreeSet<(String, String)> = pairs.keys().cloned().collect();
    // someone whose only issues are old and finished, or not planned yet, has no day to tell
    let mut people: Vec<Person> = people
        .into_values()
        .filter(|x| {
            !(x.done.is_empty() && x.moved.is_empty() && x.now.is_empty() && x.next.is_empty())
                || x.points > 0
                || shared.iter().any(|(a, b)| *a == x.name || *b == x.name)
        })
        .collect();
    people.sort_by_key(|x| (x.name.is_empty(), x.name.to_lowercase()));
    let names: Vec<&String> = people
        .iter()
        .map(|x| &x.name)
        .filter(|n| !n.is_empty())
        .collect();
    let mut apart = vec![];
    if names.len() <= APART_PEOPLE {
        for (n, a) in names.iter().enumerate() {
            for b in &names[n + 1..] {
                let k = if a <= b { (*a, *b) } else { (*b, *a) };
                if !shared.contains(&(k.0.clone(), k.1.clone())) {
                    apart.push(((*a).clone(), (*b).clone()));
                }
            }
        }
    }
    let mut pairs: Vec<Pair> = pairs.into_values().collect();
    pairs.sort_by_key(|x| (std::cmp::Reverse(x.keys.len()), x.a.clone(), x.b.clone()));
    Ok(Team {
        since,
        pair_days: PAIR_DAYS,
        people,
        pairs,
        apart,
    })
}

#[cfg(test)]
mod tests;
