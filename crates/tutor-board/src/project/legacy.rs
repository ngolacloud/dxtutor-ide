//! The issues of the old Tasks board (`tasks.sqlite3`, [`crate::Backlog`]) move to the Project (ADR-0014 P4b3).
//!
//! - **Once per folder**, in one transaction: `legacy_moved` records it and a second call does nothing, whichever
//!   window asks. The old file is only read, never written: what has no place here (test results, tokens spent,
//!   the model) stays there.
//! - **Checked before it is kept:** every issue is read back from the Project and compared with the old one; one that
//!   differs undoes everything.
//! - **Nothing is decided for the person:** no issue becomes Ready, no sprint is created. The move is an `imported`
//!   activity, which the cycle time ignores (when the work started is not known).
//! - An issue whose title the Project already has is not created twice (the Studio used to write to both): the one
//!   that exists gets a comment with what the old board said.

use std::collections::HashMap;

use rusqlite::{params, TransactionBehavior};
use serde::Serialize;
use serde_json::Value;

use super::{err, insert_issue, log, read_project, Project, ProjectError, ProjectStore, Said};
use crate::{Backlog, Story};

/// What happened to each issue of the old board.
#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Moved {
    /// `(old id, new key)` of the issues created.
    pub created: Vec<(String, String)>,
    /// `(old id, key)` of the ones the Project already had, by title.
    pub present: Vec<(String, String)>,
}

/// The state of the Project for a column of the old board (the same map as migration 1).
fn state_of(stage: &str) -> &'static str {
    match stage {
        "dev" => "progress",
        "test" => "review",
        "func" => "accept",
        "done" => "done",
        _ => "todo",
    }
}

fn title_of(s: &Story) -> &str {
    match s.want.trim() {
        "" => &s.id,
        t => t,
    }
}

fn meta<'a>(s: &'a Story, key: &str) -> Option<&'a Value> {
    s.meta.as_ref().and_then(|m| m.get(key))
}

fn meta_text<'a>(s: &'a Story, key: &str) -> &'a str {
    meta(s, key).and_then(Value::as_str).unwrap_or("").trim()
}

fn kind_of(s: &Story) -> &'static str {
    if s.kind == "fix" {
        "bug"
    } else if meta(s, "infra").and_then(Value::as_bool) == Some(true) {
        "task"
    } else {
        "story"
    }
}

/// Where it came from, then the texts of the old issue that have no column of their own.
fn description_of(s: &Story, lang: &str) -> String {
    let pt = lang == "pt";
    let mut head = if pt {
        format!(
            "Era a {} do quadro Tasks antigo, sprint {}",
            s.id,
            s.sprint + 1
        )
    } else {
        format!(
            "It was {} on the old Tasks board, sprint {}",
            s.id,
            s.sprint + 1
        )
    };
    let merged = meta_text(s, "merged");
    if !merged.is_empty() {
        head += &if pt {
            format!(", integrada no commit {merged}")
        } else {
            format!(", merged in commit {merged}")
        };
    }
    head.push('.');
    let mut parts = vec![s.note.trim().to_string()];
    let explain = meta_text(s, "explain");
    if !explain.is_empty() {
        parts.push(if pt {
            format!("Explicação de quem validou: {explain}")
        } else {
            format!("Explanation by who validated it: {explain}")
        });
    }
    let prompt = s.prompt.trim();
    if !prompt.is_empty() {
        parts.push(if pt {
            format!("Prompt de execução:\n{prompt}")
        } else {
            format!("Execution prompt:\n{prompt}")
        });
    }
    parts.push(head);
    parts.retain(|p| !p.is_empty());
    parts.join("\n\n")
}

fn criteria(s: &Story) -> Vec<String> {
    s.acceptance
        .iter()
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .collect()
}

/// The first field of `s` that the Project does not have as it was.
fn differs(p: &Project, key: &str, s: &Story) -> Option<&'static str> {
    let Some(i) = p.issues.iter().find(|i| i.key == key) else {
        return Some("issue");
    };
    let texts: Vec<String> = i.acceptance.iter().map(|c| c.text.clone()).collect();
    [
        ("title", i.title == title_of(s)),
        ("kind", i.kind == kind_of(s)),
        ("state", i.state == state_of(&s.stage)),
        ("points", i.points == Some(s.points)),
        ("branch", i.branch == s.branch),
        ("criteria", texts == criteria(s)),
    ]
    .into_iter()
    .find_map(|(what, same)| (!same).then_some(what))
}

impl ProjectStore {
    /// Whether the old board of the folder `from` has moved: from then on nobody reads or writes it.
    pub fn legacy_moved(&self, from: &str) -> Result<bool, ProjectError> {
        Ok(self.conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM legacy_moved WHERE root = ?1)",
            params![from],
            |r| r.get(0),
        )?)
    }

    /// Moves the old board `b` of the folder `from` to the Project of `root` (the same folder, or a project inside
    /// it). `None`: there was nothing to move, or it had moved already.
    pub fn move_legacy_board(
        &mut self,
        from: &str,
        root: &str,
        actor: &str,
        now: i64,
        b: &Backlog,
        lang: &str,
    ) -> Result<Option<Moved>, ProjectError> {
        if b.stories.is_empty() {
            return Ok(None);
        }
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        // the marker first, under the write lock: of two windows, only one moves
        let first = tx.execute(
            "INSERT OR IGNORE INTO legacy_moved (root, project, at, issues) VALUES (?1, ?2, ?3, ?4)",
            params![from, root, now, b.stories.len() as i64],
        )?;
        if first == 0 {
            return Ok(None);
        }
        Self::ensure(&tx, root, now)?;
        let before = read_project(&tx, root)?;
        let have: HashMap<&str, &str> = before
            .issues
            .iter()
            .map(|i| (i.title.trim(), i.key.as_str()))
            .collect();
        let mut out = Moved {
            created: vec![],
            present: vec![],
        };
        for s in &b.stories {
            let description = description_of(s, lang);
            if let Some(key) = have.get(title_of(s)) {
                let note = format!("{} · {}\n\n{description}", s.id, state_of(&s.stage));
                log(
                    &tx,
                    root,
                    key,
                    now,
                    actor,
                    "comment",
                    None,
                    None,
                    note.as_str(),
                )?;
                out.present.push((s.id.clone(), key.to_string()));
                continue;
            }
            let state = state_of(&s.stage);
            let key = insert_issue(
                &tx,
                root,
                actor,
                now,
                title_of(s),
                kind_of(s),
                "medium",
                Some(s.points),
                "",
                &description,
                &criteria(s),
                None,
                Said::OldBoard { id: s.id.clone() },
            )?;
            let story = !s.role.trim().is_empty() || !s.so_that.trim().is_empty();
            let assignee = if meta_text(s, "owner") == "you" {
                actor
            } else {
                ""
            };
            tx.execute(
                "UPDATE issues SET state = ?3, branch = ?4, assignee = ?5, story_as = ?6, story_want = ?7, story_so = ?8
                 WHERE root = ?1 AND key = ?2",
                params![
                    root,
                    key,
                    state,
                    s.branch,
                    assignee,
                    s.role.trim(),
                    if story { s.want.trim() } else { "" },
                    s.so_that.trim()
                ],
            )?;
            log(
                &tx,
                root,
                &key,
                now,
                actor,
                "imported",
                Some("todo"),
                Some(state),
                Said::OldBoard { id: s.id.clone() },
            )?;
            out.created.push((s.id.clone(), key));
        }
        let after = read_project(&tx, root)?;
        let old: HashMap<&str, &Story> = b.stories.iter().map(|s| (s.id.as_str(), s)).collect();
        let wrong = out.created.iter().find_map(|(id, key)| {
            differs(&after, key, old[id.as_str()]).map(|w| format!("{id}: {w}"))
        });
        if wrong.is_some() || after.issues.len() != before.issues.len() + out.created.len() {
            // dropping the transaction undoes everything, the marker included
            return Err(err(
                "legacy",
                format!(
                    "as issues do quadro antigo não ficaram iguais no Project ({}): nada mudou",
                    wrong.unwrap_or_else(|| "número de issues".into())
                ),
            ));
        }
        tx.commit()?;
        Ok(Some(out))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::Sprint;
    use serde_json::json;

    const ROOT: &str = "/w/shop";

    fn story(id: &str, title: &str, stage: &str) -> Story {
        Story {
            id: id.into(),
            sprint: 1,
            role: String::new(),
            want: title.into(),
            so_that: String::new(),
            acceptance: vec![],
            points: 3,
            stage: stage.into(),
            kind: "feature".into(),
            prompt: String::new(),
            note: String::new(),
            branch: None,
            meta: None,
        }
    }

    fn board(stories: Vec<Story>) -> Backlog {
        Backlog {
            problem: String::new(),
            seq: 40,
            sprints: vec![Sprint {
                index: 1,
                goal: String::new(),
            }],
            stories,
        }
    }

    #[test]
    fn every_column_kind_and_text_of_the_old_board_reaches_the_project() {
        let mut full = story("DX-12", "pagar com cartão", "func");
        full.role = "comprador".into();
        full.so_that = "concluir a compra".into();
        full.acceptance = vec![
            "Dado um cartão, quando pago, então fica paga".into(),
            "  ".into(),
        ];
        full.note = "falta o IVA".into();
        full.prompt = "usa o gateway de testes".into();
        full.branch = Some("feature/dx-12-pagar".into());
        full.meta = Some(
            json!({ "owner": "you", "agent": "be", "explain": "passa pelo gateway", "merged": "abc1234" }),
        );
        let mut fix = story("DX-13", "o total", "dev");
        fix.kind = "fix".into();
        let mut infra = story("DX-14", "compose", "backlog");
        infra.meta = Some(json!({ "infra": true }));
        let b = board(vec![
            full,
            fix,
            infra,
            story("DX-15", "testar", "test"),
            story("DX-16", "login", "done"),
            story("DX-17", "", "todo"),
        ]);
        let mut s = ProjectStore::in_memory().unwrap();
        let m = s
            .move_legacy_board(ROOT, ROOT, "Ana", 5, &b, "pt")
            .unwrap()
            .unwrap();
        assert_eq!(m.created.len(), 6);
        assert!(m.present.is_empty());
        let p = s.read(ROOT).unwrap().unwrap();
        let states: Vec<(&str, &str)> = p
            .issues
            .iter()
            .map(|i| (i.kind.as_str(), i.state.as_str()))
            .collect();
        assert_eq!(
            states,
            [
                ("story", "accept"),
                ("bug", "progress"),
                ("task", "todo"),
                ("story", "review"),
                ("story", "done"),
                ("story", "todo")
            ]
        );
        assert_eq!(
            p.issues[5].title, "DX-17",
            "an issue without a title keeps its id as one"
        );
        let i = &p.issues[0];
        assert_eq!(
            (
                i.story_as.as_str(),
                i.story_want.as_str(),
                i.story_so.as_str()
            ),
            ("comprador", "pagar com cartão", "concluir a compra")
        );
        assert_eq!(
            (i.assignee.as_str(), i.branch.as_deref(), i.points),
            ("Ana", Some("feature/dx-12-pagar"), Some(3))
        );
        assert_eq!(i.acceptance.len(), 1);
        for text in [
            "falta o IVA",
            "passa pelo gateway",
            "usa o gateway de testes",
            "DX-12",
            "sprint 2",
            "abc1234",
        ] {
            assert!(i.description.contains(text), "{text} in {}", i.description);
        }
        assert!(
            p.issues.iter().all(|i| !i.ready),
            "nobody approved the Definition of Ready"
        );
        assert!(p.sprints.is_empty());
    }

    #[test]
    fn it_moves_once_and_an_empty_board_leaves_no_mark() {
        let mut s = ProjectStore::in_memory().unwrap();
        assert_eq!(
            s.move_legacy_board(ROOT, ROOT, "Ana", 1, &board(vec![]), "pt")
                .unwrap(),
            None
        );
        assert!(!s.legacy_moved(ROOT).unwrap());
        assert_eq!(
            s.read(ROOT).unwrap(),
            None,
            "nothing to move creates no Project"
        );
        let b = board(vec![story("DX-1", "a", "todo")]);
        assert!(s
            .move_legacy_board(ROOT, ROOT, "Ana", 1, &b, "pt")
            .unwrap()
            .is_some());
        assert_eq!(
            s.move_legacy_board(ROOT, ROOT, "Ana", 2, &b, "pt").unwrap(),
            None
        );
        assert_eq!(s.read(ROOT).unwrap().unwrap().issues.len(), 1);
        assert!(s.legacy_moved(ROOT).unwrap());
        assert!(!s.legacy_moved("/w/other").unwrap());
    }

    #[test]
    fn an_issue_the_project_already_has_gets_a_comment_and_no_copy() {
        let mut s = ProjectStore::in_memory().unwrap();
        s.apply(
            ROOT,
            "Ana",
            1,
            serde_json::from_value(json!({ "op": "create_issue", "title": "Login" })).unwrap(),
        )
        .unwrap();
        let had = s.read(ROOT).unwrap().unwrap().issues[0].clone();
        let mut dup = story("DX-3", "Login", "dev");
        dup.note = "rejeitada: falta o logout".into();
        let b = board(vec![
            dup,
            story("DX-4", "igual", "todo"),
            story("DX-5", "igual", "done"),
        ]);
        let m = s
            .move_legacy_board(ROOT, ROOT, "Ana", 2, &b, "en")
            .unwrap()
            .unwrap();
        assert_eq!(m.present, [("DX-3".to_string(), had.key.clone())]);
        assert_eq!(
            m.created.len(),
            2,
            "two old issues with one title are two issues"
        );
        let p = s.read(ROOT).unwrap().unwrap();
        assert_eq!(p.issues[0].state, had.state);
        let note: String = s
            .conn
            .query_row(
                "SELECT note FROM activity WHERE key = ?1 AND kind = 'comment'",
                params![had.key],
                |r| r.get(0),
            )
            .unwrap();
        assert!(
            note.contains("DX-3 · progress") && note.contains("falta o logout"),
            "{note}"
        );
    }

    #[test]
    fn a_copy_that_differs_undoes_everything() {
        let mut s = ProjectStore::in_memory().unwrap();
        // something rewrites what is written: the check must see it
        s.conn
            .execute_batch(
                "CREATE TRIGGER bad AFTER UPDATE OF state ON issues WHEN NEW.state = 'progress' BEGIN
                   UPDATE issues SET points = 99 WHERE root = NEW.root AND key = NEW.key; END;",
            )
            .unwrap();
        let b = board(vec![story("DX-1", "a", "todo"), story("DX-2", "b", "dev")]);
        let e = s
            .move_legacy_board(ROOT, ROOT, "Ana", 1, &b, "pt")
            .unwrap_err();
        assert!(e.message.contains("DX-2: points"), "{}", e.message);
        assert!(!s.legacy_moved(ROOT).unwrap());
        assert_eq!(s.read(ROOT).unwrap(), None);
    }
}
