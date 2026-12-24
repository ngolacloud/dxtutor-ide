//! ADR-0013 S6.2b: clippy on the candidate, with a CLOSED list of lints. Linting Rust compiles it, and compiling
//! runs the candidate's own code (`build.rs`, procedural macros): it happens only through [`Ctx::compile`] — the
//! system's sandbox, without network — and never otherwise. What cannot run (no sandbox, no clippy, a dependency that
//! was never downloaded, a candidate that does not compile) is said in the tools, never as passed, and does not block.
//!
//! The lints are forced (`--force-warn`): an `#[allow]` or a `[lints]` of the candidate does not hide them. Only the
//! default features and this machine's target are compiled.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use serde_json::Value;

use super::{ext_of, is_test_path, on_added, tool, Ctx, SecReport};

const UNINIT: &str =
    "write the value first (MaybeUninit::write, vec![0; n]), then assume it is initialized";
const CAST: &str = "convert with a safe API (from_ne_bytes, TryFrom, iter().map) instead of reinterpreting the memory";
const PTR: &str =
    "take a reference, or mark the function `unsafe` and say what the caller must guarantee";
const MODE: &str = "give the exact mode in octal (0o600 for something private)";

/// `(lint, OWASP category, severity, fix)`. `high` is only for what is undefined behaviour as written.
pub const LINTS: &[(&str, &str, &str, &str)] = &[
    // memory that was never written
    ("clippy::uninit_assumed_init", "A06", "high", UNINIT),
    ("clippy::uninit_vec", "A06", "high", UNINIT),
    ("invalid_value", "A06", "high", UNINIT),
    // conversions that are not valid
    ("clippy::transmuting_null", "A06", "high", CAST),
    ("clippy::transmute_null_to_fn", "A06", "high", CAST),
    ("clippy::wrong_transmute", "A06", "high", CAST),
    ("clippy::unsound_collection_transmute", "A06", "high", CAST),
    ("clippy::eager_transmute", "A06", "high", CAST),
    ("clippy::cast_slice_different_sizes", "A06", "high", CAST),
    ("invalid_reference_casting", "A06", "high", CAST),
    // raw pointers a safe caller can get wrong
    ("clippy::not_unsafe_ptr_arg_deref", "A06", "high", PTR),
    ("clippy::size_of_in_element_count", "A06", "high", PTR),
    // said, never blocking
    (
        "clippy::undocumented_unsafe_blocks",
        "A06",
        "low",
        "say in a `// SAFETY:` comment why it is sound",
    ),
    ("clippy::non_octal_unix_permissions", "A01", "medium", MODE),
    (
        "clippy::permissions_set_readonly_false",
        "A01",
        "medium",
        MODE,
    ),
];

/// The nearest `Cargo.toml` above each Rust file the change touches (tests left out), relative to the tree.
fn manifests<'a>(tree: &Path, files: impl Iterator<Item = &'a String>) -> BTreeSet<PathBuf> {
    files
        .filter(|f| ext_of(f) == "rs" && !is_test_path(f))
        .filter_map(|f| {
            Path::new(f)
                .ancestors()
                .skip(1)
                .map(|d| d.join("Cargo.toml"))
                .find(|m| tree.join(m).is_file())
        })
        .collect()
}

/// Why cargo stopped: its first `error`, else a compiler error, else the last line.
fn reason(stdout: &str, stderr: &str) -> String {
    if let Some(l) = stderr
        .lines()
        .find(|l| l.starts_with("error") && !l.starts_with("error: could not compile"))
    {
        return l.to_string();
    }
    stdout
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .find(|v| v["message"]["level"] == "error")
        .and_then(|v| v["message"]["message"].as_str().map(String::from))
        .unwrap_or_else(|| super::last_line(stderr))
}

/// Did cargo reach the end? A cut or killed output has no such line: it is not a clean result.
fn finished(stdout: &str) -> bool {
    stdout
        .lines()
        .rev()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .find(|v| v["reason"] == "build-finished")
        .is_some_and(|v| v["success"] == true)
}

/// The findings of cargo's JSON stream, on the added lines only. `workspace`: the folder the paths are relative to,
/// itself relative to the tree.
pub(super) fn parse(
    stdout: &str,
    workspace: &Path,
    tree: &Path,
    added: &BTreeMap<String, Vec<(usize, String)>>,
    out: &mut SecReport,
) {
    for v in stdout
        .lines()
        .filter_map(|l| serde_json::from_str::<Value>(l).ok())
        .filter(|v| v["reason"] == "compiler-message")
    {
        let m = &v["message"];
        let code = m["code"]["code"].as_str().unwrap_or("");
        let Some((lint, cat, sev, fix)) = LINTS.iter().find(|l| l.0 == code) else {
            continue;
        };
        let rule = lint.trim_start_matches("clippy::");
        let text = format!("{rule}: {}", m["message"].as_str().unwrap_or(""));
        let found = m["spans"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|s| s["is_primary"] == true)
            .find_map(|s| {
                let name = Path::new(s["file_name"].as_str()?);
                let file = match name.strip_prefix(tree) {
                    Ok(inside) => inside.to_path_buf(),
                    Err(_) => workspace.join(name),
                };
                let file = file.to_string_lossy().replace('\\', "/");
                let line = s["line_start"].as_u64()? as usize;
                if is_test_path(&file) {
                    return None;
                }
                on_added(added, "clippy", rule, cat, sev, &file, line, &text)
            });
        out.findings.extend(found.map(|mut f| {
            f.fix = (*fix).into();
            f
        }));
    }
}

pub(super) fn run(c: &Ctx, added: &BTreeMap<String, Vec<(usize, String)>>, out: &mut SecReport) {
    let manifests = manifests(c.tree, added.keys());
    if manifests.is_empty() {
        return;
    }
    let (status, detail) = lint(c, &manifests, added, out);
    out.tools.push(tool("clippy", status, false, &detail));
}

fn lint(
    c: &Ctx,
    manifests: &BTreeSet<PathBuf>,
    added: &BTreeMap<String, Vec<(usize, String)>>,
    out: &mut SecReport,
) -> (&'static str, String) {
    let compile = match &c.compile {
        Ok(f) => f,
        Err(why) => {
            return (
                "skipped",
                format!("the candidate is only compiled inside the sandbox: {why}"),
            )
        }
    };
    let install = "rustup component add clippy";
    if !(c.has)("cargo") || !(c.has)("cargo-clippy") {
        return ("not_installed", install.into());
    }
    let tree = std::fs::canonicalize(c.tree).unwrap_or_else(|_| c.tree.to_path_buf());
    let scratch = match tempfile::Builder::new().prefix("dxtutor-clippy-").tempdir() {
        Ok(d) => d,
        Err(e) => return ("failed", e.to_string()),
    };
    let at = std::fs::canonicalize(scratch.path()).unwrap_or_else(|_| scratch.path().into());
    let cargo = |args: &[&str], dir: &Path| {
        let mut cmd = (c.cmd)("cargo");
        cmd.args(args)
            // a compiler cache is a server outside the sandbox: it would compile there
            .env("RUSTC_WRAPPER", "")
            .env("TMPDIR", &at);
        compile(cmd, dir, &at)
    };
    let target = at.join("target");
    let target = target.to_string_lossy();
    let mut args = vec![
        "clippy",
        "--frozen",
        "--message-format=json",
        "--target-dir",
        &target,
        "--",
        "--cap-lints",
        "warn",
    ];
    for l in LINTS {
        args.extend(["--force-warn", l.0]);
    }
    for m in manifests {
        let dir = tree.join(m.parent().unwrap_or(Path::new("")));
        let top = match cargo(
            &["locate-project", "--workspace", "--message-format", "plain"],
            &dir,
        ) {
            Ok((true, so, _)) => PathBuf::from(so.trim()),
            Ok((false, so, se)) => {
                return ("failed", format!("{}: {}", m.display(), reason(&so, &se)))
            }
            Err(e) => return ("failed", e),
        };
        let workspace = top
            .parent()
            .and_then(|p| p.strip_prefix(&tree).ok())
            .map(Path::to_path_buf)
            .unwrap_or_default();
        match cargo(&args, &dir) {
            Ok((ok, so, se)) => {
                parse(&so, &workspace, &tree, added, out);
                if !ok && se.contains("cargo-clippy") && se.contains("is not installed") {
                    return ("not_installed", install.into());
                }
                if !ok || !finished(&so) {
                    return ("failed", format!("{}: {}", m.display(), reason(&so, &se)));
                }
            }
            Err(e) => return ("failed", e),
        }
    }
    ("ran", format!("{} lints, in the sandbox", LINTS.len()))
}
