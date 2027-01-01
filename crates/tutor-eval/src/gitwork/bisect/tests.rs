//! Real repositories and real test runs (`python3 -m unittest`, always on the developer's and the CI's machine).

use super::*;
use std::process::Command;

fn g(d: &Path, a: &[&str]) -> String {
    let o = Command::new("git")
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

fn commit_all(p: &Path, m: &str) -> String {
    g(p, &["add", "-A"]);
    g(p, &["commit", "-q", "-m", m]);
    g(p, &["rev-parse", "HEAD"])
}

const TESTS: &str = "import unittest\nfrom calc import add\n\n\nclass T(unittest.TestCase):\n    def test_add(self):\n        self.assertEqual(add(2, 3), 5)\n\n    def test_zero(self):\n        self.assertEqual(add(0, 0), 0)\n";

/// Eight commits; `bodies[i]` is the body of `add` at commit `i`.
fn repo(bodies: &[&str]) -> (tempfile::TempDir, Vec<String>) {
    let d = tempfile::tempdir().unwrap();
    let p = d.path();
    g(p, &["init", "-q", "-b", "main"]);
    g(p, &["config", "user.name", "Ana"]);
    g(p, &["config", "user.email", "ana@example.com"]);
    g(p, &["config", "commit.gpgsign", "false"]);
    std::fs::create_dir(p.join("tests")).unwrap();
    // git keeps no empty folder, and the runner is detected by it
    std::fs::write(p.join("tests/__init__.py"), "").unwrap();
    std::fs::write(p.join("requirements.txt"), "").unwrap();
    std::fs::write(p.join("test_calc.py"), TESTS).unwrap();
    let shas = bodies
        .iter()
        .enumerate()
        .map(|(i, b)| {
            std::fs::write(
                p.join("calc.py"),
                format!("# {i}\ndef add(a, b):\n    {b}\n"),
            )
            .unwrap();
            commit_all(p, &format!("change {i}"))
        })
        .collect();
    (d, shas)
}

const OK: &str = "return a + b";
const BROKEN: &str = "return a - b";
const NO_BUILD: &str = "return (";

fn ask(good: &str, test: &str) -> Request {
    Request {
        good: good.into(),
        bad: "HEAD".into(),
        runner: "unittest:.".into(),
        test: test.into(),
    }
}

fn start(p: &Path, r: &Request) -> Session {
    let s = Setup::default();
    let shown = plan(p, &s, r).unwrap().display;
    Session::start(p, &s, r, &shown).unwrap()
}

fn finish(s: &mut Session) -> State {
    for _ in 0..20 {
        let st = s.step().unwrap();
        if st.phase == Phase::Done {
            return st;
        }
        assert!(st.next.is_some());
    }
    panic!("the search did not end");
}

#[test]
fn finds_the_commit_and_leaves_the_checkout_alone() {
    let (d, shas) = repo(&[OK, OK, OK, OK, OK, BROKEN, BROKEN, BROKEN]);
    let p = d.path();
    // the person's own work: a branch, something staged, something not
    g(p, &["checkout", "-q", "-b", "mine"]);
    std::fs::write(p.join("notes.txt"), "mine\n").unwrap();
    g(p, &["add", "notes.txt"]);
    std::fs::write(p.join("calc.py"), "work in course\n").unwrap();
    let before = g(p, &["status", "--porcelain=v2", "--branch"]);

    let r = ask(&shas[0], "test_calc.T.test_add");
    let pl = plan(p, &Setup::default(), &r).unwrap();
    assert_eq!((pl.commits, pl.runs), (7, 5));
    let mut s = start(p, &r);
    let folder = s.folder.path().to_path_buf();
    let st = finish(&mut s);
    let o = st.outcome.unwrap();
    assert_eq!(o.kind, OutcomeKind::Found);
    assert_eq!(o.commits[0].sha, shas[5]);
    assert_eq!(o.commits[0].author, "Ana");
    assert!(st.tried.len() <= pl.runs as usize, "{:?}", st.tried);
    assert_eq!(st.tried[0].phase, Phase::CheckBad);
    assert_eq!(st.tried[1].phase, Phase::CheckGood);
    assert!(st.tried[0].note.contains("test_add"), "{:?}", st.tried[0]);

    drop(s);
    assert!(!folder.exists());
    assert_eq!(g(p, &["status", "--porcelain=v2", "--branch"]), before);
    assert_eq!(g(p, &["worktree", "list"]).lines().count(), 1);
    assert_eq!(g(p, &["for-each-ref", "refs/bisect"]), "");
}

#[test]
fn the_next_commit_after_good_can_be_the_answer() {
    let (d, shas) = repo(&[OK, BROKEN]);
    let mut s = start(d.path(), &ask(&shas[0], ""));
    let st = finish(&mut s);
    assert_eq!(st.tried.len(), 2);
    assert_eq!(st.outcome.unwrap().commits[0].sha, shas[1]);
}

#[test]
fn a_commit_that_does_not_run_is_skipped_never_blamed() {
    // 2 does not build; 3 is the first where the test fails: either could have broken it
    let (d, shas) = repo(&[OK, OK, NO_BUILD, BROKEN, BROKEN]);
    let mut s = start(d.path(), &ask(&shas[0], "test_calc.T.test_add"));
    let st = finish(&mut s);
    let o = st.outcome.unwrap();
    assert_eq!(o.kind, OutcomeKind::Candidates, "{:?}", st.tried);
    let mut got: Vec<_> = o.commits.iter().map(|c| c.sha.clone()).collect();
    got.sort();
    let mut want = vec![shas[2].clone(), shas[3].clone()];
    want.sort();
    assert_eq!(got, want);
    assert!(st.tried.iter().any(|t| t.verdict == Verdict::Skip));
}

#[test]
fn wrong_ends_stop_the_search_instead_of_blaming_someone() {
    let (d, shas) = repo(&[OK, OK, OK]);
    let st = finish(&mut start(d.path(), &ask(&shas[0], "")));
    assert_eq!(st.outcome.unwrap().kind, OutcomeKind::BadPasses);
    assert_eq!(st.tried.len(), 1);

    let (d, shas) = repo(&[BROKEN, BROKEN, BROKEN]);
    let st = finish(&mut start(d.path(), &ask(&shas[0], "")));
    assert_eq!(st.outcome.unwrap().kind, OutcomeKind::GoodFails);
    assert_eq!(st.tried.len(), 2);

    let (d, shas) = repo(&[OK, OK, NO_BUILD]);
    let r = ask(&shas[0], "test_calc.T.test_add");
    let st = finish(&mut start(d.path(), &r));
    assert_eq!(st.outcome.unwrap().kind, OutcomeKind::BadDidNotRun);
}

#[test]
fn only_the_asked_test_counts() {
    // test_zero passes everywhere; test_add breaks at 1
    let (d, shas) = repo(&[OK, BROKEN, BROKEN]);
    let st = finish(&mut start(
        d.path(),
        &ask(&shas[0], "test_calc.T.test_zero"),
    ));
    assert_eq!(st.outcome.unwrap().kind, OutcomeKind::BadPasses);
}

#[test]
fn refuses_what_it_cannot_search() {
    let (d, shas) = repo(&[OK, BROKEN]);
    let p = d.path();
    let s = Setup::default();
    let e = |r: Request| plan(p, &s, &r).unwrap_err();
    assert!(e(ask("HEAD", "")).contains("the same"));
    assert!(e(ask("--all", "")).contains("not a revision"));
    assert!(e(ask("nope", "")).contains("no such commit"));
    assert!(e(ask(&shas[0], "--help")).contains("not a test name"));
    let mut r = ask(&shas[0], "");
    r.runner = "cargo:.".into();
    assert!(e(r).contains("no test runner"));
    // an unrelated line
    g(p, &["checkout", "-q", "-b", "side", &shas[0]]);
    let other = commit_all_empty(p);
    g(p, &["checkout", "-q", "main"]);
    assert!(e(ask(&other, "")).contains("not in the history"));
}

fn commit_all_empty(p: &Path) -> String {
    g(p, &["commit", "-q", "--allow-empty", "-m", "side"]);
    g(p, &["rev-parse", "HEAD"])
}

#[test]
fn runs_only_what_was_approved_and_no_repository_hook() {
    let (d, shas) = repo(&[OK, OK, BROKEN]);
    let p = d.path();
    let r = ask(&shas[0], "");
    let shown = plan(p, &Setup::default(), &r).unwrap().display;
    assert!(shown.contains(&format!("git bisect start {} {}", shas[2], shas[0])));
    let marker = p.join("hook-ran");
    let hook = p.join(".git/hooks/post-checkout");
    std::fs::create_dir_all(hook.parent().unwrap()).unwrap();
    std::fs::write(&hook, format!("#!/bin/sh\ntouch '{}'\n", marker.display())).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
    }
    let st = finish(&mut start(p, &r));
    assert_eq!(st.outcome.unwrap().commits[0].sha, shas[2]);
    assert!(!marker.exists());

    // HEAD moved after the approval
    commit_all_empty(p);
    let e = Session::start(p, &Setup::default(), &r, &shown)
        .err()
        .unwrap();
    assert!(e.contains("since the approval"), "{e}");
    assert_eq!(g(p, &["worktree", "list"]).lines().count(), 1);
}

/// A JavaScript project keeps its runner in `node_modules`, which git ignores: the worktree gets a link to it.
#[cfg(unix)]
#[test]
fn a_javascript_project_runs_with_the_folder_s_modules() {
    use std::os::unix::fs::PermissionsExt;
    let d = tempfile::tempdir().unwrap();
    let p = d.path();
    g(p, &["init", "-q", "-b", "main"]);
    g(p, &["config", "user.name", "Ana"]);
    g(p, &["config", "user.email", "ana@example.com"]);
    g(p, &["config", "commit.gpgsign", "false"]);
    let web = p.join("web");
    std::fs::create_dir_all(web.join("node_modules/.bin")).unwrap();
    std::fs::write(p.join(".gitignore"), "node_modules/\n").unwrap();
    std::fs::write(
        web.join("package.json"),
        r#"{"devDependencies":{"vitest":"*"}}"#,
    )
    .unwrap();
    // stands for vitest: the test passes while `state` says «passed»
    let bin = web.join("node_modules/.bin/vitest");
    std::fs::write(
        &bin,
        r#"#!/bin/sh
for a in "$@"; do case "$a" in --outputFile=*) o=${a#--outputFile=};; esac; done
s=$(cat state)
printf '{"testResults":[{"name":"a.test.ts","assertionResults":[{"fullName":"adds","status":"%s","failureMessages":[]}]}]}' "$s" > "$o"
[ "$s" = passed ]
"#,
    )
    .unwrap();
    std::fs::set_permissions(&bin, std::fs::Permissions::from_mode(0o755)).unwrap();
    let mut shas = vec![];
    for (i, s) in ["passed", "passed", "failed", "failed"].iter().enumerate() {
        std::fs::write(web.join("state"), s).unwrap();
        std::fs::write(web.join("n"), i.to_string()).unwrap();
        shas.push(commit_all(p, &format!("change {i}")));
    }
    // the open folder can be a folder of the repository
    for (root, runner) in [(p.to_path_buf(), "vitest:web"), (web.clone(), "vitest:.")] {
        let r = Request {
            good: shas[0].clone(),
            bad: "HEAD".into(),
            runner: runner.into(),
            test: "adds".into(),
        };
        let shown = plan(&root, &Setup::default(), &r).unwrap().display;
        assert!(shown.contains("ln -s -- "), "{shown}");
        let st = finish(&mut start(&root, &r));
        assert_eq!(st.outcome.unwrap().commits[0].sha, shas[2], "{runner}");
    }
    assert!(bin.is_file(), "the folder's own modules stay");
}
