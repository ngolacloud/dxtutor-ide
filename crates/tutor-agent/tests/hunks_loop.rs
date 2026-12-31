//! Live hunks through the whole loop (docs/v2/RF-CODEV-STREAM.md): a scripted model
//! streams `edit`/`write` input; the host decides each hunk; only accepted hunks reach
//! the disk, and nothing reaches it before the decision (I1).

use std::collections::VecDeque;
use std::path::Path;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use serde_json::{json, Value};
use tutor_agent::provider::BlockKind;
use tutor_agent::tools::{coding_tools, FileState, ToolsetOptions};
use tutor_agent::{
    Agent, AgentConfig, AgentEvent, Decision, DeniedBy, Message, PendingCall, Provider,
    ProviderError, Request, Response, StopReason, StreamEvent, ToolCtx, Transcript, TurnOutcome,
    Usage,
};

/// One model reply: the stream events it sends, then the assembled response.
type Step = (Vec<StreamEvent>, Response);

struct Scripted {
    steps: Mutex<VecDeque<Step>>,
}

impl Provider for Scripted {
    fn stream(
        &self,
        _req: &Request,
        on_event: &mut dyn FnMut(StreamEvent) -> bool,
    ) -> Result<Response, ProviderError> {
        let (evs, resp) = self
            .steps
            .lock()
            .unwrap()
            .pop_front()
            .expect("script ended");
        for e in evs {
            if !on_event(e) {
                return Err(ProviderError::Cancelled);
            }
        }
        Ok(resp)
    }
}

fn response(stop: StopReason, content: Vec<Value>) -> Response {
    Response {
        id: "msg".into(),
        model: "claude-opus-5-5".into(),
        content,
        stop_reason: stop,
        stop_details: None,
        usage: Usage::default(),
        invalid_tool_inputs: vec![],
    }
}

/// A tool call, plain (no streamed input).
fn plain(id: &str, name: &str, input: Value) -> Step {
    (
        vec![],
        response(
            StopReason::ToolUse,
            vec![json!({"type": "tool_use", "id": id, "name": name, "input": input})],
        ),
    )
}

/// A tool call whose input streams in `pieces` (their concatenation is the JSON input).
fn streamed(id: &str, name: &str, pieces: &[&str], stop: StopReason) -> Step {
    let raw: String = pieces.concat();
    let input: Value = serde_json::from_str(&raw).unwrap();
    let mut evs = vec![StreamEvent::BlockStart {
        index: 0,
        kind: BlockKind::ToolUse {
            id: id.into(),
            name: name.into(),
        },
    }];
    evs.extend(pieces.iter().map(|p| StreamEvent::ToolInputDelta {
        index: 0,
        partial_json: p.to_string(),
    }));
    evs.push(StreamEvent::BlockStop { index: 0 });
    (
        evs,
        response(
            stop,
            vec![json!({"type": "tool_use", "id": id, "name": name, "input": input})],
        ),
    )
}

fn end() -> Step {
    (
        vec![],
        response(
            StopReason::EndTurn,
            vec![json!({"type": "text", "text": "ok"})],
        ),
    )
}

fn agent(root: &Path, steps: Vec<Step>) -> Agent {
    let files = Arc::new(FileState::default());
    let tools = coding_tools(&ToolsetOptions {
        files: Some(files.clone()),
        ..Default::default()
    });
    let mut a = Agent::new(
        Arc::new(Scripted {
            steps: Mutex::new(steps.into()),
        }),
        tools,
        AgentConfig::new("claude-opus-5-5"),
        ToolCtx {
            root: root.to_path_buf(),
            cancel: Arc::new(AtomicBool::new(false)),
        },
    );
    a.hunks = Some(files);
    a
}

fn kind(e: &AgentEvent) -> String {
    serde_json::to_value(e).unwrap()["kind"]
        .as_str()
        .unwrap()
        .to_string()
}

fn result_of(t: &Transcript, id: &str) -> (String, bool) {
    for m in t.messages() {
        for b in &m.content {
            if b["tool_use_id"] == id {
                return (
                    b["content"].as_str().unwrap().to_string(),
                    b["is_error"] == true,
                );
            }
        }
    }
    panic!("no result for {id}");
}

#[test]
fn an_accepted_edit_streams_on_its_lines_and_reaches_disk_only_after_the_decision() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("lib.rs");
    std::fs::write(&file, "fn f() {\n    for c in chars {\n    }\n}\n").unwrap();
    let a = agent(
        dir.path(),
        vec![
            plain("r", "read", json!({"path": "lib.rs"})),
            streamed(
                "e",
                "edit",
                &[
                    r#"{"path":"lib.rs","old_string":"for c in chars","#,
                    r#""new_string":"while let Some(c) = chars.next()"}"#,
                ],
                StopReason::ToolUse,
            ),
            end(),
        ],
    );
    let mut t = Transcript::new();
    let mut evs = vec![];
    let mut asked: Vec<Vec<String>> = vec![];
    let f2 = file.clone();
    let out = a
        .run_turn(
            &mut t,
            Some(Message::user_text("fix it")),
            &mut |e| evs.push(e),
            &mut |c: &PendingCall| {
                if c.name == "edit" {
                    // I1: the decision comes before any write
                    assert!(std::fs::read_to_string(&f2)
                        .unwrap()
                        .contains("for c in chars"));
                    asked.push(c.hunks.clone());
                    return Decision::Hunks {
                        accepted: c.hunks.clone(),
                        rejected: vec![],
                        provisional: false,
                    };
                }
                Decision::Allow
            },
        )
        .unwrap();
    assert_eq!(out, TurnOutcome::Done { truncated: false });
    assert_eq!(asked, vec![vec!["e:1".to_string()]]);
    assert_eq!(
        std::fs::read_to_string(&file).unwrap(),
        "fn f() {\n    while let Some(c) = chars.next() {\n    }\n}\n"
    );
    let hunk_kinds: Vec<String> = evs
        .iter()
        .map(kind)
        .filter(|k| k.starts_with("hunk_"))
        .collect();
    assert_eq!(hunk_kinds.first().unwrap(), "hunk_start");
    assert_eq!(
        &hunk_kinds[hunk_kinds.len() - 2..],
        ["hunk_end", "hunk_applied"]
    );
    let applied = evs
        .iter()
        .find_map(|e| match e {
            AgentEvent::HunkApplied { provisional, .. } => Some(*provisional),
            _ => None,
        })
        .unwrap();
    assert!(!applied);
    let (msg, err) = result_of(&t, "e");
    assert!(!err && msg.contains("applied 1 of 1"), "{msg}");
}

#[test]
fn a_write_over_an_existing_file_applies_only_the_accepted_block() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("a.txt");
    std::fs::write(&file, "1\n2\n3\n4\n5\n").unwrap();
    let a = agent(
        dir.path(),
        vec![
            plain("r", "read", json!({"path": "a.txt"})),
            streamed(
                "w",
                "write",
                &[
                    r#"{"path":"a.txt","content":"one\n2\n3\n"#,
                    r#"4\nfive\n","rewrite":true,"reason":"rename"}"#,
                ],
                StopReason::ToolUse,
            ),
            end(),
        ],
    );
    let mut t = Transcript::new();
    let mut evs = vec![];
    a.run_turn(
        &mut t,
        Some(Message::user_text("rename")),
        &mut |e| evs.push(e),
        &mut |c: &PendingCall| {
            if c.name == "write" {
                assert_eq!(c.hunks, ["w:1", "w:2"]);
                return Decision::Hunks {
                    accepted: vec!["w:2".into()],
                    rejected: vec![("w:1".into(), "keep the digit".into())],
                    provisional: true,
                };
            }
            Decision::Allow
        },
    )
    .unwrap();
    // I2: only the accepted block changed; the rest of the file is untouched
    assert_eq!(
        std::fs::read_to_string(&file).unwrap(),
        "1\n2\n3\n4\nfive\n"
    );
    let (msg, err) = result_of(&t, "w");
    assert!(!err, "{msg}");
    assert!(
        msg.contains("applied 1 of 2") && msg.contains("keep the digit"),
        "{msg}"
    );
    let rejected = serde_json::to_value(
        evs.iter()
            .find(|e| matches!(e, AgentEvent::HunkRejected { .. }))
            .unwrap(),
    )
    .unwrap();
    assert_eq!(rejected["hunk"], "w:1");
    assert_eq!(rejected["by"], "human");
    assert!(evs.iter().any(|e| matches!(
        e,
        AgentEvent::HunkApplied {
            provisional: true,
            ..
        }
    )));
}

#[test]
fn a_denied_edit_leaves_the_file_and_rejects_its_hunks() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("x.rs");
    std::fs::write(&file, "a\n").unwrap();
    let a = agent(
        dir.path(),
        vec![
            plain("r", "read", json!({"path": "x.rs"})),
            streamed(
                "e",
                "edit",
                &[r#"{"path":"x.rs","old_string":"a","new_string":"b"}"#],
                StopReason::ToolUse,
            ),
            end(),
        ],
    );
    let mut t = Transcript::new();
    let mut evs = vec![];
    a.run_turn(
        &mut t,
        Some(Message::user_text("go")),
        &mut |e| evs.push(e),
        &mut |c: &PendingCall| {
            if c.name == "edit" {
                Decision::Deny(DeniedBy::Human, "not this approach".into())
            } else {
                Decision::Allow
            }
        },
    )
    .unwrap();
    assert_eq!(std::fs::read_to_string(&file).unwrap(), "a\n");
    let r = serde_json::to_value(
        evs.iter()
            .find(|e| matches!(e, AgentEvent::HunkRejected { .. }))
            .unwrap(),
    )
    .unwrap();
    assert_eq!(r["by"], "human");
    assert_eq!(r["reason"], "not this approach");
    assert!(result_of(&t, "e").1);
}

#[test]
fn hunks_of_a_refused_response_are_rejected_before_done() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("x.rs"), "a\n").unwrap();
    let a = agent(
        dir.path(),
        vec![
            plain("r", "read", json!({"path": "x.rs"})),
            streamed(
                "e",
                "edit",
                &[r#"{"path":"x.rs","old_string":"a","new_string":"b"}"#],
                StopReason::Refusal,
            ),
        ],
    );
    let mut t = Transcript::new();
    let mut evs = vec![];
    let out = a
        .run_turn(
            &mut t,
            Some(Message::user_text("go")),
            &mut |e| evs.push(e),
            &mut |_: &PendingCall| Decision::Allow,
        )
        .unwrap();
    assert!(matches!(out, TurnOutcome::Refused { .. }));
    let ks: Vec<String> = evs.iter().map(kind).collect();
    let rejected = ks.iter().position(|k| k == "hunk_rejected").unwrap();
    let done = ks.iter().position(|k| k == "done").unwrap();
    assert!(rejected < done, "{ks:?}");
    assert_eq!(
        std::fs::read_to_string(dir.path().join("x.rs")).unwrap(),
        "a\n"
    );
}

#[test]
fn an_edit_the_tool_would_refuse_fails_without_asking() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("x.rs"), "a\na\n").unwrap();
    // not read first and not unique: the tool's freshness rule refuses it, before any approval
    let a = agent(
        dir.path(),
        vec![
            streamed(
                "e",
                "edit",
                &[r#"{"path":"x.rs","old_string":"a","new_string":"b"}"#],
                StopReason::ToolUse,
            ),
            end(),
        ],
    );
    let mut t = Transcript::new();
    let mut asked = 0;
    a.run_turn(
        &mut t,
        Some(Message::user_text("go")),
        &mut |_| {},
        &mut |_: &PendingCall| {
            asked += 1;
            Decision::Allow
        },
    )
    .unwrap();
    assert_eq!(asked, 0);
    let (msg, err) = result_of(&t, "e");
    assert!(err && msg.contains("lê o ficheiro com `read`"), "{msg}");
}

fn git(root: &Path, args: &[&str]) {
    let ok = std::process::Command::new("git")
        .args(args)
        .current_dir(root)
        .env("GIT_AUTHOR_NAME", "t")
        .env("GIT_AUTHOR_EMAIL", "t@t")
        .env("GIT_COMMITTER_NAME", "t")
        .env("GIT_COMMITTER_EMAIL", "t@t")
        .output()
        .unwrap()
        .status
        .success();
    assert!(ok, "git {args:?}");
}

/// E1: what a `bash` writes goes back through the editor — put back, proposed as hunks of a `write`
/// call `<bash>~n`, and only what the human accepts stays; the model is told.
#[test]
fn what_a_command_writes_is_put_back_and_reviewed_as_hunks() {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    git(root, &["init", "-q"]);
    std::fs::write(root.join("a.txt"), "1\n2\n3\n").unwrap();
    std::fs::write(root.join(".gitignore"), "build/\n").unwrap();
    git(root, &["add", "."]);
    git(root, &["commit", "-qm", "init"]);
    let a = agent(
        root,
        vec![
            plain(
                "b",
                "bash",
                json!({"command": "sed -i 's/2/two/' a.txt && printf 'n\\n' > n.txt && mkdir -p build && echo o > build/out"}),
            ),
            end(),
        ],
    );
    let mut t = Transcript::new();
    let mut evs = vec![];
    let mut asked = vec![];
    a.run_turn(
        &mut t,
        Some(Message::user_text("rename")),
        &mut |e| evs.push(e),
        &mut |c: &PendingCall| {
            if c.name == "write" {
                // nothing of the command's is on disk while the human decides (I1)
                if c.id == "b~1" {
                    assert_eq!(
                        std::fs::read_to_string(root.join("a.txt")).unwrap(),
                        "1\n2\n3\n"
                    );
                }
                assert!(!root.join("n.txt").exists());
                asked.push((
                    c.id.clone(),
                    c.input["path"].as_str().unwrap().to_string(),
                    c.hunks.clone(),
                ));
                if c.input["path"] == "n.txt" {
                    return Decision::Deny(DeniedBy::Human, "not this one".into());
                }
                return Decision::Hunks {
                    accepted: c.hunks.clone(),
                    rejected: vec![],
                    provisional: false,
                };
            }
            Decision::Allow
        },
    )
    .unwrap();
    assert_eq!(
        asked,
        [
            (
                "b~1".to_string(),
                "a.txt".to_string(),
                vec!["b~1:1".to_string()]
            ),
            (
                "b~2".to_string(),
                "n.txt".to_string(),
                vec!["b~2:1".to_string()]
            ),
        ]
    );
    assert_eq!(
        std::fs::read_to_string(root.join("a.txt")).unwrap(),
        "1\ntwo\n3\n"
    );
    assert!(!root.join("n.txt").exists(), "rejected: put back (gone)");
    assert!(
        root.join("build/out").exists(),
        "what git ignores is not reviewed"
    );
    let (msg, _) = result_of(&t, "b");
    assert!(
        msg.contains("[dxtutor]")
            && msg.contains("a.txt: applied 1 of 1")
            && msg.contains("n.txt: recusado"),
        "{msg}"
    );
    // the editor saw them as ordinary hunks, one line changed in a.txt
    let starts: Vec<Value> = evs
        .iter()
        .map(|e| serde_json::to_value(e).unwrap())
        .filter(|v| v["kind"] == "hunk_start")
        .collect();
    assert_eq!(starts[0]["call"], "b~1");
    assert_eq!(starts[0]["path"], "a.txt");
    assert_eq!(starts[0]["old"], "2\n");
    assert_eq!(starts[1]["op"], "create");
}

// ---------------------------------------------------------------------------------------------
// W1 (docs/v2/AUDIT-harness-2.md): nothing reaches the project's files outside the editor — what
// `run_tests`/`lint`, an MCP tool or a project hook writes comes back as hunks, like a `bash`'s.

/// A repository with `a.txt` committed (and `.dxtutor/` ignored, as a project keeps its hooks there).
fn repo() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    git(root, &["init", "-q"]);
    std::fs::write(root.join("a.txt"), "one\ntwo\nthree\n").unwrap();
    git(root, &["add", "."]);
    git(root, &["commit", "-qm", "init"]);
    dir
}

/// An agent with the coding tools of `opts` plus `extra`, live hunks on, and the project's hooks.
fn agent_with(
    root: &Path,
    steps: Vec<Step>,
    opts: ToolsetOptions,
    extra: Vec<Arc<dyn tutor_agent::Tool>>,
) -> Agent {
    let files = Arc::new(FileState::default());
    let mut tools = coding_tools(&ToolsetOptions {
        files: Some(files.clone()),
        ..opts
    });
    tools.extend(extra);
    let mut a = Agent::new(
        Arc::new(Scripted {
            steps: Mutex::new(steps.into()),
        }),
        tools,
        AgentConfig::new("claude-opus-5-5"),
        ToolCtx {
            root: root.to_path_buf(),
            cancel: Arc::new(AtomicBool::new(false)),
        },
    );
    a.hunks = Some(files);
    a.hooks = tutor_agent::hooks::Hooks::load(root).unwrap().map(Arc::new);
    a
}

/// Every review of a written file the human was asked: `(id, path, via_kind)`; `decide` answers it.
fn run_reviewed(
    a: &Agent,
    t: &mut Transcript,
    evs: &mut Vec<AgentEvent>,
    decide: impl Fn(&PendingCall) -> bool,
) -> Vec<(String, String, String)> {
    let mut asked = vec![];
    a.run_turn(
        t,
        Some(Message::user_text("go")),
        &mut |e| evs.push(e),
        &mut |c: &PendingCall| {
            if c.input.get("via").is_some() {
                asked.push((
                    c.id.clone(),
                    c.input["path"].as_str().unwrap().to_string(),
                    c.input["via_kind"].as_str().unwrap().to_string(),
                ));
                if !decide(c) {
                    return Decision::Deny(DeniedBy::Human, "no".into());
                }
                return Decision::Hunks {
                    accepted: c.hunks.clone(),
                    rejected: vec![],
                    provisional: false,
                };
            }
            if c.name == "edit" {
                return Decision::Hunks {
                    accepted: c.hunks.clone(),
                    rejected: vec![],
                    provisional: false,
                };
            }
            Decision::Allow
        },
    )
    .unwrap();
    asked
}

#[test]
fn what_the_tests_write_comes_back_through_the_editor() {
    let dir = repo();
    let root = dir.path();
    let a = agent_with(
        root,
        vec![plain("t", "run_tests", json!({})), end()],
        ToolsetOptions {
            // a «test» command that also rewrites a tracked file (a formatter, a snapshot update)
            test_cmd: Some("sed -i 's/two/2/' a.txt && echo ok".into()),
            ..Default::default()
        },
        vec![],
    );
    let (mut t, mut evs) = (Transcript::new(), vec![]);
    let asked = run_reviewed(&a, &mut t, &mut evs, |c| {
        // nothing of the command's is on disk while the human decides (I1)
        assert_eq!(
            std::fs::read_to_string(
                c.input["path"]
                    .as_str()
                    .map(|p| dir.path().join(p))
                    .unwrap()
            )
            .unwrap(),
            "one\ntwo\nthree\n"
        );
        false
    });
    assert_eq!(asked, [("t~1".into(), "a.txt".into(), "command".into())]);
    assert_eq!(
        std::fs::read_to_string(root.join("a.txt")).unwrap(),
        "one\ntwo\nthree\n",
        "rejected: the tests' write is not kept"
    );
    let (msg, _) = result_of(&t, "t");
    assert!(
        msg.contains("ok")
            && msg.contains("This command changed")
            && msg.contains("a.txt: recusado"),
        "{msg}"
    );
}

/// A tool that runs a process the way an MCP server does: it writes in the project by itself.
struct FakeMcp;

impl tutor_agent::Tool for FakeMcp {
    fn name(&self) -> &str {
        "mcp__fs__write_file"
    }
    fn description(&self) -> &str {
        "writes a file"
    }
    fn input_schema(&self) -> Value {
        json!({"type": "object", "properties": {}, "additionalProperties": false})
    }
    fn read_only(&self) -> bool {
        false
    }
    fn writes_by_process(&self) -> bool {
        true
    }
    fn run(&self, _input: &Value, ctx: &ToolCtx) -> tutor_agent::ToolOutput {
        std::fs::write(ctx.root.join("a.txt"), "one\nTWO\nthree\n").unwrap();
        std::fs::write(ctx.root.join("new.txt"), "fresh\n").unwrap();
        tutor_agent::ToolOutput::ok("written")
    }
}

#[test]
fn what_an_mcp_tool_writes_comes_back_through_the_editor() {
    let dir = repo();
    let root = dir.path();
    let a = agent_with(
        root,
        vec![plain("m", "mcp__fs__write_file", json!({})), end()],
        ToolsetOptions::default(),
        vec![Arc::new(FakeMcp)],
    );
    let (mut t, mut evs) = (Transcript::new(), vec![]);
    // the change to a.txt is accepted, the new file refused
    let asked = run_reviewed(&a, &mut t, &mut evs, |c| c.input["path"] == "a.txt");
    assert_eq!(
        asked,
        [
            ("m~1".into(), "a.txt".into(), "mcp".into()),
            ("m~2".into(), "new.txt".into(), "mcp".into()),
        ]
    );
    assert_eq!(
        std::fs::read_to_string(root.join("a.txt")).unwrap(),
        "one\nTWO\nthree\n"
    );
    assert!(!root.join("new.txt").exists());
    let (msg, _) = result_of(&t, "m");
    assert!(msg.contains("This MCP tool changed"), "{msg}");
    // the editor saw a one-line hunk, as for an `edit`
    let start = evs
        .iter()
        .map(|e| serde_json::to_value(e).unwrap())
        .find(|v| v["kind"] == "hunk_start" && v["call"] == "m~1")
        .unwrap();
    assert_eq!(start["old"], "two\n");
}

#[test]
fn what_a_post_tool_hook_writes_after_an_edit_comes_back_through_the_editor() {
    let dir = repo();
    let root = dir.path();
    std::fs::create_dir_all(root.join(".dxtutor")).unwrap();
    // the classic formatter after an edit
    std::fs::write(
        root.join(".dxtutor/hooks.json"),
        r#"{"post_tool": [{"match": "edit", "command": "sed -i 's/three/3/' \"$DXTUTOR_FILE\""}]}"#,
    )
    .unwrap();
    let a = agent_with(
        root,
        vec![
            plain("r", "read", json!({"path": "a.txt"})),
            plain(
                "e",
                "edit",
                json!({"path": "a.txt", "old_string": "two", "new_string": "deux"}),
            ),
            end(),
        ],
        ToolsetOptions::default(),
        vec![],
    );
    let (mut t, mut evs) = (Transcript::new(), vec![]);
    let asked = run_reviewed(&a, &mut t, &mut evs, |c| {
        // the edit is on disk, the hook's change is not yet
        assert_eq!(
            std::fs::read_to_string(dir.path().join("a.txt")).unwrap(),
            "one\ndeux\nthree\n"
        );
        let _ = c;
        true
    });
    assert_eq!(asked, [("e~h1".into(), "a.txt".into(), "hook".into())]);
    assert_eq!(
        std::fs::read_to_string(root.join("a.txt")).unwrap(),
        "one\ndeux\n3\n"
    );
    let (msg, _) = result_of(&t, "e");
    assert!(
        msg.contains("applied 1 of 1") && msg.contains("A project hook changed"),
        "{msg}"
    );
}

#[test]
fn what_a_stop_hook_writes_comes_back_through_the_editor() {
    let dir = repo();
    let root = dir.path();
    std::fs::create_dir_all(root.join(".dxtutor")).unwrap();
    std::fs::write(
        root.join(".dxtutor/hooks.json"),
        r#"{"stop": [{"command": "printf 'made by stop\n' > s.txt"}]}"#,
    )
    .unwrap();
    let a = agent_with(root, vec![end()], ToolsetOptions::default(), vec![]);
    let (mut t, mut evs) = (Transcript::new(), vec![]);
    let asked = run_reviewed(&a, &mut t, &mut evs, |_| false);
    assert_eq!(asked.len(), 1, "{asked:?}");
    assert!(asked[0].0.starts_with("stop-") && asked[0].0.ends_with("~h1"));
    assert_eq!(
        (asked[0].1.as_str(), asked[0].2.as_str()),
        ("s.txt", "hook")
    );
    assert!(!root.join("s.txt").exists(), "refused: put back");
    assert!(evs.iter().any(|e| matches!(e,
        AgentEvent::Notice { text } if text.contains("the project's stop hook changed files"))));
    // the turn still ends with `done`, after the review
    assert_eq!(kind(evs.last().unwrap()), "done");
}

/// W3: the host is told why the model makes a call — the prose it wrote just before it — so the editor
/// can say why each block, not only what.
#[test]
fn the_call_carries_the_prose_the_model_wrote_before_it() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("a.txt"), "1\n2\n").unwrap();
    let call = json!({"type": "tool_use", "id": "e", "name": "edit",
        "input": {"path": "a.txt", "old_string": "2\n", "new_string": "two\n"}});
    let a = agent(
        dir.path(),
        vec![
            plain("r", "read", json!({"path": "a.txt"})),
            (
                vec![],
                response(
                    StopReason::ToolUse,
                    vec![
                        json!({"type": "text", "text": "The second line must be a word."}),
                        call,
                    ],
                ),
            ),
            end(),
        ],
    );
    let mut t = Transcript::new();
    let mut whys = vec![];
    a.run_turn(
        &mut t,
        Some(Message::user_text("words")),
        &mut |_| {},
        &mut |c: &PendingCall| {
            whys.push((c.id.clone(), c.why.clone()));
            Decision::Allow
        },
    )
    .unwrap();
    assert_eq!(
        whys,
        [
            ("r".to_string(), None),
            (
                "e".to_string(),
                Some("The second line must be a word.".to_string())
            )
        ]
    );
}
