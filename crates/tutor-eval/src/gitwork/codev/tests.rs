//! Real repositories in temporary folders: plan, approve, create, change, keep, commit, remove.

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

fn repo() -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    g(d.path(), &["init", "-q", "-b", "main"]);
    g(d.path(), &["config", "user.name", "Ana"]);
    g(d.path(), &["config", "user.email", "ana@example.com"]);
    g(d.path(), &["config", "commit.gpgsign", "false"]);
    std::fs::create_dir_all(d.path().join("src")).unwrap();
    std::fs::write(d.path().join("src/cart.rs"), "pub fn cart() {}\n").unwrap();
    g(d.path(), &["add", "."]);
    g(d.path(), &["commit", "-q", "-m", "init"]);
    d
}

const BRANCH: &str = "feature/dx-1-cart";

#[test]
fn not_a_repository_or_no_commit_means_the_main_tree() {
    let plain = tempfile::tempdir().unwrap();
    let base = tempfile::tempdir().unwrap();
    let p = plan(plain.path(), base.path(), "DX-1", BRANCH).unwrap();
    assert!(!p.available);
    assert_eq!(p.reason.as_deref(), Some("not a git repository"));
    let empty = tempfile::tempdir().unwrap();
    g(empty.path(), &["init", "-q", "-b", "main"]);
    let p = plan(empty.path(), base.path(), "DX-1", BRANCH).unwrap();
    assert!(!p.available);
    assert!(p.reason.unwrap().contains("no commit"));
    // keys and branches that are not names are refused
    let r = repo();
    assert!(plan(r.path(), base.path(), "../x", BRANCH).is_err());
    assert!(plan(r.path(), base.path(), "DX-1", "-x").is_err());
    assert!(plan(r.path(), base.path(), "DX-1", "a..b").is_err());
}

#[test]
fn a_worktree_is_created_only_with_the_approved_commands_and_reused_after() {
    let r = repo();
    let base = tempfile::tempdir().unwrap();
    let head = g(r.path(), &["rev-parse", "HEAD"]);
    let p = plan(r.path(), base.path(), "DX-1", BRANCH).unwrap();
    assert!(p.available && !p.exists && p.new_branch);
    assert_eq!(p.base.as_deref(), Some(head.as_str()));
    // outside the project folder, under the repository's folder of the base
    let at = Path::new(&p.path);
    assert!(at.starts_with(base.path()) && !at.starts_with(r.path()));
    assert_eq!(at.file_name().unwrap(), "DX-1");
    assert_eq!(
        p.command,
        format!(
            "git -C {} worktree add -b {BRANCH} -- {} {head}",
            r.path().display(),
            p.path
        )
    );
    // another command than the approved one runs nothing
    let e = create(
        r.path(),
        base.path(),
        "DX-1",
        BRANCH,
        "git worktree add /tmp/x",
    )
    .unwrap_err();
    assert!(e.contains("changed since the approval"), "{e}");
    assert!(!at.exists());
    let w = create(r.path(), base.path(), "DX-1", BRANCH, &p.command).unwrap();
    assert_eq!(w.branch.as_deref(), Some(BRANCH));
    // git records the folder with its links resolved (macOS's temporary folder is behind one)
    assert_eq!(Path::new(&w.dir), at.canonicalize().unwrap());
    assert!(w.dirty.is_empty() && w.changed.is_empty());
    assert_eq!(
        std::fs::read_to_string(at.join("src/cart.rs")).unwrap(),
        "pub fn cart() {}\n"
    );
    // the main tree does not see it
    assert_eq!(g(r.path(), &["status", "--porcelain", "-uall"]), "");
    assert_eq!(g(r.path(), &["branch", "--show-current"]), "main");
    assert!(same_repo(r.path(), at));
    assert!(!same_repo(r.path(), r.path()));
    // planning again: it exists, nothing to run or approve
    let again = plan(r.path(), base.path(), "DX-1", BRANCH).unwrap();
    assert!(again.exists && again.command.is_empty());
    assert_eq!(again.branch, BRANCH);
    assert_eq!(
        create(r.path(), base.path(), "DX-1", BRANCH, "")
            .unwrap()
            .path,
        w.path
    );
    assert_eq!(list(r.path(), base.path()).unwrap().len(), 1);
    // another repository's worktrees are elsewhere under the same base
    let other = repo();
    assert!(list(other.path(), base.path()).unwrap().is_empty());
    assert_ne!(
        repo_dir(r.path(), base.path()).unwrap(),
        repo_dir(other.path(), base.path()).unwrap()
    );
}

#[test]
fn a_branch_in_use_elsewhere_is_refused_and_an_existing_branch_is_checked_out() {
    let r = repo();
    let base = tempfile::tempdir().unwrap();
    // the main tree has the branch: refused, never forced
    let e = plan(r.path(), base.path(), "DX-1", "main").unwrap_err();
    assert!(e.contains("checked out in"), "{e}");
    // an existing branch (no -b)
    g(r.path(), &["branch", BRANCH]);
    let p = plan(r.path(), base.path(), "DX-1", BRANCH).unwrap();
    assert!(!p.new_branch && p.base.is_none());
    assert!(p
        .command
        .ends_with(&format!("worktree add -- {} {BRANCH}", p.path)));
    create(r.path(), base.path(), "DX-1", BRANCH, &p.command).unwrap();
    // a second issue cannot take the same branch
    let e = plan(r.path(), base.path(), "DX-2", BRANCH).unwrap_err();
    assert!(e.contains(BRANCH), "{e}");
    // a folder git does not know, in the way
    let in_way = location(r.path(), base.path(), "DX-3").unwrap();
    std::fs::create_dir_all(&in_way).unwrap();
    let e = plan(r.path(), base.path(), "DX-3", "feature/dx-3").unwrap_err();
    assert!(e.contains("in the way"), "{e}");
}

#[test]
fn changes_keep_the_worktree_a_commit_lands_on_its_branch_and_then_it_goes() {
    let r = repo();
    let base = tempfile::tempdir().unwrap();
    let p = plan(r.path(), base.path(), "DX-1", BRANCH).unwrap();
    let w = create(r.path(), base.path(), "DX-1", BRANCH, &p.command).unwrap();
    let top = PathBuf::from(&w.path);
    std::fs::write(top.join("src/cart.rs"), "pub fn cart() { /* done */ }\n").unwrap();
    std::fs::write(top.join("src/total.rs"), "pub fn total() {}\n").unwrap();
    let w = find(r.path(), base.path(), "DX-1").unwrap().unwrap();
    assert_eq!(w.dirty, ["src/cart.rs", "src/total.rs"]);
    let st: Vec<(String, String)> = w
        .changed
        .iter()
        .map(|c| (c.path.clone(), c.status.clone()))
        .collect();
    assert_eq!(
        st,
        [
            ("src/cart.rs".to_string(), "M".to_string()),
            ("src/total.rs".to_string(), "?".to_string())
        ]
    );
    // read-only view: where the branch left main, and now
    let f = file(r.path(), base.path(), "DX-1", "src/cart.rs").unwrap();
    assert_eq!(f.before.as_deref(), Some("pub fn cart() {}\n"));
    assert_eq!(f.now.as_deref(), Some("pub fn cart() { /* done */ }\n"));
    assert_eq!(f.branch.as_deref(), Some(BRANCH));
    let new = file(r.path(), base.path(), "DX-1", "src/total.rs").unwrap();
    assert!(new.before.is_none() && new.now.is_some());
    assert!(file(r.path(), base.path(), "DX-1", "../x").is_err());
    assert!(file(r.path(), base.path(), "DX-1", "/etc/passwd").is_err());
    // uncommitted changes keep it — never forced
    let kept = remove(r.path(), base.path(), "DX-1", None).unwrap();
    assert!(!kept.removed);
    assert_eq!(kept.dirty, ["src/cart.rs", "src/total.rs"]);
    assert!(top.is_dir());
    // the commit lands on the issue's branch, in the worktree; main does not move
    let main_before = g(r.path(), &["rev-parse", "HEAD"]);
    let sha = commit(r.path(), base.path(), "DX-1", "DX-1: cart and total").unwrap();
    assert_eq!(g(r.path(), &["rev-parse", "--short", BRANCH]), sha);
    assert_eq!(g(r.path(), &["rev-parse", "HEAD"]), main_before);
    assert_eq!(g(r.path(), &["status", "--porcelain", "-uall"]), "");
    let w = find(r.path(), base.path(), "DX-1").unwrap().unwrap();
    assert!(w.dirty.is_empty());
    assert_eq!(
        w.changed.len(),
        2,
        "committed changes still count against main"
    );
    assert!(commit(r.path(), base.path(), "DX-1", "again")
        .unwrap_err()
        .contains("nothing to commit"));
    // clean now: removed, with the exact command; the branch stays
    let plan_rm = remove_plan(r.path(), base.path(), "DX-1").unwrap();
    assert_eq!(
        plan_rm.command,
        format!(
            "git -C {} worktree remove -- {}",
            r.path().display(),
            w.path
        )
    );
    assert!(remove(r.path(), base.path(), "DX-1", Some("git worktree remove x")).is_err());
    let gone = remove(r.path(), base.path(), "DX-1", Some(&plan_rm.command)).unwrap();
    assert!(gone.removed && !top.exists());
    assert_eq!(g(r.path(), &["rev-parse", "--short", BRANCH]), sha);
    assert!(list(r.path(), base.path()).unwrap().is_empty());
    // the same issue again reuses its branch
    let p = plan(r.path(), base.path(), "DX-1", BRANCH).unwrap();
    assert!(!p.new_branch);
}

#[test]
fn a_worktree_whose_folder_vanished_is_listed_and_pruned() {
    let r = repo();
    let base = tempfile::tempdir().unwrap();
    let p = plan(r.path(), base.path(), "DX-1", BRANCH).unwrap();
    create(r.path(), base.path(), "DX-1", BRANCH, &p.command).unwrap();
    std::fs::remove_dir_all(&p.path).unwrap();
    let l = list(r.path(), base.path()).unwrap();
    assert_eq!(l.len(), 1);
    assert!(l[0].prunable && l[0].dirty.is_empty());
    assert!(find(r.path(), base.path(), "DX-1").unwrap().is_none());
    // planning it again forgets the old entry first
    let again = plan(r.path(), base.path(), "DX-1", BRANCH).unwrap();
    assert!(
        again.command.contains("worktree prune\n"),
        "{}",
        again.command
    );
    let rm = remove_plan(r.path(), base.path(), "DX-1").unwrap();
    assert!(rm.command.ends_with("worktree prune"));
    assert!(
        remove(r.path(), base.path(), "DX-1", Some(&rm.command))
            .unwrap()
            .removed
    );
    assert!(list(r.path(), base.path()).unwrap().is_empty());
}

/// The app's data folder behind a link (a `/home` that is one; macOS's `/var`): git records the resolved path,
/// and a worktree whose folder is gone is still recognised by it.
#[cfg(unix)]
#[test]
fn a_vanished_worktree_is_recognised_when_its_base_is_behind_a_link() {
    let r = repo();
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir(d.path().join("real")).unwrap();
    std::os::unix::fs::symlink(d.path().join("real"), d.path().join("link")).unwrap();
    let base = d.path().join("link/worktrees");
    let p = plan(r.path(), &base, "DX-1", BRANCH).unwrap();
    let w = create(r.path(), &base, "DX-1", BRANCH, &p.command).unwrap();
    std::fs::remove_dir_all(&w.path).unwrap();
    let again = plan(r.path(), &base, "DX-1", BRANCH).unwrap();
    assert!(
        again.command.contains("worktree prune\n"),
        "{}",
        again.command
    );
    create(r.path(), &base, "DX-1", BRANCH, &again.command).unwrap();
}

#[test]
fn the_secret_scan_guards_a_worktree_commit() {
    let r = repo();
    let base = tempfile::tempdir().unwrap();
    let p = plan(r.path(), base.path(), "DX-1", BRANCH).unwrap();
    let w = create(r.path(), base.path(), "DX-1", BRANCH, &p.command).unwrap();
    std::fs::write(
        Path::new(&w.path).join("src/db.rs"),
        "const URL: &str = \"postgres://u:p@h\";\n",
    )
    .unwrap();
    let e = commit(r.path(), base.path(), "DX-1", "db").unwrap_err();
    assert!(e.starts_with(tutor_protect::scan::BLOCKED), "{e}");
    // the human's override is given for the project, and counts for its worktree's commit
    tutor_protect::scan::allow_once(r.path(), "a test fixture").unwrap();
    commit(r.path(), base.path(), "DX-1", "db").unwrap();
}

#[test]
fn a_project_in_a_subfolder_works_in_the_same_subfolder_of_the_worktree() {
    let r = repo();
    let base = tempfile::tempdir().unwrap();
    let sub = r.path().join("src");
    let p = plan(&sub, base.path(), "DX-1", BRANCH).unwrap();
    let w = create(&sub, base.path(), "DX-1", BRANCH, &p.command).unwrap();
    assert_eq!(Path::new(&w.dir), Path::new(&w.path).join("src"));
    std::fs::write(Path::new(&w.dir).join("cart.rs"), "x\n").unwrap();
    let w = find(&sub, base.path(), "DX-1").unwrap().unwrap();
    assert_eq!(w.dirty, ["cart.rs"]);
    let f = file(&sub, base.path(), "DX-1", "cart.rs").unwrap();
    assert_eq!(f.before.as_deref(), Some("pub fn cart() {}\n"));
}

#[test]
fn a_new_worktree_gets_the_setup_and_stays_clean() {
    let r = repo();
    let base = tempfile::tempdir().unwrap();
    std::fs::write(
        r.path().join(".gitignore"),
        "node_modules/\n.env\n*.log\nbig.bin\n",
    )
    .unwrap();
    std::fs::write(r.path().join("README.md"), "# app\n").unwrap();
    g(r.path(), &["add", "."]);
    g(r.path(), &["commit", "-q", "-m", "ignore"]);
    std::fs::create_dir_all(r.path().join("node_modules/left-pad")).unwrap();
    std::fs::write(
        r.path().join("node_modules/left-pad/index.js"),
        "module.exports = 1\n",
    )
    .unwrap();
    std::fs::write(
        r.path().join(".env"),
        "DATABASE_URL=postgres://app:pw@db/app\nSTRIPE_SECRET=wt-setup-Zq81mXv0Lr\n",
    )
    .unwrap();
    std::fs::write(
        r.path().join("big.bin"),
        vec![0u8; (setup::MAX_COPY_BYTES + 1) as usize],
    )
    .unwrap();
    let opts = Options {
        from: None,
        setup: setup::Setup {
            link: vec!["node_modules".into(), "README.md".into(), "gone".into()],
            copy: vec![".env".into(), "big.bin".into(), "node_modules".into()],
        },
    };
    let p = plan_with(r.path(), base.path(), "DX-1", BRANCH, &opts).unwrap();
    let kinds: Vec<(&str, &str)> = p.setup.iter().map(|s| (s.kind, s.path.as_str())).collect();
    assert_eq!(
        kinds,
        vec![
            ("link", "node_modules"),
            ("exclude", "node_modules"),
            ("copy", ".env")
        ]
    );
    let why: Vec<(&str, &str)> = p
        .skipped
        .iter()
        .map(|s| (s.path.as_str(), s.reason))
        .collect();
    assert_eq!(
        why,
        vec![
            ("README.md", "not_ignored"),
            ("gone", "missing"),
            ("big.bin", "too_big"),
            ("node_modules", "not_a_file")
        ]
    );
    assert!(p.command.contains("\nln -s -- "), "{}", p.command);
    assert!(p.command.contains("\ncp -p -- "), "{}", p.command);
    assert!(p.command.contains("info/exclude"), "{}", p.command);
    // the approval is of the whole plan: the plan without the setup is not it
    assert!(create(r.path(), base.path(), "DX-1", BRANCH, &p.command).is_err());
    let w = create_with(r.path(), base.path(), "DX-1", BRANCH, &p.command, &opts).unwrap();
    let outcomes: Vec<&str> = w.setup.iter().map(|d| d.outcome).collect();
    assert_eq!(outcomes, vec!["done", "done", "done"], "{:?}", w.setup);
    let top = Path::new(&w.path);
    assert!(std::fs::symlink_metadata(top.join("node_modules"))
        .unwrap()
        .file_type()
        .is_symlink());
    assert!(
        top.join("node_modules/left-pad/index.js").is_file(),
        "the link reaches the main tree's copy"
    );
    assert!(std::fs::read_to_string(top.join(".env"))
        .unwrap()
        .contains("STRIPE_SECRET=wt-setup-Zq81mXv0Lr"));
    assert!(
        !tutor_protect::redact::current()
            .mask("key wt-setup-Zq81mXv0Lr")
            .contains("Zq81mXv0Lr"),
        "the copied .env is learned by the redaction"
    );
    assert!(
        !std::fs::symlink_metadata(top.join(".env"))
            .unwrap()
            .file_type()
            .is_symlink(),
        "a copy, not a link"
    );
    assert!(w.dirty.is_empty(), "{:?}", w.dirty);
    assert_eq!(g(top, &["status", "--porcelain"]), "");
    assert_eq!(
        g(r.path(), &["status", "--porcelain"]),
        "",
        "the main tree did not change"
    );
    // a second worktree: the exclude line is there already, so it is not planned again
    let p2 = plan_with(r.path(), base.path(), "DX-2", "feature/dx-2", &opts).unwrap();
    assert!(p2.setup.iter().all(|s| s.kind != "exclude"));
    let exclude = std::fs::read_to_string(r.path().join(".git/info/exclude")).unwrap();
    assert_eq!(exclude.matches("/node_modules").count(), 1);
    // a path the checkout already has is left alone
    let w2 = create_with(
        r.path(),
        base.path(),
        "DX-2",
        "feature/dx-2",
        &p2.command,
        &opts,
    )
    .unwrap();
    assert!(w2.setup.iter().all(|d| d.outcome == "done"));
    // removing a worktree with a link never touches the main tree's copy
    let rm = remove_plan(r.path(), base.path(), "DX-1").unwrap();
    assert!(rm.dirty.is_empty(), "{:?}", rm.dirty);
    assert!(
        remove(r.path(), base.path(), "DX-1", Some(&rm.command))
            .unwrap()
            .removed
    );
    assert!(r.path().join("node_modules/left-pad/index.js").is_file());
}

#[test]
fn a_new_branch_can_start_from_another_branch_or_a_commit() {
    let r = repo();
    let base = tempfile::tempdir().unwrap();
    let first = g(r.path(), &["rev-parse", "HEAD"]);
    g(r.path(), &["switch", "-q", "-c", "feature/base"]);
    std::fs::write(r.path().join("src/pay.rs"), "pub fn pay() {}\n").unwrap();
    g(r.path(), &["add", "."]);
    g(r.path(), &["commit", "-q", "-m", "pay"]);
    let stacked = g(r.path(), &["rev-parse", "HEAD"]);
    g(r.path(), &["switch", "-q", "main"]);
    let opts = |f: &str| Options {
        from: Some(f.into()),
        setup: setup::Setup::default(),
    };
    let p = plan_with(
        r.path(),
        base.path(),
        "DX-3",
        "feature/on-top",
        &opts("feature/base"),
    )
    .unwrap();
    assert_eq!(p.base.as_deref(), Some(stacked.as_str()));
    assert_eq!(p.from.as_deref(), Some("feature/base"));
    assert!(
        p.command.ends_with(&stacked),
        "the exact commit, not a name that can move: {}",
        p.command
    );
    let w = create_with(
        r.path(),
        base.path(),
        "DX-3",
        "feature/on-top",
        &p.command,
        &opts("feature/base"),
    )
    .unwrap();
    assert!(stacked.starts_with(&w.head), "{} {}", w.head, stacked);
    let p = plan_with(
        r.path(),
        base.path(),
        "DX-4",
        "feature/old",
        &opts(&first[..10]),
    )
    .unwrap();
    assert_eq!(p.base.as_deref(), Some(first.as_str()));
    assert!(plan_with(r.path(), base.path(), "DX-5", "x", &opts("no-such")).is_err());
    assert!(plan_with(r.path(), base.path(), "DX-5", "x", &opts("--orphan")).is_err());
    // an existing branch is checked out as it is: `from` does not apply
    let p = plan_with(r.path(), base.path(), "DX-6", "feature/base", &opts(&first)).unwrap();
    assert_eq!(
        (p.new_branch, p.from.as_deref(), p.base.as_deref()),
        (false, None, None)
    );
}

#[test]
fn each_step_is_told_as_it_runs_and_a_failed_one_can_be_tried_again() {
    let r = repo();
    let base = tempfile::tempdir().unwrap();
    std::fs::write(r.path().join(".gitignore"), "node_modules/\n.env\n").unwrap();
    g(r.path(), &["add", "."]);
    g(r.path(), &["commit", "-q", "-m", "ignore"]);
    std::fs::create_dir_all(r.path().join("node_modules/x")).unwrap();
    std::fs::write(r.path().join(".env"), "A=1\n").unwrap();
    let opts = Options {
        from: None,
        setup: setup::Setup {
            link: vec!["node_modules".into()],
            copy: vec![".env".into()],
        },
    };
    let p = plan_with(r.path(), base.path(), "DX-1", BRANCH, &opts).unwrap();
    // something else holds the branch's ref: git refuses, the step is told as failed, nothing is left
    let lock = r.path().join(".git/refs/heads/feature/dx-1-cart.lock");
    std::fs::create_dir_all(lock.parent().unwrap()).unwrap();
    std::fs::write(&lock, "").unwrap();
    let mut seen = vec![];
    let e = create_with_progress(
        r.path(),
        base.path(),
        "DX-1",
        BRANCH,
        &p.command,
        &opts,
        &mut |x| seen.push(x),
    )
    .unwrap_err();
    let states: Vec<(usize, usize, &str)> =
        seen.iter().map(|x| (x.step, x.total, x.state)).collect();
    assert_eq!(
        states,
        vec![(1, 4, "running"), (1, 4, "failed")],
        "{seen:?}"
    );
    assert_eq!(seen[1].error.as_deref(), Some(e.as_str()));
    assert!(seen[0].line.contains("worktree add -b"), "{}", seen[0].line);
    assert!(find(r.path(), base.path(), "DX-1").unwrap().is_none());
    // tried again (the plan is the same: the approved command still holds), every step is told in order
    std::fs::remove_file(&lock).unwrap();
    let again = plan_with(r.path(), base.path(), "DX-1", BRANCH, &opts).unwrap();
    assert_eq!(again.command, p.command);
    let mut seen = vec![];
    let w = create_with_progress(
        r.path(),
        base.path(),
        "DX-1",
        BRANCH,
        &p.command,
        &opts,
        &mut |x| seen.push(x),
    )
    .unwrap();
    let states: Vec<(usize, &str)> = seen.iter().map(|x| (x.step, x.state)).collect();
    assert_eq!(
        states,
        vec![
            (1, "running"),
            (1, "done"),
            (2, "running"),
            (2, "done"),
            (3, "running"),
            (3, "done"),
            (4, "running"),
            (4, "done")
        ]
    );
    let lines: Vec<&str> = seen.iter().step_by(2).map(|x| x.line.as_str()).collect();
    assert_eq!(
        lines.join("\n"),
        p.command,
        "the steps are the approved lines"
    );
    assert_eq!(w.setup.len(), 3);
    assert!(w.dirty.is_empty(), "{:?}", w.dirty);
}
