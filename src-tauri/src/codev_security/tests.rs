use super::*;
use serde_json::json;
use std::process::Command;

fn g(d: &Path, a: &[&str]) -> String {
    let o = Command::new("git")
        .args([
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@t",
            "-c",
            "commit.gpgsign=false",
        ])
        .arg("-C")
        .arg(d)
        .args(a)
        .output()
        .unwrap();
    assert!(
        o.status.success(),
        "git {a:?}: {}",
        String::from_utf8_lossy(&o.stderr)
    );
    String::from_utf8_lossy(&o.stdout).trim().to_string()
}

#[test]
fn a_write_with_a_weakness_gets_a_note_and_a_safe_one_none() {
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(d.path().join("app")).unwrap();
    let bad = json!({"path": "app/db.py", "content": "def find(cur, uid):\n    cur.execute(f\"SELECT * FROM u WHERE id={uid}\")\n"});
    let note = advise(d.path(), "write", &bad).unwrap();
    assert!(note.contains("app/db.py: 1 achado(s)"), "{note}");
    assert!(note.contains("linha 2 · A05 · alto · py-sql"), "{note}");
    assert!(note.contains("retém o finish_issue"), "{note}");
    let safe = json!({"path": "app/db.py", "content": "def find(cur, uid):\n    cur.execute(\"SELECT * FROM u WHERE id=?\", (uid,))\n"});
    assert!(advise(d.path(), "write", &safe).is_none());
    // a test file and a call that is not a write: nothing
    let t = json!({"path": "tests/test_db.py", "content": "eval(x)\n"});
    assert!(advise(d.path(), "write", &t).is_none());
    assert!(advise(d.path(), "read", &json!({"path": "app/db.py"})).is_none());
    // a path outside the folder is not read, but the lines are still checked
    let out = json!({"path": "../x.py", "new_string": "os.system(cmd)", "old_string": "pass"});
    assert!(advise(d.path(), "edit", &out)
        .unwrap()
        .contains("py-os-system"));
}

#[test]
fn the_end_of_an_issue_is_held_on_a_high_finding_until_it_is_fixed_or_accepted() {
    let d = tempfile::tempdir().unwrap();
    let p = d.path();
    g(p, &["init", "-q", "-b", "main"]);
    std::fs::write(p.join("README.md"), "x\n").unwrap();
    g(p, &["add", "-A"]);
    g(p, &["commit", "-qm", "init"]);
    // the Co-Dev worktree on the issue's branch: one weakness committed, one medium not committed
    let wt = tempfile::tempdir().unwrap();
    let w = wt.path().join("w");
    g(
        p,
        &[
            "worktree",
            "add",
            "-q",
            "-b",
            "feature/dx-1",
            w.to_str().unwrap(),
        ],
    );
    std::fs::write(
        w.join("db.py"),
        "def find(cur, uid):\n    cur.execute(f\"SELECT * FROM u WHERE id={uid}\")\n",
    )
    .unwrap();
    g(&w, &["add", "-A"]);
    g(&w, &["commit", "-qm", "db"]);
    std::fs::write(
        w.join("load.py"),
        "import pickle\ndef load(b):\n    return pickle.loads(b)\n",
    )
    .unwrap();
    let e = check_work(&w, p, &[], None).unwrap_err();
    assert!(e.starts_with("Retido"), "{e}");
    assert!(e.contains("db.py:2 · A05 · alto · py-sql"), "{e}");
    assert!(!e.contains("pickle"), "a medium one does not hold: {e}");
    // a person accepted it (in the integration review): it ends, and the medium one is said
    let key = secscan::check_lines(
        "db.py",
        &[(
            2,
            "    cur.execute(f\"SELECT * FROM u WHERE id={uid}\")".into(),
        )],
    )[0]
    .key
    .clone();
    let note = check_work(&w, p, &[key], None).unwrap();
    assert!(
        note.contains("médio") && note.contains("py-pickle"),
        "{note}"
    );
    // fixed: it ends with nothing to say about it
    std::fs::write(
        w.join("db.py"),
        "def find(cur, uid):\n    cur.execute(\"SELECT * FROM u WHERE id=?\", (uid,))\n",
    )
    .unwrap();
    std::fs::remove_file(w.join("load.py")).unwrap();
    let note = check_work(&w, p, &[], None).unwrap();
    assert!(!note.contains("achado"), "{note}");
    // outside a repository the analysis does not run, and that is said (the integration review runs it)
    let none = tempfile::tempdir().unwrap();
    assert!(check_work(none.path(), none.path(), &[], None)
        .unwrap()
        .contains("não correu"));
}
