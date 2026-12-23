//! Several commands open the same base at the same moment (the app's start on a new or an older base): every
//! open succeeds. Measured before the fix, four threads on a new file: an open failed in 35 of 40 rounds, with
//! `database is locked` in 1 ms (the switch to WAL does not wait for the `busy_timeout`) or `table … already
//! exists` (two migrations of the same version).
use rusqlite::Connection;
use std::path::Path;
use std::sync::Barrier;
use tutor_board::project::autonomy::Grant;
use tutor_board::project::{schema::SCHEMA_VERSION, AuditEntry, ProjectStore};
use tutor_board::{Backlog, BoardStore, Sprint, Story};

const ROUNDS: usize = 12;
const OPENERS: usize = 4;
const T0: i64 = 1_800_000_000_000;

/// Opens `path` from `OPENERS` threads released together; the errors.
fn together(path: &Path, open: fn(&Path) -> Result<(), String>) -> Vec<String> {
    let gate = Barrier::new(OPENERS);
    std::thread::scope(|s| {
        let all: Vec<_> = (0..OPENERS)
            .map(|_| {
                s.spawn(|| {
                    gate.wait();
                    open(path)
                })
            })
            .collect();
        all.into_iter()
            .filter_map(|h| h.join().unwrap().err())
            .collect()
    })
}

fn project(p: &Path) -> Result<(), String> {
    ProjectStore::open(p).map(drop)
}

fn board(p: &Path) -> Result<(), String> {
    BoardStore::open(p).map(drop).map_err(|e| e.to_string())
}

fn one_story() -> Backlog {
    Backlog {
        problem: "p".into(),
        seq: 2,
        sprints: vec![Sprint {
            index: 0,
            goal: "g".into(),
        }],
        stories: vec![Story {
            id: "DX-1".into(),
            sprint: 0,
            role: "dev".into(),
            want: "logs".into(),
            so_that: "debug".into(),
            acceptance: vec!["shows logs".into()],
            points: 2,
            stage: "test".into(),
            kind: "fix".into(),
            prompt: "".into(),
            note: "".into(),
            branch: None,
            meta: None,
        }],
    }
}

#[test]
fn a_new_project_base_opens_from_every_thread_and_is_migrated_once() {
    let d = tempfile::tempdir().unwrap();
    for r in 0..ROUNDS {
        let p = d.path().join(format!("board-{r}.sqlite3"));
        assert_eq!(together(&p, project), Vec::<String>::new(), "round {r}");
        let versions: Vec<u32> = Connection::open(&p)
            .unwrap()
            .prepare("SELECT version FROM schema_version ORDER BY rowid")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(versions, (1..=SCHEMA_VERSION).collect::<Vec<_>>());
    }
}

/// The base of an older app: its board becomes issues once, whoever gets there first.
#[test]
fn an_older_base_is_brought_forward_once() {
    let d = tempfile::tempdir().unwrap();
    for r in 0..ROUNDS {
        let p = d.path().join(format!("board-{r}.sqlite3"));
        BoardStore::open(&p)
            .unwrap()
            .save_board("/p", &one_story(), T0)
            .unwrap();
        assert_eq!(together(&p, project), Vec::<String>::new(), "round {r}");
        let s = ProjectStore::open(&p).unwrap();
        assert_eq!(s.load("/p", T0).unwrap().issues.len(), 1);
    }
}

/// The Tasks board has its own file: a new one, and one written before the `meta` column.
#[test]
fn the_tasks_board_opens_from_every_thread() {
    let d = tempfile::tempdir().unwrap();
    for r in 0..ROUNDS {
        let new = d.path().join(format!("tasks-{r}.sqlite3"));
        assert_eq!(
            together(&new, board),
            Vec::<String>::new(),
            "new, round {r}"
        );
        let old = d.path().join(format!("old-{r}.sqlite3"));
        BoardStore::open(&old)
            .unwrap()
            .save_board("/p", &one_story(), T0)
            .unwrap();
        Connection::open(&old)
            .unwrap()
            .execute_batch("ALTER TABLE stories DROP COLUMN meta")
            .unwrap();
        assert_eq!(
            together(&old, board),
            Vec::<String>::new(),
            "old, round {r}"
        );
        let kept = BoardStore::open(&old).unwrap().load_board("/p").unwrap();
        assert_eq!(kept, Some(one_story()), "round {r}");
    }
}

/// Granting and revoking a delegation read before they write: with another writer in between, SQLite refuses the
/// write at once (the read is out of date) unless the transaction asked for the write from its start.
#[test]
fn delegations_wait_for_the_other_writers() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path().join("board.sqlite3");
    let mut s = ProjectStore::open(&p).unwrap();
    for op in [
        serde_json::json!({"op": "settings", "key_prefix": "P"}),
        serde_json::json!({"op": "create_issue", "title": "Pagar", "kind": "story"}),
    ] {
        s.apply("/p", "Ana", T0, serde_json::from_value(op).unwrap())
            .unwrap();
    }
    let gate = Barrier::new(OPENERS);
    let errors: Vec<String> = std::thread::scope(|sc| {
        let all: Vec<_> = (0..OPENERS)
            .map(|_| {
                sc.spawn(|| {
                    let mut s = ProjectStore::open(&p).unwrap();
                    let g = Grant {
                        scope: "issue".into(),
                        target: "P-1".into(),
                        actions: vec!["integrate".into()],
                        hours: 1,
                        provider: None,
                        model: None,
                        language: None,
                        note: String::new(),
                    };
                    let mut errors = Vec::new();
                    gate.wait();
                    for _ in 0..25 {
                        let a = AuditEntry::default;
                        match s.delegation_grant("/p", &g, "Ana", "", T0, a()) {
                            Ok((d, _)) => errors.extend(
                                s.delegation_revoke("/p", d.id, "Ana", "", T0, a())
                                    .err()
                                    .map(|e| format!("revoke: {}", e.message)),
                            ),
                            Err(e) => errors.push(format!("grant: {}", e.message)),
                        }
                    }
                    errors
                })
            })
            .collect();
        all.into_iter().flat_map(|h| h.join().unwrap()).collect()
    });
    assert_eq!(errors, Vec::<String>::new());
}
