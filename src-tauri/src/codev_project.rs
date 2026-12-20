//! ADR-0017 D1: the folder of a project the Co-Dev starts when no folder is open.
//!
//! In the desktop app the Co-Dev works only in a folder on disk (the agent v2 needs one: the
//! sandbox, the tests, the checkpoints, the Project). When the person asks for something that needs
//! code and nothing is open, the Co-Dev makes the folder itself: `<projects folder>/<name>`, with
//! `git init` on `main` and the files the window already had in memory (what the old chat wrote
//! before there was a folder), and the UI opens it and the conversation goes on there.
//!
//! The rules, here and tested:
//! - the projects folder is the person's: the first that exists of [`HOME_CANDIDATES`] under the home
//!   folder, else `~/Projects`; the UI may name another (the Settings). The command asks the human in
//!   the native dialog the first time (`grants::Purpose::ProjectsHome`: only that folder is granted,
//!   never the home folder);
//! - the name is the New Project's (`tutor_scaffold::check_project_name`: a DNS label); a name already
//!   taken by something that is not an empty folder gets `-2`, `-3`… ([`free_dir`]);
//! - the files from memory keep the loader's limits ([`check_files`]): relative, no `..`, nothing in
//!   `.git/`, at most 4000 of at most 768 KB each and 48 MB in all; written as new files only;
//! - git: `init` on `main`; the commit `chore: scaffold` only when there are files (an empty commit
//!   would fail and say nothing useful).

use std::path::{Component, Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};
use tutor_scaffold as sc;

/// The usual places for projects under the home folder, in order: the first that exists is the
/// projects folder; none → `~/Projects` (made when the human allows it).
pub const HOME_CANDIDATES: &[&str] = &["Projects", "projects", "Code", "code", "workspaces", "src"];

/// The loader's limits (`workspace::LoadPolicy`): what the window can hold is what may be written.
pub const MAX_FILES: usize = 4000;
pub const MAX_FILE_BYTES: usize = 768 * 1024;
pub const MAX_TOTAL_BYTES: usize = 48 * 1024 * 1024;

/// How many `-n` suffixes are tried before giving up.
const MAX_SUFFIX: u32 = 99;

/// A file the window had in memory, relative to the project.
#[derive(Debug, Clone, Deserialize)]
pub struct MemoryFile {
    pub path: String,
    pub text: String,
}

/// What [`create`] made.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct Created {
    /// the new folder (absolute)
    pub dir: String,
    /// its name (the asked one, or with `-n`)
    pub name: String,
    /// how many files from memory were written
    pub files: usize,
    /// `committed` (with files), `initialised` (empty), `inside_repository`, `needs_author`, or
    /// `failed: <git's words>` — the folder is made either way
    pub git: String,
}

/// The person's home folder (`HOME`, or `USERPROFILE` on Windows).
pub fn home_folder() -> Option<PathBuf> {
    ["HOME", "USERPROFILE"]
        .iter()
        .filter_map(std::env::var_os)
        .find(|h| !h.is_empty())
        .map(PathBuf::from)
}

/// The projects folder by default, under `home`.
pub fn default_home(home: &Path) -> PathBuf {
    HOME_CANDIDATES
        .iter()
        .map(|c| home.join(c))
        .find(|p| p.is_dir())
        .unwrap_or_else(|| home.join(HOME_CANDIDATES[0]))
}

/// Is `dir` free for a new project: missing, or an empty folder (never a symlink)?
fn is_free(dir: &Path) -> bool {
    match std::fs::symlink_metadata(dir) {
        Err(_) => true,
        Ok(m) if m.is_dir() => std::fs::read_dir(dir)
            .map(|mut d| d.next().is_none())
            .unwrap_or(false),
        Ok(_) => false,
    }
}

/// The folder for `name` under `home`: `name`, else `name-2`, `name-3`… (the first that is free).
pub fn free_dir(home: &Path, name: &str) -> Result<(PathBuf, String), String> {
    sc::check_project_name(name)?;
    for n in 1..=MAX_SUFFIX {
        let candidate = if n == 1 {
            name.to_string()
        } else {
            let suffix = format!("-{n}");
            // still a DNS label: at most 63 characters
            let keep = name.len().min(63 - suffix.len());
            format!("{}{suffix}", name[..keep].trim_end_matches('-'))
        };
        let dir = home.join(&candidate);
        if is_free(&dir) {
            return Ok((dir, candidate));
        }
    }
    Err(format!(
        "{}: {name} and {MAX_SUFFIX} variants of it are taken — choose another name",
        home.display()
    ))
}

/// The files from memory may be written: relative paths that only go down, nothing in `.git`,
/// within the loader's limits.
pub fn check_files(files: &[MemoryFile]) -> Result<(), String> {
    if files.len() > MAX_FILES {
        return Err(format!(
            "{} files: at most {MAX_FILES} are written",
            files.len()
        ));
    }
    let mut total = 0usize;
    for f in files {
        let p = Path::new(&f.path);
        let parts: Vec<Component> = p.components().collect();
        let only_down =
            !parts.is_empty() && parts.iter().all(|c| matches!(c, Component::Normal(_)));
        if !only_down || f.path.contains('\\') {
            return Err(format!("{}: not a path inside the project", f.path));
        }
        if matches!(parts.first(), Some(Component::Normal(n)) if *n == ".git") {
            return Err(format!("{}: nothing is written in .git", f.path));
        }
        if f.text.len() > MAX_FILE_BYTES {
            return Err(format!(
                "{}: {} bytes, at most {MAX_FILE_BYTES}",
                f.path,
                f.text.len()
            ));
        }
        total += f.text.len();
    }
    if total > MAX_TOTAL_BYTES {
        return Err(format!("{total} bytes in all, at most {MAX_TOTAL_BYTES}"));
    }
    Ok(())
}

/// The line the audit log and the approval show.
pub fn describe(dir: &Path, files: usize) -> String {
    let base = format!("mkdir {} && git init -b main", dir.display());
    if files == 0 {
        base
    } else {
        format!("{base} (+ {files} files from the editor)")
    }
}

/// Makes the project's folder under `home` (which must exist): the files, then git.
/// `git()` makes a `git` command (the app passes one with the login shell's PATH).
pub fn create(
    home: &Path,
    name: &str,
    files: &[MemoryFile],
    git: &dyn Fn() -> Command,
) -> Result<Created, String> {
    check_files(files)?;
    if !home.is_absolute() || !home.is_dir() {
        return Err(format!(
            "{}: the projects folder does not exist",
            home.display()
        ));
    }
    let (dir, name) = free_dir(home, name)?;
    std::fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    for f in files {
        let to = dir.join(&f.path);
        if let Some(parent) = to.parent() {
            std::fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
        }
        use std::io::Write;
        std::fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&to)
            .and_then(|mut w| w.write_all(f.text.as_bytes()))
            .map_err(|e| format!("{}: {e}", to.display()))?;
    }
    let git = if files.is_empty() {
        init_only(&dir, git)
    } else {
        match sc::git_init(&dir, git) {
            sc::GitOutcome::Committed => "committed".into(),
            sc::GitOutcome::InsideRepository => "inside_repository".into(),
            sc::GitOutcome::NeedsAuthor => "needs_author".into(),
            sc::GitOutcome::Failed { detail } => format!("failed: {detail}"),
        }
    };
    Ok(Created {
        dir: dir.display().to_string(),
        name,
        files: files.len(),
        git,
    })
}

/// `git init` on `main`, nothing committed (an empty folder).
fn init_only(dir: &Path, git: &dyn Fn() -> Command) -> String {
    let run = |args: &[&str]| {
        let mut c = git();
        c.arg("-C").arg(dir).args(args);
        c.output().is_ok_and(|o| o.status.success())
    };
    if run(&["rev-parse", "--is-inside-work-tree"]) {
        return "inside_repository".into();
    }
    if run(&["init", "--initial-branch=main"])
        || (run(&["init"]) && run(&["symbolic-ref", "HEAD", "refs/heads/main"]))
    {
        "initialised".into()
    } else {
        "failed: git init failed".into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn git() -> Command {
        let mut c = Command::new("git");
        c.env("GIT_CONFIG_GLOBAL", "/dev/null")
            .env("GIT_CONFIG_NOSYSTEM", "1")
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@t")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@t");
        c
    }

    fn file(path: &str, text: &str) -> MemoryFile {
        MemoryFile {
            path: path.into(),
            text: text.into(),
        }
    }

    #[test]
    fn the_projects_folder_is_the_first_usual_one_that_exists() {
        let h = tempfile::tempdir().unwrap();
        assert_eq!(default_home(h.path()), h.path().join("Projects"));
        std::fs::create_dir(h.path().join("code")).unwrap();
        assert_eq!(default_home(h.path()), h.path().join("code"));
        std::fs::create_dir(h.path().join("projects")).unwrap();
        assert_eq!(default_home(h.path()), h.path().join("projects"));
    }

    #[test]
    fn a_taken_name_gets_a_suffix_and_an_empty_folder_is_reused() {
        let h = tempfile::tempdir().unwrap();
        let (d, n) = free_dir(h.path(), "dns-cli").unwrap();
        assert_eq!((d, n.as_str()), (h.path().join("dns-cli"), "dns-cli"));
        std::fs::create_dir(h.path().join("dns-cli")).unwrap();
        assert_eq!(
            free_dir(h.path(), "dns-cli").unwrap().1,
            "dns-cli",
            "empty: reused"
        );
        std::fs::write(h.path().join("dns-cli/x"), "").unwrap();
        std::fs::write(h.path().join("dns-cli-2"), "a file").unwrap();
        assert_eq!(free_dir(h.path(), "dns-cli").unwrap().1, "dns-cli-3");
        let long = "a".repeat(63);
        std::fs::create_dir(h.path().join(&long)).unwrap();
        std::fs::write(h.path().join(&long).join("x"), "").unwrap();
        let (_, n) = free_dir(h.path(), &long).unwrap();
        assert_eq!(n.len(), 63);
        assert!(n.ends_with("-2"));
        assert!(free_dir(h.path(), "Not A Name").is_err());
    }

    #[test]
    fn files_from_memory_only_go_down_and_keep_the_limits() {
        assert!(check_files(&[file("src/main.rs", "fn main(){}")]).is_ok());
        for bad in [
            "../x",
            "/etc/passwd",
            "a/../../b",
            ".git/config",
            "",
            "a\\..\\b",
            "./",
        ] {
            assert!(check_files(&[file(bad, "")]).is_err(), "{bad}");
        }
        assert!(check_files(&[file("big", &"x".repeat(MAX_FILE_BYTES + 1))]).is_err());
        let many: Vec<MemoryFile> = (0..=MAX_FILES)
            .map(|i| file(&format!("f{i}"), ""))
            .collect();
        assert!(check_files(&many).is_err());
    }

    #[test]
    fn a_project_with_the_files_from_memory_is_committed() {
        let h = tempfile::tempdir().unwrap();
        let files = [
            file("Cargo.toml", "[package]\nname = \"dns-cli\"\n"),
            file("src/check.rs", "pub fn check() {}\n"),
        ];
        let c = create(h.path(), "dns-cli", &files, &git).unwrap();
        assert_eq!(c.files, 2);
        assert_eq!(c.git, "committed");
        let dir = PathBuf::from(&c.dir);
        assert_eq!(
            std::fs::read_to_string(dir.join("src/check.rs")).unwrap(),
            "pub fn check() {}\n"
        );
        let head = git()
            .arg("-C")
            .arg(&dir)
            .args(["rev-parse", "--abbrev-ref", "HEAD"])
            .output()
            .unwrap();
        assert_eq!(String::from_utf8_lossy(&head.stdout).trim(), "main");
    }

    #[test]
    fn an_empty_project_is_initialised_and_a_second_one_is_another_folder() {
        let h = tempfile::tempdir().unwrap();
        let a = create(h.path(), "app", &[], &git).unwrap();
        assert_eq!(a.git, "initialised");
        assert!(Path::new(&a.dir).join(".git").is_dir());
        let b = create(h.path(), "app", &[], &git).unwrap();
        assert_eq!(b.name, "app-2", "the first is no longer empty (.git)");
    }

    #[test]
    fn nothing_is_made_when_the_files_are_refused_or_the_home_is_missing() {
        let h = tempfile::tempdir().unwrap();
        assert!(create(h.path(), "x", &[file("../out", "")], &git).is_err());
        assert!(!h.path().join("x").exists());
        assert!(create(&h.path().join("missing"), "x", &[], &git).is_err());
        assert!(create(Path::new("relative"), "x", &[], &git).is_err());
    }
}
