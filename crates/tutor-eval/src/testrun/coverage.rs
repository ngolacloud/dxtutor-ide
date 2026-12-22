//! Coverage of a whole-suite run (ADR-0018 G6): which tool measures it, what it adds to the runner's command, and its
//! report read into one shape.
//!
//! | runner          | tool                                    | report       |
//! |-----------------|-----------------------------------------|--------------|
//! | cargo           | `cargo llvm-cov` (cargo-llvm-cov)       | lcov         |
//! | go              | `go test -coverprofile`                 | Go's profile |
//! | pytest/unittest | `python3 -m coverage run`, then `lcov`  | lcov         |
//! | vitest          | `--coverage` (`@vitest/coverage-v8`…)   | lcov         |
//! | jest            | `--coverage` (its own)                  | lcov         |
//!
//! Nothing is installed: without the tool the runner says which one is missing. The reports go to the run's scratch
//! folder, never into the project.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;

use super::{on_path, RunnerKind};

/// One file's coverage.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileCoverage {
    /// Relative to the project root.
    pub file: String,
    pub covered: u32,
    pub total: u32,
    /// Line ranges (first, last) no test ran.
    pub missed: Vec<(u32, u32)>,
}

/// What a run covered, as the tool measured it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Coverage {
    /// `lines`, or `statements` (Go counts these).
    pub unit: &'static str,
    pub covered: u32,
    pub total: u32,
    /// The least covered first.
    pub files: Vec<FileCoverage>,
}

/// Why this runner cannot measure coverage here; empty when it can.
pub(super) fn missing(kind: RunnerKind, dir: &Path) -> String {
    let (ok, why) = match kind {
        RunnerKind::Cargo => (
            on_path("cargo-llvm-cov"),
            "cargo-llvm-cov is not installed (cargo install cargo-llvm-cov)",
        ),
        RunnerKind::Go | RunnerKind::Jest => (true, ""),
        // `find_spec` looks for it without running it
        RunnerKind::Pytest | RunnerKind::Unittest => (
            Command::new("python3")
                .args([
                    "-c",
                    "import importlib.util as u, sys; sys.exit(u.find_spec('coverage') is None)",
                ])
                .output()
                .is_ok_and(|o| o.status.success()),
            "coverage.py is not installed for python3 (pip install coverage)",
        ),
        RunnerKind::Vitest => (
            ["v8", "istanbul"].iter().any(|p| {
                // npm workspaces hoist it to a parent's node_modules
                dir.ancestors().take(3).any(|d| {
                    d.join(format!("node_modules/@vitest/coverage-{p}"))
                        .is_dir()
                })
            }),
            "@vitest/coverage-v8 is not installed (npm install -D @vitest/coverage-v8)",
        ),
        RunnerKind::Maven | RunnerKind::Gradle | RunnerKind::K6 | RunnerKind::Playwright => (
            false,
            "coverage of Maven and Gradle projects is not read yet",
        ),
    };
    if ok {
        String::new()
    } else {
        why.into()
    }
}

/// Turns the arguments of a whole-suite run into the ones that also measure coverage. `out` is the scratch folder.
pub(super) fn instrument(kind: RunnerKind, args: &mut Vec<String>, out: &Path) {
    let lcov = out.join("lcov.info");
    match kind {
        RunnerKind::Cargo => {
            // a failed test still leaves a report; its failure is read from the output
            *args = vec![
                "llvm-cov".into(),
                "--ignore-run-fail".into(),
                "--lcov".into(),
                "--output-path".into(),
                lcov.display().to_string(),
            ];
        }
        RunnerKind::Go => args.insert(
            args.len() - 1,
            format!("-coverprofile={}", out.join("cover.out").display()),
        ),
        RunnerKind::Pytest | RunnerKind::Unittest => {
            args.splice(0..0, ["-m", "coverage", "run"].map(String::from));
        }
        RunnerKind::Vitest => args.extend([
            "--coverage.enabled=true".into(),
            "--coverage.reporter=lcovonly".into(),
            "--coverage.reportOnFailure=true".into(),
            format!("--coverage.reportsDirectory={}", out.join("cov").display()),
        ]),
        RunnerKind::Jest => args.extend([
            "--coverage".into(),
            "--coverageReporters=lcovonly".into(),
            format!("--coverageDirectory={}", out.join("cov").display()),
        ]),
        RunnerKind::Maven | RunnerKind::Gradle | RunnerKind::K6 | RunnerKind::Playwright => {}
    }
}

pub(super) fn env(cmd: &mut Command, kind: RunnerKind, out: &Path) {
    match kind {
        // with `CI` set it would download the LLVM tools without asking
        RunnerKind::Cargo => {
            cmd.env("CARGO_LLVM_COV_SETUP", "no");
        }
        RunnerKind::Pytest | RunnerKind::Unittest => {
            cmd.env("COVERAGE_FILE", out.join("coverage.db"));
        }
        _ => {}
    }
}

/// Reads the report of a finished run; the error says what went wrong.
pub(super) fn read(
    kind: RunnerKind,
    root: &Path,
    dir: &Path,
    out: &Path,
) -> Result<Coverage, String> {
    let mut lcov = out.join("lcov.info");
    match kind {
        RunnerKind::Go => {
            let text = std::fs::read_to_string(out.join("cover.out"))
                .map_err(|_| "go test wrote no coverage profile".to_string())?;
            let module = std::fs::read_to_string(dir.join("go.mod")).unwrap_or_default();
            return total("statements", parse_go(&text, &module), root, dir);
        }
        RunnerKind::Pytest | RunnerKind::Unittest => {
            let mut c = Command::new("python3");
            c.args(["-m", "coverage", "lcov", "-i", "-o"])
                .arg(&lcov)
                .current_dir(dir);
            env(&mut c, kind, out);
            let o = c.output().map_err(|e| e.to_string())?;
            if !o.status.success() {
                let all = [o.stdout, o.stderr].concat();
                return Err(format!(
                    "coverage lcov: {}",
                    String::from_utf8_lossy(&all).trim()
                ));
            }
        }
        RunnerKind::Vitest | RunnerKind::Jest => lcov = out.join("cov/lcov.info"),
        _ => {}
    }
    let text = std::fs::read_to_string(&lcov)
        .map_err(|_| "the tool wrote no coverage report (see the output)".to_string())?;
    total("lines", parse_lcov(&text), root, dir)
}

fn total(
    unit: &'static str,
    files: Vec<FileCoverage>,
    root: &Path,
    dir: &Path,
) -> Result<Coverage, String> {
    // the tools may write the real path of a folder opened through a link
    let real = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    let mut files: Vec<FileCoverage> = files
        .into_iter()
        .filter(|f| f.total > 0)
        .filter_map(|f| {
            let p: PathBuf = dir.join(&f.file);
            let r = p
                .strip_prefix(root)
                .or_else(|_| p.strip_prefix(&real))
                .ok()?;
            Some(FileCoverage {
                file: r.to_string_lossy().replace('\\', "/"),
                ..f
            })
        })
        .collect();
    if files.is_empty() {
        return Err("the coverage report has no file of this project".into());
    }
    let share = |f: &FileCoverage| f64::from(f.covered) / f64::from(f.total);
    files.sort_by(|a, b| share(a).total_cmp(&share(b)).then(a.file.cmp(&b.file)));
    Ok(Coverage {
        unit,
        covered: files.iter().map(|f| f.covered).sum(),
        total: files.iter().map(|f| f.total).sum(),
        files,
    })
}

/// lcov: `SF:` opens a file, `DA:<line>,<hits>` is one line of it. A line reported twice (a generic, a second record of
/// the same file) was run if any of them was.
pub fn parse_lcov(text: &str) -> Vec<FileCoverage> {
    let mut all: BTreeMap<String, BTreeMap<u32, bool>> = BTreeMap::new();
    let mut file = String::new();
    for l in text.lines().map(str::trim) {
        if let Some(f) = l.strip_prefix("SF:") {
            file = f.to_string();
        } else if let Some(d) = l.strip_prefix("DA:") {
            let mut p = d.split(',');
            let (Some(n), Some(hits)) = (p.next().and_then(|n| n.parse().ok()), p.next()) else {
                continue;
            };
            let hit = hits.parse::<f64>().is_ok_and(|h| h > 0.0);
            *all.entry(file.clone()).or_default().entry(n).or_default() |= hit;
        }
    }
    all.into_iter()
        .map(|(file, lines)| {
            let mut missed: Vec<(u32, u32)> = vec![];
            let mut open = false;
            for (&n, &hit) in &lines {
                match missed.last_mut() {
                    // lines without code between two missed ones do not split the range
                    Some(last) if !hit && open => last.1 = n,
                    _ if !hit => missed.push((n, n)),
                    _ => {}
                }
                open = !hit;
            }
            FileCoverage {
                file,
                covered: lines.values().filter(|h| **h).count() as u32,
                total: lines.len() as u32,
                missed,
            }
        })
        .collect()
}

/// Go's profile: `<import path>/f.go:12.30,15.2 <statements> <hits>`. The same block may come from several packages' tests.
pub fn parse_go(text: &str, go_mod: &str) -> Vec<FileCoverage> {
    let module = go_mod
        .lines()
        .find_map(|l| l.trim().strip_prefix("module "))
        .map(|m| m.split("//").next().unwrap_or("").trim().trim_matches('"'))
        .unwrap_or("");
    type Block = (u32, u32, u32, u32);
    let mut all: BTreeMap<&str, BTreeMap<Block, (u32, bool)>> = BTreeMap::new();
    let pos = |s: &str| -> Option<(u32, u32)> {
        let (l, c) = s.split_once('.')?;
        Some((l.parse().ok()?, c.parse().ok()?))
    };
    for l in text.lines() {
        let block = || {
            let (path, rest) = l.rsplit_once(':')?;
            let mut w = rest.split_whitespace();
            let (a, b) = w.next()?.split_once(',')?;
            let (a, b) = (pos(a)?, pos(b)?);
            let n: u32 = w.next()?.parse().ok()?;
            let hit = w.next()? != "0";
            Some((path, (a.0, a.1, b.0, b.1), n, hit))
        };
        if let Some((path, at, n, hit)) = block() {
            let e = all.entry(path).or_default().entry(at).or_insert((n, false));
            e.1 |= hit;
        }
    }
    all.into_iter()
        .map(|(path, blocks)| {
            let mut missed: Vec<(u32, u32)> = vec![];
            for (b, (n, hit)) in &blocks {
                if *hit || *n == 0 {
                    continue;
                }
                match missed.last_mut() {
                    Some(last) if b.0 <= last.1 + 1 => last.1 = last.1.max(b.2),
                    _ => missed.push((b.0, b.2)),
                }
            }
            FileCoverage {
                file: path
                    .strip_prefix(module)
                    .and_then(|p| p.strip_prefix('/'))
                    .unwrap_or(path)
                    .to_string(),
                covered: blocks.values().filter(|b| b.1).map(|b| b.0).sum(),
                total: blocks.values().map(|b| b.0).sum(),
                missed,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::super::{detect_runners, run, Runner, Scope, Status};
    use super::*;

    #[test]
    fn lcov_lines_ranges_and_repeated_records() {
        let f = parse_lcov(
            "TN:\nSF:src/a.ts\nFN:1,x\nDA:1,3\nDA:2,0\nDA:5,0,abc\nDA:6,1\nDA:9,0\nLF:5\nLH:2\nend_of_record\nSF:src/a.ts\nDA:9,1\nDA:x,1\nend_of_record\n",
        );
        assert_eq!(f.len(), 1);
        assert_eq!((f[0].covered, f[0].total), (3, 5));
        assert_eq!(f[0].missed, [(2, 5)]);
        assert!(parse_lcov("nothing").is_empty());
    }

    #[test]
    fn go_profile_counts_statements() {
        let f = parse_go(
            "mode: set\nex.org/m/a/a.go:3.20,5.2 2 1\nex.org/m/a/a.go:7.20,9.3 3 0\nex.org/m/a/a.go:9.3,11.2 1 0\nex.org/m/b.go:1.1,2.2 1 0\nex.org/m/b.go:1.1,2.2 1 1\n",
            "module ex.org/m // the module\n",
        );
        assert_eq!(
            (f[0].file.as_str(), f[0].covered, f[0].total),
            ("a/a.go", 2, 6)
        );
        assert_eq!(f[0].missed, [(7, 11)]);
        assert_eq!((f[1].file.as_str(), f[1].covered), ("b.go", 1));
    }

    fn write(p: PathBuf, s: &str) {
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, s).unwrap();
    }

    /// The real tool, below the root, with a test that fails: the coverage is still read.
    #[test]
    fn go_measures_a_real_module() {
        if !on_path("go") {
            return;
        }
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        write(r.join("svc/go.mod"), "module ex.org/svc\n\ngo 1.20\n");
        write(
            r.join("svc/a.go"),
            "package svc\n\nfunc Sign(n int) string {\n\tif n < 0 {\n\t\treturn \"neg\"\n\t}\n\treturn \"pos\"\n}\n",
        );
        write(r.join("svc/a_test.go"), "package svc\n\nimport \"testing\"\n\nfunc TestPos(t *testing.T) {\n\tif Sign(1) != \"pos\" {\n\t\tt.Fatal()\n\t}\n}\n\nfunc TestBad(t *testing.T) { t.Fatal(\"no\") }\n");
        let g = &detect_runners(r)[0];
        assert_eq!((g.id.as_str(), g.coverage_missing.as_str()), ("go:svc", ""));
        let rep = run(r, g, &Scope::Coverage);
        assert!(rep.ran && !rep.ok, "{rep:?}");
        assert_eq!(rep.counts(), (1, 1, 0));
        assert!(
            rep.command.contains("-coverprofile=<report>"),
            "{}",
            rep.command
        );
        let c = rep.coverage.unwrap_or_else(|| panic!("{}", rep.note));
        assert_eq!((c.unit, c.covered, c.total), ("statements", 2, 3));
        assert_eq!(c.files[0].file, "svc/a.go");
        // older versions of Go start the block at the brace
        assert!([vec![(4, 6)], vec![(5, 6)]].contains(&c.files[0].missed));
        // an ordinary run measures nothing
        assert!(run(r, g, &Scope::All).coverage.is_none());
    }

    #[cfg(unix)]
    fn script(p: PathBuf, body: &str) {
        use std::os::unix::fs::PermissionsExt;
        write(p.clone(), &format!("#!/bin/sh\n{body}"));
        std::fs::set_permissions(p, std::fs::Permissions::from_mode(0o755)).unwrap();
    }

    /// Fake jest and vitest that write what theirs write where the arguments say.
    #[cfg(unix)]
    #[test]
    fn jest_and_vitest_write_lcov_in_the_scratch_folder() {
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        let body = |flag: &str| {
            format!(
                r#"for a in "$@"; do case "$a" in
  --outputFile=*) echo '{{"testResults":[{{"name":"a.test.js","assertionResults":[{{"fullName":"adds","status":"passed"}}]}}]}}' > "${{a#*=}}" ;;
  {flag}=*) mkdir -p "${{a#*=}}"; printf 'SF:src/a.js\nDA:1,1\nDA:2,0\nend_of_record\nSF:/elsewhere/b.js\nDA:1,0\nend_of_record\n' > "${{a#*=}}/lcov.info" ;;
esac; done
"#
            )
        };
        for (dir, tool, flag) in [
            ("api", "jest", "--coverageDirectory"),
            ("web", "vitest", "--coverage.reportsDirectory"),
        ] {
            write(
                r.join(dir).join("package.json"),
                &format!("{{\"devDependencies\":{{\"{tool}\":\"1\"}}}}"),
            );
            script(
                r.join(dir).join("node_modules/.bin").join(tool),
                &body(flag),
            );
        }
        let rs = detect_runners(r);
        assert!(rs[1].coverage_missing.contains("@vitest/coverage-v8"));
        let refused = run(r, &rs[1], &Scope::Coverage);
        assert!(!refused.ran && refused.note.contains("@vitest/coverage-v8"));
        std::fs::create_dir_all(r.join("web/node_modules/@vitest/coverage-v8")).unwrap();
        for (i, f) in ["api/src/a.js", "web/src/a.js"].iter().enumerate() {
            let rep = run(r, &detect_runners(r)[i], &Scope::Coverage);
            assert_eq!(rep.results[0].status, Status::Passed);
            let c = rep.coverage.unwrap_or_else(|| panic!("{}", rep.note));
            assert_eq!((c.files.len(), c.covered, c.total), (1, 1, 2));
            assert_eq!(c.files[0].file, *f);
        }
    }

    /// A stand-in for coverage.py in the project's folder (`python3 -m` looks there first).
    #[test]
    fn python_runs_under_coverage_and_a_missing_report_is_said() {
        if !on_path("python3") {
            return;
        }
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        write(
            r.join("coverage.py"),
            "import os, runpy, sys\ndb = os.environ['COVERAGE_FILE']\nif sys.argv[1] == 'run':\n    open(db, 'w').write('x')\n    sys.argv = sys.argv[3:]\n    runpy.run_module('unittest', run_name='__main__', alter_sys=True)\nelif os.path.exists('broken'):\n    sys.exit('No data to report.')\nelse:\n    assert os.path.exists(db)\n    open(sys.argv[-1], 'w').write('SF:app.py\\nDA:1,1\\nend_of_record\\n')\n",
        );
        write(r.join("tests/__init__.py"), "");
        write(
            r.join("tests/test_a.py"),
            "import unittest\nclass T(unittest.TestCase):\n    def test_ok(self):\n        pass\n",
        );
        let u = Runner {
            id: "unittest:.".into(),
            kind: RunnerKind::Unittest,
            dir: ".".into(),
            command: String::new(),
            available: true,
            reason: String::new(),
            coverage_missing: String::new(),
            benches: false,
            addresses: vec![],
            tags: vec![],
        };
        let rep = run(r, &u, &Scope::Coverage);
        assert_eq!(rep.counts(), (1, 0, 0), "{rep:?}");
        assert_eq!(rep.coverage.unwrap().files[0].file, "app.py");
        write(r.join("broken"), "");
        let rep = run(r, &u, &Scope::Coverage);
        assert!(rep.ok && rep.coverage.is_none());
        assert!(rep.note.contains("No data to report"), "{}", rep.note);
    }
}
