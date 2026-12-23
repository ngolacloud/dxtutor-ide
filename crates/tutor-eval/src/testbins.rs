//! «Debug this test» (r23 F2): the test binaries of a Cargo project and the tests in each.
//!
//! `cargo test --no-run --message-format=json` builds the test binaries and names them (the
//! `compiler-artifact` lines whose profile is a test and that have an executable); each binary
//! lists its own tests with `--list --format terse`. The debugger then launches one binary with
//! `--exact <name> --nocapture` (`test_args`), in the package's folder — where `cargo test`
//! runs it. Nothing here guesses: a build that fails says why with the compiler's own words.

use std::path::Path;
use std::process::{Command, Stdio};

use serde::Serialize;
use serde_json::Value;

use crate::dbglang::Language;
use crate::dbgtargets::{manifests, python_files, python_projects, rel, short_hash};

/// One test binary of the project and the tests in it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestBinary {
    /// the crate's target name (`store`, or `api` for `tests/api.rs`)
    pub target: String,
    /// `lib`, `bin`, `test`, `bench`, `example`…
    pub kind: String,
    pub executable: String,
    /// the package's folder (where `cargo test` runs the binary)
    pub cwd: String,
    pub tests: Vec<String>,
    /// `native` (Rust), `python` or `go` (ADR-0020 L5)
    pub language: Language,
    /// the arguments that run one of them: `{test}` is its name
    pub args: Vec<String>,
    /// why this one has no tests to offer: it did not build, or did not load
    pub error: Option<String>,
}

/// The test binaries named by cargo's JSON messages: (target, kind, executable, package folder).
pub fn parse_artifacts(stdout: &str) -> Vec<(String, String, String, String)> {
    let mut out: Vec<(String, String, String, String)> = vec![];
    for line in stdout.lines() {
        let Ok(v) = serde_json::from_str::<Value>(line) else {
            continue;
        };
        if v["reason"] != "compiler-artifact" || v["profile"]["test"] != true {
            continue;
        }
        let Some(exe) = v["executable"].as_str() else {
            continue;
        };
        let target = v["target"]["name"].as_str().unwrap_or("").to_string();
        let kind = v["target"]["kind"][0].as_str().unwrap_or("").to_string();
        let cwd = v["manifest_path"]
            .as_str()
            .and_then(|m| Path::new(m).parent())
            .map(|p| p.display().to_string())
            .unwrap_or_default();
        if !out.iter().any(|o| o.2 == exe) {
            out.push((target, kind, exe.to_string(), cwd));
        }
    }
    out
}

/// The compiler's errors in cargo's JSON messages (what to show when the build fails).
pub fn build_errors(stdout: &str) -> String {
    stdout
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter(|v| v["reason"] == "compiler-message" && v["message"]["level"] == "error")
        .filter_map(|v| v["message"]["rendered"].as_str().map(String::from))
        .collect::<Vec<_>>()
        .join("\n")
}

/// The tests a binary lists (`name: test` lines of `--list --format terse`).
pub fn parse_list(out: &str) -> Vec<String> {
    out.lines()
        .filter_map(|l| l.strip_suffix(": test"))
        .map(|n| n.trim().to_string())
        .filter(|n| !n.is_empty())
        .collect()
}

/// The arguments that run exactly one test, with its output shown (a panic's message reaches
/// the debugger's console instead of the harness's capture).
pub fn test_args(name: &str) -> Vec<String> {
    vec!["--exact".into(), name.into(), "--nocapture".into()]
}

/// Builds the Cargo project's test binaries and lists their tests. `mk` makes the commands (the app
/// passes one with the login shell's environment, so `cargo` from rustup is found).
fn cargo_tests(root: &Path, mk: &dyn Fn(&str) -> Command) -> Result<Vec<TestBinary>, String> {
    let out = mk("cargo")
        .args(["test", "--no-run", "--message-format=json"])
        .current_dir(root)
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("could not run cargo: {e}"))?;
    let stdout = String::from_utf8_lossy(&out.stdout);
    if !out.status.success() {
        let errs = build_errors(&stdout);
        let tail = String::from_utf8_lossy(&out.stderr);
        let why = if errs.trim().is_empty() {
            tail.lines()
                .rev()
                .take(20)
                .collect::<Vec<_>>()
                .into_iter()
                .rev()
                .collect::<Vec<_>>()
                .join("\n")
        } else {
            errs
        };
        return Err(format!("cargo test --no-run failed:\n{why}"));
    }
    let mut bins = vec![];
    for (target, kind, exe, cwd) in parse_artifacts(&stdout) {
        let list = mk(&exe)
            .args(["--list", "--format", "terse"])
            .current_dir(if cwd.is_empty() {
                root
            } else {
                Path::new(&cwd)
            })
            .stdin(Stdio::null())
            .output()
            .map_err(|e| format!("could not list the tests of {exe}: {e}"))?;
        let tests = parse_list(&String::from_utf8_lossy(&list.stdout));
        if !tests.is_empty() {
            bins.push(TestBinary {
                target,
                kind,
                executable: exe,
                cwd,
                tests,
                language: Language::Native,
                args: test_args("{test}"),
                error: None,
            });
        }
    }
    Ok(bins)
}

fn tail(o: &std::process::Output) -> String {
    let s = [&o.stdout[..], &o.stderr[..]].concat();
    let s = String::from_utf8_lossy(&s);
    let lines: Vec<&str> = s.trim_end().lines().collect();
    lines[lines.len().saturating_sub(20)..].join("\n")
}

/// The test names in `-test.list`: tests, examples and fuzz tests (what `-test.run` runs; a benchmark is not one).
pub fn parse_go_list(out: &str) -> Vec<String> {
    out.lines()
        .map(str::trim)
        .filter(|l| ["Test", "Example", "Fuzz"].iter().any(|p| l.starts_with(p)))
        .map(String::from)
        .collect()
}

/// One package's test binary, built without optimisations into `bin_dir`, and its tests.
fn go_package(
    root: &Path,
    module: &Path,
    import: &str,
    dir: &str,
    bin_dir: &Path,
    mk: &(dyn Fn(&str) -> Command + Sync),
) -> Option<TestBinary> {
    let base = import.rsplit('/').next().unwrap_or(import);
    let exe = bin_dir.join(format!(
        "{base}-{}.test{}",
        short_hash(import),
        std::env::consts::EXE_SUFFIX
    ));
    let real = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    let r = rel(&real, Path::new(dir));
    let mut t = TestBinary {
        target: if r.is_empty() { base.into() } else { r },
        kind: "go".into(),
        executable: exe.display().to_string(),
        cwd: dir.into(),
        tests: vec![],
        language: Language::Go,
        args: ["-test.run", "^{test}$", "-test.v"]
            .map(String::from)
            .into(),
        error: None,
    };
    let built = mk("go")
        .args([
            "test",
            "-c",
            "-gcflags=all=-N -l",
            "-o",
            &t.executable,
            import,
        ])
        .current_dir(module)
        .stdin(Stdio::null())
        .output();
    match built {
        Ok(o) if o.status.success() => {}
        Ok(o) => {
            t.error = Some(format!("go test -c {import} failed:\n{}", tail(&o)));
            return Some(t);
        }
        Err(e) => {
            t.error = Some(format!("could not run go: {e}"));
            return Some(t);
        }
    }
    let list = mk(&t.executable)
        .args(["-test.list", "."])
        .current_dir(dir)
        .stdin(Stdio::null())
        .output()
        .ok()?;
    t.tests = parse_go_list(&String::from_utf8_lossy(&list.stdout));
    (!t.tests.is_empty()).then_some(t)
}

/// The tests of the Go modules in the folder, one binary per package (ADR-0016 D2).
fn go_tests(
    root: &Path,
    bin_dir: &Path,
    mk: &(dyn Fn(&str) -> Command + Sync),
) -> Result<Vec<TestBinary>, String> {
    std::fs::create_dir_all(bin_dir).map_err(|e| e.to_string())?;
    let mut pkgs: Vec<(std::path::PathBuf, String, String)> = vec![];
    for m in manifests(root, "go.mod", 2) {
        let module = m.parent().unwrap_or(root).to_path_buf();
        let o = mk("go")
            .args([
                "list",
                "-f",
                "{{if or .TestGoFiles .XTestGoFiles}}{{.ImportPath}}|{{.Dir}}{{end}}",
                "./...",
            ])
            .current_dir(&module)
            .stdin(Stdio::null())
            .output()
            .map_err(|e| format!("could not run go: {e}"))?;
        if !o.status.success() {
            return Err(format!("go list failed:\n{}", tail(&o)));
        }
        for l in String::from_utf8_lossy(&o.stdout).lines() {
            if let Some((i, d)) = l.split_once('|') {
                pkgs.push((module.clone(), i.into(), d.into()));
            }
        }
    }
    // a few at a time: each one is a link
    let mut out = vec![];
    for some in pkgs.chunks(4) {
        let done: Vec<Option<TestBinary>> = std::thread::scope(|s| {
            let hs: Vec<_> = some
                .iter()
                .map(|(m, i, d)| s.spawn(move || go_package(root, m, i, d, bin_dir, mk)))
                .collect();
            hs.into_iter().map(|h| h.join().ok().flatten()).collect()
        });
        out.extend(done.into_iter().flatten());
    }
    Ok(out)
}

/// The node ids of `pytest --collect-only -q` (`tests/test_x.py::TestA::test_b[1]`).
pub fn parse_pytest(out: &str) -> Vec<String> {
    out.lines()
        .map(str::trim_end)
        .filter(|l| {
            l.split_once("::")
                .is_some_and(|(f, _)| f.ends_with(".py") && !f.contains(": "))
        })
        .map(String::from)
        .collect()
}

/// Prints the ids `python -m unittest <id>` runs, from the folder and from a `tests`/`test` folder that is not a
/// package (there the id needs the folder's name).
const UNITTEST_IDS: &str = r#"
import os, sys, unittest
sys.path.insert(0, os.getcwd())
def walk(suite, prefix):
    for t in suite:
        if isinstance(t, unittest.TestSuite):
            walk(t, prefix)
        elif type(t).__name__ == "_FailedTest":
            print(str(getattr(t, "_exception", t)).strip(), file=sys.stderr)
        else:
            print("ID " + prefix + t.id())
walk(unittest.TestLoader().discover("."), "")
for d in ("tests", "test"):
    if os.path.isdir(d) and not os.path.isfile(os.path.join(d, "__init__.py")):
        walk(unittest.TestLoader().discover(d), d + ".")
"#;

/// The tests of a Python project (ADR-0016 D1): pytest's when the project's interpreter has it, else unittest's.
fn python_tests(
    root: &Path,
    project: &Path,
    mk: &(dyn Fn(&str) -> Command + Sync),
) -> Result<Vec<TestBinary>, String> {
    let python = crate::dbglang::python_for(&[project, root])
        .ok_or("Python is not installed (python3 is not on the PATH)")?;
    let py = python.display().to_string();
    let pytest = crate::dbglang::has_module(&python, "pytest");
    let mut c = mk(&py);
    if pytest {
        c.args([
            "-m",
            "pytest",
            "--collect-only",
            "-q",
            "-p",
            "no:cacheprovider",
        ]);
    } else {
        c.args(["-c", UNITTEST_IDS]);
    }
    let o = c
        .current_dir(project)
        .env("PYTHONDONTWRITEBYTECODE", "1")
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("could not run {py}: {e}"))?;
    let out = String::from_utf8_lossy(&o.stdout);
    let module = if pytest { "pytest" } else { "unittest" };
    let (tests, failed) = if pytest {
        // 5: it collected none
        (
            parse_pytest(&out),
            !o.status.success() && o.status.code() != Some(5),
        )
    } else {
        let ids = out
            .lines()
            .filter_map(|l| l.strip_prefix("ID "))
            .map(String::from)
            .collect();
        (ids, !o.status.success() || !o.stderr.is_empty())
    };
    let error = failed.then(|| format!("{module} could not load every test:\n{}", tail(&o)));
    if tests.is_empty() && error.is_none() {
        return Ok(vec![]);
    }
    let args: &[&str] = if pytest {
        &["{test}", "-s", "-q", "-p", "no:cacheprovider"]
    } else {
        &["{test}"]
    };
    Ok(vec![TestBinary {
        target: project
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default(),
        kind: module.into(),
        executable: format!("python:{module}"),
        cwd: project.display().to_string(),
        tests,
        language: Language::Python,
        args: args.iter().map(|a| a.to_string()).collect(),
        error,
    }])
}

fn is_python_test(p: &Path) -> bool {
    let n = p.file_name().unwrap_or_default().to_string_lossy();
    n.starts_with("test_") || n.ends_with("_test.py") || n == "tests.py"
}

/// The tests of the folder, of every language in it. `bin_dir` is where Go's test binaries go. With one language what
/// failed is the error; with several, one that failed does not hide the tests of the others (`TestBinary::error`).
pub fn test_targets(
    root: &Path,
    bin_dir: &Path,
    mk: &(dyn Fn(&str) -> Command + Sync),
) -> Result<Vec<TestBinary>, String> {
    let mut found: Vec<(Language, Result<Vec<TestBinary>, String>)> = vec![];
    if root.join("Cargo.toml").is_file() {
        found.push((Language::Native, cargo_tests(root, mk)));
    }
    if !manifests(root, "go.mod", 2).is_empty() {
        found.push((Language::Go, go_tests(root, bin_dir, mk)));
    }
    let mut projects = python_projects(root);
    if projects.is_empty() {
        projects.push(root.to_path_buf());
    }
    for p in projects {
        if python_files(&p, 3).iter().any(|f| is_python_test(f)) {
            found.push((Language::Python, python_tests(root, &p, mk)));
        }
    }
    if found.is_empty() {
        return Err("no tests to debug here: «Debug Test» knows Rust (a Cargo.toml in the folder), Go (a go.mod) and Python (test_*.py)".into());
    }
    let mut bins = vec![];
    for (language, r) in found {
        match r {
            Ok(b) => bins.extend(b),
            Err(e) => bins.push(TestBinary {
                target: String::new(),
                kind: String::new(),
                executable: String::new(),
                cwd: String::new(),
                tests: vec![],
                language,
                args: vec![],
                error: Some(e),
            }),
        }
    }
    if bins.iter().all(|b| b.tests.is_empty()) {
        let why: Vec<String> = bins.iter().filter_map(|b| b.error.clone()).collect();
        if !why.is_empty() {
            return Err(why.join("\n\n"));
        }
    }
    Ok(bins)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_cargo_messages_and_the_list() {
        let msgs = r#"{"reason":"compiler-artifact","target":{"name":"store","kind":["lib"]},"profile":{"test":false},"executable":null,"manifest_path":"/w/crates/store/Cargo.toml"}
{"reason":"compiler-artifact","target":{"name":"store","kind":["lib"]},"profile":{"test":true},"executable":"/w/target/debug/deps/store-1a2b","manifest_path":"/w/crates/store/Cargo.toml"}
{"reason":"compiler-artifact","target":{"name":"api","kind":["test"]},"profile":{"test":true},"executable":"/w/target/debug/deps/api-9f","manifest_path":"/w/crates/store/Cargo.toml"}
{"reason":"build-finished","success":true}
not json"#;
        let a = parse_artifacts(msgs);
        assert_eq!(a.len(), 2);
        assert_eq!(
            a[0],
            (
                "store".into(),
                "lib".into(),
                "/w/target/debug/deps/store-1a2b".into(),
                "/w/crates/store".into()
            )
        );
        assert_eq!(a[1].1, "test");
        assert_eq!(
            parse_list("lru::tests::evicts_least_recently_used: test\nlru::tests::get_missing_returns_none: test\nbench_x: bench\n"),
            vec!["lru::tests::evicts_least_recently_used", "lru::tests::get_missing_returns_none"]
        );
        assert_eq!(test_args("a::b"), vec!["--exact", "a::b", "--nocapture"]);
        let err = r#"{"reason":"compiler-message","message":{"level":"error","rendered":"error[E0425]: cannot find value `x`"}}
{"reason":"compiler-message","message":{"level":"warning","rendered":"warning: unused"}}"#;
        assert_eq!(build_errors(err), "error[E0425]: cannot find value `x`");
    }

    /// A real Cargo project: builds its test binary and lists the tests in it; a folder without a
    /// Cargo.toml and a build that fails say so.
    #[test]
    fn real_cargo_project() {
        if Command::new("cargo").arg("--version").output().is_err() {
            eprintln!("skipped: no cargo");
            return;
        }
        let d = tempfile::tempdir().unwrap();
        let p = d.path();
        std::fs::create_dir_all(p.join("src")).unwrap();
        std::fs::write(
            p.join("Cargo.toml"),
            "[package]\nname = \"lru\"\nversion = \"0.1.0\"\nedition = \"2021\"\n\n[workspace]\n",
        )
        .unwrap();
        std::fs::write(p.join("src/lib.rs"), "pub fn two() -> i32 { 2 }\n#[cfg(test)]\nmod tests {\n    #[test]\n    fn adds() { assert_eq!(super::two(), 2); }\n    #[test]\n    fn fails() { assert_eq!(super::two(), 3); }\n}\n").unwrap();
        let mk = |prog: &str| Command::new(prog);
        let bin = d.path().join("bin");
        let bins = test_targets(p, &bin, &mk).unwrap();
        assert_eq!(bins.len(), 1, "{bins:?}");
        assert_eq!(bins[0].kind, "lib");
        assert_eq!(bins[0].tests, vec!["tests::adds", "tests::fails"]);
        // cargo names the package's folder with its links resolved (macOS's /var is one)
        assert_eq!(Path::new(&bins[0].cwd), p.canonicalize().unwrap());
        assert!(test_targets(&p.join("src"), &bin, &mk)
            .unwrap_err()
            .contains("Cargo.toml"));
        std::fs::write(p.join("src/lib.rs"), "pub fn two() -> i32 { x }\n").unwrap();
        let e = test_targets(p, &bin, &mk).unwrap_err();
        assert!(
            e.contains("E0425") || e.contains("cannot find value"),
            "{e}"
        );
    }

    #[test]
    fn reads_the_go_and_pytest_lists() {
        assert_eq!(
            parse_go_list("TestEvicts\nBenchmarkPut\nExampleLru\nFuzzKey\nok  \tx\t0.1s\n"),
            vec!["TestEvicts", "ExampleLru", "FuzzKey"]
        );
        assert_eq!(
            parse_pytest("tests/test_a.py::TestA::test_b[x: 1]\ntest_c.py::test_d\n\n2 tests collected in 0.01s\nERROR test_e.py - SyntaxError: a::b\n"),
            vec!["tests/test_a.py::TestA::test_b[x: 1]", "test_c.py::test_d"]
        );
    }

    /// unittest's ids run with `python -m unittest <id>`, also from a `tests` folder that is not a package.
    #[test]
    fn real_python_project() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path();
        let Some(py) = crate::dbglang::python_for(&[p]) else {
            eprintln!("skipped: no python3");
            return;
        };
        std::fs::create_dir(p.join("tests")).unwrap();
        std::fs::write(p.join("lru.py"), "X = 1\n").unwrap();
        let case = "import unittest\nimport lru\nclass TestLru(unittest.TestCase):\n    def test_x(self):\n        self.assertEqual(lru.X, 1)\n";
        std::fs::write(p.join("tests/test_lru.py"), case).unwrap();
        let mk = |prog: &str| Command::new(prog);
        let bins = test_targets(p, &p.join("bin"), &mk).unwrap();
        assert_eq!(bins.len(), 1, "{bins:?}");
        let b = &bins[0];
        assert_eq!(b.tests.len(), 1, "{b:?}");
        assert!(b.error.is_none(), "{b:?}");
        let module = b.executable.strip_prefix("python:").unwrap();
        let args = b.args.iter().map(|a| a.replace("{test}", &b.tests[0]));
        let o = Command::new(py)
            .args(["-m", module])
            .args(args)
            .current_dir(p)
            .output()
            .unwrap();
        assert!(o.status.success(), "{}", tail(&o));
        // a module that does not load is said, not hidden
        std::fs::write(p.join("tests/test_bad.py"), "import no_such_module_here\n").unwrap();
        let bins = test_targets(p, &p.join("bin"), &mk).unwrap();
        assert!(
            bins[0]
                .error
                .as_deref()
                .unwrap()
                .contains("no_such_module_here"),
            "{bins:?}"
        );
        assert_eq!(bins[0].tests.len(), 1);
    }

    #[test]
    fn real_go_module_and_a_broken_crate_beside_it() {
        if Command::new("go").arg("version").output().is_err() {
            eprintln!("skipped: no go");
            return;
        }
        let d = tempfile::tempdir().unwrap();
        let p = d.path();
        std::fs::write(p.join("go.mod"), "module example.com/two\n\ngo 1.21\n").unwrap();
        for pkg in ["a", "b"] {
            std::fs::create_dir(p.join(pkg)).unwrap();
            std::fs::write(
                p.join(pkg).join("x_test.go"),
                format!(
                    "package {pkg}\n\nimport \"testing\"\n\nfunc TestSame(t *testing.T) {{}}\n"
                ),
            )
            .unwrap();
        }
        let mk = |prog: &str| Command::new(prog);
        let bin = p.join(".bin");
        let bins = test_targets(p, &bin, &mk).unwrap();
        assert_eq!(
            bins.iter()
                .map(|b| (b.target.as_str(), b.tests.join(",")))
                .collect::<Vec<_>>(),
            vec![("a", "TestSame".to_string()), ("b", "TestSame".to_string())]
        );
        assert_ne!(bins[0].executable, bins[1].executable);
        std::fs::write(p.join("Cargo.toml"), "not toml").unwrap();
        let bins = test_targets(p, &bin, &mk).unwrap();
        assert_eq!(bins.iter().filter(|b| b.error.is_some()).count(), 1);
        assert_eq!(bins.iter().filter(|b| !b.tests.is_empty()).count(), 2);
    }
}
