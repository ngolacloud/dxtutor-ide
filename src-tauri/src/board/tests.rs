use super::audit::IDE_MAX_COMMAND;
use super::prompt::syntax_outline;
use super::*;

/// Q3 phase 2: the commit at HEAD is linked by its branch; a folder without a Project gets none.
#[test]
fn the_commit_at_head_is_linked_by_its_branch_and_never_creates_a_project() {
    use std::process::Command;
    let d = tempfile::tempdir().unwrap();
    let g = |a: &[&str]| {
        let o = Command::new("git")
            .arg("-C")
            .arg(d.path())
            .args(a)
            .output()
            .unwrap();
        assert!(
            o.status.success(),
            "git {a:?}: {}",
            String::from_utf8_lossy(&o.stderr)
        );
    };
    g(&["init", "-q", "-b", "main"]);
    g(&["config", "user.email", "t@example.test"]);
    g(&["config", "user.name", "T"]);
    let root = d.path().display().to_string();
    let db = tempfile::tempdir().unwrap();
    let mut st = ProjectStore::open(&db.path().join("board.sqlite3")).unwrap();
    // before the first commit, and without a Project: nothing
    assert!(link_head(&mut st, &root, "W", None).unwrap().is_none());
    std::fs::write(d.path().join("a.txt"), "1").unwrap();
    g(&["add", "a.txt"]);
    g(&["commit", "-q", "-m", "start"]);
    assert!(link_head(&mut st, &root, "W", None).unwrap().is_none());
    assert!(
        st.read(&root).unwrap().is_none(),
        "a commit never creates the Project"
    );
    // with a Project and an issue, a commit on its branch links even though the subject cites nothing
    let p = st
        .apply(
            &root,
            "W",
            now_ms(),
            serde_json::from_value(serde_json::json!({"op": "create_issue", "title": "cart"}))
                .unwrap(),
        )
        .unwrap();
    let key = p.issues[0].key.clone();
    g(&["checkout", "-q", "-b", &format!("feature/{key}-cart")]);
    std::fs::write(d.path().join("a.txt"), "2").unwrap();
    g(&["commit", "-q", "-am", "sum the lines"]);
    let p = link_head(&mut st, &root, "W", None)
        .unwrap()
        .expect("the Project exists");
    let links: Vec<&str> = p.issues[0]
        .links
        .iter()
        .map(|l| l.reference.as_str())
        .collect();
    assert_eq!(links.len(), 1, "{links:?}");
    assert_eq!(p.issues[0].links[0].title, "sum the lines");
    // a detached HEAD has no branch: the subject alone decides
    g(&["checkout", "-q", "--detach"]);
    std::fs::write(d.path().join("a.txt"), "3").unwrap();
    g(&["commit", "-q", "-am", "detached"]);
    let p = link_head(&mut st, &root, "W", None).unwrap().unwrap();
    assert_eq!(p.issues[0].links.len(), 1);
    // ADR-0014 P2b: a lane commit is on another branch than HEAD — the lane's tip is the commit
    let lane = format!("lane/{key}-tidy");
    g(&["checkout", "-q", "-b", &lane]);
    std::fs::write(d.path().join("a.txt"), "4").unwrap();
    g(&["commit", "-q", "-am", "tidy"]);
    g(&["checkout", "-q", "main"]);
    let p = link_head(&mut st, &root, "W", Some(&lane))
        .unwrap()
        .unwrap();
    let titles: Vec<&str> = p.issues[0].links.iter().map(|l| l.title.as_str()).collect();
    assert_eq!(titles.len(), 2, "{titles:?}");
    assert!(titles.contains(&"tidy"), "{titles:?}");
    // a lane that is not a branch name is refused; one that does not exist links nothing
    assert!(link_head(&mut st, &root, "W", Some("--all")).is_err());
    assert!(link_head(&mut st, &root, "W", Some("no-such-branch"))
        .unwrap()
        .is_none());
}

#[test]
fn the_sprint_plan_reads_the_folder_the_commits_and_the_branches() {
    use std::process::Command;
    let d = tempfile::tempdir().unwrap();
    let g = |a: &[&str]| {
        let o = Command::new("git")
            .arg("-C")
            .arg(d.path())
            .args(a)
            .output()
            .unwrap();
        assert!(
            o.status.success(),
            "git {a:?}: {}",
            String::from_utf8_lossy(&o.stderr)
        );
    };
    let w = |f: &str, t: &str| {
        let p = d.path().join(f);
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, t).unwrap();
    };
    g(&["init", "-q", "-b", "main"]);
    g(&["config", "user.name", "Ana"]);
    g(&["config", "user.email", "ana@example.com"]);
    g(&["config", "commit.gpgsign", "false"]);
    w(".gitignore", "target/\n");
    w("target/big.rs", "x");
    w("src/cart.rs", "cart\n");
    w("src/pay.rs", "pay\n");
    w("docs/a.md", "a\n");
    g(&["add", "."]);
    g(&["commit", "-q", "-m", "base"]);
    // the docs issue's branch also changes src/pay.rs
    g(&["checkout", "-q", "-b", "feature/docs"]);
    w("src/pay.rs", "pay on the branch\n");
    g(&["commit", "-q", "-am", "docs touches pay"]);
    g(&["checkout", "-q", "main"]);
    let root = d.path().to_string_lossy().to_string();
    let mut st = ProjectStore::in_memory().unwrap();
    let ap = |st: &mut ProjectStore, v: serde_json::Value| {
        st.apply(&root, "Ana", 1, serde_json::from_value(v).unwrap())
            .unwrap()
    };
    let p = ap(
        &mut st,
        serde_json::json!({"op": "create_sprint", "name": "S1", "start": 0, "end": 10}),
    );
    let sid = p.sprints[0].id.clone();
    ap(
        &mut st,
        serde_json::json!({"op": "set_sprint_codevs", "id": sid, "codevs": 2}),
    );
    let gwt = ["Given x When y Then z"];
    let mut keys = vec![];
    for (title, scope) in [
        ("Pay", "src/pay.rs"),
        ("Docs", "docs/**"),
        ("Cart", "src/cart.rs"),
    ] {
        let p = ap(
            &mut st,
            serde_json::json!({"op": "create_issue", "title": title, "kind": "task", "sprint": sid, "acceptance": gwt}),
        );
        let k = p.issues.last().unwrap().key.clone();
        ap(
            &mut st,
            serde_json::json!({"op": "update_issue", "key": k, "scope": [scope], "ready": true}),
        );
        keys.push(k);
    }
    ap(
        &mut st,
        serde_json::json!({"op": "update_issue", "key": keys[1], "branch": "feature/docs"}),
    );
    let plan = sprint_plan_from(&st, &root, d.path(), None, None, 1).unwrap();
    assert_eq!(plan.sprint.as_deref(), Some(sid.as_str()));
    assert_eq!(plan.codevs, 2, "the sprint's own count");
    assert_eq!(plan.files, 4, "the ignored folder is not read: {plan:?}");
    // Pay and Docs meet in src/pay.rs (Docs' branch): never in the same wave
    assert_eq!(plan.overlaps.len(), 1, "{plan:?}");
    assert_eq!(plan.overlaps[0].paths, vec!["src/pay.rs"]);
    let wave = |k: &str| {
        plan.lanes
            .iter()
            .flat_map(|l| &l.issues)
            .find(|i| i.key == k)
            .map(|i| i.wave)
    };
    assert_eq!(
        (wave(&keys[0]), wave(&keys[1]), wave(&keys[2])),
        (Some(1), Some(2), Some(1))
    );
    // the count asked for wins; outside 1…8 it is refused
    assert_eq!(
        sprint_plan_from(&st, &root, d.path(), Some(&sid), Some(3), 1)
            .unwrap()
            .codevs,
        3
    );
    assert_eq!(
        sprint_plan_from(&st, &root, d.path(), None, Some(0), 1)
            .unwrap_err()
            .code,
        "invalid"
    );
    assert_eq!(
        sprint_plan_from(&st, &root, d.path(), Some("nope"), None, 1)
            .unwrap_err()
            .code,
        "not_found"
    );
    // Multi Co-Dev, phase 2: another session starts only without an overlap with the running
    // ones — Docs' branch changes src/pay.rs, which Pay's session may change
    let at = |k: &str| (root.clone(), k.to_string());
    let c = scope_overlap_from(&st, d.path(), &at(&keys[1]), &[at(&keys[0])], 1).unwrap();
    assert_eq!(c.overlaps.len(), 1, "{c:?}");
    assert_eq!(c.overlaps[0].paths, vec!["src/pay.rs"]);
    assert_eq!(
        (c.overlaps[0].a.as_str(), c.overlaps[0].b.as_str()),
        (keys[1].as_str(), keys[0].as_str())
    );
    let c = scope_overlap_from(
        &st,
        d.path(),
        &at(&keys[2]),
        &[at(&keys[0]), at(&keys[2])],
        1,
    )
    .unwrap();
    assert!(c.overlaps.is_empty(), "Cart and Pay do not meet: {c:?}");
    assert!(scope_overlap_from(&st, d.path(), &at(&keys[2]), &[], 1)
        .unwrap()
        .overlaps
        .is_empty());
    assert_eq!(
        scope_overlap_from(&st, d.path(), &at("NOPE-1"), &[at(&keys[0])], 1)
            .unwrap_err()
            .code,
        "not_found"
    );
}

/// H2: a workspace whose root and `apps/web` each have a Project with an issue of the same key.
fn two_projects() -> (tempfile::TempDir, ProjectStore, String, String) {
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(d.path().join("apps/web/src")).unwrap();
    std::fs::write(
        d.path().join("apps/web/src/cart.ts"),
        "export const cart = 1;\n",
    )
    .unwrap();
    let st = {
        let mut st = ProjectStore::open(&d.path().join("board.sqlite3")).unwrap();
        let op = |v: serde_json::Value| serde_json::from_value(v).unwrap();
        let (root, web) = (
            d.path().display().to_string(),
            d.path().join("apps/web").display().to_string(),
        );
        for (board, title, scope) in [
            (&root, "Root issue", "apps/**"),
            (&web, "Web issue", "apps/web/src/cart.ts"),
        ] {
            st.apply(
                board,
                "Ana",
                1,
                op(serde_json::json!({"op": "settings", "key_prefix": "DX"})),
            )
            .unwrap();
            st.apply(
                board,
                "Ana",
                1,
                op(serde_json::json!({"op": "create_issue", "title": title, "kind": "story"})),
            )
            .unwrap();
            st.apply(
                board,
                "Ana",
                1,
                op(serde_json::json!({"op": "update_issue", "key": "DX-1", "scope": [scope]})),
            )
            .unwrap();
        }
        st
    };
    let root = d.path().display().to_string();
    let web = d.path().join("apps/web").display().to_string();
    (d, st, root, web)
}

#[test]
fn the_prompt_carries_the_issue_requirements_from_the_projects_spec() {
    let (d, mut st, root, web) = two_projects();
    let spec = |at: &str, file: &str, text: &str| {
        let f = Path::new(at).join("docs/spec").join(file);
        std::fs::create_dir_all(f.parent().unwrap()).unwrap();
        std::fs::write(f, text).unwrap();
    };
    // the project's specification, and another one at the workspace that must not be read
    spec(
        &web,
        "requirements.md",
        "# Requisitos\n\n## RF-1 — Cart total\n\nPrioridade: Must\nRegras: RN-1\nCódigo: apps/web/src/cart.ts\n\
         Confiança: inferida\nCritérios:\n- Dado dois itens, quando abro o carrinho, então vejo a soma\n",
    );
    spec(
        &web,
        "business-rules.md",
        "# Regras\n\n## RN-1 — Prices include VAT\n",
    );
    spec(
        &root,
        "requirements.md",
        "# Requisitos\n\n## RF-1 — Workspace thing\n\nPrioridade: Could\n",
    );
    let op = |v: serde_json::Value| serde_json::from_value(v).unwrap();
    st.apply(
        &web,
        "Ana",
        2,
        op(
            serde_json::json!({"op": "update_issue", "key": "DX-1", "requirements": ["RF-1"],
            "description": "Also check RF-9."}),
        ),
    )
    .unwrap();
    let dir = files_dir(&web, Some(&root)).unwrap();
    let r = issue_prompt_from(&st, &web, &dir, "DX-1", Some("en")).unwrap();
    let block = r
        .text
        .split("# Requirements (docs/spec)\n")
        .nth(1)
        .and_then(|t| t.split("\n\n# ").next())
        .unwrap_or_else(|| panic!("no section: {}", r.text));
    assert!(
        block.contains(
            "- RF-1 — Cart total (must) · inferred, unconfirmed · Code: apps/web/src/cart.ts\n\
             \x20 1. Dado dois itens, quando abro o carrinho, então vejo a soma\n\
             \x20 Follows: RN-1 — Prices include VAT\n"
        ),
        "{block}"
    );
    assert!(block.ends_with(
        "- RF-9: not in docs/spec — confirm with ask_human before changing code for it."
    ));
    assert!(!r.text.contains("Workspace thing"));
    // the root issue names nothing: no section
    let r = issue_prompt_from(&st, &root, d.path(), "DX-1", Some("en")).unwrap();
    assert!(!r.text.contains("# Requirements"), "{}", r.text);
}

#[test]
fn an_issue_of_a_workspace_project_reads_the_workspace_files_of_its_scope() {
    let (d, st, root, web) = two_projects();
    let dir = files_dir(&web, Some(&root)).unwrap();
    let r = issue_prompt_from(&st, &web, &dir, "DX-1", Some("en")).unwrap();
    assert!(
        r.text.contains("Web issue") && r.text.contains("export const cart = 1;"),
        "the scope is relative to the workspace: {}",
        r.text
    );
    // its template: the project's own, else the workspace's
    let template = |at: &str, text: &str| {
        let f = Path::new(at).join(".dxtutor/prompts/issue.en.md");
        std::fs::create_dir_all(f.parent().unwrap()).unwrap();
        std::fs::write(f, text).unwrap();
    };
    let text = || {
        issue_prompt_from(&st, &web, &dir, "DX-1", Some("en"))
            .unwrap()
            .text
    };
    template(&root, "workspace {{id}}");
    assert_eq!(text(), "workspace DX-1");
    template(&web, "web {{id}}");
    assert_eq!(text(), "web DX-1");
    // without a workspace, the Project's folder (as before); a folder elsewhere is refused
    assert_eq!(files_dir(&root, None).unwrap(), d.path());
    assert_eq!(files_dir(&root, Some(&web)).unwrap_err().code, "invalid");
}

#[test]
fn the_same_key_in_two_projects_is_two_issues_for_the_scope_check() {
    let (d, st, root, web) = two_projects();
    let (a, b) = ((root, "DX-1".to_string()), (web, "DX-1".to_string()));
    let c = scope_overlap_from(&st, d.path(), &b, std::slice::from_ref(&a), 2).unwrap();
    assert_eq!(c.overlaps.len(), 1, "{c:?}");
    assert_eq!(c.overlaps[0].paths, ["apps/web/src/cart.ts"]);
    assert!(
        c.overlaps[0].a == "DX-1 (.)" || c.overlaps[0].b == "DX-1 (.)",
        "{c:?}"
    );
    let c = scope_overlap_from(&st, d.path(), &b, std::slice::from_ref(&b), 2).unwrap();
    assert!(c.overlaps.is_empty(), "itself is not another issue: {c:?}");
}

fn ide(approved: bool) -> IdeAudit {
    IdeAudit {
        feature: "ops".into(),
        action: "kube.undo".into(),
        command: "kubectl --context kind-dev -n shop rollout undo deploy/web --to-revision=1"
            .into(),
        scope: Some("context kind-dev · namespace shop".into()),
        approved,
        reason: Some("  bad release ".into()),
        outcome: None,
        decided_at: Some(7),
    }
}

#[test]
fn an_ide_operation_is_audited_with_origin_ide_and_the_actor_from_the_backend() {
    let r = tutor_agent::redact::Redactor::new();
    let e = ide_audit_entry(&ide(true), "ana", 100, &r).unwrap();
    assert_eq!(
        (e.origin.as_str(), e.event.as_str(), e.actor.as_str()),
        ("ide", "approval", "ana")
    );
    assert_eq!(e.tool.as_deref(), Some("ops"));
    assert_eq!(e.call.as_deref(), Some("kube.undo"));
    assert_eq!(e.path.as_deref(), Some("context kind-dev · namespace shop"));
    assert_eq!(e.outcome.as_deref(), Some("sent"));
    assert_eq!(e.decided_by.as_deref(), Some("human:ana"));
    assert_eq!((e.at, e.decided_at), (100, Some(7)));
    assert_eq!(e.reason.as_deref(), Some("bad release"));
    let refused = ide_audit_entry(
        &IdeAudit {
            outcome: Some("ok".into()),
            ..ide(false)
        },
        "ana",
        100,
        &r,
    )
    .unwrap();
    assert_eq!(refused.outcome.as_deref(), Some("denied"));
}

#[test]
fn a_row_of_a_project_masks_the_workspaces_secrets_in_the_projects_log() {
    let (d, mut st, root, web) = two_projects();
    std::fs::write(d.path().join(".env"), "API_TOKEN=tok_root_9f8e\n").unwrap();
    let refused = IdeAudit {
        command: "git worktree remove -- /wt/tok_root_9f8e".into(),
        ..ide(false)
    };
    let commands = |st: &ProjectStore, board: &str| -> Vec<String> {
        let rows = st.audit(board, None).unwrap();
        rows.into_iter()
            .filter(|e| e.origin == "ide")
            .filter_map(|e| e.command)
            .collect()
    };
    record_ide_audit_in(&mut st, &root, Some("apps/web"), &refused).unwrap();
    assert_eq!(commands(&st, &web), ["git worktree remove -- /wt/••••"]);
    assert!(commands(&st, &root).is_empty());
    // the workspace's own, and a project that is no folder (or is outside): the workspace's log
    for p in [None, Some("."), Some("apps/gone"), Some("../x")] {
        let before = commands(&st, &root).len();
        record_ide_audit_in(&mut st, &root, p, &refused).unwrap();
        assert_eq!(commands(&st, &root).len(), before + 1, "{p:?}");
    }
    assert_eq!(commands(&st, &web).len(), 1);
}

#[test]
fn an_ide_audit_masks_secrets_and_refuses_bad_input() {
    let mut r = tutor_agent::redact::Redactor::new();
    r.add_values(["s3cr3t-value-123".to_string()]);
    let a = IdeAudit {
        command: "vault kv put secret/app PASSWORD=s3cr3t-value-123".into(),
        reason: Some("rotate s3cr3t-value-123".into()),
        ..ide(true)
    };
    let e = ide_audit_entry(&a, "ana", 1, &r).unwrap();
    assert!(
        !e.command.as_deref().unwrap().contains("s3cr3t-value-123"),
        "{:?}",
        e.command
    );
    assert!(!e.reason.as_deref().unwrap().contains("s3cr3t-value-123"));
    for bad in [
        IdeAudit {
            feature: "Ops!".into(),
            ..ide(true)
        },
        IdeAudit {
            command: "  ".into(),
            ..ide(true)
        },
        IdeAudit {
            command: "x".repeat(IDE_MAX_COMMAND + 1),
            ..ide(true)
        },
        IdeAudit {
            outcome: Some("maybe".into()),
            ..ide(true)
        },
    ] {
        assert_eq!(
            ide_audit_entry(&bad, "ana", 1, &r).unwrap_err().code,
            "invalid"
        );
    }
}

#[test]
fn the_last_commit_time_bounds_the_change_sets_and_is_zero_without_one() {
    let d = tempfile::tempdir().unwrap();
    assert_eq!(head_commit_ms(d.path()), 0, "not a repository");
    let git = |args: &[&str]| {
        let ok = std::process::Command::new("git")
            .args(args)
            .current_dir(d.path())
            .env("GIT_COMMITTER_DATE", "1763000000 +0000")
            .env("GIT_AUTHOR_DATE", "1763000000 +0000")
            .status()
            .unwrap()
            .success();
        assert!(ok, "git {args:?}");
    };
    git(&["init", "-q"]);
    assert_eq!(head_commit_ms(d.path()), 0, "no commits yet");
    git(&[
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@x",
        "commit",
        "-q",
        "--allow-empty",
        "-m",
        "x",
    ]);
    assert_eq!(head_commit_ms(d.path()), 1_763_000_000_000);
}

/// The backlog belongs to a project: without a folder there is no board to move.
#[test]
fn without_a_folder_there_is_no_board() {
    assert!(root_of("/w/app").is_ok());
    for none in ["", "  "] {
        assert!(root_of(none).is_err());
    }
}

#[test]
fn the_issue_prompt_knows_the_branch_epic_deps_commits_and_changed_files() {
    let d = tempfile::tempdir().unwrap();
    let root = d.path().to_string_lossy().to_string();
    let mut st = ProjectStore::in_memory().unwrap();
    let op =
        |v: serde_json::Value| -> tutor_board::project::Op { serde_json::from_value(v).unwrap() };
    let prefix = st.load(&root, 1).unwrap().key_prefix;
    let k = |n: u32| format!("{prefix}-{n}");
    st.apply(
        &root,
        "ana",
        2,
        op(serde_json::json!({"op": "create_issue", "title": "Order model"})),
    )
    .unwrap();
    st.apply(&root, "ana", 3, op(serde_json::json!({"op": "create_issue", "title": "Paginate the orders", "epic": "Orders"})))
        .unwrap();
    st.apply(&root, "ana", 4, op(serde_json::json!({"op": "update_issue", "key": k(2), "branch": "feature/paginate", "component": " orders-api ", "deps": [k(1)]})))
        .unwrap();
    st.apply(
        &root,
        "ana",
        5,
        op(serde_json::json!({"op": "link_commits", "commits": [
            {"hash": "aaaaaaa1111", "subject": format!("feat: page size ({})", k(2)), "at": 10},
            {"hash": "bbbbbbb2222", "subject": format!("fix: last page ({})", k(2)), "at": 20}
        ]})),
    )
    .unwrap();
    for (path, at) in [("src/api.rs", 30), ("tests/api.rs", 40), ("src/api.rs", 50)] {
        st.record_change_set(
            &root,
            &tutor_board::project::NewChangeSet {
                session: "s".into(),
                call: "c".into(),
                hunk: format!("h{at}"),
                path: path.into(),
                start: 1,
                end: 2,
                added: 1,
                removed: 0,
                decided_by: "human".into(),
                issue_key: Some(k(2)),
            },
            at,
        )
        .unwrap();
    }
    let r = issue_prompt_from(&st, &root, d.path(), &k(2), Some("en")).unwrap();
    let expected = format!(
        "# Issue links\nBranch: feature/paginate\nEpic: Orders\nComponent: orders-api\nDepends on: {} Order model (todo)\n\
         Linked commits:\n- bbbbbbb fix: last page ({})\n- aaaaaaa feat: page size ({})\n\
         Files already changed for this issue: src/api.rs, tests/api.rs\n",
        k(1),
        k(2),
        k(2)
    );
    assert!(r.text.contains(&expected), "{}", r.text);
}

/// Q3 phase 3: the files of the issue are also those its linked commits really changed (git's diff), after its
/// change sets and each once; in a project of a workspace, relative to it and only its own.
#[test]
fn the_issue_prompt_lists_the_files_of_the_linked_commits() {
    use std::process::Command;
    let d = tempfile::tempdir().unwrap();
    let g = |a: &[&str]| {
        let o = Command::new("git")
            .arg("-C")
            .arg(d.path())
            .args(a)
            .output()
            .unwrap();
        assert!(
            o.status.success(),
            "git {a:?}: {}",
            String::from_utf8_lossy(&o.stderr)
        );
        String::from_utf8_lossy(&o.stdout).trim().to_string()
    };
    g(&["init", "-q", "-b", "main"]);
    g(&["config", "user.email", "t@example.test"]);
    g(&["config", "user.name", "T"]);
    let web = d.path().join("apps/web");
    std::fs::create_dir_all(web.join("src")).unwrap();
    std::fs::write(web.join("src/cart.rs"), "c\n").unwrap();
    std::fs::write(d.path().join("README.md"), "r\n").unwrap();
    g(&["add", "-A"]);
    g(&["commit", "-qm", "feat: cart"]);
    let sha = g(&["rev-parse", "HEAD"]);
    for (dir, root, expect) in [
        (
            d.path().to_path_buf(),
            d.path().display().to_string(),
            "tests/cart.rs, README.md, apps/web/src/cart.rs",
        ),
        (
            web.clone(),
            web.display().to_string(),
            "tests/cart.rs, src/cart.rs",
        ),
    ] {
        let mut st = ProjectStore::in_memory().unwrap();
        let prefix = st.load(&root, 1).unwrap().key_prefix;
        let key = format!("{prefix}-1");
        let op = |v: serde_json::Value| -> tutor_board::project::Op {
            serde_json::from_value(v).unwrap()
        };
        st.apply(
            &root,
            "ana",
            2,
            op(serde_json::json!({"op": "create_issue", "title": "Cart"})),
        )
        .unwrap();
        st.apply(
            &root,
            "ana",
            3,
            op(serde_json::json!({"op": "link_commits", "commits": [
                {"hash": sha, "subject": format!("feat: cart ({key})"), "at": 10}
            ]})),
        )
        .unwrap();
        st.record_change_set(
            &root,
            &tutor_board::project::NewChangeSet {
                session: "s".into(),
                call: "c".into(),
                hunk: "h".into(),
                path: "tests/cart.rs".into(),
                start: 1,
                end: 2,
                added: 1,
                removed: 0,
                decided_by: "human".into(),
                issue_key: Some(key.clone()),
            },
            20,
        )
        .unwrap();
        let r = issue_prompt_from(&st, &root, &dir, &key, Some("en")).unwrap();
        let want = format!("Files already changed for this issue: {expect}\n");
        assert!(r.text.contains(&want), "{want}\n---\n{}", r.text);
    }
}

#[test]
fn the_issue_prompt_tells_the_board_method_sprint_dod_wip_and_test_first() {
    let d = tempfile::tempdir().unwrap();
    let root = d.path().to_string_lossy().to_string();
    let mut st = ProjectStore::in_memory().unwrap();
    let op =
        |v: serde_json::Value| -> tutor_board::project::Op { serde_json::from_value(v).unwrap() };
    let now = now_ms();
    let day = 86_400_000;
    let prefix = st.load(&root, now).unwrap().key_prefix;
    let k = format!("{prefix}-1");
    for v in [
        serde_json::json!({"op": "settings", "method": "scrumxp", "lang": "en", "dor": [], "dod": ["Tests passing"], "wip": {"progress": 2, "review": 1}}),
        serde_json::json!({"op": "create_sprint", "name": "Sprint 2", "goal": "Payments", "start": now - day, "end": now + 3 * day + 3_600_000}),
        serde_json::json!({"op": "start_sprint", "id": "S1"}),
        serde_json::json!({"op": "create_issue", "title": "Pay by card", "sprint": "S1"}),
        serde_json::json!({"op": "update_issue", "key": k, "pair": "rui"}),
    ] {
        st.apply(&root, "ana", now, op(v)).unwrap();
    }
    let r = issue_prompt_from(&st, &root, d.path(), &k, Some("en")).unwrap();
    let block = r
        .text
        .split("# Method\n")
        .nth(1)
        .unwrap()
        .split("\n\n# ")
        .next()
        .unwrap();
    assert_eq!(
        block,
        "Scrum + XP · Sprint 2 «Payments» · 4 days left\n\
         WIP: In progress 0/2 · Review 0/1\n\
         Pair: rui\n\
         DoD (answer each item in finish_issue):\n\
         1. Tests passing\n\
         TDD (mandatory): write the test first and run run_tests — it must fail; only then the least code to pass; small steps. Without that red run the issue does not reach Review."
    );
    // Kanban: no sprint, and TDD by default (not checked before Review)
    st.apply(
        &root,
        "ana",
        now,
        op(serde_json::json!({"op": "settings", "method": "kanban", "wip": {}, "dod": []})),
    )
    .unwrap();
    let r = issue_prompt_from(&st, &root, d.path(), &k, Some("en")).unwrap();
    assert!(
        r.text.contains("# Method\nKanban\nPair: rui\nTDD (default): first a failing test (run_tests), then the least code to pass; small steps.\n\n# "),
        "{}",
        r.text
    );
}

#[test]
fn the_issue_prompt_shows_the_mentioned_symbols_of_a_long_file_with_the_real_syntax_map() {
    let d = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(d.path().join("src")).unwrap();
    let mut code = String::new();
    for k in 0..40 {
        let name = if k == 25 {
            "parse_header".to_string()
        } else {
            format!("step{k}")
        };
        code.push_str(&format!("pub fn {name}(x: u32) -> u32 {{\n"));
        for n in 0..6 {
            code.push_str(&format!("    let y{n} = x + {n};\n"));
        }
        code.push_str("    x\n}\n\n");
    }
    std::fs::write(d.path().join("src/lexer.rs"), &code).unwrap();
    std::fs::write(
        d.path().join("src/util.py"),
        "def helper():\n    return 1\n",
    )
    .unwrap();
    // the syntax map knows Rust and Python, not a text file
    let rs = syntax_outline("src/lexer.rs", &code);
    assert_eq!(rs.len(), 40);
    let p = rs.iter().find(|s| s.name == "parse_header").unwrap();
    // header, 6 lines, `x`, `}` and a blank line: 10 lines each
    assert_eq!((p.start, p.end), (251, 259));
    assert_eq!(
        syntax_outline("src/util.py", "def helper():\n    return 1\n")[0].name,
        "helper"
    );
    assert!(syntax_outline("notes.txt", "fn x() {}").is_empty());
    let data = tutor_agent::issue_prompt::IssueData {
        key: "DX-9".into(),
        title: "Header".into(),
        description: "`parse_header` drops the last field.".into(),
        scope: vec!["src/lexer.rs".into()],
        ..Default::default()
    };
    let r = tutor_agent::issue_prompt::render_with(d.path(), &data, Some("en"), &syntax_outline);
    assert!(r.text.contains("src/lexer.rs: 251–259 ("), "{}", r.text);
    assert!(r
        .text
        .contains(" 251 │ pub fn parse_header(x: u32) -> u32 {"));
    assert!(
        !r.text.contains("   1 │ pub fn step0"),
        "not the whole file"
    );
}
