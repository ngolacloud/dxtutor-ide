//! E1 (the code is written in the editor): what a `bash` changed in the project's files goes back
//! through the same review as `edit`/`write`. W1 (docs/v2/AUDIT-harness-2.md): the same for every tool that
//! runs a process ([`crate::tool::Tool::writes_by_process`]: `run_tests`, `lint`, MCP tools) and for the
//! project's `post_tool` and `stop` hooks.
//!
//! With live hunks on ([`crate::agent::Agent::hunks`]), the loop takes a [`Before`] right before a
//! `bash` runs and, after it, [`changes`] says which files the command wrote. Each text file is put
//! back as it was ([`restore`]) and proposed as hunks — only the lines that changed — for the human
//! to accept or reject in the editor; the accepted ones are written by [`crate::hunks::apply`].
//!
//! What git does not see is not reviewed: ignored files (build output, `node_modules`). A folder that is not a
//! repository is read whole instead, by the same rules ([`plain`], ADR-0014 P7b), unless it is too large. Nor is the usual tools' build output when no `.gitignore` covers it
//! yet ([`is_build_output`]: Cargo's `target/`, `node_modules/`, `__pycache__/`…). Binary or large
//! files, deleted files and a command that changed too many files keep what the command did, and the
//! model and the human are told which.

use std::collections::{BTreeSet, HashMap};
use std::path::Path;
use std::process::Command;
use std::time::{Duration, Instant, SystemTime};

/// Text files larger than this are kept as the command left them (the review would not help).
pub const MAX_BYTES: usize = 768 * 1024;
/// A command that changed more text files than this (a formatter over the whole tree, a lock file
/// rewrite) keeps them; the human is told to review them in Source Control.
pub const MAX_FILES: usize = 30;
/// A folder without git with more than this (files, bytes of the ones read, time to list it) is not reviewed: it would
/// be read whole before every command.
const PLAIN_FILES: usize = 3000;
const PLAIN_BYTES: usize = 48 * 1024 * 1024;
const PLAIN_TIME: Duration = Duration::from_secs(5);

/// A file as it was before the command.
#[derive(Debug, Clone, PartialEq)]
enum Snap {
    Missing,
    Bytes(Vec<u8>),
    /// Too large to keep: a change to it is kept, not reviewed.
    Large,
}

/// The working tree before a command: the content of every file git already saw as changed (the
/// others are as the index has them), or of every file in a folder without git.
#[derive(Debug)]
pub struct Before {
    dirty: HashMap<String, Snap>,
    /// not a repository: `dirty` has every file, and one that is not there did not exist
    plain: bool,
    at: SystemTime,
}

/// One file the command changed. `None` = the file did not exist (before) or no longer does (after).
#[derive(Debug, Clone, PartialEq)]
pub struct FileChange {
    pub path: String,
    pub before: Option<Vec<u8>>,
    pub after: Option<Vec<u8>>,
    /// Never put back, and why, whatever it holds.
    pub keep: Option<Kept>,
}

/// Why a changed file was not put back for review.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kept {
    Deleted,
    Binary,
    Large,
    TooMany,
    /// New at this path, but it may be the only copy of something from before the command (moved, or no longer
    /// ignored): putting it back would delete it.
    Existed,
}

impl Kept {
    pub fn label(self) -> String {
        match self {
            Kept::Deleted => crate::text::kept_deleted(),
            Kept::Binary => crate::text::kept_binary(),
            Kept::Large => crate::text::kept_large(),
            Kept::TooMany => crate::text::kept_too_many(),
            Kept::Existed => crate::text::kept_existed(),
        }
    }
}

/// What to do with what a command changed.
#[derive(Debug, Default, PartialEq)]
pub struct Sorted {
    /// Text files to put back and propose: `(path, before, after)` — `before` `None` = a new file.
    pub review: Vec<(String, Option<String>, String)>,
    pub kept: Vec<(String, Kept)>,
}

/// The folders the usual tools write their build output and dependencies to. What a command writes there is not the
/// project's code, even when no `.gitignore` says so (a new project often has none yet): reviewing it would flood the
/// person with `target/debug/…` fingerprints after every `cargo build`. Any folder of these names, at any depth —
/// except `target`, which is Cargo's only beside a `Cargo.toml` (elsewhere it may be source).
const BUILD_OUTPUT: &[&str] = &[
    "node_modules",
    "__pycache__",
    ".venv",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    ".tox",
    ".gradle",
    ".next",
    ".turbo",
];

/// Is `path` (relative to `root`) inside one of the [`BUILD_OUTPUT`] folders, or a Cargo `target` folder?
pub fn is_build_output(root: &Path, path: &str) -> bool {
    let parts: Vec<&str> = path.split('/').collect();
    parts
        .iter()
        .enumerate()
        .take(parts.len().saturating_sub(1))
        .any(|(i, d)| {
            BUILD_OUTPUT.contains(d)
                || (*d == "target" && root.join(parts[..i].join("/")).join("Cargo.toml").is_file())
        })
}

/// A git command's output in `root` (`None`: it failed).
fn git_out(root: &Path, args: &[&str]) -> Option<Vec<u8>> {
    Command::new("git")
        .args(args)
        .current_dir(root)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| o.stdout)
}

/// `git status` of the folder: the paths, relative to `root`, git sees as changed or new (ignored ones are not
/// listed). `root` may be inside a bigger repository: `status -z` always gives paths from the repository's top, so
/// the folder's prefix is taken off, and what is outside the folder is not listed (`-- .`).
fn status(root: &Path) -> Option<Vec<String>> {
    let prefix = git_out(root, &["rev-parse", "--show-prefix"])?;
    let prefix = String::from_utf8_lossy(&prefix);
    let prefix = prefix.trim_end_matches(['\r', '\n']);
    let out = git_out(
        root,
        &[
            "status",
            "--porcelain=v1",
            "-z",
            "-uall",
            "--no-renames",
            "--",
            ".",
        ],
    )?;
    let text = String::from_utf8_lossy(&out);
    Some(
        text.split('\0')
            .filter_map(|e| e.get(3..)?.strip_prefix(prefix))
            .filter(|p| !p.is_empty() && !is_build_output(root, p))
            .map(str::to_string)
            .collect(),
    )
}

/// Every file of a folder that is not a git repository, relative to it: what git would list as new. A `.gitignore`
/// counts even before `git init`; a repository inside the folder is not entered. `None`: too many files, or too long
/// to list (someone's whole home folder).
fn plain(root: &Path) -> Option<Vec<String>> {
    let (base, start) = (root.to_path_buf(), Instant::now());
    let walk = ignore::WalkBuilder::new(root)
        .hidden(false)
        .ignore(false)
        .parents(false)
        .require_git(false)
        .filter_entry(move |e| {
            let dir = e.depth() > 0 && e.file_type().is_some_and(|t| t.is_dir());
            !dir || {
                let rel = e.path().strip_prefix(&base).unwrap_or(e.path());
                e.file_name() != ".git"
                    && !e.path().join(".git").exists()
                    && !is_build_output(&base, &format!("{}/x", rel.to_string_lossy()))
            }
        })
        .build();
    let mut files = vec![];
    for e in walk {
        if files.len() > PLAIN_FILES || start.elapsed() > PLAIN_TIME {
            return None;
        }
        let Ok(e) = e else { continue };
        if e.file_type().is_some_and(|t| t.is_file()) {
            let rel = e.path().strip_prefix(root).ok()?;
            let rel = rel.to_string_lossy();
            files.push(if cfg!(windows) {
                rel.replace('\\', "/")
            } else {
                rel.into()
            });
        }
    }
    (files.len() <= PLAIN_FILES).then_some(files)
}

fn snap(root: &Path, path: &str) -> Snap {
    let p = root.join(path);
    match std::fs::metadata(&p) {
        Err(_) => Snap::Missing,
        Ok(m) if !m.is_file() => Snap::Missing,
        Ok(m) if m.len() as usize > MAX_BYTES => Snap::Large,
        Ok(_) => std::fs::read(&p).map(Snap::Bytes).unwrap_or(Snap::Missing),
    }
}

/// The index's copy of a clean file (`None`: git does not know it). `./`: from `root`, not from the repository's top.
fn indexed(root: &Path, path: &str) -> Option<Vec<u8>> {
    git_out(root, &["show", &format!(":./{path}")])
}

/// Linux stamps a file with the time of the last timer tick, up to 10 ms behind the clock: without this, a file that a
/// quick command had just created looked older than the command and stayed on the disk, never reviewed.
const CLOCK_LAG: Duration = Duration::from_millis(20);

impl Before {
    /// `None` when nothing can be reviewed there: a folder without git that is too large.
    pub fn capture(root: &Path) -> Option<Before> {
        let at = SystemTime::now() - CLOCK_LAG;
        let (paths, plain) = match status(root) {
            Some(p) => (p, false),
            None => (plain(root)?, true),
        };
        if plain {
            let size = |p: &String| match std::fs::metadata(root.join(p)) {
                Ok(m) if m.is_file() && m.len() as usize <= MAX_BYTES => m.len() as usize,
                _ => 0,
            };
            if paths.iter().map(size).sum::<usize>() > PLAIN_BYTES {
                return None;
            }
        }
        let dirty = paths
            .into_iter()
            .map(|p| {
                let s = snap(root, &p);
                (p, s)
            })
            .collect();
        Some(Before { dirty, plain, at })
    }

    /// `path` changed since by someone else than the command (an edit the person already decided): what it holds now
    /// is what the command found.
    pub fn found(&mut self, root: &Path, path: &str) {
        self.dirty.insert(path.to_string(), snap(root, path));
    }
}

/// The files the command changed, by path; `None` when git cannot say.
pub fn changes(before: &Before, root: &Path) -> Option<Vec<FileChange>> {
    // the same way as before the command, even when it ran `git init`
    let (now, all) = match before.plain {
        // too large now (the command installed dependencies): the files from before are still compared
        true => plain(root).map_or((vec![], false), |p| (p, true)),
        false => (status(root)?, true),
    };
    let gone: Vec<&Vec<u8>> = before
        .dirty
        .iter()
        .filter_map(|(p, s)| match s {
            Snap::Bytes(b) if snap(root, p) == Snap::Missing => Some(b),
            _ => None,
        })
        .collect();
    // nothing else has a copy of what a folder without git held: when in doubt, the file stays
    let existed = |path: &str, after: &Vec<u8>| {
        gone.contains(&after)
            || before.plain
                && (!gone.is_empty()
                    || !std::fs::metadata(root.join(path))
                        .and_then(|m| m.modified())
                        .is_ok_and(|t| t >= before.at))
    };
    let paths: BTreeSet<String> = now
        .into_iter()
        .chain(before.dirty.keys().cloned())
        .collect();
    let mut out = vec![];
    for path in paths {
        let after = match snap(root, &path) {
            Snap::Missing => None,
            Snap::Bytes(b) => Some(b),
            Snap::Large => {
                // kept: say it changed only if it was not already this large file before
                if before.dirty.get(&path) != Some(&Snap::Large) {
                    out.push(FileChange {
                        path,
                        before: None,
                        after: None,
                        keep: Some(Kept::Large),
                    });
                }
                continue;
            }
        };
        let was = match before.dirty.get(&path) {
            Some(Snap::Bytes(b)) => Some(b.clone()),
            Some(Snap::Missing) => None,
            Some(Snap::Large) => continue, // large before: never reviewed
            None if before.plain => None,
            None => indexed(root, &path),
        };
        if was != after {
            let keep = match (&was, &after) {
                (None, Some(b)) if existed(&path, b) => Some(Kept::Existed),
                _ => None,
            };
            out.push(FileChange {
                path,
                before: was,
                after,
                keep,
            });
        }
    }
    if !all {
        out.push(FileChange {
            path: "(ficheiros novos)".into(),
            before: None,
            after: None,
            keep: Some(Kept::TooMany),
        });
    }
    Some(out)
}

fn text(b: &[u8]) -> Option<String> {
    if crate::tools::looks_binary(b) || b.len() > MAX_BYTES {
        return None;
    }
    String::from_utf8(b.to_vec()).ok()
}

/// Which changes go to the review and which are kept (with why).
pub fn sort(changes: Vec<FileChange>) -> Sorted {
    let mut s = Sorted::default();
    for c in changes {
        if let Some(why) = c.keep {
            s.kept.push((c.path, why));
            continue;
        }
        let Some(after) = c.after.as_deref() else {
            s.kept.push((c.path, Kept::Deleted));
            continue;
        };
        let (Some(new), before) = (text(after), c.before.as_deref().map(text)) else {
            s.kept.push((c.path, Kept::Binary));
            continue;
        };
        match before {
            Some(None) => s.kept.push((c.path, Kept::Binary)),
            Some(Some(old)) => s.review.push((c.path, Some(old), new)),
            None => s.review.push((c.path, None, new)),
        }
    }
    if s.review.len() > MAX_FILES {
        let many: Vec<(String, Kept)> = s
            .review
            .drain(..)
            .map(|(p, ..)| (p, Kept::TooMany))
            .collect();
        s.kept.extend(many);
    }
    s
}

/// ADR-0024 N2: a command that changed what the person said in the project's brief, or removed it, does not keep that:
/// the file goes back as it was, nobody is asked, and the change leaves `changes`. Returns why, for each one.
pub fn refuse_brief(changes: &mut Vec<FileChange>, root: &Path) -> Vec<String> {
    let mut refused = vec![];
    changes.retain(|c| {
        // kept: what was there before is not known, or this may be the only copy
        if c.keep.is_some() {
            return true;
        }
        let str_of = |b: &Option<Vec<u8>>| {
            b.as_deref()
                .map(|b| String::from_utf8_lossy(b).into_owned())
        };
        let (before, after) = (str_of(&c.before), str_of(&c.after));
        let Ok(abs) = crate::sandbox::resolve(root, &c.path) else {
            return true;
        };
        let Err(why) = tutor_brief::check_write(&abs, &c.path, before.as_deref(), after.as_deref())
        else {
            return true;
        };
        if let Some(dir) = abs.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if restore(&abs, before.as_deref()).is_err() {
            return true;
        }
        refused.push(why);
        false
    });
    refused
}

/// Puts a file back as it was before the command (`None`: it did not exist, so it goes).
pub fn restore(abs: &Path, before: Option<&str>) -> std::io::Result<()> {
    match before {
        Some(text) => std::fs::write(abs, text.as_bytes()),
        None => match std::fs::remove_file(abs) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e),
            _ => Ok(()),
        },
    }
}

/// W1: who wrote the files — the note to the model and the host's review say it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Writer {
    /// a shell command (`bash`), or the project's tests or lint (`run_tests`/`lint`)
    Command,
    /// an MCP server's tool
    Mcp,
    /// a project hook (`post_tool`, `stop`)
    Hook,
}

impl Writer {
    /// The writer of a tool's call: its name says it.
    pub fn of_tool(name: &str) -> Writer {
        if name.starts_with("mcp__") {
            Writer::Mcp
        } else {
            Writer::Command
        }
    }
    /// The `via_kind` the review carries to the host.
    pub fn kind(self) -> &'static str {
        match self {
            Writer::Command => "command",
            Writer::Mcp => "mcp",
            Writer::Hook => "hook",
        }
    }
}

/// The note that goes after the call's output: what went to the human and what stayed.
pub fn note(writer: Writer, reviewed: &[String], kept: &[(String, Kept)]) -> String {
    let who = match writer {
        Writer::Command => crate::text::changed_command(),
        Writer::Mcp => crate::text::changed_mcp(),
        Writer::Hook => crate::text::changed_hook(),
    };
    let mut s = crate::text::changed_head(who);
    if !reviewed.is_empty() {
        s.push_str(&crate::text::changed_reviewed());
        for r in reviewed {
            s.push_str(&format!("- {r}\n"));
        }
    }
    if !kept.is_empty() {
        s.push_str(&match writer {
            Writer::Command => crate::text::left_by_command(),
            Writer::Mcp => crate::text::left_by_mcp(),
            Writer::Hook => crate::text::left_by_hook(),
        });
        for (p, k) in kept {
            s.push_str(&format!("- {p} ({})\n", k.label()));
        }
    }
    s.push_str(&crate::text::changed_advice());
    s
}

/// W1: puts back every text file a process wrote since `before` (the host's validation: nothing to review,
/// the project must not change). Returns the paths put back; deleted, binary or large files cannot be.
pub fn put_back(before: &Before, root: &Path) -> Vec<String> {
    let Some(changed) = changes(before, root) else {
        return vec![];
    };
    let sorted = sort(changed);
    sorted
        .review
        .into_iter()
        .filter(|(path, old, _)| {
            crate::sandbox::resolve(root, path)
                .ok()
                .is_some_and(|abs| restore(&abs, old.as_deref()).is_ok())
        })
        .map(|(path, _, _)| path)
        .collect()
}

/// W1: the notice for the human when a `stop` hook (after the turn: the model is not told) changed files.
pub fn hook_notice(event: &str, reviewed: &[String], kept: &[(String, Kept)]) -> String {
    let mut s = crate::text::hook_changed(event);
    if !reviewed.is_empty() {
        s.push_str(&crate::text::hook_accepted(reviewed.join("; ")));
    }
    if !kept.is_empty() {
        let k: Vec<String> = kept
            .iter()
            .map(|(p, k)| format!("{p} ({})", k.label()))
            .collect();
        s.push_str(&crate::text::hook_kept(k.join(", ")));
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    /// ADR-0023: what a command, an MCP tool or a hook changed is said in the interface's language.
    #[test]
    fn what_changed_is_said_in_the_interfaces_language() {
        use tutor_text::{looks_portuguese, with, Lang};
        let kept = [
            ("a.png".to_string(), Kept::Binary),
            ("b.rs".to_string(), Kept::Deleted),
            ("c.rs".to_string(), Kept::Large),
            ("d.rs".to_string(), Kept::TooMany),
            ("e.rs".to_string(), Kept::Existed),
        ];
        let all = |w| {
            let done = ["x.rs".to_string()];
            [note(w, &done, &kept), hook_notice("stop", &done, &kept)]
        };
        for w in [Writer::Command, Writer::Mcp, Writer::Hook] {
            for s in with(Lang::En, || all(w)) {
                assert!(!looks_portuguese(&s), "{s}");
            }
            for s in with(Lang::PtAo, || all(w)) {
                assert!(looks_portuguese(&s) && s.contains("binário"), "{s}");
            }
        }
    }

    #[test]
    fn a_file_stamped_a_tick_before_the_command_is_still_new() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        std::fs::write(root.join("a.txt"), "a\n").unwrap();
        let before = Before::capture(root).unwrap();
        let stamp = |name: &str, ago: Duration| {
            let f = std::fs::File::create(root.join(name)).unwrap();
            f.set_modified(before.at + CLOCK_LAG - ago).unwrap();
        };
        stamp("tick.txt", Duration::from_millis(10));
        stamp("older.txt", Duration::from_secs(60));
        let keep: Vec<_> = changes(&before, root)
            .unwrap()
            .into_iter()
            .map(|c| (c.path, c.keep))
            .collect();
        assert_eq!(
            keep,
            [
                ("older.txt".to_string(), Some(Kept::Existed)),
                ("tick.txt".to_string(), None)
            ]
        );
    }

    fn git(root: &Path, args: &[&str]) {
        let ok = Command::new("git")
            .args(args)
            .current_dir(root)
            .env("GIT_AUTHOR_NAME", "t")
            .env("GIT_AUTHOR_EMAIL", "t@t")
            .env("GIT_COMMITTER_NAME", "t")
            .env("GIT_COMMITTER_EMAIL", "t@t")
            .output()
            .unwrap()
            .status
            .success();
        assert!(ok, "git {args:?}");
    }

    fn repo() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        git(d.path(), &["init", "-q"]);
        std::fs::write(d.path().join("a.rs"), "fn a() {}\nfn b() {}\n").unwrap();
        std::fs::write(d.path().join("b.rs"), "x\n").unwrap();
        std::fs::write(d.path().join(".gitignore"), "target/\n").unwrap();
        git(d.path(), &["add", "."]);
        git(d.path(), &["commit", "-qm", "init"]);
        d
    }

    #[test]
    fn a_command_s_changes_are_found_and_sorted() {
        let d = repo();
        let root = d.path();
        // a file already changed before the command (the human's work in progress)
        std::fs::write(root.join("b.rs"), "x\ny\n").unwrap();
        let before = Before::capture(root).unwrap();
        // the command: sed on a clean file, an append to the dirty one, a new file, a binary, a
        // deleted file and a large one
        std::fs::write(root.join("a.rs"), "fn a() {}\nfn c() {}\n").unwrap();
        std::fs::write(root.join("b.rs"), "x\ny\nz\n").unwrap();
        std::fs::write(root.join("new.txt"), "hello\n").unwrap();
        std::fs::write(root.join("img.bin"), [0u8, 1, 2]).unwrap();
        std::fs::write(root.join("big.json"), "a".repeat(MAX_BYTES + 1)).unwrap();
        std::fs::remove_file(root.join(".gitignore")).unwrap();
        let ch = changes(&before, root).unwrap();
        let s = sort(ch);
        let review: Vec<_> = s
            .review
            .iter()
            .map(|(p, b, a)| (p.as_str(), b.as_deref(), a.as_str()))
            .collect();
        assert!(review.contains(&(
            "a.rs",
            Some("fn a() {}\nfn b() {}\n"),
            "fn a() {}\nfn c() {}\n"
        )));
        assert!(
            review.contains(&("b.rs", Some("x\ny\n"), "x\ny\nz\n")),
            "the dirty file's own before"
        );
        assert!(review.contains(&("new.txt", None, "hello\n")));
        assert!(s.kept.contains(&("img.bin".into(), Kept::Binary)));
        assert!(s.kept.contains(&(".gitignore".into(), Kept::Deleted)));
        assert!(s.kept.contains(&("big.json".into(), Kept::Large)));
        assert_eq!(review.len(), 3);
    }

    /// ADR-0024 N2: a shell command neither rewrites nor deletes what the person said: it goes back without asking, and
    /// the rest of what the command did is reviewed as always.
    #[test]
    fn a_command_cannot_change_or_remove_what_the_person_said_in_the_brief() {
        let d = repo();
        let root = d.path();
        let file = root.join(tutor_brief::FILE);
        std::fs::create_dir_all(file.parent().unwrap()).unwrap();
        let brief = tutor_brief::new("a shop");
        std::fs::write(&file, &brief).unwrap();
        git(root, &["add", "."]);
        git(root, &["commit", "-qm", "brief"]);
        let run = |after: Option<String>| {
            let before = Before::capture(root).unwrap();
            match after {
                Some(t) => std::fs::write(&file, t).unwrap(),
                None => std::fs::remove_dir_all(root.join("docs")).unwrap(),
            }
            std::fs::write(root.join("new.txt"), "x\n").unwrap();
            let mut ch = changes(&before, root).unwrap();
            let refused = refuse_brief(&mut ch, root);
            std::fs::remove_file(root.join("new.txt")).unwrap();
            let left: Vec<String> = ch.into_iter().map(|c| c.path).collect();
            (refused.len(), left, std::fs::read_to_string(&file).unwrap())
        };
        let only_new = vec!["new.txt".to_string()];
        assert_eq!(
            run(Some(brief.replace("a shop", "a bank"))),
            (1, only_new.clone(), brief.clone())
        );
        assert_eq!(run(None), (1, only_new, brief.clone()));
        let more = format!("{brief}\n- ADR-1\n");
        let (refused, left, now) = run(Some(more.clone()));
        assert_eq!((refused, left.len(), now), (0, 2, more));
    }

    #[test]
    fn a_folder_inside_a_bigger_repository_is_reviewed_by_its_own_paths() {
        let d = repo();
        let top = d.path();
        let app = top.join("app");
        std::fs::create_dir_all(app.join("src")).unwrap();
        std::fs::write(app.join("src/clean.rs"), "one\n").unwrap();
        std::fs::write(app.join("dirty.rs"), "one\n").unwrap();
        // the same name at the top: the before must be the folder's own
        std::fs::write(app.join("a.rs"), "app a\n").unwrap();
        git(top, &["add", "."]);
        git(top, &["commit", "-qm", "app"]);
        std::fs::write(app.join("dirty.rs"), "one\ntwo\n").unwrap();
        std::fs::write(app.join("untouched.txt"), "mine\n").unwrap();
        let before = Before::capture(&app).unwrap();
        // the command: a new file, two clean versioned ones, one already changed, and one outside the folder
        std::fs::write(app.join("x.txt"), "new\n").unwrap();
        std::fs::write(app.join("src/clean.rs"), "ONE\n").unwrap();
        std::fs::write(app.join("a.rs"), "app b\n").unwrap();
        std::fs::write(app.join("dirty.rs"), "one\ntwo\nthree\n").unwrap();
        std::fs::write(top.join("b.rs"), "outside\n").unwrap();
        let s = sort(changes(&before, &app).unwrap());
        let review: Vec<_> = s
            .review
            .iter()
            .map(|(p, b, a)| (p.as_str(), b.as_deref(), a.as_str()))
            .collect();
        assert_eq!(
            review,
            [
                ("a.rs", Some("app a\n"), "app b\n"),
                ("dirty.rs", Some("one\ntwo\n"), "one\ntwo\nthree\n"),
                ("src/clean.rs", Some("one\n"), "ONE\n"),
                ("x.txt", None, "new\n"),
            ]
        );
        assert_eq!(s.kept, vec![]);
        // and put back where they were
        assert_eq!(put_back(&before, &app).len(), 4);
        assert_eq!(changes(&before, &app).unwrap(), vec![]);
        assert!(!app.join("x.txt").exists());
        let read = |p: &str| std::fs::read_to_string(app.join(p)).unwrap();
        assert_eq!(read("src/clean.rs"), "one\n");
        assert_eq!(read("dirty.rs"), "one\ntwo\n");
    }

    #[test]
    fn a_new_folder_inside_a_bigger_repository_is_reviewed() {
        // the whole folder is still untracked, and its name is not plain ASCII
        let d = repo();
        let app = d.path().join("projecto ção");
        std::fs::create_dir_all(&app).unwrap();
        let before = Before::capture(&app).unwrap();
        std::fs::write(app.join("x.txt"), "new\n").unwrap();
        let paths: Vec<String> = changes(&before, &app)
            .unwrap()
            .into_iter()
            .map(|c| c.path)
            .collect();
        assert_eq!(paths, ["x.txt"]);
    }

    #[test]
    fn ignored_output_and_untouched_files_are_not_reviewed() {
        let d = repo();
        let root = d.path();
        let before = Before::capture(root).unwrap();
        std::fs::create_dir_all(root.join("target")).unwrap();
        std::fs::write(root.join("target/out.rs"), "o").unwrap();
        assert_eq!(changes(&before, root).unwrap(), vec![]);
    }

    #[test]
    fn restore_puts_back_or_removes() {
        let d = tempfile::tempdir().unwrap();
        let p = d.path().join("f");
        std::fs::write(&p, "after").unwrap();
        restore(&p, Some("before")).unwrap();
        assert_eq!(std::fs::read_to_string(&p).unwrap(), "before");
        restore(&p, None).unwrap();
        assert!(!p.exists());
        restore(&p, None).unwrap(); // already gone: fine
    }

    #[test]
    fn many_files_are_kept() {
        let changes: Vec<FileChange> = (0..=MAX_FILES)
            .map(|i| FileChange {
                path: format!("f{i}"),
                before: Some(b"a\n".to_vec()),
                after: Some(b"b\n".to_vec()),
                keep: None,
            })
            .collect();
        let s = sort(changes);
        assert!(s.review.is_empty());
        assert_eq!(s.kept.len(), MAX_FILES + 1);
        assert!(s.kept.iter().all(|(_, k)| *k == Kept::TooMany));
    }

    /// ADR-0014 P7b: a new project before `git init` — what a command writes there is reviewed too.
    #[test]
    fn a_folder_without_git_is_reviewed() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path();
        std::fs::write(root.join(".gitignore"), "dist/\n").unwrap();
        std::fs::write(root.join("a.py"), "a = 1\n").unwrap();
        std::fs::write(root.join("same.py"), "s\n").unwrap();
        let before = Before::capture(root).unwrap();
        assert!(
            !root.join(".git").exists(),
            "nothing is written in the folder"
        );
        std::fs::write(root.join("a.py"), "a = 2\n").unwrap();
        for f in [
            "src/ã b.py",
            "dist/out.js",
            "node_modules/x/i.js",
            "dep/.git/HEAD",
            "dep/x.py",
        ] {
            std::fs::create_dir_all(root.join(f).parent().unwrap()).unwrap();
            std::fs::write(root.join(f), "n\n").unwrap();
        }
        // the command may start the repository itself: what it wrote is still told apart
        for init in [false, true] {
            if init {
                git(root, &["init", "-q"]);
            }
            let s = sort(changes(&before, root).unwrap());
            assert_eq!(
                s.review,
                [
                    (
                        "a.py".to_string(),
                        Some("a = 1\n".to_string()),
                        "a = 2\n".to_string()
                    ),
                    ("src/ã b.py".to_string(), None, "n\n".to_string()),
                ]
            );
            assert_eq!(s.kept, []);
        }
        assert_eq!(put_back(&before, root), ["a.py", "src/ã b.py"]);
        assert_eq!(
            std::fs::read_to_string(root.join("a.py")).unwrap(),
            "a = 1\n"
        );
        assert!(!root.join("src/ã b.py").exists());
    }

    /// Without git nobody else has a copy: a file the command moved, or that a `.gitignore` hid until now, is never
    /// deleted to be proposed again.
    #[test]
    fn what_existed_in_a_folder_without_git_is_never_put_back_as_new() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path();
        std::fs::write(root.join(".gitignore"), ".env\n").unwrap();
        std::fs::write(root.join(".env"), "K=1\n").unwrap();
        std::fs::write(root.join("notes.md"), "mine\n").unwrap();
        std::thread::sleep(Duration::from_millis(20));
        let before = Before::capture(root).unwrap();
        std::fs::remove_file(root.join(".gitignore")).unwrap();
        let kept = |p: &str, k: Kept| (p.to_string(), k);
        let s = sort(changes(&before, root).unwrap());
        assert_eq!(s.review, []);
        assert_eq!(
            s.kept,
            [
                kept(".env", Kept::Existed),
                kept(".gitignore", Kept::Deleted)
            ]
        );
        // moved, then edited: its date and its content are new, and it is still the only copy
        std::fs::write(root.join(".gitignore"), ".env\n").unwrap();
        std::fs::rename(root.join("notes.md"), root.join("moved.md")).unwrap();
        std::fs::write(root.join("moved.md"), "mine, edited\n").unwrap();
        let s = sort(changes(&before, root).unwrap());
        assert_eq!(s.review, []);
        assert!(s.kept.contains(&kept("moved.md", Kept::Existed)));
        assert_eq!(put_back(&before, root), Vec::<String>::new());
        assert!(root.join("moved.md").exists() && root.join(".env").exists());
    }

    /// The same for a file git does not have yet, moved inside a repository.
    #[test]
    fn an_untracked_file_moved_in_a_repository_stays() {
        let d = repo();
        let root = d.path();
        std::fs::write(root.join("new.rs"), "only here\n").unwrap();
        let before = Before::capture(root).unwrap();
        std::fs::rename(root.join("new.rs"), root.join("other.rs")).unwrap();
        std::fs::write(root.join("made.rs"), "made\n").unwrap();
        let s = sort(changes(&before, root).unwrap());
        assert_eq!(s.review, [("made.rs".into(), None, "made\n".into())]);
        assert!(s.kept.contains(&("other.rs".into(), Kept::Existed)));
    }

    #[test]
    fn a_folder_that_grew_too_large_still_has_its_files_reviewed() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path();
        std::fs::write(root.join("app.php"), "1\n").unwrap();
        let before = Before::capture(root).unwrap();
        std::fs::write(root.join("app.php"), "2\n").unwrap();
        std::fs::create_dir(root.join("vendor")).unwrap();
        for i in 0..=PLAIN_FILES {
            std::fs::write(root.join(format!("vendor/{i}")), "").unwrap();
        }
        let s = sort(changes(&before, root).unwrap());
        assert_eq!(
            s.review,
            [("app.php".into(), Some("1\n".into()), "2\n".into())]
        );
        assert_eq!(s.kept, [("(ficheiros novos)".into(), Kept::TooMany)]);
        assert!(root.join("vendor/1").exists());
    }

    #[test]
    fn a_large_folder_without_git_is_not_read() {
        let d = tempfile::tempdir().unwrap();
        for i in 0..=PLAIN_FILES {
            std::fs::write(d.path().join(format!("f{i}")), "").unwrap();
        }
        assert!(Before::capture(d.path()).is_none());
        std::fs::remove_file(d.path().join("f0")).unwrap();
        assert!(Before::capture(d.path()).is_some());
    }

    #[test]
    fn the_build_output_of_a_project_without_a_gitignore_is_not_reviewed() {
        // a new Rust project the agent made by hand: no .gitignore yet, then `cargo build` (2026-12-22: every
        // fingerprint under target/ went to the person as a block to review)
        let d = tempfile::tempdir().unwrap();
        let root = d.path();
        git(root, &["init", "-q"]);
        std::fs::write(root.join("Cargo.toml"), "[package]\nname = \"p\"\n").unwrap();
        let before = Before::capture(root).unwrap();
        for f in [
            "target/debug/.fingerprint/p/bin-p",
            "web/node_modules/x/index.js",
            "py/__pycache__/m.cpython-312.pyc",
            "src/main.rs",
            "docs/target/plan.md",
        ] {
            std::fs::create_dir_all(root.join(f).parent().unwrap()).unwrap();
            std::fs::write(root.join(f), "x\n").unwrap();
        }
        let mut paths: Vec<String> = changes(&before, root)
            .unwrap()
            .into_iter()
            .map(|c| c.path)
            .collect();
        paths.sort();
        // `target` is Cargo's only beside a Cargo.toml: docs/target stays reviewed
        assert_eq!(paths, ["docs/target/plan.md", "src/main.rs"]);
        assert!(is_build_output(root, "target/debug/p"));
        assert!(
            !is_build_output(root, "target"),
            "a file named target is not the folder"
        );
    }
}
