//! Terragrunt units in the IaC pipeline (ADR-0015 O5).
//!
//! A unit is a folder whose `terragrunt.hcl` says what to run: the module it takes (`terraform { source }`), the
//! configuration it inherits (`include`), its inputs and its state. Running `tofu` there by itself would ignore all of
//! that — and plan against another state —, so everything that asks a unit about its plan, its drift or its state goes
//! through `terragrunt`, which runs OpenTofu or Terraform itself. A `terragrunt.hcl` that others only inherit (the old
//! name of `root.hcl`) is not a unit.
//!
//! From Terragrunt's documentation (docs.terragrunt.com, read 2026-12-22), for the CLI with `TG_*` variables and
//! `hcl fmt`; nothing here was measured with the real binary (the ADR's live checklist has that):
//! - its own log lines and a prefix on OpenTofu's output can reach stdout: `TG_TF_FORWARD_STDOUT` and
//!   `TG_LOG_LEVEL=error` take them away, and [`json_doc`] finds the document if something still precedes it;
//! - it can create the state's bucket: only when asked (`TG_BACKEND_BOOTSTRAP`), and the pipeline says no;
//! - with a `source` it works in `.terragrunt-cache/<hash>/<hash>/`, where `.terraform` and a local state then are.

use std::path::{Path, PathBuf};
use std::process::Command;

/// The file that makes a folder a unit.
pub const FILE: &str = "terragrunt.hcl";
pub const TOOL: &str = "terragrunt";
/// Where Terragrunt copies a unit's module and runs it.
const CACHE: &str = ".terragrunt-cache";

/// Is this folder a unit?
pub fn is_unit(wd: &Path) -> bool {
    let Ok(text) = std::fs::read_to_string(wd.join(FILE)) else {
        return false;
    };
    crate::iac::has_tf(wd) || runs_something(&text)
}

/// Does this `terragrunt.hcl` include another, or name a module of its own?
fn runs_something(text: &str) -> bool {
    let mut depth = 0i32;
    let mut top = String::new();
    for l in text.lines() {
        let l = l.trim();
        if l.starts_with('#') || l.starts_with("//") {
            continue;
        }
        let word = l
            .split(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
            .next()
            .unwrap_or("");
        if depth == 0 && l.contains('{') {
            top = word.to_string();
            if top == "include" {
                return true;
            }
        }
        // `source` of the `terraform` block itself, also when it is written in one line
        let body = if depth == 0 {
            l.split_once('{').map(|(_, b)| b.trim()).unwrap_or("")
        } else {
            l
        };
        let named = body
            .strip_prefix("source")
            .is_some_and(|r| r.trim_start().starts_with('='));
        if top == "terraform" && depth <= 1 && named {
            return true;
        }
        depth += l.matches('{').count() as i32 - l.matches('}').count() as i32;
    }
    false
}

/// How a command of the pipeline runs: nothing interactive, nothing created on the way, OpenTofu's own words on stdout.
/// Harmless for the other tools.
pub fn quiet(c: &mut Command) {
    c.env("TG_NON_INTERACTIVE", "true")
        .env("TG_NO_COLOR", "true")
        .env("TG_LOG_LEVEL", "error")
        .env("TG_TF_FORWARD_STDOUT", "true")
        .env("TG_BACKEND_BOOTSTRAP", "false");
}

/// The JSON document in what a command printed, without the lines before or after it. Text with no document in it comes
/// back as it is, so that reading it fails instead of looking empty.
pub fn json_doc(out: &str) -> &str {
    let mut at = 0;
    for l in out.split_inclusive('\n') {
        if l.starts_with('{') {
            let mut docs =
                serde_json::Deserializer::from_str(&out[at..]).into_iter::<serde::de::IgnoredAny>();
            if let Some(Ok(_)) = docs.next() {
                return &out[at..at + docs.byte_offset()];
            }
        }
        at += l.len();
    }
    out
}

/// The folder a unit's `.terraform` is in: its own, or the copy in the cache used last.
pub fn work_home(wd: &Path) -> PathBuf {
    fn walk(dir: &Path, depth: usize, best: &mut Option<(std::time::SystemTime, PathBuf)>) {
        let Ok(rd) = std::fs::read_dir(dir) else {
            return;
        };
        for e in rd.flatten() {
            // a link is not followed
            if !e.file_type().is_ok_and(|t| t.is_dir()) {
                continue;
            }
            if e.file_name() == ".terraform" {
                let when = e
                    .metadata()
                    .and_then(|m| m.modified())
                    .unwrap_or(std::time::UNIX_EPOCH);
                if best.as_ref().is_none_or(|(t, _)| when > *t) {
                    *best = Some((when, dir.to_path_buf()));
                }
            } else if depth < 6 {
                walk(&e.path(), depth + 1, best);
            }
        }
    }
    if wd.join(".terraform").is_dir() {
        return wd.to_path_buf();
    }
    let mut best = None;
    walk(&wd.join(CACHE), 0, &mut best);
    best.map(|(_, d)| d).unwrap_or_else(|| wd.to_path_buf())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_unit_includes_or_names_a_module_and_a_parent_does_not() {
        for unit in [
            "include \"root\" {\n  path = find_in_parent_folders(\"root.hcl\")\n}\n",
            "terraform {\n  source = \"../../modules/app\"\n}\n",
            "terraform { source = \"tfr:///x/y/aws?version=1.0.0\" }\n",
        ] {
            assert!(runs_something(unit), "{unit}");
        }
        for parent in [
            "",
            "# include \"root\" {}\ninputs = {\n  source = \"x\"\n}\n",
            "remote_state {\n  backend = \"s3\"\n}\nterraform {\n  extra_arguments \"a\" {\n    source = \"no\"\n  }\n}\n",
            "generate \"provider\" {\n  contents = <<EOF\nterraform {\n  required_providers {\n    aws = {\n      source = \"hashicorp/aws\"\n    }\n  }\n}\nEOF\n}\n",
        ] {
            assert!(!runs_something(parent), "{parent}");
        }
        let d = tempfile::tempdir().unwrap();
        assert!(!is_unit(d.path()));
        std::fs::write(d.path().join(FILE), "inputs = {}\n").unwrap();
        assert!(!is_unit(d.path()));
        std::fs::write(d.path().join("main.tf"), "").unwrap();
        assert!(is_unit(d.path()), "the module is in the folder itself");
    }

    #[test]
    fn the_document_is_found_among_log_lines() {
        assert_eq!(json_doc("{\"a\":1}"), "{\"a\":1}");
        assert_eq!(
            json_doc("Initializing the backend...\n{\n  \"a\": {}\n}\ndone\n"),
            "{\n  \"a\": {}\n}"
        );
        // a line that only looks like one
        assert_eq!(json_doc("{not json}\n{\"a\":1}\n"), "{\"a\":1}");
        assert_eq!(json_doc("no document"), "no document");
        assert_eq!(json_doc(""), "");
    }

    #[test]
    fn the_work_folder_is_the_units_or_the_copy_used_last() {
        let d = tempfile::tempdir().unwrap();
        assert_eq!(work_home(d.path()), d.path());
        let copy = d.path().join(".terragrunt-cache/h1/h2/modules/app");
        std::fs::create_dir_all(copy.join(".terraform")).unwrap();
        assert_eq!(work_home(d.path()), copy);
        std::fs::create_dir_all(d.path().join(".terraform")).unwrap();
        assert_eq!(work_home(d.path()), d.path());
    }
}
