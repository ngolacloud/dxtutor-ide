//! ADR-0014 P4b3 with the two databases on disk, as the app has them: the old board (`tasks.sqlite3`) moves to the
//! Project (`board.sqlite3`), survives a restart, and the old file keeps everything it had.

use std::sync::{Arc, Barrier};

use tutor_board::project::ProjectStore;
use tutor_board::{Backlog, BoardStore, Story};

const ROOT: &str = "/w/shop";

fn story(n: usize) -> Story {
    Story {
        id: format!("DX-{n}"),
        sprint: 0,
        role: String::new(),
        want: format!("issue {n}"),
        so_that: String::new(),
        acceptance: vec!["one".into(), "two".into()],
        points: 2,
        stage: ["backlog", "todo", "dev", "test", "func", "done"][n % 6].into(),
        kind: "feature".into(),
        prompt: String::new(),
        note: String::new(),
        branch: None,
        meta: Some(
            serde_json::json!({ "cost": { "tok": 1200, "sec": 3.5 }, "res": [{ "n": "cargo test", "ok": true }] }),
        ),
    }
}

#[test]
fn two_windows_move_the_old_file_once_and_leave_it_as_it_was() {
    let dir = std::env::temp_dir().join(format!("dx-move-old-board-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let (old, new) = (dir.join("tasks.sqlite3"), dir.join("board.sqlite3"));
    let b = Backlog {
        problem: String::new(),
        seq: 31,
        sprints: vec![],
        stories: (0..30).map(story).collect(),
    };
    BoardStore::open(&old)
        .unwrap()
        .save_board(ROOT, &b, 1)
        .unwrap();
    let before = BoardStore::open(&old)
        .unwrap()
        .load_board(ROOT)
        .unwrap()
        .unwrap();
    drop(ProjectStore::open(&new).unwrap());

    let start = Arc::new(Barrier::new(2));
    let windows: Vec<_> = (0..2)
        .map(|_| {
            let (old, new, start) = (old.clone(), new.clone(), start.clone());
            std::thread::spawn(move || {
                let b = BoardStore::open(&old)
                    .unwrap()
                    .load_board(ROOT)
                    .unwrap()
                    .unwrap();
                let mut p = ProjectStore::open(&new).unwrap();
                start.wait();
                p.move_legacy_board(ROOT, ROOT, "Ana", 2, &b, "pt").unwrap()
            })
        })
        .collect();
    let moved: Vec<_> = windows
        .into_iter()
        .filter_map(|w| w.join().unwrap())
        .collect();
    assert_eq!(moved.len(), 1, "only one window moves it");
    assert_eq!(moved[0].created.len(), 30);

    let p = ProjectStore::open(&new).unwrap();
    assert!(p.legacy_moved(ROOT).unwrap());
    let issues = p.read(ROOT).unwrap().unwrap().issues;
    assert_eq!(issues.len(), 30);
    assert!(issues.iter().all(|i| i.acceptance.len() == 2));
    let kept = BoardStore::open(&old)
        .unwrap()
        .load_board(ROOT)
        .unwrap()
        .unwrap();
    assert_eq!(kept, before, "costs and test results stay in the old file");
    std::fs::remove_dir_all(&dir).unwrap();
}
