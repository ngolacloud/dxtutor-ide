//! What Co-Dev works on next (the owner's decision of 2026-12-22: Co-Dev governs the backlog). Pure: from the
//! Project as the store loads it.
//!
//! - an issue already In progress comes first: work that started is finished before new work starts;
//! - then the To do issue that can start — its dependencies Done, not blocked, Ready (what it lacks is said) — in
//!   the active sprint's first when there is one, by priority, then the board's order (rank), then its number;
//! - nothing can start but work is open: what waits, and on whom (Review and Acceptance are the human's);
//! - every issue Done: the project is finished, and Co-Dev says so instead of inventing more work.

use super::lack::{listed, Lack};
use super::{Issue, Project};

/// What `i` lacks to start, the person's approval apart: `project.start` asks it, and their yes is that approval (the
/// owner's decision of 2026-12-22: one yes, after reading the story).
pub fn missing_but_the_yes(i: &Issue) -> Vec<&Lack> {
    i.missing.iter().filter(|m| **m != Lack::Approval).collect()
}

/// The answer of [`next`].
#[derive(Debug, Clone, PartialEq)]
pub enum Next<'a> {
    /// No issues at all: the backlog comes first (`/backlog`, then `/project`).
    Empty,
    /// Every issue is Done.
    Finished { done: usize },
    /// Work already In progress: finish it first.
    Resume(&'a Issue),
    /// The next issue to start.
    Start(&'a Issue),
    /// Open work, none of it can start now.
    Waiting {
        /// In Review or Acceptance: the human's to look at.
        human: Vec<&'a Issue>,
        /// To do, held back: the issue and why.
        held: Vec<(&'a Issue, String)>,
    },
}

fn priority(i: &Issue) -> u8 {
    match i.priority.as_str() {
        "highest" | "critical" => 0,
        "high" => 1,
        "medium" => 2,
        "low" => 3,
        _ => 4,
    }
}

fn number(key: &str) -> u64 {
    key.rsplit('-')
        .next()
        .and_then(|n| n.parse().ok())
        .unwrap_or(u64::MAX)
}

/// What holds a To do issue back (`None`: it can start).
fn held_by(p: &Project, i: &Issue) -> Option<String> {
    // ADR-0024 N5: until the project's start is over only the skeleton's issue starts
    if let Some(s) = p
        .start
        .as_ref()
        .filter(|s| s.skeleton.as_deref() != Some(i.key.as_str()))
    {
        return Some(s.why.clone());
    }
    if let Some(b) = i.blocked.as_deref().filter(|b| !b.trim().is_empty()) {
        return Some(format!("blocked: {b}"));
    }
    let open: Vec<&str> = i
        .deps
        .iter()
        .filter(|d| {
            p.issues
                .iter()
                .find(|x| &x.key == *d)
                .is_some_and(|x| x.state != "done")
        })
        .map(String::as_str)
        .collect();
    if !open.is_empty() {
        return Some(format!("waits for {}", open.join(", ")));
    }
    let missing = missing_but_the_yes(i);
    if !missing.is_empty() {
        return Some(format!("not Ready: {}", listed(missing)));
    }
    None
}

/// What Co-Dev works on next in `p`.
pub fn next(p: &Project) -> Next<'_> {
    if p.issues.is_empty() {
        return Next::Empty;
    }
    if p.issues.iter().all(|i| i.state == "done") {
        return Next::Finished {
            done: p.issues.len(),
        };
    }
    let order = |a: &&Issue, b: &&Issue| {
        (priority(a), a.rank, number(&a.key))
            .partial_cmp(&(priority(b), b.rank, number(&b.key)))
            .unwrap_or(std::cmp::Ordering::Equal)
    };
    let mut doing: Vec<&Issue> = p.issues.iter().filter(|i| i.state == "progress").collect();
    doing.sort_by(order);
    if let Some(i) = doing.first() {
        return Next::Resume(i);
    }
    let sprint = p
        .sprints
        .iter()
        .find(|s| s.state == "active")
        .map(|s| s.id.clone());
    let mut todo: Vec<&Issue> = p.issues.iter().filter(|i| i.state == "todo").collect();
    todo.sort_by(|a, b| {
        let in_sprint = |i: &Issue| sprint.is_some() && i.sprint == sprint;
        in_sprint(b).cmp(&in_sprint(a)).then_with(|| order(a, b))
    });
    let mut held = vec![];
    for i in todo {
        match held_by(p, i) {
            None => return Next::Start(i),
            Some(why) => held.push((i, why)),
        }
    }
    Next::Waiting {
        human: p
            .issues
            .iter()
            .filter(|i| matches!(i.state.as_str(), "review" | "accept"))
            .collect(),
        held,
    }
}

/// The user story of `i` in a few lines: what the human reads before saying yes, and what the model works from.
pub fn summary(i: &Issue) -> String {
    let mut s = format!(
        "{} — {} ({}, {}, priority {}{})",
        i.key,
        i.title,
        i.kind,
        i.points
            .map(|n| format!("{n} points"))
            .unwrap_or_else(|| "not estimated".into()),
        i.priority,
        if i.epic.is_empty() {
            String::new()
        } else {
            format!(", epic {}", i.epic)
        }
    );
    if !i.story_want.trim().is_empty() {
        s.push_str(&format!(
            "\nAs {}, I want {}, so that {}.",
            i.story_as.trim(),
            i.story_want.trim(),
            i.story_so.trim()
        ));
    } else if !i.description.trim().is_empty() {
        let d: String = i.description.trim().chars().take(300).collect();
        s.push_str(&format!("\n{d}"));
    }
    if !i.acceptance.is_empty() {
        s.push_str("\nAcceptance:");
        for c in i.acceptance.iter().take(8) {
            s.push_str(&format!("\n- {}", c.text));
        }
    }
    if !i.scope.is_empty() {
        s.push_str(&format!("\nScope: {}", i.scope.join(", ")));
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::project::Criterion;

    fn issue(key: &str, state: &str, priority: &str, rank: f64) -> Issue {
        Issue {
            key: key.into(),
            uid: String::new(),
            title: format!("t {key}"),
            kind: "story".into(),
            priority: priority.into(),
            points: Some(3),
            assignee: String::new(),
            pair: String::new(),
            epic: String::new(),
            component: String::new(),
            cos: "standard".into(),
            blocked: None,
            rank,
            state: state.into(),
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

    fn project(issues: Vec<Issue>) -> Project {
        Project {
            root: "/p".into(),
            key_prefix: "P".into(),
            method: "kanban".into(),
            iter_days: 14,
            wip: Default::default(),
            dor: vec![],
            dod: vec![],
            checks: vec![],
            start: None,
            guided: false,
            issues,
            sprints: vec![],
            releases: vec![],
            retro: vec![],
            inbox: vec![],
        }
    }

    #[test]
    fn in_progress_first_then_the_todo_that_can_start_by_priority_rank_and_number() {
        let mut a = issue("P-3", "todo", "medium", 2.0);
        a.deps = vec!["P-1".into()];
        let b = issue("P-10", "todo", "medium", 1.0);
        let c = issue("P-4", "todo", "high", 9.0);
        let done = issue("P-1", "done", "high", 0.0);
        let p = project(vec![a.clone(), b.clone(), c.clone(), done]);
        assert_eq!(next(&p), Next::Start(&p.issues[2]), "high priority first");
        let p = project(vec![a, b, issue("P-2", "progress", "low", 5.0)]);
        assert_eq!(
            next(&p),
            Next::Resume(&p.issues[2]),
            "work started is finished first"
        );
    }

    #[test]
    fn what_holds_an_issue_back_is_said_and_the_humans_part_is_listed() {
        let mut a = issue("P-2", "todo", "high", 0.0);
        a.deps = vec!["P-1".into()];
        let mut b = issue("P-3", "todo", "high", 1.0);
        b.blocked = Some("needs the API key".into());
        let mut c = issue("P-4", "todo", "high", 2.0);
        c.missing = vec![Lack::Criteria, Lack::Approval];
        let r = issue("P-1", "review", "high", 3.0);
        let p = project(vec![a, b, c, r]);
        match next(&p) {
            Next::Waiting { human, held } => {
                assert_eq!(
                    human.iter().map(|i| i.key.as_str()).collect::<Vec<_>>(),
                    ["P-1"]
                );
                let why: Vec<String> = held.iter().map(|(i, w)| format!("{} {w}", i.key)).collect();
                assert_eq!(
                    why,
                    [
                        "P-2 waits for P-1",
                        "P-3 blocked: needs the API key",
                        "P-4 not Ready: acceptance criteria"
                    ]
                );
            }
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn an_issue_that_only_lacks_the_persons_yes_can_start_project_start_asks_it() {
        let mut a = issue("P-2", "todo", "high", 0.0);
        a.missing = vec![Lack::Approval];
        let p = project(vec![issue("P-1", "done", "high", 0.0), a]);
        assert_eq!(next(&p), Next::Start(&p.issues[1]));
    }

    #[test]
    fn every_issue_done_is_a_finished_project_and_none_is_an_empty_one() {
        let p = project(vec![
            issue("P-1", "done", "high", 0.0),
            issue("P-2", "done", "low", 1.0),
        ]);
        assert_eq!(next(&p), Next::Finished { done: 2 });
        assert_eq!(next(&project(vec![])), Next::Empty);
    }

    #[test]
    fn the_summary_is_the_story_its_criteria_and_its_scope() {
        let mut i = issue("P-3", "todo", "medium", 0.0);
        i.story_as = "a network admin".into();
        i.story_want = "to ping a host".into();
        i.story_so = "I know it answers".into();
        i.acceptance = vec![Criterion {
            text: "Given a host, when I ping it, then I see the time".into(),
            done: false,
        }];
        i.scope = vec!["src/main.rs".into()];
        assert_eq!(
            summary(&i),
            "P-3 — t P-3 (story, 3 points, priority medium)\nAs a network admin, I want to ping a host, so that I know it answers.\nAcceptance:\n- Given a host, when I ping it, then I see the time\nScope: src/main.rs"
        );
    }
}
