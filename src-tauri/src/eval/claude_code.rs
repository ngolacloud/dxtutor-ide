//! H8: the same tasks with Claude Code, for a comparison on equal terms. Each task's project is prepared
//! exactly as for the Co-Dev (`prepare`), Claude Code runs headless in it (`claude -p … --output-format json`),
//! and the hidden tests decide (`check`). Nothing here runs a model by itself: the example's `claude-code`
//! subcommand does, and only when a person asks for it (it spends credit).

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use serde_json::Value;

use super::{check, prepare, Task, TaskResult, Tokens};

/// How the Claude Code side runs.
#[derive(Debug, Clone)]
pub struct ClaudeCodeConfig {
    /// The `claude` program (another one in the tests).
    pub program: PathBuf,
    pub model: String,
    pub effort: Option<String>,
    /// `--max-budget-usd` per task.
    pub budget_usd: Option<f64>,
    pub scratch: PathBuf,
    /// Seconds a task may take (default 1800).
    pub timeout: u64,
}

/// The tools Claude Code may use without asking — the counterpart of the Co-Dev's Auto mode, where edits and
/// the project's commands run without a person.
pub const ALLOWED_TOOLS: &str = "Bash,Read,Edit,MultiEdit,Write,Glob,Grep,TodoWrite";

/// The arguments of one run (the prompt is the task's, plus the test command the Co-Dev gets as `run_tests`).
pub fn args(t: &Task, cfg: &ClaudeCodeConfig) -> Vec<String> {
    let mut prompt = t.prompt.clone();
    if let Some(test) = &t.test {
        prompt.push_str(&format!("\n\nThe project's tests run with: `{test}`"));
    }
    let mut a: Vec<String> = vec![
        "-p".into(),
        prompt,
        "--output-format".into(),
        "json".into(),
        "--model".into(),
        cfg.model.clone(),
        "--permission-mode".into(),
        "acceptEdits".into(),
        "--allowedTools".into(),
        ALLOWED_TOOLS.into(),
        // only the project's settings: never the person's hooks, MCP servers or permissions
        "--setting-sources".into(),
        "project".into(),
        "--strict-mcp-config".into(),
        "--no-session-persistence".into(),
    ];
    if let Some(e) = &cfg.effort {
        a.extend(["--effort".into(), e.clone()]);
    }
    if let Some(b) = cfg.budget_usd {
        a.extend(["--max-budget-usd".into(), format!("{b}")]);
    }
    a
}

/// What `claude -p --output-format json` printed, read into a result (the outcome, requests, tokens, cost).
pub fn read_result(stdout: &str, r: &mut TaskResult) {
    // the JSON is the last line that parses (a warning may come before it)
    let v = stdout
        .lines()
        .rev()
        .find_map(|l| serde_json::from_str::<Value>(l.trim()).ok())
        .or_else(|| serde_json::from_str::<Value>(stdout.trim()).ok());
    let Some(v) = v else {
        r.outcome = "error: no JSON result from claude".into();
        return;
    };
    let subtype = v.get("subtype").and_then(Value::as_str).unwrap_or("");
    let is_error = v.get("is_error").and_then(Value::as_bool).unwrap_or(false);
    r.outcome = match (subtype, is_error) {
        ("success", false) => "done".into(),
        ("error_max_turns", _) => "iteration_limit".into(),
        (s, _) if !s.is_empty() => format!("error: {s}"),
        _ => "error: unknown".into(),
    };
    r.turns = 1;
    r.requests = v.get("num_turns").and_then(Value::as_u64).unwrap_or(0) as u32;
    let u = v.get("usage").cloned().unwrap_or(Value::Null);
    let n = |k: &str| u.get(k).and_then(Value::as_u64).unwrap_or(0);
    r.tokens = Tokens {
        input: n("input_tokens"),
        output: n("output_tokens"),
        cache_read: n("cache_read_input_tokens"),
        cache_write: n("cache_creation_input_tokens"),
    };
    r.cost_usd = v.get("total_cost_usd").and_then(Value::as_f64);
    if let Some(ms) = v.get("duration_ms").and_then(Value::as_f64) {
        r.agent_seconds = ms / 1000.0;
    }
    r.refused = v
        .get("permission_denials")
        .and_then(Value::as_array)
        .map_or(0, |d| d.len() as u32);
}

/// Runs one task with Claude Code and checks it with the hidden tests.
pub fn run_task(t: &Task, cfg: &ClaudeCodeConfig) -> TaskResult {
    let mut r = TaskResult {
        id: t.id.clone(),
        language: t.language.clone(),
        category: t.category.clone(),
        solved: false,
        outcome: String::new(),
        turns: 0,
        requests: 0,
        tokens: Tokens::default(),
        cost_usd: None,
        agent_seconds: 0.0,
        check_seconds: 0.0,
        tools: Default::default(),
        refused: 0,
        notices: vec!["Claude Code: its own permissions, no OS sandbox from the evaluation".into()],
        sandboxed: false,
        check_output: String::new(),
    };
    let dir = match prepare(t, &cfg.scratch.join("claude-code"), false) {
        Ok(d) => d,
        Err(e) => {
            r.outcome = format!("error: {e}");
            return r;
        }
    };
    let start = Instant::now();
    match run(
        &cfg.program,
        &args(t, cfg),
        &dir,
        Duration::from_secs(cfg.timeout),
    ) {
        Ok(out) => read_result(&out, &mut r),
        Err(e) => r.outcome = format!("error: {e}"),
    }
    if r.agent_seconds == 0.0 {
        r.agent_seconds = start.elapsed().as_secs_f64();
    }
    match check(t, &dir) {
        Ok((passed, out, secs)) => {
            r.solved = passed;
            r.check_output = out;
            r.check_seconds = secs;
        }
        Err(e) => r.check_output = e,
    }
    r
}

/// Runs the program in `dir` with no stdin and returns its stdout; killed after `limit`.
fn run(program: &Path, args: &[String], dir: &Path, limit: Duration) -> Result<String, String> {
    let out_path = dir.join(".dxtutor-eval-claude.out");
    let out = std::fs::File::create(&out_path).map_err(|e| e.to_string())?;
    let mut child = crate::shellenv::command(&program.display().to_string())
        .args(args)
        .current_dir(dir)
        .stdin(std::process::Stdio::null())
        .stdout(out)
        .stderr(std::process::Stdio::null())
        .spawn()
        .map_err(|e| format!("{}: {e}", program.display()))?;
    let start = Instant::now();
    let finished = loop {
        match child.try_wait() {
            Ok(Some(_)) => break true,
            Ok(None) if start.elapsed() < limit => std::thread::sleep(Duration::from_millis(200)),
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                break false;
            }
        }
    };
    let text = std::fs::read_to_string(&out_path).unwrap_or_default();
    let _ = std::fs::remove_file(&out_path);
    if !finished {
        return Err(format!("timed out after {} s", limit.as_secs()));
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::eval::load_tasks;

    fn task(id: &str) -> Task {
        load_tasks(&PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../evals/tasks"))
            .unwrap()
            .into_iter()
            .find(|t| t.id == id)
            .unwrap()
    }

    fn cfg(program: PathBuf, scratch: &Path) -> ClaudeCodeConfig {
        ClaudeCodeConfig {
            program,
            model: "claude-opus-5-5".into(),
            effort: Some("high".into()),
            budget_usd: Some(2.0),
            scratch: scratch.to_path_buf(),
            timeout: 60,
        }
    }

    const RESULT: &str = r#"{"type":"result","subtype":"success","is_error":false,"num_turns":6,"duration_ms":41500,"total_cost_usd":0.4213,"usage":{"input_tokens":120,"output_tokens":3400,"cache_read_input_tokens":88000,"cache_creation_input_tokens":9100},"permission_denials":[{"tool_name":"WebFetch"}]}"#;

    #[test]
    fn the_result_line_is_read() {
        let mut r = run_task_shell();
        read_result(&format!("warning: something\n{RESULT}\n"), &mut r);
        assert_eq!(r.outcome, "done");
        assert_eq!(r.requests, 6);
        assert_eq!(
            r.tokens,
            Tokens {
                input: 120,
                output: 3400,
                cache_read: 88000,
                cache_write: 9100
            }
        );
        assert_eq!(r.cost_usd, Some(0.4213));
        assert_eq!(r.agent_seconds, 41.5);
        assert_eq!(r.refused, 1);
        read_result(r#"{"subtype":"error_max_turns","is_error":true}"#, &mut r);
        assert_eq!(r.outcome, "iteration_limit");
        read_result("not json", &mut r);
        assert!(r.outcome.starts_with("error:"));
    }

    fn run_task_shell() -> TaskResult {
        TaskResult {
            id: "x".into(),
            language: "python".into(),
            category: "debug".into(),
            solved: false,
            outcome: String::new(),
            turns: 0,
            requests: 0,
            tokens: Tokens::default(),
            cost_usd: None,
            agent_seconds: 0.0,
            check_seconds: 0.0,
            tools: Default::default(),
            refused: 0,
            notices: vec![],
            sandboxed: false,
            check_output: String::new(),
        }
    }

    #[test]
    fn the_arguments_keep_the_person_s_settings_out() {
        let t = task("py-price-cache");
        let a = args(&t, &cfg("claude".into(), Path::new("/tmp")));
        assert_eq!(a[0], "-p");
        assert!(a[1].starts_with("Support ticket #2231"));
        assert!(a[1]
            .ends_with("The project's tests run with: `python3 -m unittest discover -s tests -q`"));
        let s = a.join(" ");
        for want in [
            "--output-format json",
            "--model claude-opus-5-5",
            "--permission-mode acceptEdits",
            "--setting-sources project",
            "--strict-mcp-config",
            "--effort high",
            "--max-budget-usd 2",
        ] {
            assert!(s.contains(want), "{want}");
        }
    }

    /// A fake `claude` that solves (or not) the task: the comparison's plumbing end to end, with no model.
    #[test]
    fn a_task_runs_with_a_fake_claude_and_the_hidden_tests_decide() {
        let t = task("py-price-cache");
        let tmp = tempfile::tempdir().unwrap();
        let seen = tmp.path().join("args");
        let solver = tmp.path().join("claude-solves");
        tutor_testkit::write_exec(
            &solver,
            &format!(
                "#!/bin/sh\nprintf '%s\\n' \"$@\" > '{}'\ncp -R '{}/.' .\necho '{RESULT}'\n",
                seen.display(),
                t.dir.join("solution").display()
            ),
        );
        let r = run_task(&t, &cfg(solver, &tmp.path().join("s1")));
        assert!(r.solved, "{}", r.check_output);
        assert_eq!(r.outcome, "done");
        assert_eq!(r.cost_usd, Some(0.4213));
        let got = std::fs::read_to_string(&seen).unwrap();
        assert!(got.contains("Support ticket #2231"), "{got}");
        assert!(
            !got.contains("solution"),
            "the solution's path never reaches the agent"
        );

        let idle = tmp.path().join("claude-idle");
        tutor_testkit::write_exec(&idle, &format!("#!/bin/sh\necho '{RESULT}'\n"));
        let r = run_task(&t, &cfg(idle, &tmp.path().join("s2")));
        assert!(!r.solved);
        assert_eq!(r.outcome, "done");
    }
}
