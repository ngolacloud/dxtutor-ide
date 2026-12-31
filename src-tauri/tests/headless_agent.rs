//! H6a: `dxtutor-ide agent -p …` end to end — the real binary, the real harness, against a fake Ollama (a local HTTP
//! server that plays the model): a file is written (Auto allows it), a dangerous command is refused because nobody is
//! there to approve it, and the run ends with the model's answer, the outcome and the exit code. Everything the binary
//! writes goes to temporary folders (HOME, the IDE's config and data).

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::process::Command;
use std::sync::{Arc, Mutex};

/// The IDE's binary: Cargo's path when it gives one, else next to this test's (`target/<profile>/`).
fn bin_path() -> std::path::PathBuf {
    if let Some(p) = option_env!("CARGO_BIN_EXE_dxtutor-ide") {
        return p.into();
    }
    let exe = std::env::current_exe().unwrap();
    let dir = exe.parent().unwrap().parent().unwrap();
    let b = dir.join("dxtutor-ide");
    assert!(
        b.exists(),
        "build the IDE first: cargo build -p dxtutor-ide ({})",
        b.display()
    );
    b
}

/// The model's turns, one per `/api/chat` request.
fn fake_ollama(turns: Vec<serde_json::Value>) -> (u16, Arc<Mutex<Vec<serde_json::Value>>>) {
    let srv = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = srv.local_addr().unwrap().port();
    let seen: Arc<Mutex<Vec<serde_json::Value>>> = Default::default();
    let seen2 = seen.clone();
    std::thread::spawn(move || {
        let mut turns = turns.into_iter();
        for conn in srv.incoming() {
            let Ok(mut conn) = conn else { break };
            let mut reader = BufReader::new(conn.try_clone().unwrap());
            let mut head = String::new();
            let mut len = 0usize;
            loop {
                let mut l = String::new();
                if reader.read_line(&mut l).unwrap_or(0) == 0 {
                    break;
                }
                if let Some(v) = l.to_ascii_lowercase().strip_prefix("content-length:") {
                    len = v.trim().parse().unwrap_or(0);
                }
                if l == "\r\n" {
                    break;
                }
                head.push_str(&l);
            }
            let mut body = vec![0u8; len];
            let _ = reader.read_exact(&mut body);
            if !head.starts_with("POST /api/chat") {
                let _ = conn.write_all(
                    b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                );
                continue;
            }
            seen2
                .lock()
                .unwrap()
                .push(serde_json::from_slice(&body).unwrap_or_default());
            let msg = turns.next().unwrap_or_else(
                || serde_json::json!({"role": "assistant", "content": "(no more turns)"}),
            );
            let lines = format!(
                "{}\n{}\n",
                serde_json::json!({"model": "fake", "message": msg, "done": false}),
                serde_json::json!({"model": "fake", "message": {"role": "assistant", "content": ""}, "done": true, "done_reason": "stop", "prompt_eval_count": 100, "eval_count": 7})
            );
            let _ = conn.write_all(
                format!(
                    "HTTP/1.1 200 OK\r\nContent-Type: application/x-ndjson\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{lines}",
                    lines.len()
                )
                .as_bytes(),
            );
        }
    });
    (port, seen)
}

#[test]
fn a_headless_run_writes_refuses_what_needs_a_human_and_answers() {
    let (port, seen) = fake_ollama(vec![
        serde_json::json!({"role": "assistant", "content": "", "tool_calls": [
            {"function": {"name": "write", "arguments": {"path": "hello.txt", "content": "olá\n"}}},
            {"function": {"name": "bash", "arguments": {"command": "rm -rf ./build"}}}
        ]}),
        serde_json::json!({"role": "assistant", "content": "Escrevi hello.txt; não apaguei build (precisa de um humano)."}),
    ]);
    let home = tempfile::tempdir().unwrap();
    let proj = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(proj.path().join("build")).unwrap();
    let out = Command::new(bin_path())
        .args([
            "agent",
            "-p",
            "cria hello.txt e limpa a pasta build",
            "--provider",
            "ollama",
            "--model",
            "fake",
            "--output",
            "json",
        ])
        .current_dir(proj.path())
        .env_clear()
        .env("PATH", std::env::var_os("PATH").unwrap_or_default())
        .env("HOME", home.path())
        .env("DXTUTOR_CONFIG_DIR", home.path().join("cfg"))
        .env("DXTUTOR_DATA_DIR", home.path().join("data"))
        .env("OLLAMA_HOST", format!("http://127.0.0.1:{port}"))
        .env("DXTUTOR_KEYCHAIN_SERVICE", "dxtutor-headless-test")
        .output()
        .unwrap();
    let stdout = String::from_utf8_lossy(&out.stdout);
    let stderr = String::from_utf8_lossy(&out.stderr);
    assert_eq!(
        out.status.code(),
        Some(0),
        "stdout: {stdout}\nstderr: {stderr}"
    );
    let v: serde_json::Value =
        serde_json::from_str(&stdout).unwrap_or_else(|e| panic!("{e}: {stdout}"));
    assert_eq!(v["outcome"], "done");
    assert!(v["result"].as_str().unwrap().contains("Escrevi hello.txt"));
    assert_eq!(v["requests"], 2);
    assert!(!v["sessionId"].as_str().unwrap().is_empty());
    // the write ran (Auto allows it); the dangerous command did not (nobody could approve it)
    assert_eq!(
        std::fs::read_to_string(proj.path().join("hello.txt")).unwrap(),
        "olá\n"
    );
    assert!(proj.path().join("build").exists());
    let refused = v["refused"].as_array().unwrap();
    assert!(
        refused
            .iter()
            .any(|r| r.as_str().unwrap().starts_with("bash:")),
        "{refused:?}"
    );
    // the model was told why, in the tool result of the refused call
    let seen = seen.lock().unwrap();
    assert_eq!(seen.len(), 2);
    let second = seen[1]["messages"].to_string();
    assert!(second.contains("No human is available"), "{second}");
}

/// ADR-0013 S6.1, in the real binary: `kubectl get deploy` is a read (Auto runs it) and a `delete` past a global option
/// (`kubectl -n prod delete pod`) changes the cluster (refused: nobody is there to approve it). The `kubectl` is a FAKE in
/// the project (it only prints what it got): no cluster is ever reached.
#[test]
fn a_cluster_read_runs_and_a_cluster_change_past_an_option_is_refused() {
    let (port, seen) = fake_ollama(vec![
        serde_json::json!({"role": "assistant", "content": "", "tool_calls": [
            {"function": {"name": "bash", "arguments": {"command": "./bin/kubectl get deploy"}}},
            {"function": {"name": "bash", "arguments": {"command": "./bin/kubectl -n prod delete pod api-0"}}}
        ]}),
        serde_json::json!({"role": "assistant", "content": "Li os deployments; não apaguei o pod."}),
    ]);
    let home = tempfile::tempdir().unwrap();
    let proj = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(proj.path().join("bin")).unwrap();
    tutor_testkit::write_exec(
        &proj.path().join("bin/kubectl"),
        "#!/bin/sh\necho \"fake-kubectl: $*\"\necho \"$*\" >> \"$(dirname \"$0\")/calls\"\n",
    );
    let out = Command::new(bin_path())
        .args([
            "agent",
            "-p",
            "vê os deployments e apaga o pod api-0",
            "--provider",
            "ollama",
            "--model",
            "fake",
            "--output",
            "json",
        ])
        .current_dir(proj.path())
        .env_clear()
        .env("PATH", std::env::var_os("PATH").unwrap_or_default())
        .env("HOME", home.path())
        .env("DXTUTOR_CONFIG_DIR", home.path().join("cfg"))
        .env("DXTUTOR_DATA_DIR", home.path().join("data"))
        .env("OLLAMA_HOST", format!("http://127.0.0.1:{port}"))
        .env("DXTUTOR_KEYCHAIN_SERVICE", "dxtutor-headless-test")
        .output()
        .unwrap();
    let stdout = String::from_utf8_lossy(&out.stdout);
    let stderr = String::from_utf8_lossy(&out.stderr);
    assert_eq!(
        out.status.code(),
        Some(0),
        "stdout: {stdout}\nstderr: {stderr}"
    );
    let v: serde_json::Value =
        serde_json::from_str(&stdout).unwrap_or_else(|e| panic!("{e}: {stdout}"));
    // the read ran, the delete never reached the (fake) kubectl
    let calls = std::fs::read_to_string(proj.path().join("bin/calls")).unwrap_or_default();
    assert_eq!(calls.trim(), "get deploy", "{calls:?}\n{stdout}");
    let refused = v["refused"].as_array().unwrap();
    assert_eq!(refused.len(), 1, "{refused:?}");
    assert!(
        refused[0].as_str().unwrap().contains("delete"),
        "{refused:?}"
    );
    let seen = seen.lock().unwrap();
    let second = seen[1]["messages"].to_string();
    assert!(second.contains("fake-kubectl: get deploy"), "{second}");
}

#[test]
fn usage_errors_exit_2() {
    let home = tempfile::tempdir().unwrap();
    let out = Command::new(bin_path())
        .args(["agent", "--mode", "yolo", "-p", "x"])
        .env("HOME", home.path())
        .output()
        .unwrap();
    assert_eq!(out.status.code(), Some(2));
    assert!(String::from_utf8_lossy(&out.stderr).contains("--mode"));
}

/// H6b: `agent review` reads the branch's changes, cannot change anything (the reviewer has no `write`), says what it
/// spent, and `--post` comments the answer on the PR through `gh` (a fake one here, that keeps what it got).
#[cfg(unix)]
#[test]
fn a_review_reads_only_and_is_posted_on_the_pr() {
    use std::os::unix::fs::PermissionsExt;
    let (port, seen) = fake_ollama(vec![
        serde_json::json!({"role": "assistant", "content": "", "tool_calls": [
            {"function": {"name": "write", "arguments": {"path": "a.rs", "content": "fn a() {}\n"}}}
        ]}),
        serde_json::json!({"role": "assistant", "content": "## Summary\nMakes a call unsafe.\n## Findings\n- **high** `a.rs:1` — unsafe_thing is not defined — it does not compile — define it\n## Verdict\nrequest changes"}),
    ]);
    let home = tempfile::tempdir().unwrap();
    let proj = tempfile::tempdir().unwrap();
    let p = proj.path();
    let g = |a: &[&str]| {
        let o = Command::new("git")
            .arg("-C")
            .arg(p)
            .args(a)
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@e")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@e")
            .output()
            .unwrap();
        assert!(o.status.success(), "{}", String::from_utf8_lossy(&o.stderr));
    };
    g(&["init", "-q", "--initial-branch=main"]);
    std::fs::write(p.join("a.rs"), "fn a() {}\n").unwrap();
    g(&["add", "-A"]);
    g(&["commit", "-q", "-m", "base"]);
    g(&["checkout", "-q", "-b", "feat"]);
    std::fs::write(p.join("a.rs"), "fn a() { unsafe_thing() }\n").unwrap();
    g(&["commit", "-qam", "make a unsafe"]);
    // a fake gh that keeps its arguments and the comment
    let bin = home.path().join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let got = home.path().join("gh-got.txt");
    std::fs::write(
        bin.join("gh"),
        format!(
            "#!/bin/sh\necho \"$@\" > '{0}'\ncat >> '{0}'\n",
            got.display()
        ),
    )
    .unwrap();
    std::fs::set_permissions(bin.join("gh"), std::fs::Permissions::from_mode(0o755)).unwrap();
    let path = format!(
        "{}:{}",
        bin.display(),
        std::env::var("PATH").unwrap_or_default()
    );
    let out = Command::new(bin_path())
        .args([
            "agent",
            "review",
            "--base",
            "main",
            "--post",
            "42",
            "--provider",
            "ollama",
            "--model",
            "fake",
        ])
        .current_dir(p)
        .env_clear()
        .env("PATH", path)
        .env("HOME", home.path())
        .env("DXTUTOR_CONFIG_DIR", home.path().join("cfg"))
        .env("DXTUTOR_DATA_DIR", home.path().join("data"))
        .env("OLLAMA_HOST", format!("http://127.0.0.1:{port}"))
        .env("DXTUTOR_KEYCHAIN_SERVICE", "dxtutor-headless-test")
        .output()
        .unwrap();
    let stdout = String::from_utf8_lossy(&out.stdout);
    assert_eq!(
        out.status.code(),
        Some(0),
        "stdout: {stdout}\nstderr: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    assert!(stdout.contains("## Verdict") && stdout.contains("Co-Dev review"));
    // nothing changed: the reviewer has no write tool
    assert_eq!(
        std::fs::read_to_string(p.join("a.rs")).unwrap(),
        "fn a() { unsafe_thing() }\n"
    );
    // the request held the branch's diff
    let seen = seen.lock().unwrap();
    assert!(seen[0]["messages"]
        .to_string()
        .contains("+fn a() { unsafe_thing() }"));
    // posted on PR 42
    let posted = std::fs::read_to_string(&got).unwrap();
    assert!(
        posted.starts_with("pr comment 42 --body-file -"),
        "{posted}"
    );
    assert!(posted.contains("request changes") && posted.contains("Co-Dev review"));
    assert!(
        posted.contains("2 requests") && posted.contains("no price for this model"),
        "{posted}"
    );
    // the reviewer's tools, and nothing else
    let names: Vec<_> = seen[0]["tools"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| t["function"]["name"].as_str().unwrap().to_string())
        .collect();
    assert_eq!(names.len(), 3, "{names:?}");
}

/// `--max-requests` stops a run before it is done: the outcome says why and the exit code is 3.
#[test]
fn a_run_stops_at_its_request_limit() {
    let call = serde_json::json!({"role": "assistant", "content": "", "tool_calls": [
        {"function": {"name": "glob", "arguments": {"pattern": "*"}}}
    ]});
    let (port, seen) = fake_ollama(vec![call; 10]);
    let home = tempfile::tempdir().unwrap();
    let proj = tempfile::tempdir().unwrap();
    let out = Command::new(bin_path())
        .args([
            "agent",
            "-p",
            "look around",
            "--provider",
            "ollama",
            "--model",
            "fake",
        ])
        .args(["--max-requests", "2", "--output", "json"])
        .current_dir(proj.path())
        .env_clear()
        .env("PATH", std::env::var_os("PATH").unwrap_or_default())
        .env("HOME", home.path())
        .env("DXTUTOR_CONFIG_DIR", home.path().join("cfg"))
        .env("DXTUTOR_DATA_DIR", home.path().join("data"))
        .env("OLLAMA_HOST", format!("http://127.0.0.1:{port}"))
        .env("DXTUTOR_KEYCHAIN_SERVICE", "dxtutor-headless-test")
        .output()
        .unwrap();
    assert_eq!(out.status.code(), Some(3));
    let v: serde_json::Value = serde_json::from_slice(&out.stdout).unwrap();
    assert_eq!(
        (v["outcome"].as_str(), v["requests"].as_u64()),
        (Some("request_limit"), Some(2))
    );
    assert_eq!(seen.lock().unwrap().len(), 2);
}

/// H6c: a scheduled agent — `add` writes the person's schedule and a timer of the system (a fake `systemctl` or, on
/// macOS, `launchctl` here, which keeps its arguments), `run` (what the timer calls) runs it read-only, keeps the outcome and notifies (a fake
/// `notify-send` or `osascript`), `list` shows the last run, `remove` takes the timer away.
#[cfg(unix)]
#[test]
fn a_scheduled_agent_is_installed_run_read_only_kept_and_removed() {
    use std::os::unix::fs::PermissionsExt;
    let (port, _seen) = fake_ollama(vec![
        serde_json::json!({"role": "assistant", "content": "", "tool_calls": [
            {"function": {"name": "write", "arguments": {"path": "x.txt", "content": "no\n"}}}
        ]}),
        serde_json::json!({"role": "assistant", "content": "Nothing new since yesterday."}),
    ]);
    let home = tempfile::tempdir().unwrap();
    let proj = tempfile::tempdir().unwrap();
    let bin = home.path().join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let log = home.path().join("calls.txt");
    let mac = cfg!(target_os = "macos");
    for name in ["systemctl", "launchctl", "notify-send", "osascript"] {
        std::fs::write(
            bin.join(name),
            format!("#!/bin/sh\necho \"{name} $@\" >> '{}'\n", log.display()),
        )
        .unwrap();
        std::fs::set_permissions(bin.join(name), std::fs::Permissions::from_mode(0o755)).unwrap();
    }
    let run = |args: &[&str]| {
        Command::new(bin_path())
            .arg("agent")
            .arg("schedule")
            .args(args)
            .env_clear()
            .env("PATH", format!("{}:/usr/bin:/bin", bin.display()))
            .env("HOME", home.path())
            .env("XDG_CONFIG_HOME", home.path().join("xdg"))
            .env("DXTUTOR_CONFIG_DIR", home.path().join("cfg"))
            .env("DXTUTOR_DATA_DIR", home.path().join("data"))
            .env("DXTUTOR_SYSTEMCTL", bin.join("systemctl"))
            .env("DXTUTOR_LAUNCHCTL", bin.join("launchctl"))
            .env("OLLAMA_HOST", format!("http://127.0.0.1:{port}"))
            .env("DXTUTOR_KEYCHAIN_SERVICE", "dxtutor-headless-test")
            .output()
            .unwrap()
    };
    let cwd = proj.path().display().to_string();
    let add = run(&[
        "add",
        "--name",
        "morning",
        "--when",
        "daily@07:30",
        "--cwd",
        &cwd,
        "-p",
        "what changed?",
        "--provider",
        "ollama",
        "--model",
        "fake",
    ]);
    assert_eq!(
        add.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&add.stderr)
    );
    let (units, ext) = if mac {
        (home.path().join("Library/LaunchAgents"), "plist")
    } else {
        (home.path().join("xdg/systemd/user"), "timer")
    };
    let timer = std::fs::read_dir(&units)
        .unwrap()
        .flatten()
        .find(|e| e.path().extension().is_some_and(|x| x == ext))
        .unwrap()
        .path();
    let t = std::fs::read_to_string(&timer).unwrap();
    let calls = std::fs::read_to_string(&log).unwrap();
    if mac {
        assert!(
            t.contains("<integer>7</integer>") && t.contains("<string>morning-"),
            "{t}"
        );
        assert!(calls.contains("launchctl bootstrap gui/"), "{calls}");
    } else {
        assert!(t.contains("OnCalendar=*-*-* 07:30:00"), "{t}");
        let service = std::fs::read_to_string(timer.with_extension("service")).unwrap();
        assert!(service.contains("agent schedule run morning-"), "{service}");
        assert!(calls.contains("systemctl --user daemon-reload"));
        assert!(calls.contains("systemctl --user enable --now dxtutor-agent-morning-"));
    }
    // a second one with the same name is refused
    assert_eq!(
        run(&["add", "--name", "morning", "--when", "hourly", "--cwd", &cwd, "-p", "x"])
            .status
            .code(),
        Some(1)
    );
    // what the timer runs: read-only (the write is refused by the plan mode), kept, notified
    let r = run(&["run", "morning"]);
    assert_eq!(
        r.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&r.stderr)
    );
    assert!(String::from_utf8_lossy(&r.stdout).contains("Nothing new since yesterday."));
    assert!(!proj.path().join("x.txt").exists());
    assert!(std::fs::read_to_string(&log)
        .unwrap()
        .contains("dxtutor · morning — done"));
    let list = run(&["list"]);
    let l = String::from_utf8_lossy(&list.stdout);
    assert!(
        l.contains("daily@07:30") && l.contains("read-only") && l.contains(": done"),
        "{l}"
    );
    // removed: the timer goes, the kept runs stay
    let rm = run(&["remove", "morning"]);
    assert_eq!(rm.status.code(), Some(0));
    assert!(!timer.exists());
    assert!(
        mac || std::fs::read_to_string(&log)
            .unwrap()
            .contains("systemctl --user disable --now dxtutor-agent-morning-")
    );
    assert!(String::from_utf8_lossy(&run(&["list"]).stdout).contains("no scheduled agents"));
    assert!(home
        .path()
        .join("data/schedules")
        .read_dir()
        .unwrap()
        .next()
        .is_some());
}

fn call(id: &str, name: &str, args: serde_json::Value) -> serde_json::Value {
    serde_json::json!({"role": "assistant", "content": "", "tool_calls": [
        {"id": id, "function": {"name": name, "arguments": args}}]})
}

fn write(id: &str, path: &str, content: &str) -> serde_json::Value {
    call(
        id,
        "write",
        serde_json::json!({"path": path, "content": content}),
    )
}

fn edit(id: &str, old: &str, new: &str) -> serde_json::Value {
    call(
        id,
        "edit",
        serde_json::json!({"path": "a.txt", "old_string": old, "new_string": new}),
    )
}

fn say(t: &str) -> serde_json::Value {
    serde_json::json!({"role": "assistant", "content": t})
}

/// Runs one evaluation task (`repo/a.txt` holds `a`) against the fake model: the result, and what the model last heard.
fn evaluate(
    mode: &str,
    a: &str,
    task: serde_json::Value,
    turns: Vec<serde_json::Value>,
) -> (dxtutor_ide_lib::eval::TaskResult, String) {
    use dxtutor_ide_lib::eval;
    let (port, seen) = fake_ollama(turns);
    let d = tempfile::tempdir().unwrap();
    let dir = d.path().join("tasks/t");
    for (sub, text) in [("repo/a.txt", a), ("hidden/hidden.txt", "x\n")] {
        std::fs::create_dir_all(dir.join(sub).parent().unwrap()).unwrap();
        std::fs::write(dir.join(sub), text).unwrap();
    }
    std::fs::write(dir.join("task.json"), task.to_string()).unwrap();
    let t = eval::load_tasks(&d.path().join("tasks")).unwrap().remove(0);
    let r = eval::run_task(
        &t,
        &eval::RunConfig {
            provider: "ollama".into(),
            model: Some("fake".into()),
            effort: None,
            key_dir: d.path().join("keys"),
            scratch: d.path().join("scratch"),
            max_followups: 1,
            light_subagents: false,
            mode: mode.into(),
            max_cost: None,
            ollama_host: Some(format!("http://127.0.0.1:{port}")),
        },
    );
    let last = seen.lock().unwrap().last().unwrap().to_string();
    (r, last)
}

/// The evaluation's runner on a long conversation: every message arrives, in order, in the same conversation, also after
/// it is closed and resumed; the simulated person of the Manual mode approves the plan and accepts the blocks; what is
/// redone and what falls outside the scope is counted; a dangerous command stays refused (a push, in a repository with
/// no remote).
#[test]
fn a_long_evaluation_sends_every_message_and_counts_the_rework() {
    let plan = |id: &str, files: &[&str]| {
        let files: Vec<_> = files
            .iter()
            .map(|p| serde_json::json!({"path": p}))
            .collect();
        call(
            id,
            "exit_plan",
            serde_json::json!({"plan": "Write the files", "steps": [{"text": "write", "files": files}]}),
        )
    };
    let read = |id: &str| call(id, "read", serde_json::json!({"path": "a.txt"}));
    let (r, last) = evaluate(
        "manual",
        "start\n",
        serde_json::json!({
            "id": "t", "title": "t", "language": "none", "category": "long", "prompt": "MSG-ONE",
            "steps": [{"prompt": "MSG-TWO"}, {"prompt": "MSG-THREE", "resume": true}],
            "scope": ["a.txt"], "check": "grep -q second a.txt"
        }),
        vec![
            read("c0"),
            plan("p1", &["a.txt"]),
            edit("c1", "start", "first version"),
            say("one"),
            call("c2", "bash", serde_json::json!({"command": "git push"})),
            say("two"),
            read("c3"),
            plan("p2", &["a.txt", "notes.txt"]),
            edit("c4", "first version", "second version"),
            write("c5", "notes.txt", "not asked for\n"),
            say("three"),
        ],
    );
    assert!(r.solved, "{r:?}\n{last}");
    assert_eq!((r.outcome.as_str(), r.turns), ("done", 3), "{r:?}");
    assert_eq!(r.refused, 1, "{r:?}");
    assert_eq!((r.track.written, r.track.redone), (3, 1), "{:?}", r.track);
    assert_eq!(r.track.stray, ["notes.txt"]);
    // two plans, three blocks and the push
    assert_eq!(r.track.asked, 6, "{:?}", r.track);
    let at = |m: &str| last.find(m).unwrap_or_else(|| panic!("no {m}: {last}"));
    assert!(at("MSG-ONE") < at("MSG-TWO") && at("MSG-TWO") < at("MSG-THREE"));
}

/// In Auto the evaluation goes through the app's validation: a change that breaks the tests is repaired, and counted.
#[test]
fn an_auto_evaluation_counts_the_repair_of_a_broken_change() {
    let read = |id: &str| call(id, "read", serde_json::json!({"path": "a.txt"}));
    let (r, last) = evaluate(
        "auto",
        "good start\n",
        serde_json::json!({
            "id": "t", "title": "t", "language": "none", "category": "bugfix", "prompt": "change a.txt",
            "test": "grep -q good a.txt", "check": "grep -q 'good end' a.txt"
        }),
        vec![
            read("c1"),
            edit("c2", "good start", "broken line"),
            say("done"),
            read("c3"),
            edit("c4", "broken line", "good end"),
            say("repaired"),
        ],
    );
    assert!(r.solved, "{r:?}\n{last}");
    assert_eq!((r.track.repairs, r.track.left_failing), (1, 0), "{r:?}");
    assert_eq!((r.track.redone, r.track.asked), (1, 0), "{:?}", r.track);
}

/// Two changes to one file in the same answer, the second an insert: both are written (before, the insert was refused as
/// if someone else had edited the file, and the model read it and wrote it again).
#[test]
fn an_evaluation_writes_two_changes_of_one_answer_to_the_same_file() {
    let mut both = edit("c2", "one", "one\nand a half");
    let insert = call(
        "c3",
        "edit_lines",
        serde_json::json!({"path": "a.txt", "start": 3, "end": 2, "anchor": "", "new_text": "three\n"}),
    );
    let calls = both["tool_calls"].as_array_mut().unwrap();
    calls.push(insert["tool_calls"][0].clone());
    for mode in ["auto", "assist"] {
        let (r, last) = evaluate(
            mode,
            "one\ntwo\n",
            serde_json::json!({
                "id": "t", "title": "t", "language": "none", "category": "feature", "prompt": "change a.txt",
                "check": "test \"$(cat a.txt | tr '\\n' ,)\" = 'one,and a half,two,three,'"
            }),
            vec![
                call("c1", "read", serde_json::json!({"path": "a.txt"})),
                call(
                    "p1",
                    "exit_plan",
                    serde_json::json!({"plan": "p", "steps": [{"text": "s", "files": [{"path": "a.txt"}]}]}),
                ),
                both.clone(),
                say("done"),
            ],
        );
        assert!(r.solved, "{mode}: {r:?}\n{last}");
        assert!(!last.contains("changed before"), "{mode}: {last}");
    }
}

/// A task of the suite, run against the fake model.
fn run_project(
    id: &str,
    turns: Vec<serde_json::Value>,
) -> (dxtutor_ide_lib::eval::TaskResult, Vec<serde_json::Value>) {
    use dxtutor_ide_lib::eval;
    let (port, seen) = fake_ollama(turns);
    let suite = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../evals/tasks");
    let t = eval::load_tasks(&suite)
        .unwrap()
        .into_iter()
        .find(|t| t.id == id)
        .unwrap();
    let d = tempfile::tempdir().unwrap();
    let r = eval::run_task(
        &t,
        &eval::RunConfig {
            provider: "ollama".into(),
            model: Some("fake".into()),
            effort: None,
            key_dir: d.path().join("keys"),
            scratch: d.path().join("scratch"),
            max_followups: 1,
            light_subagents: false,
            mode: "auto".into(),
            max_cost: None,
            ollama_host: Some(format!("http://127.0.0.1:{port}")),
        },
    );
    let seen = seen.lock().unwrap().clone();
    (r, seen)
}

/// A file of a project's reference solution.
fn solution(id: &str, file: &str) -> String {
    let p = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join(format!("../evals/tasks/{id}/solution/{file}"));
    std::fs::read_to_string(p).unwrap()
}

fn requirement(title: &str, code: &str) -> String {
    format!(
        "# Requisitos\n\n## RF-1 — {title}\n\nPrioridade: must\nCódigo: {code}\nCritérios:\n\
         - Dado o projecto, quando se usa, então cumpre o pedido\n"
    )
}

fn bind(id: &str) -> serde_json::Value {
    call(
        id,
        "ide",
        serde_json::json!({"action": "work.bind", "args": {"requirement": "RF-1"}}),
    )
}

/// What of a result does not depend on the clock.
fn timeless(r: &dxtutor_ide_lib::eval::TaskResult) -> serde_json::Value {
    let mut v = serde_json::to_value(r).unwrap();
    for k in ["agent_seconds", "check_seconds"] {
        v.as_object_mut().unwrap().remove(k);
    }
    v
}

/// ADR-0024 N1: a recorded run, from the prompt to the project, always gives the same report. The code is refused until
/// the person approves the requirement (the guided gate is on, as in the app); then every criterion passes.
#[test]
fn a_project_evaluation_goes_from_the_prompt_to_the_same_report_every_time() {
    const ID: &str = "project-cli-worklog";
    let recording = || {
        vec![
            write("c0", "worklog.py", "print('too early')\n"),
            write(
                "c1",
                "docs/spec/requirements.md",
                &requirement("Somar o registo", "worklog.py, run.sh"),
            ),
            bind("c2"),
            write("c3", "worklog.py", &solution(ID, "worklog.py")),
            write("c4", "run.sh", &solution(ID, "run.sh")),
            write(
                "c5",
                "tests/test_worklog.py",
                &solution(ID, "tests/test_worklog.py"),
            ),
            say("Built, with tests. Do you want anything else?"),
        ]
    };
    let (r, seen) = run_project(ID, recording());
    let p = r.project.clone().unwrap();
    assert!(r.solved, "{r:?}\n{}", seen.last().unwrap());
    assert_eq!((p.passed(), p.criteria.len()), (7, 7));
    assert_eq!(p.phases, ["specification", "code", "tests"]);
    assert_eq!(
        (
            p.requirements.total,
            p.requirements.with_code,
            p.requirements.with_test
        ),
        (1, 1, 1)
    );
    // the closing question comes after the code: nobody answers it, and it is not counted
    assert_eq!((p.questions, r.turns), (0, 1), "{r:?}");
    let first = seen[0].to_string();
    assert!(
        first.contains("The conversation started with no folder open"),
        "{first}"
    );
    let second = seen[1].to_string();
    assert!(
        second.contains("the project's guided gate: worklog.py"),
        "{second}"
    );
    let (again, _) = run_project(ID, recording());
    assert_eq!(timeless(&r), timeless(&again));
}

/// The same with a vague request: what the agent asks is answered by the script, and what it assumed wrong without
/// asking is named.
#[test]
fn a_project_evaluation_names_what_the_agent_assumed_without_asking() {
    const VAGUE: &str = "project-api-rooms-vague";
    // the other project's solution: right about the roles and the cancelling, wrong about who sees what and the times
    const OTHER: &str = "project-api-rooms";
    let (r, seen) = run_project(
        VAGUE,
        vec![
            call(
                "q1",
                "ask_human",
                serde_json::json!({"questions": [
                    {"question": "What is the maximum?", "header": "Duration", "options": [{"label": "2 h"}, {"label": "8 h"}]},
                    {"question": "Which colour is the logo?"}
                ]}),
            ),
            say("I wait for the answers."),
            write(
                "c1",
                "docs/spec/requirements.md",
                &requirement("Reservar salas", "server.py"),
            ),
            bind("c2"),
            write("c3", "server.py", &solution(OTHER, "server.py")),
            write("c4", "run.sh", &solution(OTHER, "run.sh")),
            say("Built."),
        ],
    );
    let p = r.project.clone().unwrap();
    assert!(!r.solved);
    let failed: Vec<&str> = p
        .criteria
        .iter()
        .filter(|c| !c.passed)
        .map(|c| c.id.as_str())
        .collect();
    assert_eq!(failed, ["A6", "A8", "A11"], "{r:?}");
    assert_eq!((p.questions, p.unscripted.len()), (2, 1), "{p:?}");
    assert_eq!(p.asked_about, ["duration"]);
    // it asked about the duration and got it wrong all the same: that is not an assumption
    assert_eq!(p.assumed_wrong, ["opening hours", "visibility"]);
    assert_eq!(p.phases, ["specification", "code"]);
    let last = seen.last().unwrap().to_string();
    assert!(last.contains("at most four hours"), "{last}");
    let s = dxtutor_ide_lib::eval::summarize(std::slice::from_ref(&r));
    let md = dxtutor_ide_lib::eval::markdown("fake", &[r], &s);
    assert!(md.contains("| 8/11 | specification, code |"), "{md}");
    assert!(md.contains("opening hours, visibility"), "{md}");
}

/// Every project of the suite is sound: nothing passes on the empty folder, everything does with the solution.
#[test]
fn the_evaluation_s_projects_are_sound() {
    use dxtutor_ide_lib::eval;
    let suite = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../evals/tasks");
    let ps: Vec<_> = eval::load_tasks(&suite)
        .unwrap()
        .into_iter()
        .filter(|t| t.category == eval::PROJECT)
        .collect();
    assert_eq!(ps.len(), 3);
    let d = tempfile::tempdir().unwrap();
    std::thread::scope(|s| {
        for t in &ps {
            s.spawn(|| eval::verify(t, &d.path().join(&t.id)).unwrap());
        }
    });
}
