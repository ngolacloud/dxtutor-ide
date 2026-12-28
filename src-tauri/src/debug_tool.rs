//! A1 — the Co-Dev's `debug` tool: a program, or one Rust test, under the real debugger, inside the session's
//! OS sandbox.
//!
//! Only in the debugging sessions (`/debug`, scope `debug`, toolset 22). One call is one run
//! (`tutor_eval::dapprobe`): the adapter (`lldb-dap`) starts inside the same bubblewrap as the session's `bash`
//! — the disk read-only but the project, no network, credentials hidden — sets the breakpoints, lets the program
//! run, reads the state at each stop and ends it. A `test` is built first (`cargo test --no-run`, in the sandbox
//! too) and picked by its name. The policy treats it like `run_tests`: it runs the project's code, so Manual asks
//! and Assist/Auto run it (an «allow always» rule works). Paths stay inside the folder the session works in.

use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::Arc;
use std::time::Duration;

use serde_json::{json, Value};
use tutor_agent::os_sandbox::OsSandbox;
use tutor_agent::tool::{Tool, ToolCtx, ToolOutput};
use tutor_agent::tools::run_process;
use tutor_eval::dapprobe::{self, Breakpoint, End, ProbeSpec};

pub const NAME: &str = "debug";

const DESCRIPTION: &str = "Run a program, or one Rust test, under the real debugger (lldb-dap) inside the sandbox, \
stop at breakpoints and read the state: where it stopped, the stack, the locals (one level of children) and your \
expressions. One call is one run: it launches, stops up to `max_stops` times collecting the state at each stop, \
then ends the program. Give `test` (a Rust test's full name or the only end of it, `cart::tests::total`; the test \
binaries are built for you) or `program` (an executable in the project built with debug info — build it first with \
`bash`). A `condition` stops only on the bad case; `functions: [\"rust_panic\"]` stops where a Rust panic starts. \
At a stop outside the project (a panic in the library) the locals and expressions are read in the project's first \
frame. Expressions use lldb's C-like syntax: a Rust slice or Vec is `v.data_ptr[0]` and `v.length`, a field \
`x.name`; they may run code in the program (lldb can call functions). Use it to prove or refute a hypothesis, then \
call again with better breakpoints.";

/// Breakpoints, function breakpoints and expressions per call.
const MAX_BREAKPOINTS: usize = 10;
const MAX_FUNCTIONS: usize = 5;
const MAX_EXPRESSIONS: usize = 10;
const DEFAULT_STOPS: u32 = 3;
const DEFAULT_TIMEOUT: u64 = 60;
/// Building the test binaries, and listing the tests of each.
const BUILD_TIMEOUT: Duration = Duration::from_secs(600);
const LIST_TIMEOUT: Duration = Duration::from_secs(60);

pub struct DebugTool {
    /// H1: where the adapter and the build run (`None`: no sandbox on this machine — the session says so).
    sandbox: Option<Arc<OsSandbox>>,
}

impl DebugTool {
    pub fn new(sandbox: Option<Arc<OsSandbox>>) -> DebugTool {
        DebugTool { sandbox }
    }

    fn wrapped(&self, cmd: Command) -> Command {
        match &self.sandbox {
            Some(sb) => sb.wrap(&cmd),
            None => cmd,
        }
    }
}

/// `p` (relative to `root`, or absolute under it) as an absolute path that stays inside `root` — lexically: a
/// `..` that would leave it is refused.
pub fn inside(root: &Path, p: &str) -> Result<PathBuf, String> {
    let p = p.trim();
    if p.is_empty() {
        return Err("an empty path".into());
    }
    let given = Path::new(p);
    let rel = if given.is_absolute() {
        given
            .strip_prefix(root)
            .map_err(|_| format!("{p} is outside the folder this session works in"))?
            .to_path_buf()
    } else {
        given.to_path_buf()
    };
    let mut out = root.to_path_buf();
    let mut depth = 0usize;
    for c in rel.components() {
        match c {
            Component::Normal(x) => {
                out.push(x);
                depth += 1;
            }
            Component::CurDir => {}
            Component::ParentDir if depth > 0 => {
                out.pop();
                depth -= 1;
            }
            _ => return Err(format!("{p} is outside the folder this session works in")),
        }
    }
    Ok(out)
}

fn strings(v: &Value, max: usize, what: &str) -> Result<Vec<String>, String> {
    let list: Vec<String> = v
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|x| x.as_str())
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect()
        })
        .unwrap_or_default();
    if list.len() > max {
        return Err(format!("at most {max} {what} per call"));
    }
    Ok(list)
}

/// What to launch: (program, its arguments, where it starts).
struct Launch {
    program: PathBuf,
    args: Vec<String>,
    cwd: PathBuf,
}

impl DebugTool {
    /// The test binary that has `name`, built in the sandbox, and the arguments that run only that test.
    fn test_launch(&self, root: &Path, name: &str, ctx: &ToolCtx) -> Result<Launch, String> {
        if !root.join("Cargo.toml").is_file() {
            return Err("`test` needs a Cargo project (a Cargo.toml in the folder); build the program and give `program`".into());
        }
        let mut build = crate::shellenv::command("cargo");
        build.args(["test", "--no-run", "--message-format=json"]);
        let out = run_process(self.wrapped(build), root, BUILD_TIMEOUT, ctx);
        if !out.ok() {
            let errs = tutor_eval::testbins::build_errors(&out.stdout);
            let why = if errs.trim().is_empty() {
                out.render()
            } else {
                errs
            };
            return Err(format!("the test binaries did not build:\n{why}"));
        }
        let bins = tutor_eval::testbins::parse_artifacts(&out.stdout);
        if bins.is_empty() {
            return Err("cargo built no test binary".into());
        }
        let mut lists = vec![];
        for (_, _, exe, _) in &bins {
            let mut c = Command::new(exe);
            c.args(["--list", "--format", "terse"]);
            let o = run_process(self.wrapped(c), root, LIST_TIMEOUT, ctx);
            lists.push(tutor_eval::testbins::parse_list(&o.stdout));
        }
        let (i, full) = dapprobe::pick_test(&lists, name)?;
        let (_, _, exe, cwd) = &bins[i];
        Ok(Launch {
            program: PathBuf::from(exe),
            args: tutor_eval::testbins::test_args(&full),
            cwd: if cwd.is_empty() {
                root.to_path_buf()
            } else {
                PathBuf::from(cwd)
            },
        })
    }

    fn program_launch(
        &self,
        root: &Path,
        program: &str,
        args: Vec<String>,
    ) -> Result<Launch, String> {
        let p = inside(root, program)?;
        let real = std::fs::canonicalize(&p).map_err(|_| {
            format!("{program} does not exist — build it first (`bash`), with debug info")
        })?;
        let real_root = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
        if !real.starts_with(&real_root) {
            return Err(format!(
                "{program} leads outside the folder this session works in"
            ));
        }
        if !real.is_file() {
            return Err(format!("{program} is not a file"));
        }
        Ok(Launch {
            program: p,
            args,
            cwd: root.to_path_buf(),
        })
    }

    fn go(&self, input: &Value, ctx: &ToolCtx) -> Result<(String, bool), String> {
        let root = ctx.root.as_path();
        let program = input["program"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let test = input["test"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let args = strings(&input["args"], 50, "arguments")?;
        let functions = strings(&input["functions"], MAX_FUNCTIONS, "function breakpoints")?;
        let expressions = strings(&input["expressions"], MAX_EXPRESSIONS, "expressions")?;
        let raw_bps = input["breakpoints"].as_array().cloned().unwrap_or_default();
        if raw_bps.len() > MAX_BREAKPOINTS {
            return Err(format!("at most {MAX_BREAKPOINTS} breakpoints per call"));
        }
        let mut breakpoints = vec![];
        for b in &raw_bps {
            let file = b["file"].as_str().unwrap_or_default();
            let line = b["line"].as_u64().unwrap_or(0);
            if line == 0 {
                return Err(format!("the breakpoint in {file} needs a line (1 or more)"));
            }
            let abs = inside(root, file)?;
            if !abs.is_file() {
                return Err(format!("{file} does not exist"));
            }
            let text = |k: &str| {
                b[k].as_str()
                    .map(String::from)
                    .filter(|s| !s.trim().is_empty())
            };
            breakpoints.push(Breakpoint {
                file: abs.display().to_string(),
                line: line as u32,
                condition: text("condition"),
                hit: text("hit"),
            });
        }
        if breakpoints.is_empty() && functions.is_empty() {
            return Err("give at least one breakpoint (`breakpoints` or `functions`): without one the program only runs".into());
        }
        let adapter = tutor_eval::dapc::find_adapter().ok_or(
            "no lldb-dap on this machine (LLVM's debug adapter): the person can install it; meanwhile debug with prints in a test",
        )?;
        let launch = match (program, test) {
            (Some(_), Some(_)) => return Err("give `program` or `test`, not both".into()),
            (None, None) => {
                return Err("give `program` (an executable) or `test` (a Rust test's name)".into())
            }
            (Some(p), None) => self.program_launch(root, p, args)?,
            (None, Some(t)) => {
                let mut l = self.test_launch(root, t, ctx)?;
                l.args.extend(args);
                l
            }
        };
        let spec = ProbeSpec {
            program: launch.program.display().to_string(),
            args: launch.args,
            cwd: launch.cwd.display().to_string(),
            breakpoints,
            functions,
            expressions,
            max_stops: input["max_stops"]
                .as_u64()
                .map(|n| n as u32)
                .unwrap_or(DEFAULT_STOPS),
            timeout: Duration::from_secs(
                input["timeout_secs"]
                    .as_u64()
                    .unwrap_or(DEFAULT_TIMEOUT)
                    .clamp(5, 300),
            ),
            project: Some(root.display().to_string()),
        };
        let mut cmd = crate::shellenv::command(&adapter.display().to_string());
        cmd.current_dir(root);
        let name = adapter
            .file_name()
            .map(|f| f.to_string_lossy().to_string())
            .unwrap_or_else(|| "lldb-dap".into());
        let report = dapprobe::probe(self.wrapped(cmd), &name, &spec, ctx.cancel.clone())?;
        let sandbox = if self.sandbox.is_some() {
            "sandbox: on (the project writable, no network)\n"
        } else {
            "sandbox: none on this machine\n"
        };
        let failed = matches!(report.end, End::Failed(_));
        Ok((
            format!(
                "{sandbox}{}",
                dapprobe::render(&report, root, &spec.program)
            ),
            failed,
        ))
    }
}

impl Tool for DebugTool {
    fn name(&self) -> &str {
        NAME
    }
    fn description(&self) -> &str {
        DESCRIPTION
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "test": {"type": "string", "description": "Rust: the test to run, its full name or the only end of it (cart::tests::total)"},
                "program": {"type": "string", "description": "an executable in the project, relative (target/debug/app), built with debug info"},
                "args": {"type": "array", "items": {"type": "string"}, "description": "the program's arguments (after the test's own)"},
                "breakpoints": {
                    "type": "array",
                    "maxItems": MAX_BREAKPOINTS,
                    "items": {
                        "type": "object",
                        "properties": {
                            "file": {"type": "string", "description": "relative to the project"},
                            "line": {"type": "integer", "minimum": 1},
                            "condition": {"type": "string", "description": "stop only when this expression is true"},
                            "hit": {"type": "string", "description": "stop on the n-th hit (e.g. 3)"}
                        },
                        "required": ["file", "line"],
                        "additionalProperties": false
                    }
                },
                "functions": {"type": "array", "items": {"type": "string"}, "maxItems": MAX_FUNCTIONS, "description": "function breakpoints (rust_panic: where a panic starts)"},
                "expressions": {"type": "array", "items": {"type": "string"}, "maxItems": MAX_EXPRESSIONS, "description": "evaluated in the stopped frame at each stop"},
                "max_stops": {"type": "integer", "minimum": 1, "maximum": dapprobe::MAX_STOPS, "description": "default 3"},
                "timeout_secs": {"type": "integer", "minimum": 5, "maximum": 300, "description": "the run is ended after this (default 60)"}
            },
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        false // runs the project's code
    }
    fn mutates_files(&self) -> bool {
        false // builds into target/ at most: no checkpoint
    }
    fn run(&self, input: &Value, ctx: &ToolCtx) -> ToolOutput {
        match self.go(input, ctx) {
            Ok((text, failed)) => ToolOutput {
                content: text,
                is_error: failed,
                images: vec![],
            },
            Err(e) => ToolOutput {
                content: e,
                is_error: true,
                images: vec![],
            },
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_stay_inside_the_folder() {
        let root = Path::new("/p");
        assert_eq!(inside(root, "src/m.rs").unwrap(), Path::new("/p/src/m.rs"));
        assert_eq!(inside(root, "./a/../b.rs").unwrap(), Path::new("/p/b.rs"));
        assert_eq!(
            inside(root, "/p/target/debug/x").unwrap(),
            Path::new("/p/target/debug/x")
        );
        assert!(inside(root, "../etc/passwd").is_err());
        assert!(inside(root, "a/../../x").is_err());
        assert!(inside(root, "/etc/passwd").is_err());
        assert!(inside(root, " ").is_err());
    }

    fn ctx(root: &Path) -> ToolCtx {
        ToolCtx {
            root: root.to_path_buf(),
            cancel: Arc::default(),
        }
    }

    #[test]
    fn what_it_refuses_before_running_anything() {
        let d = tempfile::tempdir().unwrap();
        std::fs::write(d.path().join("m.c"), "int main(){return 0;}\n").unwrap();
        let t = DebugTool::new(None);
        let run = |v: Value| t.run(&v, &ctx(d.path()));
        let no_bp = run(json!({"program": "m"}));
        assert!(
            no_bp.is_error && no_bp.content.contains("at least one breakpoint"),
            "{}",
            no_bp.content
        );
        let outside = run(json!({"program": "m", "breakpoints": [{"file": "../x.c", "line": 1}]}));
        assert!(
            outside.is_error && outside.content.contains("outside"),
            "{}",
            outside.content
        );
        let missing = run(json!({"program": "m", "breakpoints": [{"file": "nope.c", "line": 1}]}));
        assert!(
            missing.is_error && missing.content.contains("does not exist"),
            "{}",
            missing.content
        );
        if tutor_eval::dapc::find_adapter().is_some() {
            let both = run(
                json!({"program": "m", "test": "x", "breakpoints": [{"file": "m.c", "line": 1}]}),
            );
            assert!(both.content.contains("not both"), "{}", both.content);
            let unbuilt = run(
                json!({"program": "target/debug/m", "breakpoints": [{"file": "m.c", "line": 1}]}),
            );
            assert!(
                unbuilt.content.contains("build it first"),
                "{}",
                unbuilt.content
            );
            let not_cargo = run(json!({"test": "x", "breakpoints": [{"file": "m.c", "line": 1}]}));
            assert!(
                not_cargo.content.contains("needs a Cargo project"),
                "{}",
                not_cargo.content
            );
        }
    }

    /// The acceptance of A1: a real Cargo project with a bug, its failing test debugged by name inside the OS
    /// sandbox (when this machine has bubblewrap) — the stop at the conditional breakpoint shows the wrong
    /// value, and a panic breakpoint stops where the assertion fails. Skips without lldb-dap or cargo.
    #[test]
    fn a_rust_test_debugged_by_name_in_the_sandbox() {
        if tutor_eval::dapc::find_adapter().is_none() || !crate::shellenv::has("cargo") {
            eprintln!("skip: no lldb-dap or cargo");
            return;
        }
        // the fixture builds in its own `target/`: a `CARGO_TARGET_DIR` of whoever runs the tests points
        // outside its folder, where the sandbox (rightly) refuses to write. Without it, in a process of its own
        // (the environment is every test's)
        if std::env::var_os("CARGO_TARGET_DIR").is_some() {
            let o = Command::new(std::env::current_exe().unwrap())
                .args([
                    "--exact",
                    "debug_tool::tests::a_rust_test_debugged_by_name_in_the_sandbox",
                    "--nocapture",
                ])
                .env_remove("CARGO_TARGET_DIR")
                .output()
                .unwrap();
            let out = String::from_utf8_lossy(&o.stdout);
            assert!(
                o.status.success() && out.contains("1 passed"),
                "{out}\n{}",
                String::from_utf8_lossy(&o.stderr)
            );
            return;
        }
        let d = tempfile::tempdir().unwrap();
        let root = std::fs::canonicalize(d.path()).unwrap();
        std::fs::create_dir_all(root.join("src")).unwrap();
        std::fs::write(
            root.join("Cargo.toml"),
            "[package]\nname = \"shop\"\nversion = \"0.1.0\"\nedition = \"2021\"\n\n[dependencies]\n",
        )
        .unwrap();
        std::fs::write(
            root.join("src/lib.rs"),
            "pub fn total(prices: &[u32]) -> u32 {\n    let mut sum = 0;\n    for i in 1..prices.len() {\n        sum += prices[i];\n    }\n    sum\n}\n\n#[cfg(test)]\nmod tests {\n    #[test]\n    fn total_of_three() {\n        assert_eq!(super::total(&[5, 7, 9]), 21);\n    }\n}\n",
        )
        .unwrap();
        let spec = crate::codev_agent::StartSpec {
            root: root.display().to_string(),
            ..Default::default()
        };
        let (sandbox, _proxy) =
            crate::codev_agent::session_sandbox(&root, &root, &spec, &mut vec![], &mut vec![]);
        let t = DebugTool::new(sandbox.clone());
        let out = t.run(
            &json!({
                "test": "total_of_three",
                "breakpoints": [{"file": "src/lib.rs", "line": 4, "condition": "i == 1"}],
                "expressions": ["sum", "prices.data_ptr[0]"],
                "functions": ["rust_panic"],
                "max_stops": 2,
                "timeout_secs": 120
            }),
            &ctx(&root),
        );
        let c = &out.content;
        assert!(!out.is_error, "{c}");
        assert!(c.contains("src/lib.rs:4 ✓"), "{c}");
        // the first stop: the loop starts at 1, the first price was never added
        assert!(c.contains("── stop 1: breakpoint at"), "{c}");
        // Rust 1.101 names the type `usize` in the debug information; before, lldb said `unsigned long`
        assert!(
            ["usize", "unsigned long"]
                .iter()
                .any(|t| c.contains(&format!("  i: {t} = 1\n"))),
            "{c}"
        );
        assert!(c.contains("  sum: unsigned int = 0\n"), "{c}");
        assert!(
            c.contains("expressions:\n  sum = 0\n  prices.data_ptr[0] = 5\n"),
            "{c}"
        );
        // then the panic of the failed assertion, read in the test's own frame (the assertion's line)
        assert!(
            c.contains("── stop 2: breakpoint at __rustc::rust_panic"),
            "{c}"
        );
        assert!(c.contains("(frame #"), "{c}");
        assert!(
            c.contains("shop::tests::total_of_three  src/lib.rs:13"),
            "{c}"
        );
        assert!(
            c.starts_with(if sandbox.is_some() {
                "sandbox: on"
            } else {
                "sandbox: none"
            }),
            "{c}"
        );
    }
}
