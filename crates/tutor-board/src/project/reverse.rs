//! E3: the specification of code that already exists, written back from the code (the idea of reverse engineering
//! a system into specs — credit: the Reversa project — in our own pipeline; nothing of its text).
//!
//! [`plan`] is pure: from the project's files (path, size) and the specification as it is now, it says the units
//! of the code (folders, split until each is small enough to read in one go), the phases of the work, which are
//! already done — derived from the files themselves, so a stopped run resumes where it stopped — and an estimate of
//! the tokens and the cost BEFORE anything runs. The phases:
//!
//! 1. `scout` — the product and its context (`docs/spec/README.md`);
//! 2. `modules` — one document per unit (`docs/spec/modules/<unit>.md`): what it does, its entry points, the data
//!    it keeps, what it depends on;
//! 3. `rules` — the business rules and the functional requirements across units (`business-rules.md`,
//!    `requirements.md`, each with its real `Código:` and its confidence);
//! 4. `architecture` — `docs/spec/architecture.md`: the system's context and containers as Mermaid (the Studio
//!    imports it);
//! 5. `quality` — quality requirements, constraints and the decisions the code shows (`quality.md`,
//!    `constraints.md`, `docs/adr`, all `Proposto`);
//! 6. `review` — `spec.check` with no errors; what was inferred and not confirmed stays a gap for the human.
//!
//! It writes documents only; never code.

use std::collections::BTreeMap;

use serde::Serialize;

use super::methods::is_test_path;
use super::spec::Spec;

/// A unit with more source files than this is split by one more folder (down to [`MAX_DEPTH`]).
pub const SPLIT_OVER: usize = 60;
pub const MAX_DEPTH: usize = 5;
pub const MAX_UNITS: usize = 40;
/// What the agent reads of one unit at most (outlines and the files that matter, not all of a big one).
const READ_CAP: u64 = 160 * 1024;

const CODE_EXT: &[&str] = &[
    "rs", "go", "py", "ts", "tsx", "js", "jsx", "mjs", "java", "kt", "kts", "swift", "cs", "cpp",
    "cc", "c", "h", "hpp", "rb", "php", "sql", "scala", "ex", "exs", "dart", "vue", "svelte", "tf",
    "sh", "lua", "clj", "fs", "erl",
];
/// Folders that only hold other modules: a unit is named by what is under them.
const CONTAINERS: &[&str] = &[
    "src",
    "crates",
    "apps",
    "packages",
    "services",
    "lib",
    "libs",
    "internal",
    "cmd",
    "pkg",
    "modules",
    "app",
    "components",
    "features",
];
const SKIP: &[&str] = &[
    "node_modules",
    "target",
    "dist",
    "build",
    "vendor",
    ".git",
    "docs",
    "coverage",
    "__pycache__",
    ".venv",
    "venv",
    "out",
    "bin",
    "obj",
    "fixtures",
    "snapshots",
    "__snapshots__",
    "generated",
    "gen",
];

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Unit {
    /// The folder (or file prefix) the unit is.
    pub path: String,
    pub files: usize,
    pub tests: usize,
    pub bytes: u64,
    /// Where its document goes.
    pub doc: String,
    pub done: bool,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Phase {
    pub name: &'static str,
    pub done: bool,
    /// What it writes.
    pub writes: Vec<String>,
    pub input_tokens: u64,
    pub output_tokens: u64,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Estimate {
    /// Of what is NOT done yet; low and high (the agent decides how much it reads).
    pub input_tokens: (u64, u64),
    pub output_tokens: (u64, u64),
    /// Dollars at each priced model, low and high, for the person to compare.
    pub usd: BTreeMap<String, (f64, f64)>,
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Plan {
    pub source_files: usize,
    pub test_files: usize,
    pub source_bytes: u64,
    pub units: Vec<Unit>,
    /// Units left out by [`MAX_UNITS`] (the smallest); the person can name them in a second run.
    pub units_left_out: usize,
    pub phases: Vec<Phase>,
    /// The first phase not done, or none when all are.
    pub next: Option<&'static str>,
    pub estimate: Estimate,
}

fn ext(path: &str) -> &str {
    path.rsplit('/')
        .next()
        .and_then(|n| n.rsplit_once('.'))
        .map(|(_, e)| e)
        .unwrap_or("")
}

/// E4: production code — a source file that is not a test (the guided gate asks for an issue or a requirement
/// before Co-Dev changes one). Documents, configuration, tests and vendored or generated code are not.
pub fn is_production(path: &str) -> bool {
    let p = path.trim().trim_start_matches("./").replace('\\', "/");
    is_source(&p) && !is_test_path(&p)
}

fn is_source(path: &str) -> bool {
    let segs: Vec<&str> = path.split('/').collect();
    if segs[..segs.len().saturating_sub(1)]
        .iter()
        .any(|s| SKIP.contains(s) || s.starts_with('.'))
    {
        return false;
    }
    let e = ext(path).to_ascii_lowercase();
    CODE_EXT.contains(&e.as_str()) && !path.ends_with(".d.ts") && !path.contains(".min.")
}

/// The unit key of `path` at `depth` extra folders: the containers, then the first folder that is not one, then
/// `depth` more folders (never the file itself).
fn key(path: &str, depth: usize) -> String {
    let segs: Vec<&str> = path.split('/').collect();
    let dirs = &segs[..segs.len() - 1];
    let mut n = 0;
    while n < dirs.len() && CONTAINERS.contains(&dirs[n]) {
        n += 1;
    }
    // a file right under the root or a container belongs to that folder
    let end = (n + 1 + depth).min(dirs.len());
    if end == 0 {
        return ".".into();
    }
    dirs[..end.max(n.min(dirs.len()))].join("/")
}

fn slug(path: &str) -> String {
    if path == "." {
        return "root".into();
    }
    path.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect()
}

pub const MODULES_DIR: &str = "docs/spec/modules";

/// A file of the project: its relative path and its size.
type FileRef<'a> = &'a (String, u64);

/// See the module documentation. `files`: every file of the project (relative path, size); `exists`: whether a path
/// of the project exists (the documents already written).
pub fn plan(files: &[(String, u64)], spec: &Spec, exists: &dyn Fn(&str) -> bool) -> Plan {
    let src: Vec<&(String, u64)> = files.iter().filter(|(p, _)| is_source(p)).collect();
    let (tests, code): (Vec<FileRef<'_>>, Vec<FileRef<'_>>) =
        src.iter().partition(|(p, _)| is_test_path(p));
    // group by folder, splitting a unit that is too big by one more folder
    let mut depth_of: BTreeMap<String, usize> = BTreeMap::new();
    let mut groups: BTreeMap<String, Vec<&(String, u64)>>;
    loop {
        groups = BTreeMap::new();
        for f in &code {
            let mut d = 0;
            // the deepest split decided for one of its ancestors' keys
            for k in 0..=MAX_DEPTH {
                if depth_of.get(&key(&f.0, k)).is_some_and(|x| *x > k) {
                    d = k + 1;
                } else {
                    break;
                }
            }
            groups.entry(key(&f.0, d)).or_default().push(f);
        }
        let mut split = false;
        for (k, v) in &groups {
            let d = k.matches('/').count();
            if v.len() > SPLIT_OVER && d < MAX_DEPTH && !depth_of.contains_key(k) {
                // only if splitting gives more than one unit
                let depth_here = (0..=MAX_DEPTH)
                    .find(|x| key(&v[0].0, *x) == *k)
                    .unwrap_or(0);
                let kids: std::collections::HashSet<String> =
                    v.iter().map(|f| key(&f.0, depth_here + 1)).collect();
                if kids.len() > 1 {
                    depth_of.insert(k.clone(), depth_here + 1);
                    split = true;
                }
            }
        }
        if !split {
            break;
        }
    }
    let mut units: Vec<Unit> = groups
        .into_iter()
        .map(|(path, v)| {
            let doc = format!("{MODULES_DIR}/{}.md", slug(&path));
            let prefix = if path == "." {
                String::new()
            } else {
                format!("{path}/")
            };
            let tests = tests
                .iter()
                .filter(|(p, _)| prefix.is_empty() || p.starts_with(&prefix))
                .count();
            Unit {
                files: v.len(),
                tests,
                bytes: v.iter().map(|f| f.1).sum(),
                done: exists(&doc),
                doc,
                path,
            }
        })
        .collect();
    let mut left_out = 0;
    if units.len() > MAX_UNITS {
        units.sort_by(|a, b| b.bytes.cmp(&a.bytes).then(a.path.cmp(&b.path)));
        left_out = units.len() - MAX_UNITS;
        units.truncate(MAX_UNITS);
        units.sort_by(|a, b| a.path.cmp(&b.path));
    }
    let tok = |bytes: u64| bytes / 4;
    // each turn sends the context again (mostly read from the cache): about 3× what is read, plus the prompt
    let read_unit = |u: &Unit| tok(u.bytes.min(READ_CAP)) * 3 + 6_000;
    let docs_tokens: u64 = units.iter().map(|_| 1_200u64).sum();
    let p = |name, done, writes: Vec<String>, input, output| Phase {
        name,
        done,
        writes,
        input_tokens: input,
        output_tokens: output,
    };
    let pending_units: Vec<&Unit> = units.iter().filter(|u| !u.done).collect();
    let phases = vec![
        p(
            "scout",
            exists("docs/spec/README.md"),
            vec!["docs/spec/README.md".into()],
            25_000,
            1_500,
        ),
        p(
            "modules",
            !units.is_empty() && pending_units.is_empty(),
            units.iter().map(|u| u.doc.clone()).collect(),
            pending_units.iter().map(|u| read_unit(u)).sum(),
            pending_units.len() as u64 * 1_200,
        ),
        p(
            "rules",
            !spec.rules.is_empty() || !spec.requirements.is_empty(),
            vec![
                "docs/spec/business-rules.md".into(),
                "docs/spec/requirements.md".into(),
            ],
            docs_tokens * 3 + 30_000,
            units.len() as u64 * 600 + 2_000,
        ),
        p(
            "architecture",
            exists("docs/spec/architecture.md"),
            vec!["docs/spec/architecture.md".into()],
            docs_tokens * 2 + 20_000,
            2_500,
        ),
        p(
            "quality",
            !spec.quality.is_empty() || !spec.constraints.is_empty() || !spec.adrs.is_empty(),
            vec![
                "docs/spec/quality.md".into(),
                "docs/spec/constraints.md".into(),
                "docs/adr/".into(),
            ],
            docs_tokens + 25_000,
            3_000,
        ),
        p(
            "review",
            spec.exists && !spec.check().iter().any(|x| x.severity == "error"),
            vec![],
            20_000,
            1_000,
        ),
    ];
    let next = phases.iter().find(|ph| !ph.done).map(|ph| ph.name);
    let (input, output) = phases
        .iter()
        .filter(|ph| !ph.done)
        .fold((0u64, 0u64), |(i, o), ph| {
            (i + ph.input_tokens, o + ph.output_tokens)
        });
    let range = |x: u64| (x / 2, x * 2);
    let usd = prices()
        .iter()
        .map(|(m, inp, out)| {
            let c = |i: u64, o: u64| (i as f64 * inp + o as f64 * out) / 1_000_000.0;
            let (il, ih) = range(input);
            let (ol, oh) = range(output);
            (m.to_string(), (round2(c(il, ol)), round2(c(ih, oh))))
        })
        .collect();
    Plan {
        source_files: code.len(),
        test_files: tests.len(),
        source_bytes: code.iter().map(|f| f.1).sum(),
        units,
        units_left_out: left_out,
        phases,
        next,
        estimate: Estimate {
            input_tokens: range(input),
            output_tokens: range(output),
            usd,
        },
    }
}

fn round2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

/// `(model, input, output)` dollars per million tokens — set by the host from `tutor_agent::cost::PRICES` (this crate
/// does not depend on the agent); empty: no dollars, tokens only.
static PRICES: std::sync::OnceLock<Vec<(String, f64, f64)>> = std::sync::OnceLock::new();

pub fn set_prices(p: Vec<(String, f64, f64)>) {
    let _ = PRICES.set(p);
}

fn prices() -> &'static [(String, f64, f64)] {
    PRICES.get().map(Vec::as_slice).unwrap_or(&[])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn files(list: &[(&str, u64)]) -> Vec<(String, u64)> {
        list.iter().map(|(p, s)| (p.to_string(), *s)).collect()
    }

    #[test]
    fn units_are_folders_under_the_containers_and_tests_and_vendored_code_are_not_units() {
        let f = files(&[
            ("src/orders/mod.rs", 4000),
            ("src/orders/pay.rs", 8000),
            ("src/products/mod.rs", 4000),
            ("src/main.rs", 400),
            ("tests/orders_test.rs", 1000),
            ("src/orders/pay_test.go", 100),
            ("node_modules/x/index.js", 99999),
            ("docs/guide.md", 100),
            ("README.md", 10),
            ("web/app.ts", 2000),
            ("crates/core/src/lib.rs", 3000),
        ]);
        let p = plan(&f, &Spec::default(), &|_| false);
        let paths: Vec<&str> = p.units.iter().map(|u| u.path.as_str()).collect();
        assert_eq!(
            paths,
            vec!["crates/core", "src", "src/orders", "src/products", "web"],
            "{p:#?}"
        );
        let orders = p.units.iter().find(|u| u.path == "src/orders").unwrap();
        assert_eq!((orders.files, orders.tests, orders.bytes), (2, 1, 12000));
        assert_eq!(orders.doc, "docs/spec/modules/src-orders.md");
        assert_eq!(p.test_files, 2);
        assert_eq!(p.source_files, 6);
        assert_eq!(p.next, Some("scout"));
    }

    #[test]
    fn a_big_unit_is_split_by_one_more_folder() {
        let mut list = vec![];
        for i in 0..50 {
            list.push((format!("app/billing/invoices/f{i}.py"), 100u64));
            list.push((format!("app/billing/taxes/f{i}.py"), 100u64));
        }
        list.push(("app/billing/__init__.py".into(), 10));
        let p = plan(&list, &Spec::default(), &|_| false);
        let paths: Vec<&str> = p.units.iter().map(|u| u.path.as_str()).collect();
        assert_eq!(
            paths,
            vec!["app/billing", "app/billing/invoices", "app/billing/taxes"],
            "{paths:?}"
        );
    }

    #[test]
    fn what_is_written_is_done_and_the_estimate_counts_only_what_is_left() {
        set_prices(vec![("model-a".into(), 2.0, 10.0)]);
        let f = files(&[("src/a/x.rs", 40_000), ("src/b/y.rs", 40_000)]);
        let none = plan(&f, &Spec::default(), &|_| false);
        let some = plan(&f, &Spec::default(), &|p| {
            p == "docs/spec/README.md" || p == "docs/spec/modules/src-a.md"
        });
        assert!(some.units.iter().find(|u| u.path == "src/a").unwrap().done);
        assert!(some.phases[0].done && !some.phases[1].done);
        assert_eq!(some.next, Some("modules"));
        assert!(some.estimate.input_tokens.1 < none.estimate.input_tokens.1);
        let (lo, hi) = none.estimate.usd["model-a"];
        assert!(lo > 0.0 && hi > lo, "{lo} {hi}");
        let all = plan(&f, &Spec::default(), &|_| true);
        assert!(all.phases[1].done);
    }

    #[test]
    fn production_code_is_source_that_is_not_a_test_a_document_or_vendored() {
        for p in [
            "src/orders/pay.rs",
            "./web/app.ts",
            "cmd/api/main.go",
            "app/models.py",
        ] {
            assert!(is_production(p), "{p}");
        }
        for p in [
            "tests/flow.rs",
            "src/orders/pay_test.go",
            "web/app.test.ts",
            "docs/spec/requirements.md",
            "README.md",
            "Cargo.toml",
            "node_modules/x/index.js",
            "src/x.d.ts",
        ] {
            assert!(!is_production(p), "{p}");
        }
    }

    #[test]
    fn too_many_units_keep_the_biggest_and_say_how_many_were_left_out() {
        let list: Vec<(String, u64)> = (0..50)
            .map(|i| (format!("pkg{i}/m.go"), 100 + i as u64))
            .collect();
        let p = plan(&list, &Spec::default(), &|_| false);
        assert_eq!(p.units.len(), MAX_UNITS);
        assert_eq!(p.units_left_out, 10);
        assert!(
            !p.units.iter().any(|u| u.path == "pkg0"),
            "the smallest are left out"
        );
    }
}
