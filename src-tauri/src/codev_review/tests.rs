//! Real repositories in temporary folders and a fake model: every branch of the gate, from the
//! request to the integration of exactly the reviewed tree.

use super::*;
use std::collections::VecDeque;
use std::process::Command;
use tutor_agent::{ProviderError, Request, Response, StopReason, StreamEvent, Usage};

pub(crate) fn g(d: &Path, a: &[&str]) -> String {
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

/* ───── a model that follows a script ───── */

pub(crate) struct Scripted {
    pub(crate) replies: Mutex<VecDeque<Response>>,
    pub(crate) seen: Mutex<Vec<Request>>,
}

impl Provider for Scripted {
    fn stream(
        &self,
        req: &Request,
        _: &mut dyn FnMut(StreamEvent) -> bool,
    ) -> Result<Response, ProviderError> {
        self.seen.lock().unwrap().push(req.clone());
        Ok(self
            .replies
            .lock()
            .unwrap()
            .pop_front()
            .unwrap_or_else(|| say("…")))
    }
}

pub(crate) fn reply(stop: StopReason, content: Vec<Value>) -> Response {
    Response {
        id: "m".into(),
        model: "fake-model".into(),
        content,
        stop_reason: stop,
        stop_details: None,
        usage: Usage {
            input_tokens: 100,
            output_tokens: 10,
            ..Default::default()
        },
        invalid_tool_inputs: vec![],
    }
}

pub(crate) fn say(text: &str) -> Response {
    reply(
        StopReason::EndTurn,
        vec![json!({"type": "text", "text": text})],
    )
}

pub(crate) fn verdict_call(id: &str, input: Value) -> Response {
    reply(
        StopReason::ToolUse,
        vec![json!({"type": "tool_use", "id": id, "name": "review_verdict", "input": input})],
    )
}

pub(crate) fn tool_call(id: &str, name: &str, input: Value) -> Response {
    reply(
        StopReason::ToolUse,
        vec![json!({"type": "tool_use", "id": id, "name": name, "input": input})],
    )
}

pub(crate) fn scripted(replies: Vec<Response>) -> Arc<Scripted> {
    Arc::new(Scripted {
        replies: Mutex::new(replies.into()),
        seen: Mutex::new(vec![]),
    })
}

pub(crate) fn reviewer(p: Arc<Scripted>) -> MakeReviewer {
    Box::new(move || Ok((p as Arc<dyn Provider>, "fake-model".to_string())))
}

/// A reviewer that must never be asked (the checks failed, or there was a conflict).
pub(crate) fn never() -> MakeReviewer {
    Box::new(|| panic!("the reviewer must not run"))
}

pub(crate) fn all_met() -> Value {
    json!({
        "overall": "met",
        "summary": "Paying works and is tested.",
        "criteria": [
            {"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "src/pay.rs", "lines": "1"}, {"kind": "output", "ref": "tests", "detail": "ok"}]},
            {"index": 2, "status": "met", "evidence": [{"kind": "test", "ref": "pay::tests::pays"}]}
        ],
        "security": [], "findings": []
    })
}

/* ───── the world: a repository, a project, an issue on a branch ───── */

pub(crate) const CRITERIA: [&str; 2] = [
    "Dado um carrinho, quando pago, então fica pago",
    "Dado um pagamento, quando corre o teste, então passa",
];

pub(crate) struct World {
    pub(crate) repo: tempfile::TempDir,
    pub(crate) _data: tempfile::TempDir,
    pub(crate) db: PathBuf,
    pub(crate) ibase: PathBuf,
    pub(crate) wbase: PathBuf,
    pub(crate) root: String,
    pub(crate) key: String,
    pub(crate) branch: String,
}

impl World {
    /// `main` with `src/cart.rs`; the issue (two criteria, Ready, in Review) works in its Co-Dev
    /// worktree and commits `src/pay.rs` (with a test named `pays`) on its branch. The mandatory
    /// check: `tests: test -f src/pay.rs`.
    pub(crate) fn new() -> Self {
        Self::build("")
    }

    /// The same, with the issue in the Project of `apps/web`, a folder of the workspace: its code and its
    /// check's folder are there, and the workspace's own Project has an issue of the same key.
    pub(crate) fn in_project() -> Self {
        let w = Self::build("apps/web");
        let top = w.p().display().to_string();
        let mut st = ProjectStore::open(&w.db).unwrap();
        for op in [
            json!({"op": "settings", "key_prefix": w.key.rsplit_once('-').unwrap().0, "checks": [{"name": "root", "command": "false"}]}),
            json!({"op": "create_issue", "title": "Do topo", "kind": "story"}),
        ] {
            let p = st
                .apply(&top, "Ana", 5, serde_json::from_value(op).unwrap())
                .unwrap();
            assert!(p.issues.iter().all(|i| i.key == w.key));
        }
        w
    }

    fn build(sub: &str) -> Self {
        let repo = tempfile::tempdir().unwrap();
        let p = repo.path();
        g(p, &["init", "-q", "-b", "main"]);
        g(p, &["config", "user.name", "Ana"]);
        g(p, &["config", "user.email", "ana@example.com"]);
        g(p, &["config", "commit.gpgsign", "false"]);
        let home = if sub.is_empty() {
            p.to_path_buf()
        } else {
            p.join(sub)
        };
        std::fs::create_dir_all(home.join("src")).unwrap();
        std::fs::write(home.join("src/cart.rs"), "pub fn cart() {}\n").unwrap();
        g(p, &["add", "."]);
        g(p, &["commit", "-q", "-m", "init"]);
        let data = tempfile::tempdir().unwrap();
        let db = data.path().join("board.sqlite3");
        let root = home.display().to_string();
        let mut st = ProjectStore::open(&db).unwrap();
        let pr = st
            .apply(
                &root,
                "Ana",
                1,
                serde_json::from_value(
                    json!({"op": "create_issue", "title": "Pagar com cartão", "kind": "story"}),
                )
                .unwrap(),
            )
            .unwrap();
        let key = pr.issues[0].key.clone();
        let items: Vec<Value> = CRITERIA
            .iter()
            .map(|t| json!({"text": t, "done": false}))
            .collect();
        st.apply(
            &root,
            "Ana",
            2,
            serde_json::from_value(json!({"op": "set_acceptance", "key": key, "items": items}))
                .unwrap(),
        )
        .unwrap();
        st.apply(&root, "Ana", 3, serde_json::from_value(json!({"op": "settings", "checks": [{"name": "tests", "command": "test -f src/pay.rs"}], "dor": [], "dod": []})).unwrap())
            .unwrap();
        st.conn()
            .execute(
                "UPDATE issues SET state = 'review', ready = 1 WHERE root = ?1 AND key = ?2",
                [root.as_str(), key.as_str()],
            )
            .unwrap();
        let wbase = data.path().join("worktrees");
        let ibase = data.path().join("integration");
        // the Co-Dev worktree of phase 3, on the issue's branch, with one commit
        let branch = format!("feature/{}-pagar", key.to_lowercase());
        let plan = wt::plan(p, &wbase, &key, &branch).unwrap();
        let w = wt::create(p, &wbase, &key, &branch, &plan.command).unwrap();
        st.apply(
            &root,
            "Ana",
            4,
            serde_json::from_value(json!({"op": "update_issue", "key": key, "branch": branch}))
                .unwrap(),
        )
        .unwrap();
        std::fs::write(
            Path::new(&w.dir).join(sub).join("src/pay.rs"),
            "pub fn pay() -> bool { true }\n#[cfg(test)]\nmod tests { #[test] fn pays() { assert!(super::pay()); } }\n",
        )
        .unwrap();
        wt::commit(p, &wbase, &key, &format!("{key}: pay")).unwrap();
        World {
            repo,
            _data: data,
            db,
            ibase,
            wbase,
            root,
            key,
            branch,
        }
    }

    pub(crate) fn p(&self) -> &Path {
        self.repo.path()
    }

    pub(crate) fn at(&self) -> Place {
        Place {
            root: self.p().display().to_string(),
            board: self.root.clone(),
        }
    }

    pub(crate) fn state(&self) -> ReviewState {
        state(&self.db, &self.ibase, &self.wbase, &self.at(), &self.key).unwrap()
    }

    /// «Request review» with the command the panel shows, run to the end.
    pub(crate) fn review(&self, rv: MakeReviewer) -> Review {
        self.review_at(&self.at(), rv)
    }

    /// [`World::review`] with another folder open.
    pub(crate) fn review_at(&self, at: &Place, rv: MakeReviewer) -> Review {
        let cmd = self.state().request.expect("a review can be requested");
        let s = request(
            &self.db,
            &self.ibase,
            at,
            &self.key,
            &cmd,
            Some(7),
            rv,
            ReplyLang::En,
            None,
        )
        .unwrap();
        if let Some(job) = s.job {
            job.run(Arc::new(|_| {}));
        }
        self.state().review.unwrap()
    }

    pub(crate) fn approve(&self) {
        let mut st = ProjectStore::open(&self.db).unwrap();
        st.apply(
            &self.root,
            "Rita",
            9,
            tutor_board::project::Op::ApproveFunctional {
                key: self.key.clone(),
                note: None,
            },
        )
        .unwrap();
    }

    pub(crate) fn integrate(&self, command: &str) -> Result<Integrated, String> {
        integrate(
            &self.db,
            &self.wbase,
            &self.at(),
            &self.key,
            command,
            Some(8),
        )
    }

    /// One more commit on the issue's branch (in its worktree).
    pub(crate) fn branch_moves(&self) {
        let w = wt::find(self.p(), &self.wbase, &self.key).unwrap().unwrap();
        std::fs::write(Path::new(&w.dir).join("src/more.rs"), "\n").unwrap();
        wt::commit(self.p(), &self.wbase, &self.key, "more").unwrap();
    }

    /// One more commit on the default branch (in the project folder).
    pub(crate) fn main_moves(&self) {
        std::fs::write(self.p().join("NEWS"), "x\n").unwrap();
        g(self.p(), &["add", "NEWS"]);
        g(self.p(), &["commit", "-q", "-m", "news"]);
    }

    pub(crate) fn audit(&self) -> Vec<(String, String)> {
        let st = ProjectStore::open(&self.db).unwrap();
        let mut q = st
            .conn()
            .prepare(
                "SELECT call, outcome FROM audit WHERE root = ?1 AND tool = 'codev' ORDER BY id",
            )
            .unwrap();
        q.query_map([&self.root], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .map(Result::unwrap)
            .collect()
    }

    pub(crate) fn issue_state(&self) -> String {
        let st = ProjectStore::open(&self.db).unwrap();
        let p = st.load(&self.root, 10).unwrap();
        p.issues
            .iter()
            .find(|i| i.key == self.key)
            .unwrap()
            .state
            .clone()
    }
}

/* ───── the tests ───── */

#[test]
fn the_happy_path_integrates_exactly_the_reviewed_tree() {
    let w = World::new();
    let p = w.p();
    let before = g(p, &["rev-parse", "main"]);
    let s = w.state();
    assert!(!s.gate.ok && s.integrate.is_none());
    assert_eq!(s.gate.checks.code, "no_review");
    assert_eq!(s.ahead, 1);
    let model = scripted(vec![
        tool_call("t1", "read", json!({"path": "src/pay.rs"})),
        verdict_call("v1", all_met()),
        say("Done."),
    ]);
    let r = w.review(reviewer(model.clone()));
    assert_eq!(r.state, "reviewed", "{:?}", r.error);
    assert!(r.checks[0].passed && r.checks[0].exit == Some(0));
    assert_eq!(r.verdict.as_ref().unwrap().overall, "met");
    assert_eq!((r.tokens_in, r.tokens_out), (300, 30));
    // the reviewer got the criteria, the checks and the diff — and only read-only tools
    let seen = model.seen.lock().unwrap();
    let first = seen[0].messages[0].text();
    assert!(
        first.contains(CRITERIA[0])
            && first.contains("test -f src/pay.rs")
            && first.contains("+pub fn pay()"),
        "{first}"
    );
    let tools: Vec<&str> = seen[0].tools.iter().map(|t| t.name.as_str()).collect();
    assert_eq!(tools, ["read", "glob", "grep", "review_verdict"]);
    drop(seen);
    // the temporary worktree is gone; the candidate stays (its ref)
    assert!(!gi::location(p, &w.ibase, &w.key).unwrap().exists());
    // no functional approval yet: the gate is closed and integrating is refused
    let s = w.state();
    assert!(s.gate.checks.ok && s.gate.reviewer.ok && !s.gate.functional.ok);
    let plan = gi::integrate_command(p, &r.candidate);
    assert!(w
        .integrate(&plan)
        .unwrap_err()
        .contains("functional: not_recorded"));
    w.approve();
    // ticking the criteria done (the DoD needs it for Done) keeps their texts: the approval stays
    let mut st = ProjectStore::open(&w.db).unwrap();
    let items: Vec<Value> = CRITERIA
        .iter()
        .map(|t| json!({"text": t, "done": true}))
        .collect();
    st.apply(
        &w.root,
        "Rita",
        10,
        serde_json::from_value(json!({"op": "set_acceptance", "key": w.key, "items": items}))
            .unwrap(),
    )
    .unwrap();
    let s = w.state();
    assert!(s.gate.ok, "{:?}", s.gate);
    let cmd = s.integrate.clone().unwrap();
    assert!(
        cmd.starts_with(&plan) && cmd.contains("worktree remove"),
        "{cmd}"
    );
    // a command that is not the plan runs nothing
    assert!(w.integrate("git merge x").is_err());
    let done = w.integrate(&cmd).unwrap();
    assert_eq!(done.commit, r.candidate);
    assert_eq!(g(p, &["rev-parse", "main"]), r.candidate);
    assert_eq!(g(p, &["rev-parse", "main^{tree}"]), r.tree);
    assert_eq!(g(p, &["rev-parse", "main^1"]), before);
    assert!(p.join("src/pay.rs").is_file(), "the project folder follows");
    assert!(done.worktree_removed, "the clean Co-Dev worktree goes");
    assert_eq!(done.state, "done");
    assert_eq!(w.issue_state(), "done");
    // the branch stays; the undo snapshot brings main back
    assert!(!g(p, &["branch", "--list", &w.branch]).is_empty());
    assert!(tutor_eval::gitwork::undo_list(p)
        .unwrap()
        .iter()
        .any(|e| e.id == done.snapshot));
    let calls: Vec<String> = w
        .audit()
        .into_iter()
        .map(|(c, o)| format!("{c}:{o}"))
        .collect();
    assert!(
        calls.ends_with(&[
            "review.request:sent".to_string(),
            "review.request:ok".to_string(),
            "review.integrate:sent".to_string(),
            "review.integrate:ok".to_string(),
            "worktree.remove:sent".to_string(),
            "worktree.remove:ok".to_string(),
        ]),
        "{calls:?}"
    );
    // integrated: the gate does not open twice
    let s = w.state();
    assert!(!s.gate.ok);
}

#[test]
fn a_failed_check_stops_the_review_before_the_reviewer_and_closes_the_gate() {
    let w = World::new();
    let mut st = ProjectStore::open(&w.db).unwrap();
    st.apply(
        &w.root,
        "Ana",
        5,
        serde_json::from_value(json!({"op": "settings", "checks": [
            {"name": "tests", "command": "test -f src/pay.rs"},
            {"name": "lint", "command": "echo 'lint: 2 problems' >&2; exit 3"}
        ]}))
        .unwrap(),
    )
    .unwrap();
    w.approve();
    let r = w.review(never());
    assert_eq!(r.state, "checked");
    assert_eq!((r.checks[1].exit, r.checks[1].passed), (Some(3), false));
    assert!(r.checks[1].tail.contains("lint: 2 problems"));
    let s = w.state();
    assert_eq!(
        (s.gate.checks.code.as_str(), s.gate.checks.items.clone()),
        ("failed", vec!["lint".to_string()])
    );
    assert_eq!(s.gate.reviewer.code, "skipped");
    assert!(!s.gate.ok && s.integrate.is_none());
    let before = g(w.p(), &["rev-parse", "main"]);
    assert!(w
        .integrate(&gi::integrate_command(w.p(), &r.candidate))
        .unwrap_err()
        .contains("checks: failed (lint)"));
    assert_eq!(g(w.p(), &["rev-parse", "main"]), before);
}

#[test]
fn the_issue_branch_moving_after_a_green_review_makes_it_stale() {
    let w = World::new();
    w.approve();
    let r = w.review(reviewer(scripted(vec![
        verdict_call("v", all_met()),
        say("ok"),
    ])));
    assert!(w.state().gate.ok);
    let cmd = w.state().integrate.unwrap();
    w.branch_moves();
    let s = w.state();
    assert_eq!(
        (s.gate.checks.code.as_str(), s.gate.reviewer.code.as_str()),
        ("stale_head", "stale")
    );
    assert!(!s.gate.ok && s.integrate.is_none());
    let before = g(w.p(), &["rev-parse", "main"]);
    assert!(w.integrate(&cmd).unwrap_err().contains("stale_head"));
    assert_eq!(g(w.p(), &["rev-parse", "main"]), before);
    // a new review of the new tip is what counts
    let r2 = w.review(reviewer(scripted(vec![
        verdict_call("v", all_met()),
        say("ok"),
    ])));
    assert_ne!(r2.candidate, r.candidate);
    assert!(w.state().gate.ok);
}

#[test]
fn the_default_branch_moving_after_a_green_review_makes_it_stale() {
    let w = World::new();
    w.approve();
    w.review(reviewer(scripted(vec![
        verdict_call("v", all_met()),
        say("ok"),
    ])));
    let cmd = w.state().integrate.unwrap();
    w.main_moves();
    let s = w.state();
    assert_eq!(s.gate.checks.code, "stale_base");
    assert!(!s.gate.ok);
    let moved = g(w.p(), &["rev-parse", "main"]);
    assert!(w.integrate(&cmd).unwrap_err().contains("stale_base"));
    assert_eq!(g(w.p(), &["rev-parse", "main"]), moved);
}

#[test]
fn criteria_that_change_after_the_approval_invalidate_it_and_the_review() {
    let w = World::new();
    w.approve();
    w.review(reviewer(scripted(vec![
        verdict_call("v", all_met()),
        say("ok"),
    ])));
    let cmd = w.state().integrate.unwrap();
    let mut st = ProjectStore::open(&w.db).unwrap();
    let items = vec![
        json!({"text": CRITERIA[0], "done": false}),
        json!({"text": "Dado um reembolso, quando peço, então devolve", "done": false}),
    ];
    st.apply(
        &w.root,
        "Ana",
        11,
        serde_json::from_value(json!({"op": "set_acceptance", "key": w.key, "items": items}))
            .unwrap(),
    )
    .unwrap();
    let s = w.state();
    assert_eq!(
        s.gate.functional.code, "not_recorded",
        "the approval dropped with the criteria"
    );
    assert_eq!(s.gate.reviewer.code, "stale_criteria");
    assert!(!s.gate.ok);
    assert!(w.integrate(&cmd).is_err());
    // approving again does not revive the review of the old criteria
    w.approve();
    let s = w.state();
    assert!(s.gate.functional.ok && !s.gate.reviewer.ok && !s.gate.ok);
}

#[test]
fn a_reviewer_that_says_not_met_or_unclear_closes_the_gate() {
    let w = World::new();
    w.approve();
    w.review(reviewer(scripted(vec![
        verdict_call("v", json!({"overall": "not_met", "summary": "It charges twice.", "criteria": [
            {"index": 1, "status": "not_met", "evidence": [{"kind": "file", "ref": "src/pay.rs", "lines": "1"}], "note": "no idempotency"},
            {"index": 2, "status": "met", "evidence": [{"kind": "test", "ref": "pays"}]}
        ], "security": [], "findings": []})),
        say("ok"),
    ])));
    let s = w.state();
    assert_eq!(
        (s.gate.reviewer.code.as_str(), s.gate.reviewer.items.clone()),
        ("not_met", vec!["1".to_string()])
    );
    assert!(s.gate.checks.ok && s.gate.functional.ok && !s.gate.ok && s.integrate.is_none());
    w.review(reviewer(scripted(vec![
        verdict_call(
            "v",
            json!({"overall": "unclear", "summary": "No test for 2.", "criteria": [
                {"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "src/pay.rs"}]},
                {"index": 2, "status": "unclear", "evidence": [], "note": "nothing runs it"}
            ], "security": [], "findings": []}),
        ),
        say("ok"),
    ])));
    let s = w.state();
    assert_eq!(s.gate.reviewer.code, "unclear");
    assert!(!s.gate.ok);
    let r = s.review.unwrap();
    assert!(w
        .integrate(&gi::integrate_command(w.p(), &r.candidate))
        .unwrap_err()
        .contains("reviewer: unclear"));
}

#[test]
fn a_high_security_finding_of_the_reviewer_closes_the_gate_and_a_forgotten_list_goes_back() {
    let w = World::new();
    w.approve();
    let mut forgot = all_met();
    forgot.as_object_mut().unwrap().remove("security");
    let mut high = all_met();
    high["security"] = json!([{"severity": "high", "category": "A05", "file": "src/pay.rs", "lines": "1",
        "issue": "the amount is formatted into a shell command", "fix": "pass it as an argument"}]);
    let model = scripted(vec![
        verdict_call("v1", forgot),
        verdict_call("v2", high),
        say("ok"),
    ]);
    let r = w.review(reviewer(model.clone()));
    assert_eq!(r.state, "reviewed");
    let back = serde_json::to_string(&model.seen.lock().unwrap()[1].messages).unwrap();
    // the schema already asks for it (the loop checks it before the tool runs)
    assert!(back.contains("input.security"), "{back}");
    let s = w.state();
    assert_eq!(
        (s.gate.reviewer.code.as_str(), s.gate.reviewer.items.clone()),
        ("security", vec!["A05 src/pay.rs:1".to_string()])
    );
    assert!(s.gate.checks.ok && s.gate.functional.ok && !s.gate.ok && s.integrate.is_none());
    let r = s.review.unwrap();
    assert_eq!(r.verdict.unwrap().security[0].category, "A05");
    assert!(w
        .integrate(&gi::integrate_command(w.p(), &r.candidate))
        .unwrap_err()
        .contains("reviewer: security"));
}

/// R1 (ADR-0021): a high bug closes the gate with every criterion met; a forgotten list and an invented place go back.
#[test]
fn a_high_bug_of_the_reviewer_closes_the_gate_and_a_medium_one_only_shows() {
    let w = World::new();
    w.approve();
    let mut forgot = all_met();
    forgot.as_object_mut().unwrap().remove("findings");
    let bug = |severity: &str, lines: &str| {
        let mut v = all_met();
        v["findings"] = json!([{"severity": severity, "kind": "bug", "file": "src/pay.rs", "lines": lines,
            "issue": "paying twice charges twice", "scenario": "two clicks: two charges", "fix": "check it is unpaid"}]);
        v
    };
    let model = scripted(vec![
        verdict_call("v1", forgot),
        verdict_call("v2", bug("high", "1-99")),
        verdict_call("v3", bug("high", "1")),
        say("ok"),
    ]);
    let r = w.review(reviewer(model.clone()));
    assert_eq!(r.state, "reviewed");
    {
        let seen = model.seen.lock().unwrap();
        let back = |i: usize| serde_json::to_string(&seen[i].messages).unwrap();
        assert!(back(1).contains("input.findings"), "{}", back(1));
        assert!(back(2).contains("has 3 lines, not 99"), "{}", back(2));
    }
    let s = w.state();
    assert_eq!(
        (s.gate.reviewer.code.as_str(), s.gate.reviewer.items.clone()),
        ("defects", vec!["bug src/pay.rs:1".to_string()])
    );
    assert!(s.gate.checks.ok && s.gate.functional.ok && !s.gate.ok && s.integrate.is_none());
    assert!(w
        .integrate(&gi::integrate_command(w.p(), &r.candidate))
        .unwrap_err()
        .contains("reviewer: defects"));
    // a medium one is kept and shown, and the gate holds
    w.review(reviewer(scripted(vec![
        verdict_call("v4", bug("medium", "1")),
        say("ok"),
    ])));
    let s = w.state();
    assert!(s.gate.ok && s.integrate.is_some(), "{:?}", s.gate);
    let kept = s.review.unwrap().verdict.unwrap().findings.unwrap();
    assert_eq!(
        (kept[0].severity.as_str(), kept[0].scenario.as_str()),
        ("medium", "two clicks: two charges")
    );
}

#[test]
fn invented_evidence_is_sent_back_and_a_reviewer_with_no_verdict_fails() {
    let w = World::new();
    let ghost = json!({"overall": "met", "summary": "s", "criteria": [
        {"index": 1, "status": "met", "evidence": [{"kind": "file", "ref": "src/ghost.rs"}]},
        {"index": 2, "status": "met", "evidence": [{"kind": "test", "ref": "refunds_twice"}, {"kind": "file", "ref": "src/pay.rs", "lines": "1-99"}]}
    ], "security": [], "findings": []});
    let model = scripted(vec![
        verdict_call("v1", ghost),
        verdict_call("v2", all_met()),
        say("ok"),
    ]);
    let r = w.review(reviewer(model.clone()));
    assert_eq!(r.state, "reviewed");
    let seen = model.seen.lock().unwrap();
    let back = serde_json::to_string(&seen[1].messages).unwrap();
    assert!(
        back.contains("src/ghost.rs is not a file of this tree"),
        "{back}"
    );
    assert!(back.contains("no test named refunds_twice"), "{back}");
    assert!(back.contains("has 3 lines, not 99"), "{back}");
    drop(seen);
    // a reviewer that never gives a verdict (asked twice) leaves no verdict
    let r = w.review(reviewer(scripted(vec![
        say("Looks fine to me."),
        say("Still fine."),
    ])));
    assert_eq!(r.state, "failed");
    assert_eq!(
        r.error.as_deref(),
        Some("the reviewer ended without a verdict")
    );
    w.approve();
    let s = w.state();
    assert_eq!(s.gate.reviewer.code, "no_verdict");
    assert!(!s.gate.ok);
    // and a reviewer that cannot be built (no key) fails the same way
    let r = w.review(Box::new(|| Err("no Anthropic key".into())));
    assert_eq!(
        (r.state.as_str(), r.error.as_deref()),
        ("failed", Some("no Anthropic key"))
    );
    assert!(!w.state().gate.ok);
}

#[test]
fn a_conflict_is_reported_with_its_files_and_nothing_is_reviewed() {
    let w = World::new();
    let wtree = wt::find(w.p(), &w.wbase, &w.key).unwrap().unwrap();
    std::fs::write(
        Path::new(&wtree.dir).join("src/cart.rs"),
        "pub fn cart() { 1 }\n",
    )
    .unwrap();
    wt::commit(w.p(), &w.wbase, &w.key, "cart 1").unwrap();
    std::fs::write(w.p().join("src/cart.rs"), "pub fn cart() { 2 }\n").unwrap();
    g(w.p(), &["commit", "-qam", "cart 2"]);
    w.approve();
    let r = w.review(never());
    assert_eq!(
        (r.state.as_str(), r.conflicts.clone()),
        ("conflict", vec!["src/cart.rs".to_string()])
    );
    let s = w.state();
    assert_eq!(
        (s.gate.checks.code.as_str(), s.gate.checks.items.clone()),
        ("conflict", vec!["src/cart.rs".to_string()])
    );
    assert!(!s.gate.ok);
    assert!(!gi::location(w.p(), &w.ibase, &w.key).unwrap().exists());
    assert!(w.audit().ends_with(&[
        ("review.request".into(), "sent".into()),
        ("review.request".into(), "failed".into())
    ]));
}

#[test]
fn a_request_runs_only_the_approved_plan_and_needs_checks_and_criteria() {
    let w = World::new();
    let cmd = w.state().request.unwrap();
    // the branch moved since the approval: refused, nothing recorded
    w.branch_moves();
    let n = w.audit().len();
    let e = request(
        &w.db,
        &w.ibase,
        &w.at(),
        &w.key,
        &cmd,
        None,
        never(),
        ReplyLang::En,
        None,
    )
    .err()
    .unwrap();
    assert!(e.contains("changed since the approval"), "{e}");
    assert_eq!(w.audit().len(), n);
    // no mandatory checks: no request (an empty list never opens the gate)
    let mut st = ProjectStore::open(&w.db).unwrap();
    st.apply(
        &w.root,
        "Ana",
        5,
        serde_json::from_value(json!({"op": "settings", "checks": []})).unwrap(),
    )
    .unwrap();
    let s = w.state();
    assert!(s.request.is_none() && s.request_blocked.unwrap().contains("no mandatory checks"));
    assert_eq!(s.gate.checks.code, "none_set");
}

#[test]
fn a_secret_in_the_candidate_stops_the_integration_until_a_reason_is_given() {
    let w = World::new();
    let wtree = wt::find(w.p(), &w.wbase, &w.key).unwrap().unwrap();
    std::fs::write(
        Path::new(&wtree.dir).join("src/db.rs"),
        "const URL: &str = \"postgres://u:p@h/app\";\n",
    )
    .unwrap();
    // the worktree commit's own scan blocks it too: the human gave a reason there
    tutor_protect::scan::allow_once(w.p(), "fixture").unwrap();
    wt::commit(w.p(), &w.wbase, &w.key, "db").unwrap();
    w.approve();
    let r = w.review(reviewer(scripted(vec![
        verdict_call("v", all_met()),
        say("ok"),
    ])));
    assert_eq!(
        r.scan.as_ref().unwrap()["findings"]
            .as_array()
            .unwrap()
            .len(),
        1
    );
    let cmd = w.state().integrate.unwrap();
    let before = g(w.p(), &["rev-parse", "main"]);
    let e = w.integrate(&cmd).unwrap_err();
    assert!(
        e.starts_with(tutor_protect::scan::BLOCKED) && !e.contains("u:p@"),
        "{e}"
    );
    assert_eq!(g(w.p(), &["rev-parse", "main"]), before);
    tutor_protect::scan::allow_once(w.p(), "test fixture, not a real database").unwrap();
    assert_eq!(w.integrate(&cmd).unwrap().commit, r.candidate);
}

#[test]
fn a_broken_architecture_rule_stops_the_review_before_the_reviewer() {
    let w = World::new();
    std::fs::create_dir_all(w.p().join(".dxtutor")).unwrap();
    std::fs::write(
        w.p().join(".dxtutor/architecture.toml"),
        "[[naming]]\npaths = [\"src/**/*.rs\"]\npattern = \"^cart\\\\.rs$\"\n",
    )
    .unwrap();
    let r = w.review(never());
    assert_eq!(r.state, "checked");
    assert!(
        r.arch_rules && r.arch.iter().any(|a| a.path == "src/pay.rs"),
        "{:?}",
        r.arch
    );
    let s = w.state();
    assert_eq!(s.gate.checks.code, "arch");
    assert!(!s.gate.ok);
}

/// E4b: with the guided gate on, the review asks that the specification followed the change.
#[test]
fn the_review_asks_that_the_specification_followed_the_change() {
    let w = World::new();
    let commit_spec = |requirements: &str| {
        std::fs::create_dir_all(w.p().join("docs/spec")).unwrap();
        std::fs::write(
            w.p().join("docs/spec/README.md"),
            "# Loja\n\n## Contexto\n\n- Mercado: Angola\n",
        )
        .unwrap();
        std::fs::write(w.p().join("docs/spec/requirements.md"), requirements).unwrap();
        g(w.p(), &["add", "docs"]);
        g(w.p(), &["commit", "-q", "-m", "spec"]);
    };
    const CART: &str = "# Requisitos\n\n## RF-1 — Carrinho\n\nPrioridade: Must\nCódigo: src/cart.rs\nCritérios:\n- Dado um produto, quando o junto, então o carrinho conta-o\n";
    // the branch adds src/pay.rs, which no requirement covers
    commit_spec(CART);
    let r = w.review(never());
    assert_eq!(r.state, "checked");
    assert_eq!(
        r.spec
            .iter()
            .map(|f| format!("{} {}", f.code, f.subject))
            .collect::<Vec<_>>(),
        ["UNTRACED src/pay.rs"]
    );
    let s = w.state();
    assert_eq!(s.gate.checks.code, "spec");
    assert!(!s.gate.ok);
    // the project turned the guided gate off: the specification is not asked about
    let mut st = ProjectStore::open(&w.db).unwrap();
    st.apply(
        &w.root,
        "Ana",
        6,
        serde_json::from_value(json!({"op": "settings", "guided": false})).unwrap(),
    )
    .unwrap();
    let m = scripted(vec![verdict_call("v1", all_met()), say("done")]);
    let r = w.review(reviewer(m.clone()));
    assert!(r.spec.is_empty(), "{:?}", r.spec);
    assert_eq!(r.state, "reviewed");
    // on again, and the specification records where paying lives: the reviewer is told its criteria
    st.apply(
        &w.root,
        "Ana",
        7,
        serde_json::from_value(json!({"op": "settings", "guided": true})).unwrap(),
    )
    .unwrap();
    commit_spec(&format!(
        "{CART}\n## RF-2 — Pagar\n\nPrioridade: Must\nCódigo: src/pay.rs\nCritérios:\n- Dado um carrinho, quando pago, então a venda fica paga\n"
    ));
    let m = scripted(vec![verdict_call("v1", all_met()), say("done")]);
    let r = w.review(reviewer(m.clone()));
    assert!(r.spec.is_empty(), "{:?}", r.spec);
    assert_eq!(r.state, "reviewed");
    let first = format!("{:?}", m.seen.lock().unwrap()[0]);
    assert!(
        first.contains("RF-2 — Pagar") && first.contains("quando pago"),
        "{first}"
    );
    assert!(!first.contains("RF-1 — Carrinho"));
}

#[test]
fn integrating_never_takes_a_worktree_of_another_branch_or_one_a_session_works_in() {
    let w = World::new();
    let (branch, found) = {
        let f = wt::find(w.p(), &w.wbase, &w.key).unwrap().unwrap();
        (f.branch.clone().unwrap(), f)
    };
    let removal = |b: &str| worktree_removal(&w.db, &w.wbase, &w.at(), &w.key, b, &None);
    assert!(removal(&branch).is_some());
    // another Project's issue of the same key: not the reviewed branch
    assert!(removal("feature/other").is_none());
    // an open session works in it, whatever Project its issue is in
    let sub = w.p().join("apps/web");
    std::fs::create_dir_all(&sub).unwrap();
    std::fs::create_dir_all(Path::new(&found.dir).join("apps/web")).unwrap();
    let id = crate::codev_agent::start(
        crate::codev_agent::StartSpec {
            root: w.root.clone(),
            sessions_base: Some(w._data.path().join("sessions")),
            issue_key: Some(w.key.clone()),
            project: Some("apps/web".into()),
            worktree: Some(PathBuf::from(&found.dir)),
            sandbox: Some(false),
            ..Default::default()
        },
        &|_| Some("sk-test".into()),
        None,
    )
    .unwrap();
    assert_eq!(
        session_of(&w.root, &w.key),
        None,
        "not the workspace's issue"
    );
    assert!(removal(&branch).is_none());
    crate::codev_agent::close_keeping(&id, true);
    assert!(removal(&branch).is_some());
}

#[test]
fn another_branch_on_the_issue_after_the_review_closes_the_gate_and_its_worktree_stays() {
    let w = World::new();
    w.approve();
    w.review(reviewer(scripted(vec![
        verdict_call("v", all_met()),
        say("ok"),
    ])));
    let cmd = w.state().integrate.unwrap();
    // the issue's recorded branch changes after the review, at the same commit
    let old = wt::find(w.p(), &w.wbase, &w.key).unwrap().unwrap();
    g(
        w.p(),
        &["branch", "feature/renamed", old.branch.as_deref().unwrap()],
    );
    let op = json!({"op": "update_issue", "key": w.key, "branch": "feature/renamed"});
    ProjectStore::open(&w.db)
        .unwrap()
        .apply(&w.root, "Rita", 20, serde_json::from_value(op).unwrap())
        .unwrap();
    let s = w.state();
    assert_eq!(s.gate.checks.code, "stale_branch");
    assert!(!s.gate.ok && s.integrate.is_none());
    assert!(w.integrate(&cmd).unwrap_err().contains("stale_branch"));
    assert!(wt::find(w.p(), &w.wbase, &w.key).unwrap().is_some());
}

/* ───── H2: an issue of a project inside the workspace ───── */

/// [`all_met`], with the paths of a project: from the top of the workspace.
pub(crate) fn all_met_in_project() -> Value {
    let mut v = all_met();
    v["criteria"][0]["evidence"][0]["ref"] = json!("apps/web/src/pay.rs");
    v
}

#[test]
fn an_issue_of_a_project_is_reviewed_in_its_folder_and_integrated_into_the_workspace() {
    let w = World::in_project();
    let top = Place::workspace(&w.p().display().to_string());
    let before = g(w.p(), &["rev-parse", "main"]);
    // the project's issue, its checks (run in its folder) — not the workspace's issue of the same key
    let s = w.state();
    assert_eq!(s.title, "Pagar com cartão");
    assert_eq!(s.checks[0].name, "tests");
    let cmd = s.request.clone().unwrap();
    assert!(
        cmd.contains("/apps/web' && test -f src/pay.rs")
            || cmd.contains("/apps/web && test -f src/pay.rs"),
        "{cmd}"
    );
    assert!(
        !cmd.contains(&format!("refs/dxtutor/review/{} ", w.key)),
        "{cmd}"
    );
    let model = scripted(vec![
        // evidence as if the project were the top: refused, then given from the workspace
        verdict_call("v1", all_met()),
        verdict_call("v2", all_met_in_project()),
        say("ok"),
    ]);
    let r = w.review(reviewer(model.clone()));
    assert_eq!(r.state, "reviewed", "{:?}", r.error);
    assert!(r.checks[0].passed, "{:?}", r.checks);
    assert!(model.seen.lock().unwrap()[0].messages[0]
        .text()
        .contains("project `apps/web/`"));
    // the workspace's issue of the same key has no review, no approval and nothing to integrate
    let root_state = || {
        let p = ProjectStore::open(&w.db).unwrap().load(&top.board, 30);
        p.unwrap().issues[0].state.clone()
    };
    let untouched = root_state();
    let other = || state(&w.db, &w.ibase, &w.wbase, &top, &w.key).unwrap();
    assert!(other().review.is_none() && !other().gate.ok);
    assert_eq!(w.state().gate.functional.code, "not_recorded");
    w.approve();
    assert!(w.state().gate.ok);
    let cmd = w.state().integrate.unwrap();
    assert!(
        integrate(&w.db, &w.wbase, &top, &w.key, &cmd, None).is_err(),
        "the workspace's issue does not open with the project's gate"
    );
    assert_eq!(g(w.p(), &["rev-parse", "main"]), before);
    let done = w.integrate(&cmd).unwrap();
    assert_eq!(g(w.p(), &["rev-parse", "main"]), r.candidate);
    assert!(w.p().join("apps/web/src/pay.rs").is_file());
    assert!(done.worktree_removed, "its own clean worktree goes");
    assert_eq!(w.state().review.unwrap().state, "integrated");
    // audited in the project's log only, and the workspace's issue did not move
    let st = ProjectStore::open(&w.db).unwrap();
    assert!(w
        .audit()
        .contains(&("review.integrate".to_string(), "ok".to_string())));
    assert!(st.audit(&top.board, None).unwrap().is_empty());
    assert_eq!(root_state(), untouched);
}

#[test]
fn the_workspaces_rules_and_secret_scan_hold_for_an_issue_of_a_project() {
    let w = World::in_project();
    // the branch also changes a file outside the project, which breaks the workspace's rule
    let wtree = wt::find(w.p(), &w.wbase, &w.key).unwrap().unwrap();
    std::fs::create_dir_all(Path::new(&wtree.dir).join("libs")).unwrap();
    std::fs::write(Path::new(&wtree.dir).join("libs/bad.rs"), "\n").unwrap();
    wt::commit(w.p(), &w.wbase, &w.key, "libs").unwrap();
    std::fs::create_dir_all(w.p().join(".dxtutor")).unwrap();
    std::fs::write(
        w.p().join(".dxtutor/architecture.toml"),
        "[[naming]]\npaths = [\"libs/**/*.rs\"]\npattern = \"^cart\\\\.rs$\"\n",
    )
    .unwrap();
    w.approve();
    let r = w.review(never());
    assert_eq!(r.state, "checked", "{:?}", r.error);
    assert_eq!(r.arch[0].path, "libs/bad.rs");
    assert!(!w.state().gate.ok);
    // and a secret outside the project is seen too
    std::fs::remove_file(w.p().join(".dxtutor/architecture.toml")).unwrap();
    std::fs::write(
        Path::new(&wtree.dir).join("libs/bad.rs"),
        "const URL: &str = \"postgres://u:p@h/app\";\n",
    )
    .unwrap();
    g(Path::new(&wtree.dir), &["commit", "-qam", "db"]);
    let r = w.review(reviewer(scripted(vec![
        verdict_call("v", all_met_in_project()),
        say("ok"),
    ])));
    assert_eq!(r.state, "reviewed", "{:?}", r.error);
    let cmd = w.state().integrate.unwrap();
    let e = w.integrate(&cmd).unwrap_err();
    assert!(e.starts_with(tutor_protect::scan::BLOCKED), "{e}");
}

#[test]
fn a_project_opened_on_its_own_is_reviewed_and_ruled_as_from_the_workspace() {
    let w = World::in_project();
    let alone = Place::workspace(&w.root);
    let state_of = |at: &Place| state(&w.db, &w.ibase, &w.wbase, at, &w.key).unwrap();
    // the same candidate, checks and worktree: the same command to approve
    assert_eq!(state_of(&alone).request, w.state().request);
    // the workspace's rules, on what the branch changes outside the project
    let wtree = wt::find(w.p(), &w.wbase, &w.key).unwrap().unwrap();
    // uncommitted work outside the project keeps it too
    let stray = Path::new(&wtree.dir).join("stray.txt");
    std::fs::write(&stray, "x").unwrap();
    for at in [&alone, &w.at()] {
        assert_eq!(state_of(at).uncommitted, ["stray.txt"]);
    }
    std::fs::remove_file(&stray).unwrap();
    // uncommitted work outside the project keeps it too
    let stray = Path::new(&wtree.dir).join("stray.txt");
    std::fs::write(&stray, "x").unwrap();
    for at in [&alone, &w.at()] {
        assert_eq!(state_of(at).uncommitted, ["stray.txt"]);
    }
    std::fs::remove_file(&stray).unwrap();
    std::fs::create_dir_all(Path::new(&wtree.dir).join("libs")).unwrap();
    std::fs::write(Path::new(&wtree.dir).join("libs/bad.rs"), "\n").unwrap();
    wt::commit(w.p(), &w.wbase, &w.key, "libs").unwrap();
    let rules = |dir: &Path, paths: &str| {
        std::fs::create_dir_all(dir.join(".dxtutor")).unwrap();
        std::fs::write(
            dir.join(".dxtutor/architecture.toml"),
            format!("[[naming]]\npaths = [\"{paths}\"]\npattern = \"^cart\\\\.rs$\"\n"),
        )
        .unwrap();
    };
    rules(w.p(), "libs/**/*.rs");
    w.approve();
    let r = w.review_at(&alone, never());
    assert_eq!(r.state, "checked", "{:?}", r.error);
    assert_eq!(r.arch[0].path, "libs/bad.rs");
    // and the project's own, next to them, from the workspace too
    rules(w.p(), "none/*.rs");
    rules(Path::new(&w.root), "src/**/*.rs");
    let r = w.review(never());
    assert_eq!(r.arch[0].path, "apps/web/src/pay.rs");
    std::fs::remove_dir_all(w.p().join(".dxtutor")).unwrap();
    std::fs::remove_dir_all(Path::new(&w.root).join(".dxtutor")).unwrap();
    // reviewed from one, integrated from the other
    let r = w.review_at(
        &alone,
        reviewer(scripted(vec![
            verdict_call("v", all_met_in_project()),
            say("ok"),
        ])),
    );
    assert_eq!(r.state, "reviewed", "{:?}", r.error);
    assert!(w.state().gate.ok && state_of(&alone).gate.ok);
    // a review kept under another name (one of before, of the open folder only) opens nothing
    let kept = format!("{}{}", gi::REVIEW_NS, alone.git_name(&w.key));
    g(w.p(), &["update-ref", "-d", &kept]);
    assert!(!w.state().gate.ok && !state_of(&alone).gate.ok);
    g(w.p(), &["update-ref", &kept, &r.candidate]);
    let cmd = state_of(&alone).integrate.unwrap();
    let done = integrate(&w.db, &w.wbase, &alone, &w.key, &cmd, None).unwrap();
    assert_eq!(done.commit, r.candidate);
    assert!(done.worktree_removed && w.p().join("libs/bad.rs").is_file());
}

/// S4a: the enforced security analysis of the candidate. A SQL query built with `format!` on an added line is a
/// high finding: the review stops before the reviewer, the gate says it, and only a person with the role and a
/// reason accepts it (audited); the next review lets the reviewer run and the gate opens. Revoking blocks again.
#[test]
fn a_high_finding_of_the_security_analysis_stops_the_review_until_a_person_accepts_the_risk() {
    let w = World::new();
    let wt_dir = wt::find(w.p(), &w.wbase, &w.key).unwrap().unwrap().dir;
    std::fs::write(
        Path::new(&wt_dir).join("src/db.rs"),
        "pub fn find(c: &rusqlite::Connection, n: &str) {\n    let _ = c.execute(&format!(\"DELETE FROM t WHERE n = '{n}'\"), []);\n}\n",
    )
    .unwrap();
    wt::commit(w.p(), &w.wbase, &w.key, "db").unwrap();
    w.approve();
    let r = w.review(never());
    assert_eq!(r.state, "checked");
    let scan = r.security.clone().expect("the analysis ran");
    let f = scan
        .findings
        .iter()
        .find(|f| f.rule == "rs-sql")
        .unwrap()
        .clone();
    assert_eq!(
        (f.severity.as_str(), f.file.as_str(), f.line),
        ("high", "src/db.rs", Some(2))
    );
    assert!(scan
        .tools
        .iter()
        .any(|t| t.name.contains("dxtutor") && t.status == "ran"));
    let s = w.state();
    assert_eq!(
        (s.gate.checks.code.as_str(), s.gate.checks.items.clone()),
        ("security", vec!["A05 src/db.rs:2 rs-sql".to_string()])
    );
    assert!(!s.gate.ok && s.integrate.is_none());

    // no reason, or a finding the review does not have: nothing accepted
    assert!(accept_risk(&w.db, &w.at(), &w.key, &f.key, " ", 30, Some(1)).is_err());
    assert!(accept_risk(&w.db, &w.at(), &w.key, "sec:none", "a reason", 30, Some(1)).is_err());
    // a team with people where Ana is a developer: refused
    std::fs::create_dir_all(w.p().join(".dxtutor")).unwrap();
    let team = |role: &str| {
        std::fs::write(
            w.p().join(".dxtutor/team.json"),
            format!(r#"{{"people": [{{"name": "Ana", "email": "ana@example.com", "roles": ["{role}"]}}]}}"#),
        )
        .unwrap()
    };
    team("developer");
    let e = accept_risk(
        &w.db,
        &w.at(),
        &w.key,
        &f.key,
        "only test data",
        30,
        Some(1),
    )
    .unwrap_err();
    assert!(e.contains("Tech Lead"), "{e}");
    team("tech_lead");
    let a = accept_risk(
        &w.db,
        &w.at(),
        &w.key,
        &f.key,
        "only test data",
        90,
        Some(1),
    )
    .unwrap();
    assert_eq!(
        (a.kind.as_str(), a.key.as_str()),
        ("security", f.key.as_str())
    );
    // 30 days at most
    assert_eq!(a.expires - a.at, 30 * 24 * 3600 * 1000);
    assert_eq!(w.state().accepted.len(), 1);
    assert!(w
        .audit()
        .iter()
        .any(|(c, o)| c == "review.risk.accept" && o == "ok"));

    // the next review runs the reviewer: the accepted finding no longer blocks
    let r = w.review(reviewer(scripted(vec![
        verdict_call("v", all_met()),
        say("ok"),
    ])));
    assert_eq!(r.state, "reviewed");
    let s = w.state();
    assert!(s.gate.ok, "{:?}", s.gate);

    // revoked: the same review blocks again at the gate's next ask
    assert!(revoke_risk(&w.db, &w.at(), &w.key, a.id, Some(2)).unwrap());
    let s = w.state();
    assert_eq!(s.gate.checks.code, "security");
    assert!(!s.gate.ok && s.accepted.is_empty());
    assert!(w
        .audit()
        .iter()
        .any(|(c, o)| c == "review.risk.revoke" && o == "ok"));
}

/* ───── the issue's process ───── */

#[test]
fn the_process_of_an_issue_is_read_from_its_specification_review_and_gate() {
    use tutor_board::project::process::Process;
    let w = World::new();
    let step = |p: &Process, id: &str| -> (String, Vec<String>) {
        let s = p.steps.iter().find(|s| s.id == id).unwrap();
        (
            s.state.clone(),
            s.items.iter().map(|i| i.code.clone()).collect(),
        )
    };
    // nothing recorded but the branch: no specification, no review yet
    let p = super::process(&w.db, &w.at(), &w.key).unwrap();
    assert_eq!(p.key, w.key);
    assert_eq!(
        step(&p, "requirements"),
        (
            "todo".into(),
            vec!["NO_REQUIREMENT".into(), "NO_SPEC".into()]
        )
    );
    assert_eq!(step(&p, "review").1, ["NO_REVIEW"]);

    // the specification records where paying lives; the issue implements RF-1; a green review
    std::fs::create_dir_all(w.p().join("docs/spec")).unwrap();
    std::fs::write(w.p().join("docs/spec/README.md"), "# Loja\n").unwrap();
    std::fs::write(
        w.p().join("docs/spec/requirements.md"),
        "# Requisitos\n\n## RF-1 — Pagar\n\nPrioridade: Must\nCódigo: src/pay.rs\nCritérios:\n- Dado um carrinho, quando pago, então a venda fica paga\n",
    )
    .unwrap();
    g(w.p(), &["add", "docs"]);
    g(w.p(), &["commit", "-q", "-m", "spec"]);
    let mut st = ProjectStore::open(&w.db).unwrap();
    st.apply(
        &w.root,
        "Ana",
        6,
        serde_json::from_value(
            json!({"op": "update_issue", "key": w.key, "requirements": ["RF-1"]}),
        )
        .unwrap(),
    )
    .unwrap();
    let r = w.review(reviewer(scripted(vec![
        verdict_call("v1", all_met()),
        say("done"),
    ])));
    assert_eq!(r.state, "reviewed", "{:?}", r.error);
    let p = super::process(&w.db, &w.at(), &w.key).unwrap();
    assert_eq!(
        step(&p, "requirements"),
        ("done".into(), vec!["REQ_OK".into()])
    );
    assert_eq!(step(&p, "tests"), ("done".into(), vec!["CHECK".into()]));
    // passing review, no functional approval: the gate is shut on it, and the step says so
    let (state, codes) = step(&p, "review");
    assert_eq!(state, "attention");
    assert_eq!(
        codes,
        [
            "REVIEW",
            "VERDICT",
            "FUNCTIONAL_MISSING",
            "GATE",
            "GATE",
            "GATE"
        ]
    );
    let gate = &p.steps[5].items[5];
    assert_eq!(
        (gate.subject.as_str(), gate.ok, gate.args[0].as_str()),
        ("functional", Some(false), "not_recorded")
    );

    // a person approves: the gate opens and the review step is done
    w.approve();
    let p = super::process(&w.db, &w.at(), &w.key).unwrap();
    assert_eq!(step(&p, "review").0, "done");
    assert!(super::process(&w.db, &w.at(), "PRJ-404").is_err());
}

/* ───── ADR-0010 G2c: the reviewer on an agent of the person's account ───── */

/// A conversation that answers from a script and keeps what it was asked.
struct Talk {
    replies: Vec<String>,
    asked: Vec<String>,
}

impl super::account::Conversation for Talk {
    fn ask(&mut self, text: &str) -> Result<String, String> {
        self.asked.push(text.to_string());
        if self.replies.is_empty() {
            return Err("no more replies".into());
        }
        Ok(self.replies.remove(0))
    }
}

fn fenced(v: &Value) -> String {
    format!("Here is my verdict.\n```json\n{v}\n```\n")
}

#[test]
fn g2c_the_verdict_is_the_last_json_block_of_the_answer() {
    use super::account::verdict_json;
    let v = verdict_json("first ```json\n{\"a\":1}\n``` then ```json\n{\"b\":2}\n```").unwrap();
    assert_eq!(v, json!({"b": 2}));
    assert_eq!(verdict_json("  {\"c\":3}  ").unwrap(), json!({"c": 3}));
    assert!(verdict_json("no verdict here").is_none());
    assert!(verdict_json("```json\n[1,2]\n```").is_none());
}

#[test]
fn g2c_a_missing_or_wrong_verdict_goes_back_with_the_reason_and_only_a_checked_one_is_kept() {
    let w = World::new();
    // a reviewed candidate (by the model) gives the review the account's reviewer answers on
    let r = w.review(reviewer(scripted(vec![
        verdict_call("v1", all_met()),
        say("ok"),
    ])));
    assert_eq!(r.state, "reviewed", "{:?}", r.error);
    let mut bad = all_met();
    bad["criteria"][0]["evidence"][0]["ref"] = json!("src/nowhere.rs");
    let mut talk = Talk {
        replies: vec![
            "I think it is fine.".into(),
            fenced(&bad),
            fenced(&all_met()),
        ],
        asked: vec![],
    };
    let cancel = Arc::new(AtomicBool::new(false));
    let v = super::account::review_by(
        &mut talk,
        &w.at().git_dir().display().to_string(),
        &r,
        "THE BRIEF",
        ReplyLang::En,
        &cancel,
    )
    .unwrap();
    assert_eq!(v.overall, "met");
    // the first message: the reviewer's brief, how to answer without the tool, the review's brief
    assert!(talk.asked[0].starts_with("You are the Co-Dev reviewer"));
    assert!(talk.asked[0].contains("ONE ```json block") && talk.asked[0].ends_with("THE BRIEF"));
    assert!(talk.asked[1].contains("without the verdict"));
    assert!(
        talk.asked[2].contains("src/nowhere.rs is not a file of this tree"),
        "{}",
        talk.asked[2]
    );
    // three answers without a checked verdict: no verdict at all
    let mut never = Talk {
        replies: vec!["no".into(), fenced(&bad), fenced(&bad)],
        asked: vec![],
    };
    let e = super::account::review_by(
        &mut never,
        &w.at().git_dir().display().to_string(),
        &r,
        "B",
        ReplyLang::En,
        &cancel,
    )
    .unwrap_err();
    assert!(e.contains("without a verdict"), "{e}");
}

#[test]
fn g2c_the_approval_names_the_agent_s_command_and_a_request_without_it_does_not_run() {
    let w = World::new();
    let a = super::account::Account {
        agent: "nope-agent".into(),
        line: "/usr/local/bin/nope-acp --acp".into(),
    };
    let plain = w.state().request.unwrap();
    let s = state_for(&w.db, &w.ibase, &w.wbase, &w.at(), &w.key, Some(&a)).unwrap();
    let on_account = s.request.unwrap();
    assert_eq!(
        on_account,
        format!("{plain}\nreviewer (an agent of your account, read-only): /usr/local/bin/nope-acp --acp")
    );
    // the model's plan does not approve the account's reviewer (nothing runs, nothing is kept)
    let e = request_on_account(
        &w.db,
        &w.ibase,
        &w.at(),
        &w.key,
        &plain,
        Some(7),
        a.clone(),
        ReplyLang::En,
        None,
    )
    .err()
    .unwrap();
    assert!(e.contains("changed since the approval"), "{e}");
    assert!(w.state().review.is_none());
    // the approved plan runs the checks and then the agent: one that cannot start fails the review, named
    let started = request_on_account(
        &w.db,
        &w.ibase,
        &w.at(),
        &w.key,
        &on_account,
        Some(7),
        a,
        ReplyLang::En,
        None,
    )
    .unwrap();
    started.job.unwrap().run(Arc::new(|_| {}));
    let r = w.state().review.unwrap();
    assert_eq!(r.state, "failed");
    assert!(r.checks[0].passed, "{:?}", r.checks);
    assert_eq!(r.reviewer.as_deref(), Some("acp:nope-agent"));
    assert!(r.verdict.is_none());
    assert!(r.error.is_some());
}

/* ───── ADR-0021 R3: the reviewer's switch, and a person's review ───── */

fn turn(w: &World, scope: Scope, on: Option<bool>, why: &str) -> Result<bool, String> {
    set_reviewer(&w.db, &w.at(), &w.key, scope, on, why, Some(1)).map(|s| s.on)
}

fn by_hand(w: &World, id: i64, approved: bool, note: &str) -> Result<(), String> {
    person_review(&w.db, &w.at(), &w.key, id, approved, note, Some(1)).map(|_| ())
}

fn team(w: &World, people: Value) {
    let d = w.p().join(".dxtutor");
    std::fs::create_dir_all(&d).unwrap();
    std::fs::write(d.join("team.json"), json!({ "people": people }).to_string()).unwrap();
}

#[test]
fn with_the_reviewer_off_a_person_reviews_and_the_gate_reads_it() {
    let w = World::new();
    w.approve();
    let with_model = w.state().request.unwrap();
    assert!(
        turn(&w, Scope::Project, Some(false), " ").is_err(),
        "no reason"
    );
    assert!(w.audit().is_empty(), "a refused switch is no switch");
    assert_eq!(
        turn(&w, Scope::Project, Some(false), "small team"),
        Ok(false)
    );
    // the approved plan says it, so one approved before the switch does not run
    assert!(w.state().request.unwrap().ends_with(PERSON_LINE));
    let old = request(
        &w.db,
        &w.ibase,
        &w.at(),
        &w.key,
        &with_model,
        None,
        never(),
        ReplyLang::En,
        None,
    );
    assert!(old.is_err());
    // the checks run, no model does, and the gate waits for the person
    let r = w.review(never());
    assert_eq!((r.state.as_str(), r.checks.len()), (AWAITING_PERSON, 1));
    let s = w.state();
    assert!(s.gate.checks.ok && !s.gate.ok && s.integrate.is_none());
    assert_eq!(s.gate.reviewer.code, "awaiting_person");
    // not approved: the gate stays shut and says who and why
    assert!(by_hand(&w, r.id, false, "").is_err());
    by_hand(&w, r.id, false, "no test for zero").unwrap();
    let s = w.state();
    assert_eq!(s.gate.reviewer.items, ["Ana", "no test for zero"]);
    assert!(s.integrate.is_none());
    by_hand(&w, r.id, true, "").unwrap();
    let s = w.state();
    assert!(s.gate.ok, "{:?}", s.gate);
    let done = w.integrate(&s.integrate.unwrap()).unwrap();
    assert_eq!(done.commit, r.candidate);
    // integrated, it is reviewed no more
    assert!(by_hand(&w, r.id, false, "too late").is_err());
    let rows = w.audit();
    let count = |call: &str, o: &str| rows.iter().filter(|(c, x)| c == call && x == o).count();
    assert_eq!(
        (
            count("review.reviewer", "sent"),
            count("review.reviewer", "ok")
        ),
        (1, 1)
    );
    assert_eq!(
        (count("review.person", "sent"), count("review.person", "ok")),
        (2, 2)
    );
}

#[test]
fn a_persons_review_dies_with_the_commit_and_with_the_switch() {
    let w = World::new();
    w.approve();
    turn(&w, Scope::Project, Some(false), "small team").unwrap();
    let r = w.review(never());
    by_hand(&w, r.id, true, "").unwrap();
    assert!(w.state().gate.ok);
    assert_eq!(turn(&w, Scope::Project, Some(true), ""), Ok(true));
    let s = w.state();
    assert_eq!(s.gate.reviewer.code, "turned_on");
    assert!(!s.gate.ok && by_hand(&w, r.id, true, "").is_err());
    turn(&w, Scope::Project, Some(false), "small team").unwrap();
    w.branch_moves();
    assert!(!w.state().gate.ok);
    assert!(by_hand(&w, r.id, true, "").is_err(), "not that commit");
}

#[test]
fn a_person_never_reviews_over_failed_checks() {
    let w = World::new();
    w.approve();
    let mut st = ProjectStore::open(&w.db).unwrap();
    st.apply(
        &w.root,
        "Ana",
        5,
        serde_json::from_value(
            json!({"op": "settings", "checks": [{"name": "tests", "command": "false"}]}),
        )
        .unwrap(),
    )
    .unwrap();
    turn(&w, Scope::Project, Some(false), "small team").unwrap();
    let r = w.review(never());
    assert_eq!(r.state, "checked");
    assert!(by_hand(&w, r.id, true, "").is_err());
    assert!(!w.state().gate.ok);
}

#[test]
fn the_sprints_choice_wins_and_an_issue_without_one_has_none() {
    let w = World::new();
    assert!(turn(&w, Scope::Sprint, Some(false), "hurry").is_err());
    let st = ProjectStore::open(&w.db).unwrap();
    st.conn().execute("INSERT INTO sprints (root, id, name, goal, start, end, state) VALUES (?1, 'S1', 'Um', '', 1, 2, 'active')", [&w.root]).unwrap();
    st.conn()
        .execute("UPDATE issues SET sprint = 'S1'", [])
        .unwrap();
    turn(&w, Scope::Project, Some(false), "small team").unwrap();
    assert_eq!(turn(&w, Scope::Sprint, Some(true), ""), Ok(true));
    assert!(!w.state().request.unwrap().contains(PERSON_LINE));
    assert_eq!(turn(&w, Scope::Sprint, None, ""), Ok(false));
    assert!(turn(&w, Scope::Project, None, "").is_err());
}

#[test]
fn with_a_team_the_roles_decide_and_nobody_reviews_their_own_issue() {
    let w = World::new();
    w.approve();
    // Ana (the person at the keyboard) writes code: she does not switch the reviewer
    team(
        &w,
        json!([{"name": "Ana S.", "email": "ana@example.com", "roles": ["developer"]}, {"name": "Rui", "roles": ["tech_lead"]}]),
    );
    let e = turn(&w, Scope::Project, Some(false), "hurry").unwrap_err();
    assert!(e.contains("Tech Lead"), "{e}");
    assert!(w.audit().is_empty());
    let mut st = ProjectStore::open(&w.db).unwrap();
    st.set_reviewer(&w.root, None, Some(false), "Rui", "small team", 5)
        .unwrap();
    let r = w.review(never());
    // the assignee, as the team knows her
    let of = |who: &str| {
        st.conn()
            .execute("UPDATE issues SET assignee = ?1", [who])
            .unwrap();
    };
    for me in ["Ana", "Ana S.", "ANA@example.com"] {
        of(me);
        assert!(by_hand(&w, r.id, true, "").is_err(), "{me}");
    }
    of("Rui");
    by_hand(&w, r.id, true, "").unwrap();
    assert!(w.state().gate.ok);
    // a Product Owner does not read the code in the reviewer's place
    team(&w, json!([{"name": "Ana", "roles": ["product_owner"]}]));
    assert!(by_hand(&w, r.id, true, "").is_err());
}
