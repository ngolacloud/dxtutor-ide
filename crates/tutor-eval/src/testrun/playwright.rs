//! Playwright's end-to-end tests (ADR-0018 G7): its JSON report, with the screenshots, videos and traces it already keeps
//! in the project's own results folder.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{clip, read, rel, CaseResult, Runner, RunnerKind, Scope, Status};

/// A file a test left behind.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Artifact {
    pub name: String,
    /// Relative to the project root.
    pub path: String,
    pub kind: ArtifactKind,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ArtifactKind {
    Image,
    Video,
    Trace,
    Other,
}

const CONFIGS: [&str; 5] = ["ts", "js", "mjs", "cjs", "mts"];

/// The folder whose `node_modules` has Playwright: the config's, or one above it inside the project.
fn home(root: &Path, config_dir: &Path) -> Option<PathBuf> {
    config_dir
        .ancestors()
        .take_while(|d| d.starts_with(root))
        .find(|d| d.join("node_modules/.bin/playwright").is_file())
        .map(Path::to_path_buf)
}

/// The tags in the source of the tests: `"@slow"` as a tag, or a word of the title.
fn tags(text: &str) -> Vec<String> {
    let re = regex::Regex::new(r#"["'` ]@([A-Za-z][\w-]*)["'` ]"#).expect("a fixed pattern");
    text.lines()
        .filter(|l| {
            ["test", "describe", "tag", "it("]
                .iter()
                .any(|w| l.contains(w))
        })
        .flat_map(|l| {
            // two tags in a row share the space between them
            let l = l.replace(' ', "  ");
            re.captures_iter(&l)
                .map(|c| c[1].to_string())
                .collect::<Vec<_>>()
        })
        .collect()
}

pub(super) fn detect(root: &Path, files: &[String], out: &mut Vec<Runner>) {
    for f in files {
        let (dir, name) = f.rsplit_once('/').unwrap_or((".", f));
        if !name
            .strip_prefix("playwright.config.")
            .is_some_and(|e| CONFIGS.contains(&e))
        {
            continue;
        }
        let home = home(root, &root.join(dir));
        let mut found: Vec<String> = files
            .iter()
            .filter(|t| dir == "." || t.starts_with(&format!("{dir}/")))
            .filter(|t| {
                [".spec.", ".test.", ".e2e."].iter().any(|m| t.contains(m))
                    && [".ts", ".js", ".mjs", ".tsx"]
                        .iter()
                        .any(|e| t.ends_with(e))
            })
            .take(500)
            .map(|t| read(&root.join(t)))
            .filter(|t| t.contains("test"))
            .flat_map(|t| tags(&t))
            .collect();
        found.sort();
        found.dedup();
        out.push(Runner {
            id: format!("playwright:{f}"),
            kind: RunnerKind::Playwright,
            dir: dir.into(),
            command: format!(
                "playwright test --config {}",
                rel(home.as_deref().unwrap_or(root), &root.join(f))
            ),
            available: home.is_some(),
            reason: if home.is_some() {
                String::new()
            } else {
                "playwright is not installed in node_modules (run npm install)".into()
            },
            coverage_missing: "Playwright measures no coverage of the project".into(),
            benches: false,
            addresses: vec![],
            tags: found,
        });
    }
}

/// The program, its arguments and the folder it runs in.
pub(super) fn command(
    root: &Path,
    r: &Runner,
    scope: &Scope,
) -> Option<(String, Vec<String>, PathBuf)> {
    let config = root.join(r.id.strip_prefix("playwright:")?);
    let home = home(root, config.parent()?)?;
    let mut a = vec![
        "test".to_string(),
        "--config".into(),
        rel(&home, &config),
        "--reporter=json".into(),
    ];
    match scope {
        // `<file>:<line>`, matched against the whole path
        Scope::Case { name } => a.push(super::regex_escape(name)),
        Scope::Changed { .. } => a.push("--only-changed".into()),
        Scope::Tag { name } => a.extend(["--grep".into(), format!("@{name}(?![\\w-])")]),
        Scope::All | Scope::Coverage | Scope::Bench => {}
    }
    Some((
        home.join("node_modules/.bin/playwright")
            .display()
            .to_string(),
        a,
        home,
    ))
}

pub(super) fn env(cmd: &mut Command, report: &Path) {
    // `CI` changes what many configs do (more retries, never the dev server that is already up)
    cmd.env_remove("CI")
        .env_remove("FORCE_COLOR")
        .env("PLAYWRIGHT_JSON_OUTPUT_FILE", report)
        // the name it had before 1.4x
        .env("PLAYWRIGHT_JSON_OUTPUT_NAME", report);
}

fn plain(s: &str) -> String {
    let re = regex::Regex::new("\u{1b}\\[[0-9;]*[A-Za-z]").expect("a fixed pattern");
    re.replace_all(s, "").to_string()
}

/// The report's tests: one per project (browser) that ran it. The last attempt is the one shown.
pub fn parse_playwright(json: &str, root: &Path) -> Vec<CaseResult> {
    let v: Value = serde_json::from_str(json).unwrap_or_default();
    let base = PathBuf::from(v["config"]["rootDir"].as_str().unwrap_or(""));
    let mut out = vec![];
    for s in v["suites"].as_array().into_iter().flatten() {
        suite(s, &[], &base, root, &mut out);
    }
    out
}

fn suite(s: &Value, above: &[String], base: &Path, root: &Path, out: &mut Vec<CaseResult>) {
    for spec in s["specs"].as_array().into_iter().flatten() {
        for t in spec["tests"].as_array().into_iter().flatten() {
            out.extend(case(spec, t, above, base, root));
        }
    }
    for inner in s["suites"].as_array().into_iter().flatten() {
        let mut path = above.to_vec();
        path.extend(inner["title"].as_str().map(String::from));
        suite(inner, &path, base, root, out);
    }
}

fn case(spec: &Value, t: &Value, above: &[String], base: &Path, root: &Path) -> Option<CaseResult> {
    let real = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    let inside = |p: &Path| {
        p.strip_prefix(root)
            .or_else(|_| p.strip_prefix(&real))
            .ok()
            .map(|r| r.to_string_lossy().replace('\\', "/"))
    };
    let written = spec["file"].as_str()?;
    let file = inside(&base.join(written)).unwrap_or_else(|| written.to_string());
    let mut title = above.to_vec();
    title.push(spec["title"].as_str()?.to_string());
    let mut name = title.join(" › ");
    if let Some(p) = t["projectName"].as_str().filter(|p| !p.is_empty()) {
        name.push_str(&format!(" [{p}]"));
    }
    let status = match t["status"].as_str()? {
        "expected" | "flaky" => Status::Passed,
        "skipped" => Status::Skipped,
        _ => Status::Failed,
    };
    let tries = t["results"].as_array().cloned().unwrap_or_default();
    let last = tries.last().cloned().unwrap_or_default();
    let failed = status == Status::Failed;
    let message = if failed {
        let m = plain(last["error"]["message"].as_str().unwrap_or(""));
        (!m.is_empty()).then_some(m)
    } else {
        // it passed, but not at the first attempt
        (t["status"] == "flaky").then(|| format!("flaky: passed on attempt {}", tries.len()))
    };
    let mut text = String::new();
    if failed {
        text.push_str(&plain(last["error"]["snippet"].as_str().unwrap_or("")));
        for k in ["stdout", "stderr"] {
            for l in last[k].as_array().into_iter().flatten() {
                if text.len() < 64 * 1024 {
                    text.push_str(if text.is_empty() || text.ends_with('\n') {
                        ""
                    } else {
                        "\n"
                    });
                    text.push_str(&plain(l["text"].as_str().unwrap_or("")));
                }
            }
        }
    }
    let artifacts = last["attachments"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|a| {
            let path = inside(Path::new(a["path"].as_str()?))?;
            let name = a["name"].as_str().unwrap_or("").to_string();
            let ty = a["contentType"].as_str().unwrap_or("");
            let kind = if ty.starts_with("image/") {
                ArtifactKind::Image
            } else if ty.starts_with("video/")
                && [".webm", ".mp4"].iter().any(|e| path.ends_with(e))
            {
                ArtifactKind::Video
            } else if name == "trace" && path.ends_with(".zip") {
                ArtifactKind::Trace
            } else {
                ArtifactKind::Other
            };
            Some(Artifact { name, path, kind })
        })
        .collect();
    Some(CaseResult {
        id: format!("playwright:{file}::{name}"),
        name,
        suite: file.clone(),
        file: Some(file),
        line: spec["line"].as_u64().map(|l| l as u32),
        status,
        duration_ms: (!tries.is_empty())
            .then(|| tries.iter().filter_map(|r| r["duration"].as_u64()).sum()),
        message,
        output: (!text.trim().is_empty()).then(|| clip(&text, 8 * 1024)),
        artifacts,
    })
}

#[cfg(test)]
mod tests {
    use super::super::{detect_runners, run};
    use super::*;

    /// Cut from a real report of Playwright 1.66.
    const REPORT: &str = r#"{"config":{"rootDir":"/p/web/e2e"},"suites":[{"title":"a.spec.ts","file":"a.spec.ts","specs":[],"suites":[{"title":"cart","file":"a.spec.ts","specs":[
      {"title":"adds","ok":true,"tags":["fast"],"tests":[{"projectName":"chromium","results":[{"status":"failed","duration":3},{"status":"passed","duration":2}],"status":"flaky"}],"file":"a.spec.ts","line":4},
      {"title":"pays @slow","ok":false,"tests":[{"projectName":"","results":[{"status":"failed","duration":9},{"status":"failed","duration":5,"error":{"message":"Error: \u001b[2mexpect(\u001b[22mx)\n\nExpected: \u001b[32m2\u001b[39m","snippet":"> 5 | x"},"stdout":[{"text":"hello\n"}],"stderr":[],
        "attachments":[{"name":"screenshot","contentType":"image/png","path":"/p/web/test-results/a/s.png"},{"name":"trace","contentType":"application/zip","path":"/p/web/test-results/a/trace.zip"},{"name":"video","contentType":"video/webm","path":"/elsewhere/v.webm"},{"name":"inline","contentType":"text/plain","body":"eA=="}]}],"status":"unexpected"}],"file":"a.spec.ts","line":5},
      {"title":"later","tests":[{"projectName":"","results":[],"status":"skipped"}],"file":"a.spec.ts","line":6}]}]}]}"#;

    #[test]
    fn the_report_gives_each_test_its_last_attempt_and_its_files() {
        let r = parse_playwright(REPORT, Path::new("/p"));
        let st: Vec<_> = r
            .iter()
            .map(|c| (c.name.as_str(), c.status, c.line, c.duration_ms))
            .collect();
        assert_eq!(
            st,
            [
                ("cart › adds [chromium]", Status::Passed, Some(4), Some(5)),
                ("cart › pays @slow", Status::Failed, Some(5), Some(14)),
                ("cart › later", Status::Skipped, Some(6), None),
            ]
        );
        assert_eq!(r[0].message.as_deref(), Some("flaky: passed on attempt 2"));
        assert_eq!(r[1].file.as_deref(), Some("web/e2e/a.spec.ts"));
        assert_eq!(
            r[1].message.as_deref(),
            Some("Error: expect(x)\n\nExpected: 2")
        );
        assert_eq!(r[1].output.as_deref(), Some("> 5 | x\nhello\n"));
        // a file outside the project is not offered
        assert_eq!(
            r[1].artifacts
                .iter()
                .map(|a| (a.path.as_str(), a.kind))
                .collect::<Vec<_>>(),
            [
                ("web/test-results/a/s.png", ArtifactKind::Image),
                ("web/test-results/a/trace.zip", ArtifactKind::Trace)
            ]
        );
        assert!(parse_playwright("", Path::new("/p")).is_empty());
    }

    #[test]
    fn tags_come_from_the_tests_not_from_imports() {
        let mut t = tags("import { test } from \"@playwright/test\";\ntest('pays @slow @smoke-1', { tag: ['@fast'] }, x);\nconst mail = 'a@test.com';\n");
        t.sort();
        assert_eq!(t, ["fast", "slow", "smoke-1"]);
    }

    fn write(p: PathBuf, s: &str) {
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, s).unwrap();
    }

    /// The real tool, from this repository's `node_modules`; these tests open no browser.
    #[cfg(unix)]
    #[test]
    #[ignore = "needs npm ci in this repository"]
    fn real_playwright_runs_by_test_and_by_tag() {
        let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
        let d = tempfile::tempdir().unwrap();
        let r = d.path();
        write(r.join("web/e2e/playwright.config.ts"), "import { defineConfig } from \"@playwright/test\";\nexport default defineConfig({ outputDir: \"../out\" });\n");
        write(r.join("web/e2e/a.spec.ts"), "import { test, expect } from \"@playwright/test\";\nimport * as fs from \"fs\";\ntest(\"adds\", { tag: \"@fast\" }, async () => { expect(process.env.CI).toBeUndefined(); });\ntest(\"pays @slow\", async ({}, info) => {\n  const p = info.outputPath(\"s.png\"); fs.writeFileSync(p, \"x\");\n  await info.attach(\"screenshot\", { path: p, contentType: \"image/png\" });\n  expect(1).toBe(2);\n});\n");
        assert!(!detect_runners(r)[0].available);
        std::os::unix::fs::symlink(
            repo.canonicalize().unwrap().join("node_modules"),
            r.join("web/node_modules"),
        )
        .unwrap();
        let p = &detect_runners(r)[0];
        assert_eq!(p.id, "playwright:web/e2e/playwright.config.ts");
        assert_eq!(p.tags, ["fast", "slow"]);
        let all = run(r, p, &Scope::All);
        assert_eq!(all.counts(), (1, 1, 0), "{all:?}");
        let bad = all.results.iter().find(|c| c.status == Status::Failed);
        let shot = &bad.unwrap().artifacts[0];
        assert!(r.join(&shot.path).is_file(), "{shot:?}");
        let fast = run(
            r,
            p,
            &Scope::Tag {
                name: "fast".into(),
            },
        );
        assert_eq!(fast.counts(), (1, 0, 0), "{fast:?}");
        let one = run(
            r,
            p,
            &Scope::Case {
                name: "web/e2e/a.spec.ts:4".into(),
            },
        );
        assert_eq!(one.counts(), (0, 1, 0), "{one:?}");
    }
}
