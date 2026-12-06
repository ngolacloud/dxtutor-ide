//! A real repository, a local bare repository as its remote and a fake `gh`: the bases offered (the default and the
//! branch with an open pull request, a stack), the refusals, the exact commands, the push of exactly the planned
//! commit, the upstream, the masked body, the secret scan, and nothing pushed when anything before it says no.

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

struct World {
    d: tempfile::TempDir,
    repo: std::path::PathBuf,
    remote: std::path::PathBuf,
    gh: String,
}

/// A fake `gh`: signed in (or not, with `signed_in`), `pr list` answers `prs.json`, `pr create` keeps its arguments and
/// its stdin and prints a URL.
fn fake_gh(dir: &Path, signed_in: bool) -> String {
    let p = dir.join("gh");
    let d = dir.display();
    tutor_testkit::write_exec(
        &p,
        &format!(
            r#"#!/bin/sh
case "$1 $2" in
  "--version "*) echo "gh version 2.80.0" ;;
  "auth status") exit {auth} ;;
  "pr list") cat "{d}/prs.json" 2>/dev/null || echo "[]" ;;
  "pr create") echo "$@" > "{d}/create.args"; cat > "{d}/create.body"; echo "https://github.com/o/r/pull/77" ;;
  *) exit 1 ;;
esac
"#,
            auth = if signed_in { 0 } else { 1 }
        ),
    );
    p.display().to_string()
}

/// `main` and `feature/base` (an open pull request) on the bare `origin`; `feature/top` built on `feature/base` with
/// one more commit, checked out, not pushed.
fn world() -> World {
    let d = tempfile::tempdir().unwrap();
    let repo = d.path().join("repo");
    let remote = d.path().join("remote.git");
    std::fs::create_dir_all(&repo).unwrap();
    g(
        d.path(),
        &["init", "-q", "--bare", "-b", "main", "remote.git"],
    );
    g(&repo, &["init", "-q", "-b", "main"]);
    g(&repo, &["config", "user.name", "Ana"]);
    g(&repo, &["config", "user.email", "ana@example.com"]);
    g(&repo, &["config", "commit.gpgsign", "false"]);
    std::fs::write(repo.join("a.rs"), "fn a() {}\n").unwrap();
    g(&repo, &["add", "."]);
    g(&repo, &["commit", "-q", "-m", "init"]);
    g(
        &repo,
        &["remote", "add", "origin", &remote.display().to_string()],
    );
    g(&repo, &["push", "-q", "-u", "origin", "main"]);
    g(&repo, &["checkout", "-q", "-b", "feature/base"]);
    std::fs::write(repo.join("b.rs"), "fn b() {}\n").unwrap();
    g(&repo, &["add", "."]);
    g(&repo, &["commit", "-q", "-m", "feat: b"]);
    g(&repo, &["push", "-q", "-u", "origin", "feature/base"]);
    g(&repo, &["checkout", "-q", "-b", "feature/top"]);
    std::fs::write(repo.join("c.rs"), "fn c() {}\n").unwrap();
    g(&repo, &["add", "."]);
    g(&repo, &["commit", "-q", "-m", "feat: c on top of b"]);
    let gh = fake_gh(d.path(), true);
    std::fs::write(
        d.path().join("prs.json"),
        r#"[{"number":12,"url":"https://github.com/o/r/pull/12","title":"b","headRefName":"feature/base","baseRefName":"main","isDraft":false}]"#,
    )
    .unwrap();
    World {
        d,
        repo,
        remote,
        gh,
    }
}

fn on_remote(w: &World, branch: &str) -> Option<String> {
    let out = g(
        &w.remote,
        &[
            "for-each-ref",
            "--format=%(objectname)",
            &format!("refs/heads/{branch}"),
        ],
    );
    (!out.is_empty()).then_some(out)
}

#[test]
fn a_branch_on_another_pull_request_is_offered_as_a_stack_and_suggested() {
    let w = world();
    let p = plan(&w.repo, &w.gh, None, "Add c", false).unwrap();
    assert_eq!(p.branch, "feature/top");
    assert_eq!(p.remote, "origin");
    assert_eq!(p.base, "feature/base", "the nearest one is suggested");
    let kinds: Vec<(&str, &str, Option<u64>, u32)> = p
        .bases
        .iter()
        .map(|b| (b.branch.as_str(), b.kind.as_str(), b.pr, b.ahead))
        .collect();
    assert_eq!(
        kinds,
        vec![
            ("main", "default", None, 2),
            ("feature/base", "stack", Some(12), 1)
        ]
    );
    assert_eq!(p.total, 1);
    assert_eq!(p.commits[0].subject, "feat: c on top of b");
    assert_eq!(p.files, vec!["A\tc.rs"]);
    assert!(p.existing.is_none());
    assert_eq!(p.commands.len(), 3, "push, upstream, gh: {:?}", p.commands);
    assert!(p.commands[0].contains(&format!("{}:refs/heads/feature/top", p.head)));
    assert!(p.commands[1].contains("branch --set-upstream-to origin/feature/top -- feature/top"));
    assert_eq!(
        p.commands[2],
        format!(
            "{} pr create --base 'feature/base' --head 'feature/top' --title 'Add c' --body-file -",
            w.gh
        )
    );
    // into main: both commits
    let m = plan(&w.repo, &w.gh, Some("main"), "Add c", true).unwrap();
    assert_eq!((m.base.as_str(), m.total), ("main", 2));
    assert!(m.commands[2].ends_with("--body-file -") && m.commands[2].contains("--draft"));
}

#[test]
fn creating_pushes_exactly_the_planned_commit_and_opens_the_pull_request() {
    let w = world();
    let p = plan(&w.repo, &w.gh, Some("feature/base"), "Add c", false).unwrap();
    let body = "Adds c.\n\npassword=hunter2hunter2 left in a note\n";
    let o = create(
        &w.repo,
        &w.gh,
        "feature/base",
        "Add c",
        body,
        false,
        &p.display,
    )
    .unwrap();
    assert_eq!((o.number, o.base.as_str()), (77, "feature/base"));
    assert_eq!(
        on_remote(&w, "feature/top").as_deref(),
        Some(p.head.as_str())
    );
    assert_eq!(
        g(&w.repo, &["rev-parse", "--abbrev-ref", "feature/top@{u}"]),
        "origin/feature/top",
        "the upstream is set"
    );
    let args = std::fs::read_to_string(w.d.path().join("create.args")).unwrap();
    assert!(args.contains("--base feature/base --head feature/top --title Add c"));
    assert!(!args.contains("--draft"));
    let sent = std::fs::read_to_string(w.d.path().join("create.body")).unwrap();
    assert!(sent.starts_with("Adds c."));
    assert!(
        !sent.contains("hunter2hunter2"),
        "the body is masked: {sent}"
    );
    assert!(o.masked >= 1);
    // a second plan knows nothing new is needed for the upstream, and the open pull request
    std::fs::write(
        w.d.path().join("prs.json"),
        r#"[{"number":77,"url":"https://github.com/o/r/pull/77","title":"Add c","headRefName":"feature/top","baseRefName":"feature/base","isDraft":false}]"#,
    )
    .unwrap();
    let again = plan(&w.repo, &w.gh, Some("feature/base"), "Add c", false).unwrap();
    assert_eq!(again.existing.as_ref().map(|e| e.number), Some(77));
    assert_eq!(
        again.commands.len(),
        1,
        "only the push: {:?}",
        again.commands
    );
    let e = create(
        &w.repo,
        &w.gh,
        "feature/base",
        "Add c",
        "x",
        false,
        &again.display,
    )
    .unwrap_err();
    assert!(e.contains("#77"), "{e}");
}

#[test]
fn what_is_refused_and_nothing_reaches_the_remote() {
    let w = world();
    let p = plan(&w.repo, &w.gh, Some("feature/base"), "Add c", false).unwrap();
    // the commands changed since they were approved (another title)
    let e = create(
        &w.repo,
        &w.gh,
        "feature/base",
        "Other",
        "",
        false,
        &p.display,
    )
    .unwrap_err();
    assert!(e.contains("changed since"), "{e}");
    // no title
    assert!(create(&w.repo, &w.gh, "feature/base", " ", "", false, &p.display).is_err());
    // a base the remote does not have
    let e = plan(&w.repo, &w.gh, Some("feature/none"), "t", false).unwrap_err();
    assert!(e.contains("fetch first"), "{e}");
    // an option as a base
    assert!(plan(&w.repo, &w.gh, Some("--force"), "t", false).is_err());
    // into itself
    assert!(plan(&w.repo, &w.gh, Some("feature/top"), "t", false).is_err());
    // nothing to propose: feature/base into main has one commit, but feature/base into feature/base…
    g(&w.repo, &["checkout", "-q", "feature/base"]);
    let e = plan(&w.repo, &w.gh, Some("feature/base"), "t", false).unwrap_err();
    assert!(e.contains("into itself"), "{e}");
    // the default branch is never the head
    g(&w.repo, &["checkout", "-q", "main"]);
    let e = plan(&w.repo, &w.gh, None, "t", false).unwrap_err();
    assert!(e.contains("default branch"), "{e}");
    // a detached HEAD
    g(&w.repo, &["checkout", "-q", "--detach", "feature/top"]);
    assert!(plan(&w.repo, &w.gh, None, "t", false)
        .unwrap_err()
        .contains("detached"));
    g(&w.repo, &["checkout", "-q", "feature/top"]);
    // gh not signed in: nothing pushed
    let signed_out = {
        let dir = w.d.path().join("out");
        std::fs::create_dir_all(&dir).unwrap();
        fake_gh(&dir, false)
    };
    let p = plan(&w.repo, &signed_out, Some("main"), "t", false).unwrap();
    assert!(!p.gh.signed_in);
    let e = create(&w.repo, &signed_out, "main", "t", "", false, &p.display).unwrap_err();
    assert!(e.contains("gh auth login"), "{e}");
    assert_eq!(on_remote(&w, "feature/top"), None);
}

#[test]
fn a_secret_in_the_commits_stops_the_push() {
    let w = world();
    std::fs::write(
        w.repo.join("db.rs"),
        "const URL: &str = \"postgres://admin:s3cr3tpass@db.internal/app\";\n",
    )
    .unwrap();
    g(&w.repo, &["add", "."]);
    g(&w.repo, &["commit", "-q", "-m", "db"]);
    let p = plan(&w.repo, &w.gh, Some("main"), "db", false).unwrap();
    let e = create(&w.repo, &w.gh, "main", "db", "", false, &p.display).unwrap_err();
    assert!(e.starts_with(tutor_protect::scan::BLOCKED), "{e}");
    assert!(!e.contains("s3cr3tpass"));
    assert_eq!(on_remote(&w, "feature/top"), None);
}

#[test]
fn a_push_that_would_need_force_is_refused_by_git() {
    let w = world();
    // the remote has feature/top somewhere else (someone pushed it)
    g(
        &w.repo,
        &[
            "push",
            "-q",
            "origin",
            "feature/base:refs/heads/feature/top",
        ],
    );
    g(
        &w.repo,
        &["commit", "-q", "--amend", "-m", "feat: c, amended"],
    );
    let other = {
        // a commit the local branch does not follow
        let wt = w.d.path().join("other");
        g(
            &w.repo,
            &[
                "worktree",
                "add",
                "-q",
                "--detach",
                &wt.display().to_string(),
                "feature/base",
            ],
        );
        std::fs::write(wt.join("z.rs"), "fn z() {}\n").unwrap();
        g(&wt, &["add", "."]);
        g(&wt, &["commit", "-q", "-m", "z"]);
        g(
            &wt,
            &["push", "-q", "origin", "HEAD:refs/heads/feature/top"],
        );
        g(&wt, &["rev-parse", "HEAD"])
    };
    let p = plan(&w.repo, &w.gh, Some("main"), "c", false).unwrap();
    assert!(create(&w.repo, &w.gh, "main", "c", "", false, &p.display).is_err());
    assert_eq!(
        on_remote(&w, "feature/top").as_deref(),
        Some(other.as_str())
    );
    assert!(!w.d.path().join("create.args").exists());
}
