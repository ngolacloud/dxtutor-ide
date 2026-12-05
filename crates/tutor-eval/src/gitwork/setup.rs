//! Worktrees ready to use (phase 5a of the agents UI): what a new worktree gets from the main tree
//! besides the checkout, so the Co-Dev or an agent can run the project there at once.
//!
//! The person decides it, per repository, in the app's configuration (never a file of the project:
//! a repository never makes the IDE copy anything into a worktree). Two lists of paths, relative to
//! the repository's top:
//! - `link`: a symbolic link in the worktree to the main tree's path (`node_modules`, a venv, a build
//!   cache) — shared, so writing through it changes the main tree's copy;
//! - `copy`: a file copied (`.env`, a local config) — each worktree then has its own.
//!
//! Rules (the plan shows each step; [`codev::create_with`] runs only the approved plan):
//! - Only paths the main tree IGNORES and that exist there: a tracked path comes with the checkout,
//!   and replacing it with a link would show as a change. A copy is a regular file of at most
//!   [`MAX_COPY_BYTES`] (never through a link). Anything else is skipped, with the reason.
//! - A link would not be ignored by a directory-only pattern (`node_modules/` does not match a link),
//!   so each linked path is added once, anchored (`/node_modules`), to the repository's
//!   `info/exclude` — the main tree already ignores it, so nothing changes there.
//! - A path the checkout already has is never replaced (the step is skipped at creation).
//! - A copied `.env` (or `.env.*`) is learned by the secret redaction, like the open folder's.
//! - Links need Linux or macOS.
//!
//! [`codev::create_with`]: super::codev::create_with

use std::collections::BTreeMap;
use std::path::{Component, Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::gitx::git;

/// At most this many entries per list.
pub const MAX_ENTRIES: usize = 32;
/// A copied file is at most this big.
pub const MAX_COPY_BYTES: u64 = 1024 * 1024;

/// What a new worktree of a repository gets.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Setup {
    pub link: Vec<String>,
    pub copy: Vec<String>,
}

impl Setup {
    pub fn is_empty(&self) -> bool {
        self.link.is_empty() && self.copy.is_empty()
    }
}

/// One entry, normalised (`./a//b/` → `a/b`). Refused: empty, absolute, `..`, inside `.git`.
pub fn check_entry(s: &str) -> Result<String, String> {
    let t = s.trim();
    if t.is_empty() {
        return Err("an empty path".into());
    }
    if t.contains('\0') || t.contains('\\') {
        return Err(format!("{t}: not a plain path"));
    }
    let p = Path::new(t);
    let mut parts: Vec<String> = vec![];
    for c in p.components() {
        match c {
            Component::Normal(x) => parts.push(x.to_string_lossy().to_string()),
            Component::CurDir => {}
            Component::ParentDir => return Err(format!("{t}: `..` leaves the repository")),
            Component::RootDir | Component::Prefix(_) => {
                return Err(format!(
                    "{t}: relative to the repository's top, not absolute"
                ))
            }
        }
    }
    if parts.is_empty() {
        return Err(format!("{t}: the repository's top itself"));
    }
    if parts[0] == ".git" {
        return Err(format!("{t}: inside .git"));
    }
    Ok(parts.join("/"))
}

/// The setup with every entry checked and normalised (repeated ones once); the problems, if any.
pub fn validate(s: &Setup) -> Result<Setup, Vec<String>> {
    let mut problems = vec![];
    let mut clean = |list: &[String], what: &str| -> Vec<String> {
        if list.len() > MAX_ENTRIES {
            problems.push(format!("{what}: at most {MAX_ENTRIES} paths"));
        }
        let mut out: Vec<String> = vec![];
        for e in list.iter().filter(|e| !e.trim().is_empty()) {
            match check_entry(e) {
                Ok(p) if !out.contains(&p) => out.push(p),
                Ok(_) => {}
                Err(m) => problems.push(format!("{what}: {m}")),
            }
        }
        out
    };
    let link = clean(&s.link, "link");
    let copy = clean(&s.copy, "copy");
    for p in &link {
        if copy.contains(p) {
            problems.push(format!("{p}: both linked and copied — choose one"));
        }
    }
    if problems.is_empty() {
        Ok(Setup { link, copy })
    } else {
        Err(problems)
    }
}

/// The person's file: per repository (its id), the setup and the folder it was saved from.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Store {
    repos: BTreeMap<String, Saved>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
struct Saved {
    label: String,
    link: Vec<String>,
    copy: Vec<String>,
}

fn read_store(file: &Path) -> Store {
    std::fs::read_to_string(file)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .unwrap_or_default()
}

/// The setup saved for repository `repo` (empty when none, or when the file is not readable). Entries
/// that no longer pass [`check_entry`] (an edited file) are left out.
pub fn load(file: &Path, repo: &str) -> Setup {
    let Some(s) = read_store(file).repos.remove(repo) else {
        return Setup::default();
    };
    let keep = |v: Vec<String>| -> Vec<String> {
        v.iter()
            .filter_map(|e| check_entry(e).ok())
            .take(MAX_ENTRIES)
            .collect()
    };
    Setup {
        link: keep(s.link),
        copy: keep(s.copy),
    }
}

/// Saves the setup of `repo` (validated; an empty one removes the entry). `label`: the folder, for a
/// person reading the file.
pub fn save(file: &Path, repo: &str, label: &str, s: &Setup) -> Result<Setup, String> {
    let s = validate(s).map_err(|p| p.join("\n"))?;
    let mut st = read_store(file);
    if s.is_empty() {
        st.repos.remove(repo);
    } else {
        st.repos.insert(
            repo.to_string(),
            Saved {
                label: label.to_string(),
                link: s.link.clone(),
                copy: s.copy.clone(),
            },
        );
    }
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    let text = serde_json::to_string_pretty(&st).map_err(|e| e.to_string())?;
    let tmp = file.with_extension("json.tmp");
    std::fs::write(&tmp, text + "\n").map_err(|e| format!("{}: {e}", tmp.display()))?;
    std::fs::rename(&tmp, file).map_err(|e| format!("{}: {e}", file.display()))?;
    Ok(s)
}

/// One thing a new worktree gets.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Step {
    /// `link`, `copy` or `exclude` (the anchored line in `info/exclude` that keeps a link ignored)
    pub kind: &'static str,
    /// repository-relative
    pub path: String,
}

/// An entry that is not done, and why.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Skipped {
    pub kind: &'static str,
    pub path: String,
    /// `missing`, `not_ignored`, `not_a_file`, `too_big`, `no_links`
    pub reason: &'static str,
}

/// What happened to a step when the worktree was created.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Done {
    pub kind: &'static str,
    pub path: String,
    /// `done`, `present` (the checkout already has it: left alone) or `failed`
    pub outcome: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// Is `path` ignored by the main tree (and not tracked)?
fn ignored(top: &Path, path: &str) -> bool {
    git(top, &["check-ignore", "-q", "--", path]).is_ok()
}

fn exclude_file(common: &Path) -> PathBuf {
    common.join("info").join("exclude")
}

fn excluded(common: &Path, path: &str) -> bool {
    let line = format!("/{path}");
    std::fs::read_to_string(exclude_file(common))
        .map(|t| t.lines().any(|l| l.trim() == line))
        .unwrap_or(false)
}

/// The steps for a new worktree of the repository whose main tree is `top` (common git dir `common`),
/// and the entries that cannot be done.
pub fn plan(top: &Path, common: &Path, s: &Setup) -> (Vec<Step>, Vec<Skipped>) {
    let (mut steps, mut skipped) = (vec![], vec![]);
    let mut skip = |kind, path: &str, reason| {
        skipped.push(Skipped {
            kind,
            path: path.to_string(),
            reason,
        })
    };
    for p in &s.link {
        if !cfg!(unix) {
            skip("link", p, "no_links");
        } else if std::fs::symlink_metadata(top.join(p)).is_err() {
            skip("link", p, "missing");
        } else if !ignored(top, p) {
            skip("link", p, "not_ignored");
        } else {
            steps.push(Step {
                kind: "link",
                path: p.clone(),
            });
            if !excluded(common, p) {
                steps.push(Step {
                    kind: "exclude",
                    path: p.clone(),
                });
            }
        }
    }
    for p in &s.copy {
        match std::fs::symlink_metadata(top.join(p)) {
            Err(_) => skip("copy", p, "missing"),
            Ok(m) if !m.file_type().is_file() => skip("copy", p, "not_a_file"),
            Ok(m) if m.len() > MAX_COPY_BYTES => skip("copy", p, "too_big"),
            Ok(_) if !ignored(top, p) => skip("copy", p, "not_ignored"),
            Ok(_) => steps.push(Step {
                kind: "copy",
                path: p.clone(),
            }),
        }
    }
    (steps, skipped)
}

/// The steps as a POSIX shell would read them, for the approval dialog (the IDE runs them itself).
pub fn shown(top: &Path, common: &Path, wt: &Path, steps: &[Step]) -> Vec<String> {
    use super::codev::q;
    let d = |p: &Path| q(&p.display().to_string());
    steps
        .iter()
        .map(|s| match s.kind {
            "link" => format!(
                "ln -s -- {} {}",
                d(&top.join(&s.path)),
                d(&wt.join(&s.path))
            ),
            "copy" => format!(
                "cp -p -- {} {}",
                d(&top.join(&s.path)),
                d(&wt.join(&s.path))
            ),
            _ => format!(
                "printf '%s\\n' {} >> {}",
                q(&format!("/{}", s.path)),
                d(&exclude_file(common))
            ),
        })
        .collect()
}

/// Does the steps in the new worktree `wt`. A step that fails is reported; the others still run.
pub fn apply(top: &Path, common: &Path, wt: &Path, steps: &[Step]) -> Vec<Done> {
    steps
        .iter()
        .map(|s| {
            let r = run(top, common, wt, s);
            Done {
                kind: s.kind,
                path: s.path.clone(),
                outcome: match &r {
                    Ok(true) => "done",
                    Ok(false) => "present",
                    Err(_) => "failed",
                },
                error: r.err(),
            }
        })
        .collect()
}

fn run(top: &Path, common: &Path, wt: &Path, s: &Step) -> Result<bool, String> {
    if s.kind == "exclude" {
        if excluded(common, &s.path) {
            return Ok(false);
        }
        let f = exclude_file(common);
        if let Some(d) = f.parent() {
            std::fs::create_dir_all(d).map_err(|e| e.to_string())?;
        }
        let mut text = std::fs::read_to_string(&f).unwrap_or_default();
        if !text.is_empty() && !text.ends_with('\n') {
            text.push('\n');
        }
        if !text.contains("# dxtutor: worktree links") {
            text.push_str("# dxtutor: worktree links (Worktrees: Configure Setup)\n");
        }
        text.push_str(&format!("/{}\n", s.path));
        std::fs::write(&f, text).map_err(|e| format!("{}: {e}", f.display()))?;
        return Ok(true);
    }
    let src = top.join(&s.path);
    let dst = wt.join(&s.path);
    if std::fs::symlink_metadata(&dst).is_ok() {
        return Ok(false);
    }
    if let Some(d) = dst.parent() {
        std::fs::create_dir_all(d).map_err(|e| format!("{}: {e}", d.display()))?;
    }
    match s.kind {
        "link" => link(&src, &dst),
        _ => {
            let m = std::fs::symlink_metadata(&src).map_err(|e| e.to_string())?;
            if !m.file_type().is_file() || m.len() > MAX_COPY_BYTES {
                return Err("no longer a small regular file".into());
            }
            std::fs::copy(&src, &dst).map_err(|e| format!("{}: {e}", dst.display()))?;
            // a copied `.env`: its secrets go into the filter of every request to a model (the redaction
            // reads the `.env` files at the top of a folder)
            let name = dst
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            if name == ".env" || name.starts_with(".env.") {
                if let Some(d) = dst.parent() {
                    tutor_protect::redact::learn_root(d);
                }
            }
            Ok(())
        }
    }
    .map(|_| true)
}

#[cfg(unix)]
fn link(src: &Path, dst: &Path) -> Result<(), String> {
    std::os::unix::fs::symlink(src, dst).map_err(|e| format!("{}: {e}", dst.display()))
}

#[cfg(not(unix))]
fn link(_src: &Path, _dst: &Path) -> Result<(), String> {
    Err("links need Linux or macOS".into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_entry_is_a_path_inside_the_repository() {
        assert_eq!(check_entry("./node_modules/").unwrap(), "node_modules");
        assert_eq!(check_entry(" apps//web/.env ").unwrap(), "apps/web/.env");
        assert!(check_entry("").is_err());
        assert!(check_entry("../x").is_err());
        assert!(check_entry("a/../../x").is_err());
        assert!(check_entry("/etc/passwd").is_err());
        assert!(check_entry(".git/config").is_err());
        assert!(check_entry(".").is_err());
        assert!(check_entry("a\\b").is_err());
        let ok = validate(&Setup {
            link: vec!["node_modules".into(), "./node_modules".into(), " ".into()],
            copy: vec![".env".into()],
        })
        .unwrap();
        assert_eq!(ok.link, vec!["node_modules"]);
        let bad = validate(&Setup {
            link: vec![".env".into(), "../up".into()],
            copy: vec![".env".into()],
        })
        .unwrap_err();
        assert_eq!(bad.len(), 2, "{bad:?}");
    }

    #[test]
    fn the_file_is_per_repository_and_an_empty_setup_leaves_it() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("cfg/worktree-setup.json");
        assert!(load(&f, "abc").is_empty());
        let s = Setup {
            link: vec!["node_modules".into()],
            copy: vec![".env".into()],
        };
        save(&f, "abc", "/w/app", &s).unwrap();
        save(
            &f,
            "def",
            "/w/other",
            &Setup {
                link: vec![],
                copy: vec!["x.env".into()],
            },
        )
        .unwrap();
        assert_eq!(load(&f, "abc"), s);
        assert_eq!(load(&f, "def").copy, vec!["x.env"]);
        assert!(save(
            &f,
            "abc",
            "/w/app",
            &Setup {
                link: vec!["/abs".into()],
                copy: vec![]
            }
        )
        .is_err());
        assert_eq!(load(&f, "abc"), s, "a refused save changes nothing");
        save(&f, "abc", "/w/app", &Setup::default()).unwrap();
        assert!(load(&f, "abc").is_empty());
        assert!(!std::fs::read_to_string(&f).unwrap().contains("/w/app"));
        // an edited file with a bad entry: that entry is left out
        std::fs::write(&f, r#"{"repos":{"z":{"link":["../out","ok"],"copy":[]}}}"#).unwrap();
        assert_eq!(load(&f, "z").link, vec!["ok"]);
    }
}
