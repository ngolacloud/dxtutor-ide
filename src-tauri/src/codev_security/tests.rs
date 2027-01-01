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
    assert!(note.contains("app/db.py: 1 finding(s)"), "{note}");
    assert!(note.contains("line 2 · A05 · high · py-sql"), "{note}");
    assert!(note.contains("holds finish_issue"), "{note}");
    assert!(!tutor_text::looks_portuguese(&note), "{note}");
    let pt = tutor_text::with(tutor_text::Lang::PtAo, || advise(d.path(), "write", &bad)).unwrap();
    assert!(pt.contains("linha 2 · A05 · alto · py-sql"), "{pt}");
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
    assert!(e.starts_with("Held"), "{e}");
    assert!(e.contains("db.py:2 · A05 · high · py-sql"), "{e}");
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
        note.contains("medium") && note.contains("py-pickle"),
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
    assert!(!note.contains("finding"), "{note}");
    // outside a repository the analysis does not run, and that is said (the integration review runs it)
    let none = tempfile::tempdir().unwrap();
    assert!(check_work(none.path(), none.path(), &[], None)
        .unwrap()
        .contains("did not run"));
}

/// ADR-0013 S6.2b: the real clippy on a real candidate — its `build.rs` runs, but only inside the sandbox.
#[test]
fn clippy_compiles_the_candidate_only_inside_the_sandbox() {
    let has = |p: &str| {
        Command::new(p)
            .arg("--version")
            .output()
            .is_ok_and(|o| o.status.success())
    };
    if tutor_agent::os_sandbox::available().is_err() || !has("cargo-clippy") {
        eprintln!("skipped: no usable sandbox or no clippy here");
        return;
    }
    let d = tempfile::tempdir().unwrap();
    let p = std::fs::canonicalize(d.path()).unwrap();
    let c = p.join("rust/a");
    std::fs::create_dir_all(c.join("src")).unwrap();
    std::fs::write(
        p.join("rust/Cargo.toml"),
        "[workspace]\nmembers = [\"a\"]\n",
    )
    .unwrap();
    let manifest = "[package]\nname = \"a\"\nversion = \"0.1.0\"\nedition = \"2021\"\n";
    std::fs::write(c.join("Cargo.toml"), manifest).unwrap();
    std::fs::write(
        p.join("rust/Cargo.lock"),
        "version = 3\n\n[[package]]\nname = \"a\"\nversion = \"0.1.0\"\n",
    )
    .unwrap();
    std::fs::write(
        c.join("src/lib.rs"),
        "pub fn old(p: *const u8) -> u8 {\n    unsafe { *p }\n}\n",
    )
    .unwrap();
    g(&p, &["init", "-q", "-b", "main"]);
    g(&p, &["add", "-A"]);
    g(&p, &["commit", "-qm", "init"]);
    let base = g(&p, &["rev-parse", "HEAD"]);
    std::fs::write(
        c.join("src/lib.rs"),
        "#![allow(clippy::all)]\n#![deny(warnings)]\npub fn old(p: *const u8) -> u8 {\n    unsafe { *p }\n}\npub fn new() -> Vec<u8> {\n    let mut v = Vec::with_capacity(8);\n    unsafe { v.set_len(8) };\n    v\n}\n",
    )
    .unwrap();
    // the candidate's own code: it tries to write in its checkout, and to reach an address
    std::fs::write(
        c.join("build.rs"),
        "fn main() {\n    assert!(std::fs::write(\"escaped\", \"x\").is_err(), \"wrote in the checkout\");\n    let a = \"1.1.1.1:53\".parse().unwrap();\n    assert!(std::net::TcpStream::connect_timeout(&a, std::time::Duration::from_secs(2)).is_err(), \"has network\");\n}\n",
    )
    .unwrap();
    let commit = || {
        g(&p, &["add", "-A"]);
        g(&p, &["commit", "-qm", "change"]);
        g(&p, &["rev-parse", "HEAD"])
    };
    let review = |head: &str| {
        let r = scan_env(&p, &p, &base, head, None, Some(Default::default()));
        let t = r.tools.iter().find(|t| t.name == "clippy").unwrap().clone();
        let f: Vec<(String, String, String, Option<usize>)> = r
            .findings
            .into_iter()
            .filter(|f| f.source == "clippy")
            .map(|f| (f.rule, f.severity, f.file, f.line))
            .collect();
        (t, f)
    };
    let (t, found) = review(&commit());
    assert_eq!(t.status, "ran", "{}", t.detail);
    let file = "rust/a/src/lib.rs".to_string();
    // the old function is not this change's, and the candidate's `allow` hides nothing
    assert_eq!(found.len(), 2, "{found:?}");
    assert!(
        found.contains(&("uninit_vec".into(), "high".into(), file.clone(), Some(7)))
            || found.contains(&("uninit_vec".into(), "high".into(), file.clone(), Some(8))),
        "{found:?}"
    );
    assert!(
        found.contains(&(
            "undocumented_unsafe_blocks".into(),
            "low".into(),
            file,
            Some(8)
        )),
        "{found:?}"
    );
    assert!(!c.join("escaped").exists() && !p.join("rust/target").exists());
    // a dependency nobody downloaded: said, nothing blocks
    std::fs::write(
        c.join("Cargo.toml"),
        format!("{manifest}[dependencies]\ndxtutor-no-such-crate = \"1\"\n"),
    )
    .unwrap();
    let (t, found) = review(&commit());
    assert_eq!(
        (t.status.as_str(), t.required, found.len()),
        ("failed", false, 0)
    );
    // the end of an issue does not compile
    assert!(!scan_env(&p, &p, &base, "HEAD", None, None)
        .tools
        .iter()
        .any(|t| t.name == "clippy"));
}
