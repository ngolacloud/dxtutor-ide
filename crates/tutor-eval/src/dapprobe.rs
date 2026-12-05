//! A1 — the Co-Dev's debugger: one run of a program under the real adapter (`lldb-dap`), read.
//!
//! The model gives the program (or one Rust test), the breakpoints (with a condition or a hit count),
//! function breakpoints (`rust_panic` stops at a panic) and expressions; [`probe`] launches it, lets it
//! run, and at each stop — up to `max_stops` — keeps where it stopped, the stack, the locals (one level
//! of children) and the expressions, then ends the program. A run that goes past its time, or that the
//! person cancels, is ended too. [`render`] writes the report for the model, with the project's paths
//! relative. Nothing is simulated: the adapter is the same `dapc` session the human's debugger uses,
//! started from a command the caller gives — in the IDE, `lldb-dap` inside the session's OS sandbox.

use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::dapc::{BreakpointSpec, DapSession, OnOutput};

/// At most this many stops in one run.
pub const MAX_STOPS: u32 = 10;
/// Frames kept per stop: the top ones, then the project's further down (where a panic in the library came from).
const FRAMES: usize = 8;
const PROJECT_FRAMES: usize = 6;
/// Locals kept per stop, and children of each.
const LOCALS: usize = 40;
const CHILDREN: usize = 12;
/// A value longer than this is cut.
const VALUE_CHARS: usize = 200;
/// The program's output kept (its end).
const OUTPUT_KEPT: usize = 64 * 1024;
const OUTPUT_SHOWN: usize = 4000;

/// One breakpoint: an absolute file, a line, and when to stop.
#[derive(Debug, Clone, PartialEq)]
pub struct Breakpoint {
    pub file: String,
    pub line: u32,
    pub condition: Option<String>,
    pub hit: Option<String>,
}

/// What to run and what to read.
#[derive(Debug, Clone)]
pub struct ProbeSpec {
    pub program: String,
    pub args: Vec<String>,
    pub cwd: String,
    pub breakpoints: Vec<Breakpoint>,
    pub functions: Vec<String>,
    pub expressions: Vec<String>,
    pub max_stops: u32,
    pub timeout: Duration,
    /// The project's folder: at a stop outside it (a panic in the library), the locals and expressions are
    /// read in the first frame inside it — the IDE debugger's «Just My Code» — and its frames stay in the stack.
    pub project: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct BreakpointResult {
    pub file: String,
    pub line: u32,
    pub verified: bool,
    pub message: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Frame {
    pub level: u32,
    pub func: String,
    pub file: String,
    pub line: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Var {
    pub name: String,
    pub ty: String,
    pub value: String,
    pub children: Vec<Var>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Stop {
    pub reason: String,
    pub description: Option<String>,
    pub frames: Vec<Frame>,
    /// the frame the locals and expressions were read in (0 unless the stop was outside the project)
    pub frame: u32,
    pub locals: Vec<Var>,
    /// (expression, value or the adapter's error)
    pub expressions: Vec<(String, Result<String, String>)>,
}

/// How the run ended.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub enum End {
    Exited(Option<i32>),
    /// `max_stops` reached: the program was ended
    MaxStops,
    TimedOut(u64),
    Cancelled,
    /// the adapter went away or answered with an error
    Failed(String),
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Report {
    pub adapter: String,
    pub breakpoints: Vec<BreakpointResult>,
    pub functions: Option<usize>,
    pub stops: Vec<Stop>,
    pub end: End,
    pub output: String,
}

fn cut(s: &str, max: usize) -> String {
    let s = s.trim();
    if s.chars().count() <= max {
        return s.to_string();
    }
    let head: String = s.chars().take(max).collect();
    format!("{head}…")
}

fn tail(s: &str, max: usize) -> String {
    let n = s.chars().count();
    if n <= max {
        return s.to_string();
    }
    let t: String = s.chars().skip(n - max).collect();
    format!("…{t}")
}

/// The breakpoints of each file, in the order the files first appear.
fn by_file(bps: &[Breakpoint]) -> Vec<(String, Vec<BreakpointSpec>)> {
    let mut out: Vec<(String, Vec<BreakpointSpec>)> = vec![];
    for b in bps {
        let spec = BreakpointSpec {
            line: b.line,
            condition: b.condition.clone().filter(|c| !c.trim().is_empty()),
            hit_condition: b.hit.clone().filter(|c| !c.trim().is_empty()),
            log_message: None,
        };
        match out.iter_mut().find(|(f, _)| *f == b.file) {
            Some((_, v)) => v.push(spec),
            None => out.push((b.file.clone(), vec![spec])),
        }
    }
    out
}

/// The frames kept and the one to read: the top [`FRAMES`], then up to [`PROJECT_FRAMES`] of the project's below
/// them; the first frame inside the project (or 0).
fn pick_frames(all: Vec<Frame>, project: Option<&str>) -> (Vec<Frame>, u32) {
    let mine = |f: &Frame| {
        project.is_some_and(|p| {
            !p.is_empty() && !f.file.is_empty() && Path::new(&f.file).starts_with(p)
        })
    };
    let focus = all.iter().find(|f| mine(f)).map(|f| f.level).unwrap_or(0);
    let mut kept: Vec<Frame> = all.iter().take(FRAMES).cloned().collect();
    kept.extend(
        all.iter()
            .skip(FRAMES)
            .filter(|f| mine(f))
            .take(PROJECT_FRAMES)
            .cloned(),
    );
    (kept, focus)
}

fn read_stop(
    s: &DapSession,
    reason: &str,
    description: Option<String>,
    exprs: &[String],
    project: Option<&str>,
) -> Stop {
    let all = s
        .stack(None)
        .unwrap_or_default()
        .into_iter()
        .map(|f| Frame {
            level: f.level,
            func: f.func,
            file: f.file,
            line: f.line,
        })
        .collect();
    let (frames, frame) = pick_frames(all, project);
    let locals = s
        .locals(frame)
        .unwrap_or_default()
        .into_iter()
        .take(LOCALS)
        .map(|v| {
            let children = if v.reference > 0 {
                s.variables(frame, Some(v.reference))
                    .unwrap_or_default()
                    .into_iter()
                    .take(CHILDREN)
                    .map(|c| Var {
                        name: c.name,
                        ty: c.ty,
                        value: cut(&c.value, VALUE_CHARS),
                        children: vec![],
                    })
                    .collect()
            } else {
                vec![]
            };
            Var {
                name: v.name,
                ty: v.ty,
                value: cut(&v.value, VALUE_CHARS),
                children,
            }
        })
        .collect();
    let expressions = exprs
        .iter()
        .map(|e| {
            let r = s
                .evaluate(e, frame)
                .map(|v| cut(&v.value, VALUE_CHARS))
                .map_err(|x| cut(&x, VALUE_CHARS));
            (e.clone(), r)
        })
        .collect();
    Stop {
        reason: reason.to_string(),
        description,
        frames,
        frame,
        locals,
        expressions,
    }
}

/// One run of `spec.program` under the adapter that `adapter` starts (named `name`). `cancel` ends it early.
pub fn probe(
    adapter: Command,
    name: &str,
    spec: &ProbeSpec,
    cancel: Arc<AtomicBool>,
) -> Result<Report, String> {
    let output = Arc::new(Mutex::new(String::new()));
    let on_output: OnOutput = {
        let output = output.clone();
        Arc::new(move |category: &str, text: &str| {
            if !matches!(category, "stdout" | "stderr") {
                return;
            }
            if let Ok(mut o) = output.lock() {
                o.push_str(text);
                if o.len() > OUTPUT_KEPT {
                    let cut_at = o.len() - OUTPUT_KEPT / 2;
                    let at = (cut_at..o.len())
                        .find(|i| o.is_char_boundary(*i))
                        .unwrap_or(o.len());
                    o.drain(..at);
                }
            }
        })
    };
    let s = Arc::new(DapSession::launch_command(
        adapter,
        name.to_string(),
        &spec.program,
        &spec.args,
        &spec.cwd,
        Some(on_output),
    )?);
    let mut breakpoints = vec![];
    for (file, specs) in by_file(&spec.breakpoints) {
        match s.set_breakpoints(&file, &specs) {
            Ok(states) => {
                for (i, st) in states.into_iter().enumerate() {
                    breakpoints.push(BreakpointResult {
                        file: file.clone(),
                        line: specs.get(i).map(|b| b.line).unwrap_or(st.line),
                        verified: st.verified,
                        message: st.message,
                    });
                }
            }
            Err(e) => {
                for b in &specs {
                    breakpoints.push(BreakpointResult {
                        file: file.clone(),
                        line: b.line,
                        verified: false,
                        message: Some(e.clone()),
                    });
                }
            }
        }
    }
    let functions = if spec.functions.is_empty() {
        None
    } else {
        s.set_function_breakpoints(&spec.functions).ok()
    };

    // the watchdog: past the time, or cancelled, the adapter is stopped (the call waiting returns)
    let done = Arc::new(AtomicBool::new(false));
    let why: Arc<Mutex<Option<End>>> = Arc::default();
    let watchdog = {
        let (s, done, why, cancel) = (s.clone(), done.clone(), why.clone(), cancel.clone());
        let timeout = spec.timeout;
        std::thread::spawn(move || {
            let start = Instant::now();
            while !done.load(Ordering::SeqCst) {
                let end = if cancel.load(Ordering::SeqCst) {
                    Some(End::Cancelled)
                } else if start.elapsed() >= timeout {
                    Some(End::TimedOut(timeout.as_secs()))
                } else {
                    None
                };
                if let Some(e) = end {
                    if let Ok(mut w) = why.lock() {
                        *w = Some(e);
                    }
                    s.stop();
                    return;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        })
    };

    let max = spec.max_stops.clamp(1, MAX_STOPS) as usize;
    let mut stops = vec![];
    let mut next = s.run();
    let end = loop {
        let forced = why.lock().ok().and_then(|w| w.clone());
        match next {
            _ if forced.is_some() => break forced.unwrap_or(End::Cancelled),
            Err(e) => break End::Failed(e),
            Ok(st) if st.exited => break End::Exited(st.exit_code),
            Ok(st) => {
                stops.push(read_stop(
                    &s,
                    &st.reason,
                    st.description,
                    &spec.expressions,
                    spec.project.as_deref(),
                ));
                if stops.len() >= max {
                    break End::MaxStops;
                }
                next = s.cont();
            }
        }
    };
    done.store(true, Ordering::SeqCst);
    s.stop();
    let _ = watchdog.join();
    let output = output.lock().map(|o| o.clone()).unwrap_or_default();
    Ok(Report {
        adapter: name.to_string(),
        breakpoints,
        functions,
        stops,
        end,
        output,
    })
}

/// A path for the model: relative when it is under `root`.
fn rel(root: &Path, p: &str) -> String {
    Path::new(p)
        .strip_prefix(root)
        .map(|r| r.display().to_string())
        .unwrap_or_else(|_| p.to_string())
}

fn var_line(out: &mut String, indent: &str, v: &Var) {
    let ty = if v.ty.is_empty() {
        String::new()
    } else {
        format!(": {}", v.ty)
    };
    let value = if v.value.is_empty() {
        String::new()
    } else {
        format!(" = {}", v.value)
    };
    out.push_str(&format!("{indent}{}{ty}{value}\n", v.name));
}

/// The report as the model reads it.
pub fn render(r: &Report, root: &Path, program: &str) -> String {
    let mut out = format!("debugger: {} · program {}\n", r.adapter, rel(root, program));
    if !r.breakpoints.is_empty() {
        let list: Vec<String> = r
            .breakpoints
            .iter()
            .map(|b| {
                let at = format!("{}:{}", rel(root, &b.file), b.line);
                match (&b.verified, &b.message) {
                    (true, _) => format!("{at} ✓"),
                    (false, Some(m)) => format!("{at} ✗ ({})", cut(m, 120)),
                    (false, None) => format!("{at} ✗ (no code at this line)"),
                }
            })
            .collect();
        out.push_str(&format!("breakpoints: {}\n", list.join(", ")));
    }
    if let Some(n) = r.functions {
        out.push_str(&format!("function breakpoints set: {n}\n"));
    }
    for (i, st) in r.stops.iter().enumerate() {
        let top = st.frames.first();
        let at = top
            .map(|f| {
                if f.file.is_empty() {
                    f.func.clone()
                } else {
                    format!("{} ({}:{})", f.func, rel(root, &f.file), f.line)
                }
            })
            .unwrap_or_else(|| "?".into());
        out.push_str(&format!("── stop {}: {} at {at}\n", i + 1, st.reason));
        if let Some(d) = st.description.as_deref().filter(|d| !d.trim().is_empty()) {
            out.push_str(&format!("   {}\n", cut(d, 300)));
        }
        out.push_str("stack:\n");
        let mut last: Option<u32> = None;
        for f in &st.frames {
            if last.is_some_and(|l| f.level > l + 1) {
                out.push_str("  …\n");
            }
            last = Some(f.level);
            let at = if f.file.is_empty() {
                String::new()
            } else {
                format!("  {}:{}", rel(root, &f.file), f.line)
            };
            out.push_str(&format!("  #{} {}{at}\n", f.level, f.func));
        }
        let in_frame = if st.frame > 0 {
            let name = st
                .frames
                .iter()
                .find(|f| f.level == st.frame)
                .map(|f| f.func.as_str())
                .unwrap_or("");
            format!(" (frame #{} {name}: the first in the project)", st.frame)
        } else {
            String::new()
        };
        if !st.locals.is_empty() {
            out.push_str(&format!("locals{in_frame}:\n"));
            for v in &st.locals {
                var_line(&mut out, "  ", v);
                for c in &v.children {
                    var_line(&mut out, "    ", c);
                }
            }
        }
        if !st.expressions.is_empty() {
            out.push_str(&format!("expressions{in_frame}:\n"));
            for (e, v) in &st.expressions {
                match v {
                    Ok(v) => out.push_str(&format!("  {e} = {v}\n")),
                    Err(x) => out.push_str(&format!("  {e} → error: {x}\n")),
                }
            }
        }
    }
    if r.stops.is_empty() {
        out.push_str("── no stop: no breakpoint was hit\n");
    }
    out.push_str(&match &r.end {
        End::Exited(Some(c)) => format!("end: the program exited with code {c}\n"),
        End::Exited(None) => "end: the program ended\n".to_string(),
        End::MaxStops => "end: max_stops reached — the program was ended (ask for more stops, or move the breakpoints)\n".to_string(),
        End::TimedOut(s) => format!("end: still running after {s} s — the program was ended (a loop that never ends, or waiting for input?)\n"),
        End::Cancelled => "end: cancelled by the person\n".to_string(),
        End::Failed(e) => format!("end: the debugger failed — {}\n", cut(e, 300)),
    });
    if !r.output.trim().is_empty() {
        out.push_str(&format!(
            "program output (its end):\n{}\n",
            tail(r.output.trim_end(), OUTPUT_SHOWN)
        ));
    }
    out
}

/// The test a name picks among the binaries' lists (`(binary index, full name)`): the exact name, or the
/// only one that ends with `::<name>`. `Err` says why not (none, or which ones).
pub fn pick_test(lists: &[Vec<String>], name: &str) -> Result<(usize, String), String> {
    let name = name.trim();
    if name.is_empty() {
        return Err("give the test's name".into());
    }
    let exact: Vec<(usize, &String)> = lists
        .iter()
        .enumerate()
        .flat_map(|(i, l)| l.iter().map(move |t| (i, t)))
        .filter(|(_, t)| t.as_str() == name)
        .collect();
    if exact.len() == 1 {
        return Ok((exact[0].0, exact[0].1.clone()));
    }
    let suffix = format!("::{name}");
    let ends: Vec<(usize, &String)> = lists
        .iter()
        .enumerate()
        .flat_map(|(i, l)| l.iter().map(move |t| (i, t)))
        .filter(|(_, t)| t.ends_with(&suffix))
        .collect();
    match (exact.len(), ends.len()) {
        (0, 1) => Ok((ends[0].0, ends[0].1.clone())),
        (0, 0) => {
            let total: usize = lists.iter().map(|l| l.len()).sum();
            Err(format!(
                "no test is called «{name}» (of {total} in the project's test binaries)"
            ))
        }
        _ => {
            let mut all: Vec<&str> = exact
                .iter()
                .chain(ends.iter())
                .map(|(_, t)| t.as_str())
                .collect();
            all.dedup();
            let more = all.len().saturating_sub(10);
            let shown = all.into_iter().take(10).collect::<Vec<_>>().join(", ");
            Err(format!(
                "«{name}» names more than one test: {shown}{} — give the full name",
                if more > 0 {
                    format!(" and {more} more")
                } else {
                    String::new()
                }
            ))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn breakpoints_go_per_file_in_order() {
        let b = |f: &str, l: u32, c: Option<&str>| Breakpoint {
            file: f.into(),
            line: l,
            condition: c.map(String::from),
            hit: None,
        };
        let g = by_file(&[
            b("/a.rs", 3, None),
            b("/b.rs", 1, Some(" ")),
            b("/a.rs", 9, Some("x > 2")),
        ]);
        assert_eq!(g.len(), 2);
        assert_eq!(g[0].0, "/a.rs");
        assert_eq!(g[0].1.iter().map(|s| s.line).collect::<Vec<_>>(), [3, 9]);
        assert_eq!(g[0].1[1].condition.as_deref(), Some("x > 2"));
        // an empty condition is none
        assert_eq!(g[1].1[0].condition, None);
    }

    #[test]
    fn a_test_is_picked_by_its_full_name_or_its_only_end() {
        let lists = vec![
            vec![
                "cart::tests::total".to_string(),
                "cart::tests::empty".into(),
            ],
            vec!["api::total".to_string(), "it_works".into()],
        ];
        assert_eq!(
            pick_test(&lists, "it_works").unwrap(),
            (1, "it_works".into())
        );
        assert_eq!(
            pick_test(&lists, "empty").unwrap(),
            (0, "cart::tests::empty".into())
        );
        assert_eq!(
            pick_test(&lists, "tests::total").unwrap(),
            (0, "cart::tests::total".into())
        );
        let e = pick_test(&lists, "total").unwrap_err();
        assert!(
            e.contains("cart::tests::total") && e.contains("api::total"),
            "{e}"
        );
        assert!(pick_test(&lists, "nope").unwrap_err().contains("of 4"));
        assert!(pick_test(&lists, " ").is_err());
    }

    #[test]
    fn a_stop_in_the_library_is_read_in_the_projects_first_frame() {
        let f = |level: u32, file: &str| Frame {
            level,
            func: format!("f{level}"),
            file: file.into(),
            line: 1,
        };
        let mut all: Vec<Frame> = (0..20)
            .map(|l| f(l, "/rustc/x/library/std/src/panicking.rs"))
            .collect();
        all[10] = f(10, "/p/src/lib.rs");
        all[11] = f(11, "/p/src/lib.rs");
        let (kept, focus) = pick_frames(all.clone(), Some("/p"));
        assert_eq!(focus, 10);
        assert_eq!(
            kept.iter().map(|f| f.level).collect::<Vec<_>>(),
            [0, 1, 2, 3, 4, 5, 6, 7, 10, 11]
        );
        // no project, or a stop in it: frame 0
        assert_eq!(pick_frames(all.clone(), None).1, 0);
        all[0] = f(0, "/p/src/lib.rs");
        assert_eq!(pick_frames(all, Some("/p")).1, 0);
        // the report says where the locals come from, and the gap in the stack
        let r = Report {
            adapter: "lldb-dap".into(),
            breakpoints: vec![],
            functions: Some(1),
            stops: vec![Stop {
                reason: "breakpoint".into(),
                description: None,
                frames: vec![f(0, ""), f(10, "/p/src/lib.rs")],
                frame: 10,
                locals: vec![],
                expressions: vec![("sum".into(), Ok("16".into()))],
            }],
            end: End::MaxStops,
            output: String::new(),
        };
        let t = render(&r, Path::new("/p"), "/p/t");
        assert!(t.contains("  #0 f0\n  …\n  #10 f10  src/lib.rs:1\n"), "{t}");
        assert!(
            t.contains("expressions (frame #10 f10: the first in the project):\n  sum = 16"),
            "{t}"
        );
    }

    #[test]
    fn the_report_reads_with_relative_paths_and_says_how_it_ended() {
        let r = Report {
            adapter: "lldb-dap".into(),
            breakpoints: vec![
                BreakpointResult {
                    file: "/p/src/m.rs".into(),
                    line: 2,
                    verified: true,
                    message: None,
                },
                BreakpointResult {
                    file: "/p/src/m.rs".into(),
                    line: 99,
                    verified: false,
                    message: None,
                },
            ],
            functions: Some(1),
            stops: vec![Stop {
                reason: "breakpoint".into(),
                description: Some("breakpoint 1.1".into()),
                frames: vec![
                    Frame {
                        level: 0,
                        func: "m::sq".into(),
                        file: "/p/src/m.rs".into(),
                        line: 2,
                    },
                    Frame {
                        level: 1,
                        func: "__libc_start_main".into(),
                        file: String::new(),
                        line: 0,
                    },
                ],
                frame: 0,
                locals: vec![Var {
                    name: "v".into(),
                    ty: "Vec<i32>".into(),
                    value: "size=1".into(),
                    children: vec![Var {
                        name: "[0]".into(),
                        ty: "i32".into(),
                        value: "7".into(),
                        children: vec![],
                    }],
                }],
                expressions: vec![
                    ("x*x".into(), Ok("4".into())),
                    ("nope".into(), Err("no such".into())),
                ],
            }],
            end: End::TimedOut(30),
            output: "hello\n".into(),
        };
        let t = render(&r, Path::new("/p"), "/p/target/debug/m");
        assert!(t.contains("program target/debug/m"), "{t}");
        assert!(
            t.contains("src/m.rs:2 ✓, src/m.rs:99 ✗ (no code at this line)"),
            "{t}"
        );
        assert!(
            t.contains("── stop 1: breakpoint at m::sq (src/m.rs:2)"),
            "{t}"
        );
        assert!(t.contains("  #1 __libc_start_main\n"), "{t}");
        assert!(
            t.contains("  v: Vec<i32> = size=1\n    [0]: i32 = 7\n"),
            "{t}"
        );
        assert!(t.contains("  x*x = 4\n  nope → error: no such\n"), "{t}");
        assert!(t.contains("still running after 30 s"), "{t}");
        assert!(t.contains("program output (its end):\nhello"), "{t}");
        assert_eq!(cut(&"x".repeat(300), 10), format!("{}…", "x".repeat(10)));
    }

    /// The real adapter with a C program: a conditional breakpoint, the locals and an expression at each
    /// stop, `max_stops`, and a program that never ends ended by the time limit. Skips without lldb-dap or cc.
    #[test]
    fn a_real_run_under_lldb_dap() {
        let Some(adapter) = crate::dapc::find_adapter() else {
            eprintln!("skip: no lldb-dap");
            return;
        };
        let d = tempfile::tempdir().unwrap();
        let src = d.path().join("m.c");
        std::fs::write(
            &src,
            "#include <stdio.h>\nint sq(int x){int y=x*x;\nreturn y;}\nint main(int c, char **v){int s=0; for(int i=0;i<5;i++) s+=sq(i);\nprintf(\"sum %d\\n\",s);\nif (c > 1) for(;;){}\nreturn 3;}\n",
        )
        .unwrap();
        let exe = d.path().join("m");
        let built = Command::new("cc")
            .args(["-g", "-O0", "-o"])
            .arg(&exe)
            .arg(&src)
            .status();
        if !built.map(|s| s.success()).unwrap_or(false) {
            eprintln!("skip: no cc");
            return;
        }
        let spec = |args: Vec<String>, max_stops: u32, timeout: u64| ProbeSpec {
            program: exe.display().to_string(),
            args,
            cwd: d.path().display().to_string(),
            breakpoints: vec![Breakpoint {
                file: src.display().to_string(),
                line: 3,
                condition: Some("x >= 2".into()),
                hit: None,
            }],
            functions: vec![],
            expressions: vec!["x * 10".into()],
            max_stops,
            timeout: Duration::from_secs(timeout),
            project: Some(d.path().display().to_string()),
        };
        let r = probe(
            Command::new(&adapter),
            "lldb-dap",
            &spec(vec![], 2, 60),
            Arc::default(),
        )
        .unwrap();
        assert!(r.breakpoints[0].verified, "{r:?}");
        assert_eq!(r.stops.len(), 2, "{r:?}");
        assert_eq!(r.end, End::MaxStops);
        let first = &r.stops[0];
        assert_eq!(first.frames[0].func.split('(').next().unwrap().trim(), "sq");
        assert_eq!(first.frames[0].line, 3);
        let x = first.locals.iter().find(|v| v.name == "x").expect("x");
        assert_eq!(x.value, "2");
        assert_eq!(first.expressions[0].1.as_deref(), Ok("20"));
        assert_eq!(
            r.stops[1]
                .locals
                .iter()
                .find(|v| v.name == "x")
                .unwrap()
                .value,
            "3"
        );
        let t = render(&r, d.path(), &spec(vec![], 2, 60).program);
        assert!(t.contains("m.c:3 ✓"), "{t}");

        // all the stops, then the program's own end and output
        let r = probe(
            Command::new(&adapter),
            "lldb-dap",
            &spec(vec![], 10, 60),
            Arc::default(),
        )
        .unwrap();
        assert_eq!(r.stops.len(), 3, "{r:?}");
        assert_eq!(r.end, End::Exited(Some(3)));
        assert!(r.output.contains("sum 30"), "{r:?}");

        // a program that never ends: ended by the time limit
        let mut never = spec(vec!["loop".into()], 10, 4);
        never.breakpoints.clear();
        let t0 = Instant::now();
        let r = probe(Command::new(&adapter), "lldb-dap", &never, Arc::default()).unwrap();
        assert_eq!(r.end, End::TimedOut(4), "{r:?}");
        assert!(t0.elapsed() < Duration::from_secs(20));
    }
}
