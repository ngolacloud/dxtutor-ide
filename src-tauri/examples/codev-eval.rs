//! H0: measures the Co-Dev harness on the task suite (`evals/tasks/`), headless, with the IDE's own
//! harness (`dxtutor_ide_lib::eval`).
//!
//! ```text
//! cargo run -p dxtutor-ide --example codev-eval -- verify [--only id,id]
//! cargo run -p dxtutor-ide --example codev-eval -- run [--only id,id] [--provider claude] [--model M] [--light-subagents]
//!                                                     [--effort high] [--out evals/results] [--followups 1]
//!                                                     [--mode auto|assist|manual] [--budget USD]
//! cargo run -p dxtutor-ide --example codev-eval -- claude-code [--only id,id] [--model M] [--effort E]
//!                                                     [--budget USD] [--claude PATH] [--out evals/results]
//! ```
//! `--category project` runs the projects (from a prompt, in an empty folder); without it they are left out.
//! `verify` needs no model: each task's unsolved project must fail its check and the reference
//! solution must pass it. `run` spends tokens: the keys come from the keychain, the app's `keys.json`
//! (`DXTUTOR_CONFIG_DIR`, by default the app's own folder on each OS) or the environment.

use std::path::PathBuf;

use dxtutor_ide_lib::eval;

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter()
        .position(|a| a == name)
        .and_then(|i| args.get(i + 1))
        .cloned()
}

/// `--mode`: a typo must not run (and spend) in another mode.
fn mode(args: &[String]) -> String {
    let m = arg(args, "--mode").unwrap_or_else(|| "auto".into());
    if !["auto", "assist", "manual"].contains(&m.as_str()) {
        eprintln!("--mode is auto, assist or manual (not {m})");
        std::process::exit(2);
    }
    m
}

/// `--budget USD` for the whole run: what is not an amount stops it, never runs without a limit.
fn budget(args: &[String]) -> Option<f64> {
    if !args.iter().any(|a| a == "--budget") {
        return None;
    }
    match arg(args, "--budget").and_then(|v| v.parse::<f64>().ok()) {
        Some(b) if b.is_finite() && b > 0.0 => Some(b),
        _ => {
            eprintln!("--budget needs dollars above 0");
            std::process::exit(2);
        }
    }
}

fn main() {
    // the sandbox's network bridge (H1b) is this same binary when an allowlist is in use
    if let Some(code) = tutor_agent::net_proxy::bridge_main() {
        std::process::exit(code);
    }
    let args: Vec<String> = std::env::args().skip(1).collect();
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("..");
    let tasks_dir = arg(&args, "--tasks")
        .map(PathBuf::from)
        .unwrap_or_else(|| root.join("evals/tasks"));
    let mut tasks = match eval::load_tasks(&tasks_dir) {
        Ok(t) => t,
        Err(e) => {
            eprintln!("{e}");
            std::process::exit(2);
        }
    };
    if let Some(only) = arg(&args, "--only") {
        let ids: Vec<&str> = only.split(',').map(str::trim).collect();
        tasks.retain(|t| ids.contains(&t.id.as_str()));
    }
    // H8: `--category multi-file,debug,ambiguous` picks the hard tasks
    if let Some(cats) = arg(&args, "--category") {
        let cats: Vec<&str> = cats.split(',').map(str::trim).collect();
        tasks.retain(|t| cats.contains(&t.category.as_str()));
    }
    // from a prompt to a project (ADR-0024) costs much more than a task: a paid run has them only when asked for
    let asked = args.iter().any(|a| a == "--only" || a == "--category");
    if !asked && args.first().is_some_and(|a| a != "verify") {
        tasks.retain(|t| t.category != eval::PROJECT);
    }
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    // one folder per run: several can start in the same second
    let scratch = std::env::temp_dir().join(format!("dxtutor-eval-{stamp}-{}", std::process::id()));
    match args.first().map(String::as_str) {
        Some("verify") => {
            let mut bad = 0;
            for t in &tasks {
                match eval::verify(t, &scratch.join(&t.id)) {
                    Ok(()) => println!("ok    {}", t.id),
                    Err(e) => {
                        bad += 1;
                        println!("FAIL  {e}");
                    }
                }
            }
            println!("{} tasks, {} unsound", tasks.len(), bad);
            let _ = std::fs::remove_dir_all(&scratch);
            std::process::exit(i32::from(bad > 0));
        }
        Some("run") => {
            let budget = budget(&args);
            let mode = mode(&args);
            let provider = arg(&args, "--provider").unwrap_or_else(|| "claude".into());
            let model = arg(&args, "--model");
            let cfg = eval::RunConfig {
                provider: provider.clone(),
                model: model.clone(),
                effort: arg(&args, "--effort"),
                key_dir: dxtutor_ide_lib::headless::config_dir(),
                scratch: scratch.clone(),
                max_followups: arg(&args, "--followups")
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(1),
                light_subagents: args.iter().any(|a| a == "--light-subagents"),
                mode: mode.clone(),
                max_cost: None,
                ollama_host: None,
            };
            let model = dxtutor_ide_lib::codev_agent::resolve_model(&provider, model.as_deref());
            let mut results: Vec<eval::TaskResult> = vec![];
            for t in &tasks {
                let spent: f64 = results.iter().filter_map(|r| r.cost_usd).sum();
                let left = budget.map(|b| b - spent);
                if left.is_some_and(|l| l <= 0.0) {
                    eprintln!(
                        "the budget is spent: {} and the ones after it did not run",
                        t.id
                    );
                    break;
                }
                eprintln!("… {}", t.id);
                let cfg = eval::RunConfig {
                    max_cost: left,
                    ..cfg.clone()
                };
                let r = eval::run_task(t, &cfg);
                eprintln!(
                    "{} {} — {} · {} requests · {} out tokens · {}",
                    if r.solved { "✅" } else { "✗ " },
                    r.id,
                    r.outcome,
                    r.requests,
                    r.tokens.output,
                    r.cost_usd.map_or("—".into(), |c| format!("${c:.3}"))
                );
                let unpriced = budget.is_some() && r.cost_usd.is_none();
                results.push(r);
                if unpriced {
                    eprintln!("no cost known for that run: the budget cannot be kept, stopping");
                    break;
                }
            }
            let s = eval::summarize(&results);
            let out = arg(&args, "--out")
                .map(PathBuf::from)
                .unwrap_or_else(|| root.join("evals/results"));
            let _ = std::fs::create_dir_all(&out);
            let model = if mode == "auto" {
                model
            } else {
                format!("{model}-{mode}")
            };
            let json = serde_json::json!({ "model": model, "provider": provider, "mode": mode, "summary": s, "results": results });
            let _ = std::fs::write(
                out.join(eval::report_name(stamp, &model, "json")),
                serde_json::to_string_pretty(&json).unwrap(),
            );
            let md = eval::markdown(&model, &results, &s);
            let _ = std::fs::write(out.join(eval::report_name(stamp, &model, "md")), &md);
            println!("{md}\nprojects and sessions kept in {}", scratch.display());
        }
        Some("claude-code") => {
            // H8: the same tasks with Claude Code (spends credit on the person's account)
            let model = dxtutor_ide_lib::codev_agent::resolve_model(
                "claude",
                arg(&args, "--model").as_deref(),
            );
            let cfg = eval::claude_code::ClaudeCodeConfig {
                program: arg(&args, "--claude")
                    .map(PathBuf::from)
                    .unwrap_or_else(|| "claude".into()),
                model: model.clone(),
                effort: arg(&args, "--effort"),
                budget_usd: arg(&args, "--budget").and_then(|v| v.parse().ok()),
                scratch: scratch.clone(),
                timeout: arg(&args, "--timeout")
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(1800),
            };
            let mut results = vec![];
            for t in &tasks {
                eprintln!("… {}", t.id);
                let r = eval::claude_code::run_task(t, &cfg);
                eprintln!(
                    "{} {} — {} · {} requests · {} out tokens · {}",
                    if r.solved { "✅" } else { "✗ " },
                    r.id,
                    r.outcome,
                    r.requests,
                    r.tokens.output,
                    r.cost_usd.map_or("—".into(), |c| format!("${c:.3}"))
                );
                results.push(r);
            }
            let s = eval::summarize(&results);
            let out = arg(&args, "--out")
                .map(PathBuf::from)
                .unwrap_or_else(|| root.join("evals/results"));
            let _ = std::fs::create_dir_all(&out);
            let name = format!("claude-code-{model}");
            let json = serde_json::json!({ "model": model, "provider": "claude-code", "summary": s, "results": results });
            let _ = std::fs::write(
                out.join(eval::report_name(stamp, &name, "json")),
                serde_json::to_string_pretty(&json).unwrap(),
            );
            let md = eval::markdown(&name, &results, &s);
            let _ = std::fs::write(out.join(eval::report_name(stamp, &name, "md")), &md);
            println!("{md}\nprojects kept in {}", scratch.display());
        }
        _ => {
            eprintln!("usage: codev-eval verify|run|claude-code [--only id,id] [--provider P] [--model M] [--effort E] [--mode auto|assist|manual] [--budget USD] [--out DIR]");
            std::process::exit(2);
        }
    }
}
