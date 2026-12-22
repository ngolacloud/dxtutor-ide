//! The latencies of a project's benchmarks (ADR-0018 G8), read from what each tool writes:
//!
//! | tool      | how it runs                                    | what is read                                  |
//! |-----------|------------------------------------------------|-----------------------------------------------|
//! | criterion | `cargo bench --workspace --bench '*'`          | `target/criterion/**/new/estimates.json`      |
//! | go        | `go test -run ^$ -bench . -benchmem ./...`     | the `Benchmark…` lines                        |
//! | k6        | `k6 run --summary-export=<tmp> <script>`       | the exported summary (`http_req_duration`)    |
//!
//! A k6 script sends load to the addresses written in it: each one is a runner of its own, which only runs when asked
//! for (`Scope::Bench`), and the page asks the person first.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant, SystemTime};

use serde::Serialize;
use serde_json::Value;

use super::{base_env, clip, fail, read, Runner, RunnerKind, TestRunReport, MAX_OUTPUT};
use crate::runner::run_guarded;

/// Benchmarks repeat on purpose: more than a test run gets.
const BENCH_TIMEOUT: Duration = Duration::from_secs(1800);

/// One measured benchmark. Times in nanoseconds.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bench {
    pub name: String,
    /// The Go package, or the k6 script.
    pub suite: String,
    /// The time of one iteration (of one request, for k6).
    pub ns: f64,
    /// The confidence interval criterion gives.
    pub low: Option<f64>,
    pub high: Option<f64>,
    pub p95: Option<f64>,
    pub bytes: Option<f64>,
    pub allocs: Option<f64>,
    /// Percent against the run before, when the tool compares them itself (criterion).
    pub change: Option<f64>,
}

impl Bench {
    fn new(name: &str, suite: &str, ns: f64) -> Self {
        Bench {
            name: name.into(),
            suite: suite.into(),
            ns,
            low: None,
            high: None,
            p95: None,
            bytes: None,
            allocs: None,
            change: None,
        }
    }
}

// ───── detection ─────

/// The project's files, new ones included, ignored ones not.
pub(super) fn files(root: &Path) -> Vec<String> {
    let git = Command::new("git")
        .args([
            "ls-files",
            "-z",
            "--cached",
            "--others",
            "--exclude-standard",
        ])
        .current_dir(root)
        .output();
    match git {
        Ok(o) if o.status.success() => String::from_utf8_lossy(&o.stdout)
            .split('\0')
            .filter(|s| !s.is_empty())
            .map(String::from)
            .collect(),
        _ => crate::onboard::files(root).0,
    }
}

/// Marks the cargo and go runners that have benchmarks, and adds the k6 scripts.
pub(super) fn detect(root: &Path, files: &[String], runners: &mut Vec<Runner>) {
    let small = |f: &str| {
        let p = root.join(f);
        if std::fs::metadata(&p).is_ok_and(|m| m.len() < 256 * 1024) {
            read(&p)
        } else {
            String::new()
        }
    };
    for r in runners.iter_mut().filter(|r| r.available) {
        let mut own = files
            .iter()
            .filter(|f| r.dir == "." || f.starts_with(&format!("{}/", r.dir)));
        r.benches = match r.kind {
            RunnerKind::Cargo => own.any(|f| {
                (f.starts_with("benches/") || f.contains("/benches/")) && f.ends_with(".rs")
                    || (f == "Cargo.toml" || f.ends_with("/Cargo.toml"))
                        && small(f).contains("[[bench]]")
            }),
            RunnerKind::Go => {
                own.any(|f| f.ends_with("_test.go") && small(f).contains("\nfunc Benchmark"))
            }
            _ => false,
        };
    }
    let k6 = super::on_path("k6");
    for f in files
        .iter()
        .filter(|f| f.ends_with(".js") || f.ends_with(".ts"))
        .take(4000)
    {
        let text = small(f);
        if !["'k6'", "\"k6\"", "'k6/", "\"k6/"]
            .iter()
            .any(|m| text.contains(m))
            || !text.contains("export default")
        {
            continue;
        }
        runners.push(Runner {
            id: format!("k6:{f}"),
            kind: RunnerKind::K6,
            dir: f.clone(),
            command: format!("k6 run {f}"),
            available: k6,
            reason: if k6 {
                String::new()
            } else {
                "k6 is not installed".into()
            },
            coverage_missing: "a load test measures no coverage".into(),
            benches: k6,
            addresses: addresses(&text),
            tags: vec![],
        });
    }
}

/// The addresses written in a script (what it will load), without paths or credentials.
fn addresses(text: &str) -> Vec<String> {
    let mut v: Vec<String> = vec![];
    for scheme in ["http://", "https://", "ws://", "wss://"] {
        for (i, _) in text.match_indices(scheme) {
            // `ws://` is not the tail of another word
            if text[..i].ends_with(|c: char| c.is_ascii_alphanumeric()) {
                continue;
            }
            let host: String = text[i + scheme.len()..]
                .chars()
                .take_while(|c| !"/\"'`?# \t\r\n\\),;".contains(*c))
                .collect();
            let host = host.rsplit('@').next().unwrap_or("");
            if !host.is_empty() {
                v.push(format!("{scheme}{host}"));
            }
        }
    }
    v.sort();
    v.dedup();
    v
}

// ───── parsers (pure) ─────

/// `BenchmarkX/sub-8  1000  123.4 ns/op  16 B/op  1 allocs/op`, after the `pkg:` line of its package.
pub fn parse_go_bench(text: &str) -> Vec<Bench> {
    let mut pkg = "";
    let mut out = vec![];
    for l in text.lines() {
        if let Some(p) = l.strip_prefix("pkg: ") {
            pkg = p.trim();
            continue;
        }
        let w: Vec<&str> = l.split_whitespace().collect();
        if !l.starts_with("Benchmark") || w.len() < 4 {
            continue;
        }
        let of = |unit: &str| {
            w.windows(2)
                .find(|p| p[1] == unit)
                .and_then(|p| p[0].parse::<f64>().ok())
        };
        let Some(ns) = of("ns/op") else { continue };
        // the `-8` at the end is how many processors ran it
        let name = match w[0].rsplit_once('-') {
            Some((n, p)) if p.bytes().all(|b| b.is_ascii_digit()) => n,
            _ => w[0],
        };
        let mut b = Bench::new(name.trim_start_matches("Benchmark"), pkg, ns);
        b.bytes = of("B/op");
        b.allocs = of("allocs/op");
        out.push(b);
    }
    out
}

/// One criterion benchmark from its files; `change` is its comparison with the run before, if it made one.
pub fn parse_criterion(benchmark: &str, estimates: &str, change: Option<&str>) -> Option<Bench> {
    let id: Value = serde_json::from_str(benchmark).ok()?;
    let e: Value = serde_json::from_str(estimates).ok()?;
    // what criterion prints: the slope when it has one, else the mean
    let t = Some(&e["slope"])
        .filter(|s| s.is_object())
        .unwrap_or(&e["mean"]);
    let mut b = Bench::new(id["full_id"].as_str()?, "", t["point_estimate"].as_f64()?);
    b.low = t["confidence_interval"]["lower_bound"].as_f64();
    b.high = t["confidence_interval"]["upper_bound"].as_f64();
    b.change = change
        .and_then(|c| serde_json::from_str::<Value>(c).ok())
        .and_then(|c| c["mean"]["point_estimate"].as_f64())
        .map(|r| r * 100.0);
    Some(b)
}

/// k6's exported summary: the time of the requests, whole and by the tags the script sets thresholds on.
pub fn parse_k6(json: &str, script: &str) -> Vec<Bench> {
    let v: Value = serde_json::from_str(json).unwrap_or_default();
    let ms = |m: &Value, k: &str| m[k].as_f64().map(|x| x * 1e6);
    v["metrics"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(k, _)| {
            (k.starts_with("http_req_duration") || k.starts_with("grpc_req_duration"))
                && !k.contains("expected_response")
        })
        .filter_map(|(k, m)| {
            let mut b = Bench::new(k, script, ms(m, "avg")?);
            b.p95 = ms(m, "p(95)");
            Some(b)
        })
        .collect()
}

// ───── running ─────

fn criterion_dir(dir: &Path) -> Option<PathBuf> {
    let mut c = Command::new("cargo");
    c.args(["metadata", "--no-deps", "--format-version", "1"])
        .current_dir(dir);
    base_env(&mut c, RunnerKind::Cargo);
    let o = c.output().ok()?;
    let v: Value = serde_json::from_slice(&o.stdout).ok()?;
    Some(Path::new(v["target_directory"].as_str()?).join("criterion"))
}

/// The benchmarks criterion wrote since `since`: a `new/` folder is one of them.
fn read_criterion(dir: &Path, since: SystemTime, out: &mut Vec<Bench>) {
    let fresh = |p: &Path| {
        std::fs::metadata(p)
            .and_then(|m| m.modified())
            .is_ok_and(|t| t >= since)
    };
    let est = dir.join("new/estimates.json");
    if fresh(&est) {
        let ch = dir.join("change/estimates.json");
        let ch = fresh(&ch).then(|| read(&ch));
        out.extend(parse_criterion(
            &read(&dir.join("new/benchmark.json")),
            &read(&est),
            ch.as_deref(),
        ));
        return;
    }
    for e in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        if e.path().is_dir() {
            read_criterion(&e.path(), since, out);
        }
    }
}

pub(super) fn run(root: &Path, r: &Runner) -> TestRunReport {
    let scratch = match tempfile::tempdir() {
        Ok(d) => d,
        Err(e) => return fail(r, String::new(), format!("scratch: {e}")),
    };
    let summary = scratch.path().join("k6.json");
    let k6 = r.kind == RunnerKind::K6;
    let dir = if r.dir == "." || k6 {
        root.to_path_buf()
    } else {
        root.join(&r.dir)
    };
    let (prog, args): (&str, Vec<String>) = match r.kind {
        RunnerKind::Cargo => (
            "cargo",
            ["bench", "--workspace", "--bench", "*"]
                .map(String::from)
                .to_vec(),
        ),
        RunnerKind::Go => (
            "go",
            ["test", "-run", "^$", "-bench", ".", "-benchmem", "./..."]
                .map(String::from)
                .to_vec(),
        ),
        RunnerKind::K6 => (
            "k6",
            vec![
                "run".into(),
                format!("--summary-export={}", summary.display()),
                // a path, never an option
                format!("./{}", r.dir),
            ],
        ),
        _ => return fail(r, String::new(), "this runner has no benchmarks".into()),
    };
    let shown = if k6 {
        r.command.clone()
    } else {
        format!("{prog} {}", args.join(" "))
    };
    if !r.available {
        return fail(r, shown, r.reason.clone());
    }
    let mut cmd = Command::new(prog);
    cmd.args(&args).current_dir(&dir);
    base_env(&mut cmd, r.kind);
    if k6 {
        cmd.env("K6_NO_USAGE_REPORT", "true");
    }
    let since = SystemTime::now();
    let started = Instant::now();
    let o = match run_guarded(cmd, scratch.path(), "bench", BENCH_TIMEOUT, None) {
        Ok(o) => o,
        Err(e) => return fail(r, shown, format!("could not start: {e}")),
    };
    let duration_ms = started.elapsed().as_millis() as u64;
    let output = clip(&format!("{}{}", o.stdout, o.stderr), MAX_OUTPUT);
    if o.timed_out {
        let mut rep = fail(
            r,
            shown,
            format!("timed out after {}s", BENCH_TIMEOUT.as_secs()),
        );
        rep.output = output;
        return rep;
    }
    let mut benches = match r.kind {
        RunnerKind::Go => parse_go_bench(&o.stdout),
        RunnerKind::K6 => parse_k6(&read(&summary), &r.dir),
        _ => {
            let mut v = vec![];
            if let Some(d) = criterion_dir(&dir) {
                read_criterion(&d, since, &mut v);
            }
            v
        }
    };
    // a benchmark repeated by `-count` or by two targets: the last one stays
    let by: BTreeMap<(String, String), Bench> = benches
        .drain(..)
        .map(|b| ((b.suite.clone(), b.name.clone()), b))
        .collect();
    let benches: Vec<Bench> = by.into_values().collect();
    let exit_ok = o.status.is_some_and(|s| s.success());
    let note = if k6 && o.status.and_then(|s| s.code()) == Some(99) {
        "a threshold of the script was crossed (see the output)"
    } else if !exit_ok {
        "the benchmarks failed (see the output)"
    } else if benches.is_empty() && r.kind == RunnerKind::Cargo {
        "no criterion result: only criterion's benchmarks are read"
    } else if benches.is_empty() {
        "the run finished but measured nothing"
    } else {
        ""
    };
    let mut rep = fail(r, shown, note.into());
    rep.ran = true;
    rep.ok = exit_ok && !benches.is_empty();
    rep.duration_ms = duration_ms;
    rep.output = output;
    rep.benches = benches;
    rep
}

#[cfg(test)]
mod tests {
    use super::super::{detect_runners, on_path, run, Scope};
    use super::*;

    #[test]
    fn go_bench_lines() {
        let b = parse_go_bench(
            "goos: darwin\npkg: ex.org/m/a\ncpu: M\nBenchmarkSum-8   \t 1000000\t      1042 ns/op\t      16 B/op\t       1 allocs/op\nBenchmarkSum/n-10-8 \t 5\t 0.25 ns/op\nBenchmarkBad-8 \t --- FAIL\nPASS\nok  \tex.org/m/a\t1.2s\n",
        );
        assert_eq!(b.len(), 2);
        assert_eq!(
            (b[0].name.as_str(), b[0].suite.as_str(), b[0].ns),
            ("Sum", "ex.org/m/a", 1042.0)
        );
        assert_eq!((b[0].bytes, b[0].allocs), (Some(16.0), Some(1.0)));
        assert_eq!((b[1].name.as_str(), b[1].ns), ("Sum/n-10", 0.25));
    }

    #[test]
    fn criterion_files_and_the_comparison() {
        let e = |slope: &str| {
            format!(
                r#"{{"mean":{{"point_estimate":20.0,"confidence_interval":{{"lower_bound":18.0,"upper_bound":22.0}}}},"slope":{slope}}}"#
            )
        };
        let id = r#"{"full_id":"fold/small"}"#;
        let b = parse_criterion(
            id,
            &e("null"),
            Some(r#"{"mean":{"point_estimate":-0.125}}"#),
        )
        .unwrap();
        assert_eq!(
            (b.name.as_str(), b.ns, b.low, b.high),
            ("fold/small", 20.0, Some(18.0), Some(22.0))
        );
        assert_eq!(b.change, Some(-12.5));
        let s = parse_criterion(id, &e(r#"{"point_estimate":19.0}"#), None).unwrap();
        assert_eq!((s.ns, s.change), (19.0, None));
        assert!(parse_criterion("{}", "x", None).is_none());
    }

    #[test]
    fn k6_summary() {
        let b = parse_k6(
            r#"{"metrics":{"http_req_duration":{"avg":12.5,"p(95)":30},"http_req_duration{expected_response:true}":{"avg":1},"vus":{"value":1}}}"#,
            "load.js",
        );
        assert_eq!(b.len(), 1);
        assert_eq!((b[0].ns, b[0].p95), (12_500_000.0, Some(30_000_000.0)));
        assert!(parse_k6("", "x").is_empty());
    }

    fn write(p: PathBuf, s: &str) {
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, s).unwrap();
    }

    #[test]
    fn a_k6_script_is_a_runner_that_only_runs_when_asked() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        write(r.join("load/api.js"), "import http from 'k6/http';\nconst A = 'https://user:pw@api.example.com/v1';\nexport default function () { http.get(`http://localhost:8080/x`); http.get(A); }\n");
        write(r.join("web/app.js"), "export default 1; // k6\n");
        let rs = detect_runners(r);
        assert_eq!(rs.len(), 1);
        assert_eq!(rs[0].id, "k6:load/api.js");
        assert_eq!(
            rs[0].addresses,
            ["http://localhost:8080", "https://api.example.com"]
        );
        for s in [
            Scope::All,
            Scope::Coverage,
            Scope::Changed {
                files: vec!["load/api.js".into()],
            },
        ] {
            let rep = run(r, &rs[0], &s);
            assert!(!rep.ran && rep.output.is_empty(), "{rep:?}");
        }
    }

    #[test]
    fn go_measures_a_real_benchmark() {
        if !on_path("go") {
            return;
        }
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        write(r.join("go.mod"), "module ex.org/m\n\ngo 1.20\n");
        write(r.join("a_test.go"), "package m\n\nimport \"testing\"\n\nvar s []byte\n\nfunc BenchmarkMake(b *testing.B) {\n\tfor i := 0; i < b.N; i++ {\n\t\ts = make([]byte, 64)\n\t}\n}\n\nfunc TestNo(t *testing.T) { t.Fatal(\"tests do not run\") }\n");
        let g = &detect_runners(r)[0];
        assert!(g.benches);
        let rep = run(r, g, &Scope::Bench);
        assert!(rep.ran && rep.ok, "{rep:?}");
        assert_eq!(rep.benches.len(), 1);
        let b = &rep.benches[0];
        assert_eq!((b.name.as_str(), b.bytes), ("Make", Some(64.0)));
        assert!(b.ns > 0.0);
    }

    /// The real criterion, from the local registry: `cargo test -p tutor-eval --lib -- --ignored real_criterion`.
    #[test]
    #[ignore = "needs criterion 0.5 in the cargo registry and compiles it"]
    fn real_criterion_is_read_and_compared() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        write(r.join("Cargo.toml"), "[package]\nname=\"bn\"\nversion=\"0.1.0\"\nedition=\"2021\"\n[workspace]\n[dev-dependencies]\ncriterion={version=\"0.5\",default-features=false}\n[[bench]]\nname=\"b\"\nharness=false\n");
        write(
            r.join("src/lib.rs"),
            "pub fn f(n: u64) -> u64 { (0..n).fold(0, |a, b| a ^ b) }\n",
        );
        write(r.join("benches/b.rs"), "use criterion::*;\nfn b(c: &mut Criterion) {\n    let mut g = c.benchmark_group(\"fold\");\n    g.warm_up_time(std::time::Duration::from_millis(100)).measurement_time(std::time::Duration::from_millis(200)).sample_size(10);\n    g.bench_function(\"small\", |b| b.iter(|| bn::f(black_box(10))));\n    g.finish();\n}\ncriterion_group!(x, b);\ncriterion_main!(x);\n");
        let c = &detect_runners(r)[0];
        assert!(c.benches);
        let one = run(r, c, &Scope::Bench);
        assert!(one.ok, "{one:?}");
        assert_eq!(one.benches[0].name, "fold/small");
        assert_eq!(one.benches[0].change, None);
        let two = run(r, c, &Scope::Bench);
        assert!(two.benches[0].change.is_some(), "{two:?}");
    }
}
