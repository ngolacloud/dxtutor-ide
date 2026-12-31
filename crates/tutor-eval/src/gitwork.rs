//! The git work of r23 F3 (docs/v2/AUDIT-r23.md §4.3): what the Commit Graph's sidebar needs in one
//! read (branches with their upstream and ahead/behind, remotes, tags, stashes, worktrees,
//! contributors), and — in the next steps — hunk staging, undo snapshots and conflict prediction.
//!
//! Like `gitx`, every function runs the real `git` and parses machine output (`%00`-separated
//! `for-each-ref` formats); nothing is simulated.

use std::io::Write;
use std::path::Path;
use std::process::{Command, Stdio};

use serde::{Deserialize, Serialize};

use crate::gitx::{self, git, Stash, StashOp, Worktree, WorktreeOp};

/// ADR-0018 G4: the commit that broke a test, found with `git bisect` in a temporary worktree.
pub mod bisect;
/// Multi Co-Dev, phase 3: a worktree per Co-Dev issue session.
pub mod codev;
/// ADR-0012: the commit graph's raw records (the checked-out branch, the commits with their files, branches
/// and tags), which the page read through the `exec`.
pub mod graph;
/// Multi Co-Dev, phase 4: the reviewed merge of an issue branch into the default branch.
pub mod integrate;
/// ADR-0012: the git of the opened folder (its place in the repository, its changes and their `HEAD` text),
/// which the page read through the `exec`.
pub mod opened;
/// UI phase 7b: a pull request a person opens from the Source Control (stacked on another one, or not).
pub mod prnew;
/// Multi Co-Dev, phase 5: pushing an issue branch for a pull request (never forced, never the
/// default branch, never a remote branch it did not create).
pub mod publish;
/// UI phase 10b: every worktree of a repository with what it costs (size, changes, activity) and removing one
/// by its path (never forced).
pub mod resources;
/// Worktrees ready to use: what a new worktree gets from the main tree (links, copies).
pub mod setup;
pub mod text;

// ───── refs: the sidebar ─────

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Branch {
    pub name: String,
    pub sha: String,
    /// `origin/main`, when one is set
    pub upstream: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    /// the upstream branch no longer exists on the remote
    pub gone: bool,
    pub current: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteBranch {
    pub remote: String,
    /// the branch name without the remote (`main` for `origin/main`)
    pub name: String,
    pub sha: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub name: String,
    /// the commit (annotated tags are peeled)
    pub sha: String,
    pub annotated: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Contributor {
    pub name: String,
    pub email: String,
    pub commits: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Refs {
    /// the current branch (`None` when HEAD is detached or the repository has no commit yet)
    pub head: Option<String>,
    pub head_sha: Option<String>,
    pub branches: Vec<Branch>,
    pub remotes: Vec<String>,
    pub remote_branches: Vec<RemoteBranch>,
    pub tags: Vec<Tag>,
    pub stashes: Vec<Stash>,
    pub worktrees: Vec<Worktree>,
    pub contributors: Vec<Contributor>,
}

/// `ahead 2, behind 1` / `ahead 3` / `behind 4` / `gone` / `` → (ahead, behind, gone).
pub fn parse_track(track: &str) -> (u32, u32, bool) {
    let t = track.trim().trim_start_matches('[').trim_end_matches(']');
    if t == "gone" {
        return (0, 0, true);
    }
    let mut ahead = 0;
    let mut behind = 0;
    for part in t.split(',') {
        let mut w = part.split_whitespace();
        match (w.next(), w.next().and_then(|n| n.parse::<u32>().ok())) {
            (Some("ahead"), Some(n)) => ahead = n,
            (Some("behind"), Some(n)) => behind = n,
            _ => {}
        }
    }
    (ahead, behind, false)
}

/// `refs/heads/…` rows: `name\0sha\0upstream\0track\0head-marker`.
pub fn parse_branches(text: &str) -> Vec<Branch> {
    text.lines()
        .filter_map(|l| {
            let f: Vec<&str> = l.split('\0').collect();
            if f.len() < 5 || f[0].is_empty() {
                return None;
            }
            let (ahead, behind, gone) = parse_track(f[3]);
            Some(Branch {
                name: f[0].to_string(),
                sha: f[1].to_string(),
                upstream: Some(f[2]).filter(|u| !u.is_empty()).map(str::to_string),
                ahead,
                behind,
                gone,
                current: f[4].trim() == "*",
            })
        })
        .collect()
}

/// `refs/remotes/…` rows: `remote/name\0sha` (the `remote/HEAD` symbolic refs are skipped).
pub fn parse_remote_branches(text: &str, remotes: &[String]) -> Vec<RemoteBranch> {
    text.lines()
        .filter_map(|l| {
            let (full, sha) = l.split_once('\0')?;
            let remote = remotes
                .iter()
                .filter(|r| full.starts_with(&format!("{r}/")))
                .max_by_key(|r| r.len())?;
            let name = &full[remote.len() + 1..];
            if name == "HEAD" || name.is_empty() {
                return None;
            }
            Some(RemoteBranch {
                remote: remote.clone(),
                name: name.to_string(),
                sha: sha.to_string(),
            })
        })
        .collect()
}

/// `refs/tags/…` rows: `name\0object\0peeled` (`peeled` is set for annotated tags).
pub fn parse_tags(text: &str) -> Vec<Tag> {
    text.lines()
        .filter_map(|l| {
            let f: Vec<&str> = l.split('\0').collect();
            if f.len() < 3 || f[0].is_empty() {
                return None;
            }
            let annotated = !f[2].is_empty();
            Some(Tag {
                name: f[0].to_string(),
                sha: if annotated { f[2] } else { f[1] }.to_string(),
                annotated,
            })
        })
        .collect()
}

/// `git shortlog -sne` rows: `   12\tAna <ana@x>`, most commits first.
pub fn parse_shortlog(text: &str) -> Vec<Contributor> {
    text.lines()
        .filter_map(|l| {
            let (n, who) = l.trim().split_once('\t')?;
            let commits = n.trim().parse().ok()?;
            let (name, email) = match who.rsplit_once(" <") {
                Some((name, rest)) => (name.trim(), rest.trim_end_matches('>')),
                None => (who.trim(), ""),
            };
            Some(Contributor {
                name: name.to_string(),
                email: email.to_string(),
                commits,
            })
        })
        .collect()
}

/// Everything the Commit Graph's sidebar shows, in one read.
pub fn refs(root: &Path) -> Result<Refs, String> {
    let branches = parse_branches(&git(
        root,
        &["for-each-ref", "--format=%(refname:short)%00%(objectname:short)%00%(upstream:short)%00%(upstream:track)%00%(HEAD)", "refs/heads"],
    )?);
    let remotes: Vec<String> = git(root, &["remote"])?
        .lines()
        .map(str::trim)
        .filter(|r| !r.is_empty())
        .map(str::to_string)
        .collect();
    let remote_branches = parse_remote_branches(
        &git(
            root,
            &[
                "for-each-ref",
                "--format=%(refname:short)%00%(objectname:short)",
                "refs/remotes",
            ],
        )?,
        &remotes,
    );
    let tags = parse_tags(&git(
        root,
        &[
            "for-each-ref",
            "--sort=-creatordate",
            "--format=%(refname:short)%00%(objectname:short)%00%(*objectname:short)",
            "refs/tags",
        ],
    )?);
    let head_sha = git(root, &["rev-parse", "--short", "HEAD"])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());
    let head = git(root, &["symbolic-ref", "--quiet", "--short", "HEAD"])
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty() && head_sha.is_some());
    let contributors = if head_sha.is_some() {
        let [skip, all] = crate::git::ALL_REFS;
        parse_shortlog(&git(root, &["shortlog", "-sne", skip, all])?)
    } else {
        Vec::new()
    };
    Ok(Refs {
        head,
        head_sha,
        branches,
        remotes,
        remote_branches,
        tags,
        stashes: gitx::stash(root, &StashOp::List)?.stashes,
        worktrees: gitx::worktree(root, &WorktreeOp::List)?,
        contributors,
    })
}

// ───── hunks: staging part of a file (UI-SCM-10) ─────

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Hunk {
    /// stable while the hunk's text is the same (FNV-1a of its header and lines)
    pub id: String,
    /// `@@ -a,b +c,d @@ context`
    pub header: String,
    pub old_start: u32,
    pub old_lines: u32,
    pub new_start: u32,
    pub new_lines: u32,
    /// the body, each line with its ` `/`+`/`-`/`\` prefix
    pub lines: Vec<String>,
    pub added: u32,
    pub removed: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileHunks {
    pub path: String,
    /// hunks of the index vs HEAD (`true`) or of the working tree vs the index (`false`)
    pub staged: bool,
    pub binary: bool,
    pub hunks: Vec<Hunk>,
}

fn fnv(s: &str) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.bytes() {
        h ^= b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    format!("{:012x}", h & 0xffff_ffff_ffff)
}

fn range(s: &str) -> (u32, u32) {
    let s = s.trim_start_matches(['-', '+']);
    match s.split_once(',') {
        Some((a, b)) => (a.parse().unwrap_or(0), b.parse().unwrap_or(0)),
        None => (s.parse().unwrap_or(0), 1),
    }
}

/// A one-file unified diff → (the file header up to the first `@@`, the hunks, binary?).
pub fn parse_hunks(diff: &str) -> (String, Vec<Hunk>, bool) {
    let mut header = String::new();
    let mut hunks: Vec<Hunk> = Vec::new();
    let mut binary = false;
    for line in diff.lines() {
        if line.starts_with("@@") {
            let mut parts = line.split_whitespace().skip(1);
            let (os, ol) = range(parts.next().unwrap_or("-0,0"));
            let (ns, nl) = range(parts.next().unwrap_or("+0,0"));
            hunks.push(Hunk {
                id: String::new(),
                header: line.to_string(),
                old_start: os,
                old_lines: ol,
                new_start: ns,
                new_lines: nl,
                lines: vec![],
                added: 0,
                removed: 0,
            });
        } else if let Some(h) = hunks.last_mut() {
            if line.starts_with('+') {
                h.added += 1;
            } else if line.starts_with('-') {
                h.removed += 1;
            }
            h.lines.push(line.to_string());
        } else {
            if line.starts_with("Binary files ") || line == "GIT binary patch" {
                binary = true;
            }
            header.push_str(line);
            header.push('\n');
        }
    }
    for h in &mut hunks {
        h.id = fnv(&format!("{}\n{}", h.header, h.lines.join("\n")));
    }
    (header, hunks, binary)
}

fn diff_of(root: &Path, path: &str, staged: bool) -> Result<String, String> {
    let p = gitx::check_path(path)?;
    let mut args = vec![
        "diff",
        "--no-color",
        "--no-ext-diff",
        "--no-textconv",
        "-U3",
    ];
    if staged {
        args.push("--cached");
    }
    args.extend(["--", p]);
    git(root, &args)
}

/// The hunks of one file: the working tree's (not staged yet) or the index's (staged).
pub fn hunks(root: &Path, path: &str, staged: bool) -> Result<FileHunks, String> {
    let (_, hunks, binary) = parse_hunks(&diff_of(root, path, staged)?);
    Ok(FileHunks {
        path: path.to_string(),
        staged,
        binary,
        hunks,
    })
}

fn apply_cached(root: &Path, patch: &str, reverse: bool) -> Result<(), String> {
    let mut cmd = Command::new("git");
    cmd.arg("-C")
        .arg(root)
        .args(["apply", "--cached", "--whitespace=nowarn"]);
    if reverse {
        cmd.arg("--reverse");
    }
    cmd.arg("-");
    cmd.env("GIT_TERMINAL_PROMPT", "0").env("LC_ALL", "C");
    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("could not start git: {e}"))?;
    child
        .stdin
        .take()
        .ok_or("no stdin")?
        .write_all(patch.as_bytes())
        .map_err(|e| e.to_string())?;
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if out.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&out.stderr).trim().to_string())
    }
}

/// Stages (or, with `unstage`, takes back out of the index) the hunks `ids` of `path`: a patch of
/// just those hunks, with the file's own header, through `git apply --cached [--reverse]`. The ids
/// come from [`hunks`]; one that no longer exists (the file changed) refuses the whole call.
/// Returns the file's hunks on the side they came from, after the change.
pub fn stage_hunks(
    root: &Path,
    path: &str,
    ids: &[String],
    unstage: bool,
) -> Result<FileHunks, String> {
    if ids.is_empty() {
        return Err("no hunk chosen".into());
    }
    let (header, all, binary) = parse_hunks(&diff_of(root, path, unstage)?);
    if binary {
        return Err(format!("{path} is binary: stage the whole file"));
    }
    let chosen: Vec<&Hunk> = all.iter().filter(|h| ids.contains(&h.id)).collect();
    if chosen.len() != ids.len() {
        return Err("the file changed since the hunks were read: read them again".into());
    }
    let mut patch = header;
    for h in chosen {
        patch.push_str(&h.header);
        patch.push('\n');
        for l in &h.lines {
            patch.push_str(l);
            patch.push('\n');
        }
    }
    apply_cached(root, &patch, unstage)?;
    hunks(root, path, unstage)
}

// ───── undo: snapshots before each operation (UI-SCM-12) ─────

const UNDO_NS: &str = "refs/dxtutor/undo/";
const UNDO_KEEP: usize = 50;
const EMPTY_TREE: &str = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
/// The ceiling of the untracked files a snapshot keeps (ADR-0013 S6.3): a file over 1 MiB, past 16 MiB in all or past
/// 1000 files is not kept, and the restore's plan names it.
const UNTRACKED_FILE_MAX: u64 = 1024 * 1024;
const UNTRACKED_TOTAL_MAX: u64 = 16 * 1024 * 1024;
const UNTRACKED_COUNT_MAX: usize = 1000;
const UNDO_AUTHOR: [(&str, &str); 4] = [
    ("GIT_AUTHOR_NAME", "dxtutor"),
    ("GIT_AUTHOR_EMAIL", "undo@dxtutor.invalid"),
    ("GIT_COMMITTER_NAME", "dxtutor"),
    ("GIT_COMMITTER_EMAIL", "undo@dxtutor.invalid"),
];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RefAt {
    pub name: String,
    pub sha: String,
}

/// What the repository looked like right before an operation.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UndoEntry {
    /// the snapshot's number (newest is highest)
    #[serde(default)]
    pub id: u32,
    /// what was about to happen («commit: fix the lexer», «checkout develop»)
    pub label: String,
    /// unix ms
    pub at: i64,
    /// the branch HEAD was on (`None`: detached or no commit)
    pub head: Option<String>,
    pub head_sha: Option<String>,
    pub refs: Vec<RefAt>,
    /// the index as a tree (`None` when it had conflicts)
    pub index: Option<String>,
    /// `git stash create` of the working tree (`None` when it was clean)
    pub worktree: Option<String>,
    /// a commit with the untracked files git does not ignore (`git stash create` leaves them out; ADR-0013 S6.3).
    /// `None`: there were none, or the snapshot is older than this
    #[serde(default)]
    pub untracked: Option<String>,
    /// the files in [`Self::untracked`]
    #[serde(default)]
    pub untracked_files: Vec<String>,
    /// the untracked files over the ceiling, with why: NOT kept
    #[serde(default)]
    pub untracked_skipped: Vec<String>,
}

/// The exact git commands a restore runs (shown in the approval dialog, then run as they are).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UndoPlan {
    pub entry: UndoEntry,
    pub commands: Vec<Vec<String>>,
    /// the commands for a POSIX shell
    pub display: String,
}

fn out(root: &Path, args: &[&str]) -> Option<String> {
    git(root, args)
        .ok()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn undo_refs(root: &Path) -> Result<Vec<(u32, String)>, String> {
    let text = git(
        root,
        &[
            "for-each-ref",
            "--format=%(refname)%00%(contents)%01",
            UNDO_NS,
        ],
    )?;
    let mut v: Vec<(u32, String)> = text
        .split('\u{1}')
        .filter_map(|rec| {
            let (name, body) = rec.trim_start_matches('\n').split_once('\0')?;
            Some((
                name.strip_prefix(UNDO_NS)?.parse().ok()?,
                body.trim().to_string(),
            ))
        })
        .collect();
    v.sort_by_key(|(n, _)| *n);
    Ok(v)
}

fn mib(n: u64) -> String {
    format!("{:.1} MiB", n as f64 / (1024.0 * 1024.0))
}

/// The untracked files git does not ignore, kept as a commit (through an index of its own: the person's index does
/// not change), within the ceiling. Returns the commit, the files it has and the ones left out, with why.
struct Untracked {
    commit: Option<String>,
    files: Vec<String>,
    skipped: Vec<String>,
}

fn untracked_commit(root: &Path) -> Result<Untracked, String> {
    let listed = git(root, &["ls-files", "--others", "--exclude-standard", "-z"])?;
    let mut files: Vec<&str> = listed.split('\0').filter(|p| !p.is_empty()).collect();
    files.sort_unstable();
    let (mut kept, mut skipped) = (Vec::new(), Vec::new());
    let mut total = 0u64;
    for p in files {
        let Ok(meta) = std::fs::symlink_metadata(root.join(p)) else {
            continue;
        };
        if !(meta.is_file() || meta.file_type().is_symlink()) {
            skipped.push(format!("{p} (not a file)"));
        } else if meta.len() > UNTRACKED_FILE_MAX {
            skipped.push(format!(
                "{p} ({} > {})",
                mib(meta.len()),
                mib(UNTRACKED_FILE_MAX)
            ));
        } else if kept.len() >= UNTRACKED_COUNT_MAX {
            skipped.push(format!("{p} (past {UNTRACKED_COUNT_MAX} files)"));
        } else if total + meta.len() > UNTRACKED_TOTAL_MAX {
            skipped.push(format!("{p} (past {} in all)", mib(UNTRACKED_TOTAL_MAX)));
        } else {
            total += meta.len();
            kept.push(p.to_string());
        }
    }
    if kept.is_empty() {
        return Ok(Untracked {
            commit: None,
            files: kept,
            skipped,
        });
    }
    let rel = git(root, &["rev-parse", "--git-path", "dxtutor-undo.index"])?;
    let index = root.join(rel.trim());
    let _ = std::fs::remove_file(&index);
    let ix = index.display().to_string();
    let made = (|| -> Result<String, String> {
        let env = [("GIT_INDEX_FILE", ix.as_str())];
        for chunk in kept.chunks(200) {
            let mut a: Vec<&str> = vec!["update-index", "--add", "--"];
            a.extend(chunk.iter().map(String::as_str));
            gitx::run(root, &a, &env)?;
        }
        let tree = gitx::run(root, &["write-tree"], &env)?.trim().to_string();
        Ok(gitx::run(
            root,
            &["commit-tree", &tree, "-m", "dxtutor undo: untracked files"],
            &UNDO_AUTHOR,
        )?
        .trim()
        .to_string())
    })();
    let _ = std::fs::remove_file(&index);
    Ok(Untracked {
        commit: Some(made?),
        files: kept,
        skipped,
    })
}

/// Records the repository's state before `label` and returns it. Kept as a commit under
/// `refs/dxtutor/undo/<n>` whose tree is the index and whose parents are HEAD, the working-tree stash and the untracked
/// files' commit, so `git gc` keeps everything a restore needs. The newest 50 are kept.
pub fn undo_snapshot(root: &Path, label: &str) -> Result<UndoEntry, String> {
    let label: String = label
        .chars()
        .filter(|c| !c.is_control())
        .take(200)
        .collect();
    let head_sha = out(root, &["rev-parse", "--verify", "--quiet", "HEAD"]);
    let head =
        out(root, &["symbolic-ref", "--quiet", "--short", "HEAD"]).filter(|_| head_sha.is_some());
    let refs = git(
        root,
        &[
            "for-each-ref",
            "--format=%(refname)%00%(objectname)",
            "refs/heads",
            "refs/tags",
        ],
    )?
    .lines()
    .filter_map(|l| {
        l.split_once('\0').map(|(n, s)| RefAt {
            name: n.to_string(),
            sha: s.to_string(),
        })
    })
    .collect();
    let index = out(root, &["write-tree"]);
    let worktree = if head_sha.is_some() {
        out(
            root,
            &["stash", "create", &format!("dxtutor undo: {label}")],
        )
    } else {
        None
    };
    let Untracked {
        commit: untracked,
        files: untracked_files,
        skipped: untracked_skipped,
    } = untracked_commit(root)?;
    let existing = undo_refs(root)?;
    let id = existing.last().map(|(n, _)| n + 1).unwrap_or(1);
    let entry = UndoEntry {
        id,
        label,
        at: now_ms(),
        head,
        head_sha: head_sha.clone(),
        refs,
        index: index.clone(),
        worktree: worktree.clone(),
        untracked: untracked.clone(),
        untracked_files,
        untracked_skipped,
    };
    let json = serde_json::to_string(&entry).map_err(|e| e.to_string())?;
    let tree = match &index {
        Some(t) => t.clone(),
        None => out(root, &["hash-object", "-t", "tree", "-w", "--stdin"])
            .unwrap_or_else(|| EMPTY_TREE.to_string()),
    };
    let mut args: Vec<String> = vec!["commit-tree".into(), tree, "-m".into(), json];
    for p in [head_sha, worktree, untracked].into_iter().flatten() {
        args.push("-p".into());
        args.push(p);
    }
    let a: Vec<&str> = args.iter().map(String::as_str).collect();
    let commit = gitx::run(root, &a, &UNDO_AUTHOR)?.trim().to_string();
    git(root, &["update-ref", &format!("{UNDO_NS}{id}"), &commit])?;
    if existing.len() + 1 > UNDO_KEEP {
        for (n, _) in existing.iter().take(existing.len() + 1 - UNDO_KEEP) {
            let _ = git(root, &["update-ref", "-d", &format!("{UNDO_NS}{n}")]);
        }
    }
    Ok(entry)
}

/// The snapshots, newest first.
pub fn undo_list(root: &Path) -> Result<Vec<UndoEntry>, String> {
    let mut v: Vec<UndoEntry> = undo_refs(root)?
        .into_iter()
        .filter_map(|(id, body)| {
            serde_json::from_str::<UndoEntry>(&body)
                .ok()
                .map(|e| UndoEntry { id, ..e })
        })
        .collect();
    v.reverse();
    Ok(v)
}

fn q(s: &str) -> String {
    if !s.is_empty()
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || "_./:=@%+,-^{}".contains(c))
    {
        s.to_string()
    } else {
        format!("'{}'", s.replace('\'', "'\\''"))
    }
}

/// What restoring snapshot `id` will run: put every recorded branch and tag back, HEAD back on its
/// branch (or detached at its commit), the working tree back to the stash (or to HEAD when it was
/// clean), the untracked files it kept back in place (ADR-0013 S6.3; the index does not change for them) and the index
/// back to its tree. Branches created after the snapshot are left alone; an untracked file created after it is not
/// touched, unless the restore writes a recorded file over it — then the snapshot the restore takes first keeps it.
pub fn undo_plan(root: &Path, id: u32) -> Result<UndoPlan, String> {
    let entry = undo_list(root)?
        .into_iter()
        .find(|e| e.id == id)
        .ok_or_else(|| format!("no undo snapshot {id}"))?;
    let sha = entry
        .head_sha
        .clone()
        .ok_or("the snapshot was taken before the first commit: nothing to restore")?;
    let mut cmds: Vec<Vec<String>> = Vec::new();
    for r in &entry.refs {
        cmds.push(vec!["update-ref".into(), r.name.clone(), r.sha.clone()]);
    }
    match &entry.head {
        Some(b) => cmds.push(vec![
            "symbolic-ref".into(),
            "HEAD".into(),
            format!("refs/heads/{b}"),
        ]),
        None => cmds.push(vec![
            "update-ref".into(),
            "--no-deref".into(),
            "HEAD".into(),
            sha.clone(),
        ]),
    }
    let wt = entry
        .worktree
        .clone()
        .map(|w| format!("{w}^{{tree}}"))
        .unwrap_or_else(|| sha.clone());
    cmds.push(vec!["read-tree".into(), "--reset".into(), "-u".into(), wt]);
    if let Some(u) = entry
        .untracked
        .as_ref()
        .filter(|_| !entry.untracked_files.is_empty())
    {
        let mut c: Vec<String> = vec![
            "restore".into(),
            format!("--source={u}"),
            "--worktree".into(),
            "--".into(),
        ];
        c.extend(entry.untracked_files.iter().cloned());
        cmds.push(c);
    }
    if let Some(ix) = &entry.index {
        cmds.push(vec!["read-tree".into(), ix.clone()]);
    }
    let mut display = cmds
        .iter()
        .map(|c| {
            format!(
                "git {}",
                c.iter().map(|a| q(a)).collect::<Vec<_>>().join(" ")
            )
        })
        .collect::<Vec<_>>()
        .join("\n");
    for f in &entry.untracked_skipped {
        display.push_str(&format!("\n# not kept (untracked, over the ceiling): {f}"));
    }
    Ok(UndoPlan {
        entry,
        commands: cmds,
        display,
    })
}

/// Restores snapshot `id`, after taking a snapshot of the present (so the undo can be undone).
/// Returns that new snapshot. Runs exactly [`undo_plan`]'s commands.
pub fn undo_restore(root: &Path, id: u32) -> Result<UndoEntry, String> {
    let plan = undo_plan(root, id)?;
    let before = undo_snapshot(root, &format!("before undo of #{id}: {}", plan.entry.label))?;
    for c in &plan.commands {
        let a: Vec<&str> = c.iter().map(String::as_str).collect();
        git(root, &a).map_err(|e| {
            format!(
                "git {}: {e} (the state before the undo is snapshot #{})",
                c.join(" "),
                before.id
            )
        })?;
    }
    Ok(before)
}

// ───── conflict prediction (UI-SCM-13) ─────

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Prediction {
    pub branch: String,
    /// merging it into HEAD would not conflict
    pub clean: bool,
    /// the files that would conflict
    pub files: Vec<String>,
    /// git could not tell (unrelated histories, a bad ref…)
    pub error: Option<String>,
}

/// `git merge-tree --write-tree --name-only` output: the tree, then the conflicted files.
pub fn parse_merge_tree(text: &str) -> Vec<String> {
    text.lines()
        .skip(1)
        .map(str::trim)
        .take_while(|l| !l.is_empty())
        .map(str::to_string)
        .collect()
}

/// For each branch, whether merging it into HEAD would conflict, and in which files — without
/// touching the working tree, the index or any ref (`git merge-tree --write-tree`, git ≥ 2.38).
pub fn predict_conflicts(root: &Path, branches: &[String]) -> Result<Vec<Prediction>, String> {
    if branches.len() > 100 {
        return Err("too many branches (100 at most)".into());
    }
    let mut out = Vec::new();
    for b in branches {
        let r = gitx::check_rev(b)?;
        let mut cmd = Command::new("git");
        cmd.arg("-C").arg(root).args([
            "merge-tree",
            "--write-tree",
            "--name-only",
            "--no-messages",
            "HEAD",
            r,
        ]);
        let o = cmd
            .env("GIT_TERMINAL_PROMPT", "0")
            .env("LC_ALL", "C")
            .stdin(Stdio::null())
            .output()
            .map_err(|e| format!("could not start git: {e}"))?;
        let text = String::from_utf8_lossy(&o.stdout).to_string();
        out.push(match o.status.code() {
            Some(0) => Prediction {
                branch: b.clone(),
                clean: true,
                files: vec![],
                error: None,
            },
            Some(1) if !text.trim().is_empty() => Prediction {
                branch: b.clone(),
                clean: false,
                files: parse_merge_tree(&text),
                error: None,
            },
            _ => Prediction {
                branch: b.clone(),
                clean: false,
                files: vec![],
                error: Some(String::from_utf8_lossy(&o.stderr).trim().to_string()),
            },
        });
    }
    Ok(out)
}

/// The files a branch changes since it left HEAD (`git diff --name-only HEAD...<branch>`), for the
/// parallel sprint plan (Multi Co-Dev): what an issue already touches on its branch.
pub fn branch_files(root: &Path, branch: &str) -> Result<Vec<String>, String> {
    let r = gitx::check_rev(branch)?;
    let text = git(root, &["diff", "--name-only", &format!("HEAD...{r}"), "--"])?;
    Ok(name_lines(&text))
}

/// The files the given commits changed (`git show --name-only`), each once, sorted; commits that
/// do not exist are skipped. At most 200 commits are read.
pub fn commit_files(root: &Path, shas: &[String]) -> Result<Vec<String>, String> {
    shown_files(root, shas, false)
}

/// Like [`commit_files`], but the paths are relative to `dir` and only the files under it count
/// (`--relative`): for a folder that is not the top of its repository — a project of a workspace —
/// the same paths its change sets use (Q3 phase 3).
pub fn commit_files_under(dir: &Path, shas: &[String]) -> Result<Vec<String>, String> {
    shown_files(dir, shas, true)
}

fn shown_files(dir: &Path, shas: &[String], relative: bool) -> Result<Vec<String>, String> {
    let mut files = std::collections::BTreeSet::new();
    for sha in shas.iter().take(200) {
        let r = gitx::check_rev(sha)?;
        let mut args = vec!["show", "--name-only", "--format="];
        if relative {
            args.push("--relative");
        }
        args.extend([r, "--"]);
        if let Ok(text) = git(dir, &args) {
            files.extend(name_lines(&text));
        }
    }
    Ok(files.into_iter().collect())
}

fn name_lines(text: &str) -> Vec<String> {
    text.lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(str::to_string)
        .collect()
}

// ───── the three-way merge (UI-SCM-13) ─────

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum MergeOp {
    /// where the merge in progress stands
    Status,
    /// writes the resolved `content` of `path` and stages it
    Resolve { path: String, content: String },
    /// commits the merge (refused while a file is still unmerged)
    Commit {
        #[serde(default)]
        message: Option<String>,
    },
    /// `git merge --abort`
    Abort,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MergeState {
    /// an operation is paused with the index in conflict or waiting to go on (any of [`MergeState::kind`])
    pub merging: bool,
    /// what is paused: `merge`, `rebase`, `cherry-pick` or `revert` (empty when nothing is) — UI phase 7a
    pub kind: String,
    /// the merge message git prepared («Merge branch 'feature/x' into develop»)
    pub message: String,
    /// files still unmerged
    pub conflicts: Vec<String>,
    /// git's output of the last operation
    pub output: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictStages {
    pub path: String,
    /// stage 1, the common ancestor (`None`: both added the file)
    pub base: Option<String>,
    /// stage 2, HEAD's side (`None`: deleted on our side)
    pub ours: Option<String>,
    /// stage 3, the merged branch's side (`None`: deleted on theirs)
    pub theirs: Option<String>,
    /// the file in the working tree, with git's conflict markers
    pub working: Option<String>,
}

/// What is paused in `root`: a merge, a rebase (either backend), a cherry-pick or a revert; `""` when nothing is.
pub fn paused_op(root: &Path) -> &'static str {
    let has = |r: &str| out(root, &["rev-parse", "-q", "--verify", r]).is_some();
    let dir = |d: &str| {
        out(root, &["rev-parse", "--git-path", d])
            .map(|p| {
                let p = std::path::PathBuf::from(p);
                if p.is_absolute() {
                    p
                } else {
                    root.join(p)
                }
            })
            .is_some_and(|p| p.is_dir())
    };
    if has("MERGE_HEAD") {
        "merge"
    } else if dir("rebase-merge") || dir("rebase-apply") {
        "rebase"
    } else if has("CHERRY_PICK_HEAD") {
        "cherry-pick"
    } else if has("REVERT_HEAD") {
        "revert"
    } else {
        ""
    }
}

fn merge_state(root: &Path, output: String) -> Result<MergeState, String> {
    let kind = paused_op(root);
    let conflicts = git(root, &["diff", "--name-only", "--diff-filter=U"])?
        .lines()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(str::to_string)
        .collect();
    let subject = |r: &str| out(root, &["log", "-1", "--format=%s", r]).unwrap_or_default();
    let message = match kind {
        "merge" => out(root, &["rev-parse", "--git-path", "MERGE_MSG"])
            .map(|p| {
                if Path::new(&p).is_absolute() {
                    p.into()
                } else {
                    root.join(p)
                }
            })
            .and_then(|p: std::path::PathBuf| std::fs::read_to_string(p).ok())
            .and_then(|m| m.lines().next().map(str::to_string))
            .unwrap_or_default(),
        // the commit being replayed
        "rebase" => subject("REBASE_HEAD"),
        "cherry-pick" => subject("CHERRY_PICK_HEAD"),
        "revert" => subject("REVERT_HEAD"),
        _ => String::new(),
    };
    Ok(MergeState {
        merging: !kind.is_empty(),
        kind: kind.to_string(),
        message,
        conflicts,
        output,
    })
}

/// A project path that stays inside the folder (no `..`, not absolute).
fn inside(root: &Path, path: &str) -> Result<std::path::PathBuf, String> {
    let p = gitx::check_path(path)?;
    let rel = Path::new(p);
    if rel.is_absolute()
        || rel
            .components()
            .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err(format!("not a path inside the project: {path}"));
    }
    Ok(root.join(rel))
}

pub fn merge(root: &Path, op: &MergeOp) -> Result<MergeState, String> {
    match op {
        MergeOp::Status => merge_state(root, String::new()),
        MergeOp::Resolve { path, content } => {
            if paused_op(root).is_empty() {
                return Err("no merge in progress".into());
            }
            let file = inside(root, path)?;
            std::fs::write(&file, content).map_err(|e| format!("could not write {path}: {e}"))?;
            let p = gitx::check_path(path)?;
            git(root, &["add", "--", p])?;
            merge_state(root, format!("resolved {path}"))
        }
        MergeOp::Commit { message } => {
            let st = merge_state(root, String::new())?;
            if !st.merging {
                return Err("no merge in progress".into());
            }
            if !st.conflicts.is_empty() {
                return Err(format!("still unmerged: {}", st.conflicts.join(", ")));
            }
            // r23 F4a (X03): the secret scan before every commit the app makes
            tutor_protect::scan::guard_commit(root, &tutor_protect::scan::Scope::Staged)?;
            // a rebase, cherry-pick or revert goes on with the message the commit already has (no editor opens)
            let no_editor = [("GIT_EDITOR", "true")];
            let o = match (st.kind.as_str(), message.as_deref().map(str::trim)) {
                ("merge", Some(m)) if !m.is_empty() => git(root, &["commit", "-m", m])?,
                ("merge", _) => git(root, &["commit", "--no-edit"])?,
                (kind, _) => gitx::run(root, &[kind, "--continue"], &no_editor)?,
            };
            merge_state(root, o.trim().to_string())
        }
        MergeOp::Abort => {
            let kind = paused_op(root);
            if kind.is_empty() {
                return Err("no merge in progress".into());
            }
            let o = git(root, &[kind, "--abort"])?;
            merge_state(root, o.trim().to_string())
        }
    }
}

/// The three versions of a conflicted file and the working copy with the markers.
pub fn conflict_stages(root: &Path, path: &str) -> Result<ConflictStages, String> {
    let p = gitx::check_path(path)?;
    let stage = |n: u8| git(root, &["show", &format!(":{n}:{p}")]).ok();
    let working = inside(root, path)
        .ok()
        .and_then(|f| std::fs::read_to_string(f).ok());
    Ok(ConflictStages {
        path: path.to_string(),
        base: stage(1),
        ours: stage(2),
        theirs: stage(3),
        working,
    })
}

// ───── sync: fetch, pull, push (r23 F3) ─────

#[derive(Debug, Clone, Copy, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum SyncOp {
    Fetch,
    Pull,
    Push,
}

/// What a sync will run, built here so the approval dialog shows the exact command.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncPlan {
    pub op: SyncOp,
    pub branch: Option<String>,
    pub upstream: Option<String>,
    pub remote: Option<String>,
    pub ahead: u32,
    pub behind: u32,
    /// push without an upstream sets it (`-u`)
    pub sets_upstream: bool,
    pub argv: Vec<String>,
    pub display: String,
}

fn current_branch(root: &Path) -> Option<String> {
    out(root, &["symbolic-ref", "--quiet", "--short", "HEAD"])
}

pub fn sync_plan(root: &Path, op: SyncOp) -> Result<SyncPlan, String> {
    let remotes: Vec<String> = git(root, &["remote"])?
        .lines()
        .map(str::trim)
        .filter(|r| !r.is_empty())
        .map(str::to_string)
        .collect();
    if remotes.is_empty() {
        return Err("this repository has no remote".into());
    }
    let branch = current_branch(root);
    let upstream = out(
        root,
        &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"],
    );
    let (ahead, behind) = match &upstream {
        Some(_) => out(
            root,
            &["rev-list", "--left-right", "--count", "HEAD...@{u}"],
        )
        .and_then(|t| {
            let mut it = t.split_whitespace().map(|n| n.parse::<u32>().unwrap_or(0));
            Some((it.next()?, it.next()?))
        })
        .unwrap_or((0, 0)),
        None => (0, 0),
    };
    let remote = upstream
        .as_ref()
        .and_then(|u| {
            remotes
                .iter()
                .filter(|r| u.starts_with(&format!("{r}/")))
                .max_by_key(|r| r.len())
                .cloned()
        })
        .or_else(|| remotes.iter().find(|r| *r == "origin").cloned())
        .or_else(|| remotes.first().cloned());
    let (argv, sets_upstream): (Vec<String>, bool) = match op {
        SyncOp::Fetch => (
            vec!["fetch".into(), "--all".into(), "--prune".into()],
            false,
        ),
        SyncOp::Pull => {
            let b = branch
                .clone()
                .ok_or("HEAD is detached: check out a branch to pull")?;
            if upstream.is_none() {
                return Err(format!("{b} has no upstream to pull from: push it first"));
            }
            (
                vec!["pull".into(), "--rebase".into(), "--autostash".into()],
                false,
            )
        }
        SyncOp::Push => {
            let b = branch
                .clone()
                .ok_or("HEAD is detached: check out a branch to push")?;
            let r = remote.clone().ok_or("no remote")?;
            match &upstream {
                Some(u) => {
                    let dst = u.strip_prefix(&format!("{r}/")).unwrap_or(&b).to_string();
                    (vec!["push".into(), r, format!("{b}:{dst}")], false)
                }
                None => (vec!["push".into(), "-u".into(), r, b], true),
            }
        }
    };
    let display = format!(
        "git {}",
        argv.iter().map(|a| q(a)).collect::<Vec<_>>().join(" ")
    );
    Ok(SyncPlan {
        op,
        branch,
        upstream,
        remote,
        ahead,
        behind,
        sets_upstream,
        argv,
        display,
    })
}

/// Runs the plan of `op` — refused when it is no longer the command the human approved (`expected`).
/// Never forces; prompts for credentials are off (a missing credential fails with git's message).
pub fn sync(root: &Path, op: SyncOp, expected: &str) -> Result<String, String> {
    let plan = sync_plan(root, op)?;
    if plan.display != expected {
        return Err(format!(
            "the command changed since it was approved: now `{}`",
            plan.display
        ));
    }
    let a: Vec<&str> = plan.argv.iter().map(String::as_str).collect();
    let ssh = std::env::var("GIT_SSH_COMMAND").unwrap_or_else(|_| "ssh -o BatchMode=yes".into());
    let o = gitx::run(root, &a, &[("GIT_SSH_COMMAND", &ssh)])?;
    Ok(o.trim().to_string())
}

// ───── the Commit Composer and lanes (r23 F3, UI-SCM-14 / UI-SCM-11) ─────

fn check_paths(paths: &[String]) -> Result<Vec<&str>, String> {
    if paths.is_empty() {
        return Err("no file to commit".into());
    }
    paths
        .iter()
        .map(|p| {
            let c = gitx::check_path(p)?;
            if Path::new(c).is_absolute()
                || Path::new(c)
                    .components()
                    .any(|x| matches!(x, std::path::Component::ParentDir))
            {
                return Err(format!("not a path inside the project: {p}"));
            }
            Ok(c)
        })
        .collect()
}

/// Commits only `paths` (new, changed or deleted), whatever else is staged; returns the new commit.
pub fn commit_paths(root: &Path, paths: &[String], message: &str) -> Result<String, String> {
    let m = message.trim();
    if m.is_empty() {
        return Err("empty commit message".into());
    }
    let ps = check_paths(paths)?;
    tutor_protect::scan::guard_commit(root, &tutor_protect::scan::Scope::Paths(paths))?;
    let mut add = vec!["add", "-A", "--"];
    add.extend(ps.iter().copied());
    git(root, &add)?;
    let mut c = vec!["commit", "-m", m, "--only", "--"];
    c.extend(ps.iter().copied());
    git(root, &c)?;
    out(root, &["rev-parse", "--short", "HEAD"])
        .ok_or_else(|| "commit made but HEAD unreadable".into())
}

/// UI-SCM-11 (lanes, experimental): commits the changes of `paths` to `branch` WITHOUT a checkout — a temporary
/// index read from the branch's tip, the files' diffs against HEAD applied to it (a file git does not track yet
/// goes in whole), `write-tree`, `commit-tree -p <tip>`, `update-ref` with the old value checked. The working
/// tree and HEAD are left as they are (the change stays applied here too). A diff that does not apply on the
/// branch refuses the call; nothing is half-written.
pub fn lane_commit(
    root: &Path,
    branch: &str,
    paths: &[String],
    message: &str,
) -> Result<String, String> {
    let m = message.trim();
    if m.is_empty() {
        return Err("empty commit message".into());
    }
    let b = gitx::check_rev(branch)?;
    let ps = check_paths(paths)?;
    tutor_protect::scan::guard_commit(root, &tutor_protect::scan::Scope::Paths(paths))?;
    if out(root, &["symbolic-ref", "--quiet", "--short", "HEAD"]).as_deref() == Some(b) {
        return Err(format!("{b} is the current branch: commit normally"));
    }
    let refname = format!("refs/heads/{b}");
    let tip = out(root, &["rev-parse", "--verify", "--quiet", &refname])
        .ok_or_else(|| format!("no branch {b}"))?;
    let tmp = tempfile::NamedTempFile::new().map_err(|e| e.to_string())?;
    let idx = tmp.path().display().to_string();
    let env = [("GIT_INDEX_FILE", idx.as_str())];
    gitx::run(root, &["read-tree", &tip], &env)?;
    /* tracked = in the index or in HEAD (a deleted file is still tracked): its diff applies; the rest goes in whole */
    let tracked: Vec<&str> = ps
        .iter()
        .copied()
        .filter(|p| {
            git(root, &["ls-files", "--error-unmatch", "--", p]).is_ok()
                || git(root, &["cat-file", "-e", &format!("HEAD:{p}")]).is_ok()
        })
        .collect();
    let untracked: Vec<&str> = ps
        .iter()
        .copied()
        .filter(|p| !tracked.contains(p))
        .collect();
    if !tracked.is_empty() {
        let mut d = vec![
            "diff",
            "--binary",
            "--no-color",
            "--no-ext-diff",
            "--no-textconv",
            "HEAD",
            "--",
        ];
        d.extend(tracked.iter().copied());
        let patch = git(root, &d)?;
        if !patch.trim().is_empty() {
            let mut cmd = Command::new("git");
            cmd.arg("-C")
                .arg(root)
                .args(["apply", "--cached", "-"])
                .env("GIT_INDEX_FILE", &idx)
                .env("LC_ALL", "C");
            let mut child = cmd
                .stdin(Stdio::piped())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped())
                .spawn()
                .map_err(|e| e.to_string())?;
            child
                .stdin
                .take()
                .ok_or("no stdin")?
                .write_all(patch.as_bytes())
                .map_err(|e| e.to_string())?;
            let o = child.wait_with_output().map_err(|e| e.to_string())?;
            if !o.status.success() {
                return Err(format!(
                    "the changes do not apply on {b}: {}",
                    String::from_utf8_lossy(&o.stderr).trim()
                ));
            }
        }
    }
    for p in &untracked {
        let file = root.join(p);
        if !file.is_file() {
            return Err(format!("{p} is neither tracked nor a file"));
        }
        let blob = git(root, &["hash-object", "-w", "--", p])?
            .trim()
            .to_string();
        #[cfg(unix)]
        let mode = {
            use std::os::unix::fs::PermissionsExt;
            if std::fs::metadata(&file)
                .map(|m| m.permissions().mode() & 0o111 != 0)
                .unwrap_or(false)
            {
                "100755"
            } else {
                "100644"
            }
        };
        #[cfg(not(unix))]
        let mode = "100644";
        gitx::run(
            root,
            &[
                "update-index",
                "--add",
                "--cacheinfo",
                &format!("{mode},{blob},{p}"),
            ],
            &env,
        )?;
    }
    let tree = gitx::run(root, &["write-tree"], &env)?.trim().to_string();
    if out(root, &["rev-parse", &format!("{tip}^{{tree}}")]).as_deref() == Some(tree.as_str()) {
        return Err(format!("nothing changes on {b}"));
    }
    let commit = git(root, &["commit-tree", &tree, "-p", &tip, "-m", m])?
        .trim()
        .to_string();
    git(
        root,
        &[
            "update-ref",
            "-m",
            &format!("dxtutor lane: {m}"),
            &refname,
            &commit,
            &tip,
        ],
    )?;
    Ok(commit[..7.min(commit.len())].to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn g(d: &Path, a: &[&str]) {
        let o = Command::new("git")
            .arg("-C")
            .arg(d)
            .args(a)
            .output()
            .unwrap();
        assert!(
            o.status.success(),
            "git {a:?}: {}",
            String::from_utf8_lossy(&o.stderr)
        );
    }
    fn repo() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        g(d.path(), &["init", "-q", "-b", "main"]);
        g(d.path(), &["config", "user.name", "Ana"]);
        g(d.path(), &["config", "user.email", "ana@example.com"]);
        g(d.path(), &["config", "commit.gpgsign", "false"]);
        g(d.path(), &["config", "tag.gpgsign", "false"]);
        d
    }
    fn commit(d: &Path, file: &str, text: &str, msg: &str) {
        std::fs::write(d.join(file), text).unwrap();
        g(d, &["add", file]);
        g(d, &["commit", "-q", "-m", msg]);
    }

    #[test]
    fn the_parsers_read_git_machine_output() {
        assert_eq!(parse_track("[ahead 2, behind 1]"), (2, 1, false));
        assert_eq!(parse_track("ahead 3"), (3, 0, false));
        assert_eq!(parse_track("[gone]"), (0, 0, true));
        assert_eq!(parse_track(""), (0, 0, false));
        let b = parse_branches(
            "main\0abc1234\0origin/main\0[behind 2]\0*\nfeature/x\0def5678\0\0\0 \n",
        );
        assert_eq!(b[0].upstream.as_deref(), Some("origin/main"));
        assert_eq!(
            (
                b[0].behind,
                b[0].current,
                b[1].current,
                b[1].upstream.is_none()
            ),
            (2, true, false, true)
        );
        let r = parse_remote_branches(
            "origin/HEAD\0abc\norigin/main\0abc\nup/stream/feat\0def\n",
            &["origin".into(), "up/stream".into()],
        );
        assert_eq!(
            r.iter()
                .map(|x| format!("{}:{}", x.remote, x.name))
                .collect::<Vec<_>>(),
            vec!["origin:main", "up/stream:feat"]
        );
        let t = parse_tags("v1.0\0aaa\0bbb\nlight\0ccc\0\n");
        assert_eq!(
            (t[0].sha.as_str(), t[0].annotated, t[1].sha.as_str()),
            ("bbb", true, "ccc")
        );
        let c = parse_shortlog("    12\tAna Lima <ana@x.ao>\n     3\tBot\n");
        assert_eq!(
            (
                c[0].name.as_str(),
                c[0].email.as_str(),
                c[0].commits,
                c[1].email.as_str()
            ),
            ("Ana Lima", "ana@x.ao", 12, "")
        );
    }

    #[test]
    fn refs_reads_a_real_repository_with_a_remote() {
        let origin = repo();
        commit(origin.path(), "a.txt", "a\n", "feat: a");
        let d = tempfile::tempdir().unwrap();
        g(
            d.path(),
            &["clone", "-q", &origin.path().display().to_string(), "w"],
        );
        let w = d.path().join("w");
        g(&w, &["config", "user.name", "Rui"]);
        g(&w, &["config", "user.email", "rui@example.com"]);
        g(&w, &["config", "commit.gpgsign", "false"]);
        g(&w, &["config", "tag.gpgsign", "false"]);
        commit(&w, "b.txt", "b\n", "feat: b");
        g(&w, &["tag", "-a", "v0.1", "-m", "first"]);
        g(&w, &["branch", "feature/x"]);
        std::fs::write(w.join("a.txt"), "changed\n").unwrap();
        g(&w, &["stash", "push", "-q", "-m", "wip"]);
        let r = refs(&w).unwrap();
        assert_eq!(r.head.as_deref(), Some("main"));
        let main = r.branches.iter().find(|b| b.name == "main").unwrap();
        assert_eq!(
            (
                main.upstream.as_deref(),
                main.ahead,
                main.behind,
                main.current
            ),
            (Some("origin/main"), 1, 0, true)
        );
        assert!(r
            .branches
            .iter()
            .any(|b| b.name == "feature/x" && !b.current));
        assert_eq!(r.remotes, vec!["origin"]);
        assert_eq!(
            r.remote_branches
                .iter()
                .map(|b| b.name.as_str())
                .collect::<Vec<_>>(),
            vec!["main"]
        );
        assert_eq!(r.tags[0].name, "v0.1");
        assert!(r.tags[0].annotated);
        assert_eq!(Some(r.tags[0].sha.clone()), r.head_sha);
        assert_eq!(r.stashes.len(), 1);
        assert_eq!(r.worktrees.len(), 1);
        let names: Vec<&str> = r.contributors.iter().map(|c| c.name.as_str()).collect();
        assert!(
            names.contains(&"Ana") && names.contains(&"Rui"),
            "{names:?}"
        );
    }

    #[test]
    fn staging_one_hunk_leaves_the_other_and_unstaging_takes_it_back() {
        let d = repo();
        let body: String = (1..=30).map(|i| format!("line {i}\n")).collect();
        commit(d.path(), "f.txt", &body, "feat: f");
        let changed = body
            .replace("line 2\n", "line two\n")
            .replace("line 28\n", "line twenty-eight\n");
        std::fs::write(d.path().join("f.txt"), &changed).unwrap();
        let un = hunks(d.path(), "f.txt", false).unwrap();
        assert_eq!(un.hunks.len(), 2);
        assert_eq!((un.hunks[0].added, un.hunks[0].removed), (1, 1));
        let first = un.hunks[0].id.clone();
        assert_eq!(
            hunks(d.path(), "f.txt", false).unwrap().hunks[0].id,
            first,
            "the id is stable"
        );
        let left = stage_hunks(d.path(), "f.txt", std::slice::from_ref(&first), false).unwrap();
        assert_eq!(left.hunks.len(), 1);
        assert!(left.hunks[0]
            .lines
            .iter()
            .any(|l| l == "+line twenty-eight"));
        let st = hunks(d.path(), "f.txt", true).unwrap();
        assert_eq!(st.hunks.len(), 1);
        assert!(st.hunks[0].lines.iter().any(|l| l == "+line two"));
        g(d.path(), &["commit", "-q", "-m", "fix: only line two"]);
        let committed = git(d.path(), &["show", "HEAD:f.txt"]).unwrap();
        assert!(
            committed.contains("line two\n") && committed.contains("line 28\n"),
            "only the staged hunk is committed"
        );
        // the other hunk: stage it, then take it back out
        let id = hunks(d.path(), "f.txt", false).unwrap().hunks[0].id.clone();
        stage_hunks(d.path(), "f.txt", std::slice::from_ref(&id), false).unwrap();
        let sid = hunks(d.path(), "f.txt", true).unwrap().hunks[0].id.clone();
        let back = stage_hunks(d.path(), "f.txt", &[sid], true).unwrap();
        assert!(back.hunks.is_empty());
        assert_eq!(hunks(d.path(), "f.txt", false).unwrap().hunks.len(), 1);
        assert!(stage_hunks(d.path(), "f.txt", &["nope".into()], false)
            .unwrap_err()
            .contains("changed"));
        assert!(stage_hunks(d.path(), "-x", &[id], false).is_err());
    }

    #[test]
    fn parse_hunks_keeps_the_header_and_no_newline_markers() {
        let (h, hs, bin) = parse_hunks("diff --git a/x b/x\nindex 1..2 100644\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+b\n");
        assert!(h.starts_with("diff --git") && h.ends_with("+++ b/x\n"));
        assert_eq!(
            (
                hs.len(),
                hs[0].old_start,
                hs[0].old_lines,
                hs[0].lines.len(),
                bin
            ),
            (1, 1, 1, 3, false)
        );
        assert!(parse_hunks("diff --git a/i b/i\nBinary files a/i and b/i differ\n").2);
    }

    #[test]
    fn undo_brings_back_a_commit_a_checkout_and_the_working_tree() {
        let d = repo();
        commit(d.path(), "a.txt", "one\n", "feat: one");
        std::fs::write(d.path().join("a.txt"), "edited, not committed\n").unwrap();
        std::fs::write(d.path().join("b.txt"), "staged\n").unwrap();
        g(d.path(), &["add", "b.txt"]);
        let snap = undo_snapshot(d.path(), "commit: two").unwrap();
        assert_eq!((snap.id, snap.head.as_deref()), (1, Some("main")));
        assert!(snap.worktree.is_some() && snap.index.is_some());
        g(d.path(), &["commit", "-q", "-am", "feat: two"]);
        g(d.path(), &["checkout", "-q", "-b", "other"]);
        let list = undo_list(d.path()).unwrap();
        assert_eq!(list[0].label, "commit: two");
        let plan = undo_plan(d.path(), 1).unwrap();
        assert!(
            plan.display
                .contains("git symbolic-ref HEAD refs/heads/main"),
            "{}",
            plan.display
        );
        assert!(
            plan.display.contains("git read-tree --reset -u"),
            "{}",
            plan.display
        );
        let before = undo_restore(d.path(), 1).unwrap();
        assert_eq!(before.id, 2);
        assert_eq!(
            out(d.path(), &["symbolic-ref", "--short", "HEAD"]).as_deref(),
            Some("main")
        );
        assert_eq!(
            out(d.path(), &["log", "-1", "--format=%s"]).as_deref(),
            Some("feat: one")
        );
        assert_eq!(
            std::fs::read_to_string(d.path().join("a.txt")).unwrap(),
            "edited, not committed\n"
        );
        assert_eq!(
            out(d.path(), &["diff", "--cached", "--name-only"]).as_deref(),
            Some("b.txt")
        );
        // the undo itself is undoable: back to «other» with «feat: two»
        undo_restore(d.path(), before.id).unwrap();
        assert_eq!(
            out(d.path(), &["symbolic-ref", "--short", "HEAD"]).as_deref(),
            Some("other")
        );
        assert_eq!(
            out(d.path(), &["log", "-1", "--format=%s"]).as_deref(),
            Some("feat: two")
        );
        assert!(undo_plan(d.path(), 99).is_err());
    }

    /// ADR-0013 S6.3: an untracked file (not ignored) is part of what a snapshot keeps, and a restore never loses one.
    #[test]
    fn undo_keeps_the_untracked_files() {
        let d = repo();
        commit(d.path(), "a.txt", "one\n", "feat: one");
        std::fs::write(d.path().join("new.txt"), "my work, never added\n").unwrap();
        std::fs::create_dir_all(d.path().join("src")).unwrap();
        std::fs::write(d.path().join("src/mod.rs"), "pub fn f() {}\n").unwrap();
        std::fs::write(d.path().join(".gitignore"), "target/\n").unwrap();
        std::fs::create_dir_all(d.path().join("target")).unwrap();
        std::fs::write(d.path().join("target/out.bin"), "build output\n").unwrap();
        let snap = undo_snapshot(d.path(), "discard").unwrap();
        assert_eq!(
            snap.untracked_files,
            vec![".gitignore", "new.txt", "src/mod.rs"],
            "the ignored ones are not kept"
        );
        // an operation lost them
        std::fs::remove_file(d.path().join("new.txt")).unwrap();
        std::fs::remove_dir_all(d.path().join("src")).unwrap();
        let plan = undo_plan(d.path(), snap.id).unwrap();
        assert!(
            plan.display.contains("git restore --source="),
            "{}",
            plan.display
        );
        undo_restore(d.path(), snap.id).unwrap();
        assert_eq!(
            std::fs::read_to_string(d.path().join("new.txt")).unwrap(),
            "my work, never added\n"
        );
        assert_eq!(
            std::fs::read_to_string(d.path().join("src/mod.rs")).unwrap(),
            "pub fn f() {}\n"
        );
        // they come back untracked: the index is the one recorded
        assert_eq!(out(d.path(), &["diff", "--cached", "--name-only"]), None);
    }

    /// ADR-0013 S6.3, measured: the restore's `read-tree --reset -u` writes over an untracked file in its way. The
    /// snapshot the restore takes first keeps it, so undoing the undo brings it back.
    #[test]
    fn an_untracked_file_a_restore_writes_over_comes_back_with_the_undo_of_the_undo() {
        let d = repo();
        commit(d.path(), "a.txt", "v1\n", "feat: a");
        let snap = undo_snapshot(d.path(), "rm a").unwrap();
        g(d.path(), &["rm", "-q", "a.txt"]);
        g(d.path(), &["commit", "-q", "-m", "chore: rm a"]);
        std::fs::write(d.path().join("a.txt"), "MY UNTRACKED WORK\n").unwrap();
        let before = undo_restore(d.path(), snap.id).unwrap();
        assert_eq!(
            std::fs::read_to_string(d.path().join("a.txt")).unwrap(),
            "v1\n"
        );
        assert_eq!(before.untracked_files, vec!["a.txt"]);
        undo_restore(d.path(), before.id).unwrap();
        assert_eq!(
            std::fs::read_to_string(d.path().join("a.txt")).unwrap(),
            "MY UNTRACKED WORK\n"
        );
    }

    /// The ceiling is said: a file over it is not kept, and the plan names it.
    #[test]
    fn an_untracked_file_over_the_ceiling_is_named_not_kept() {
        let d = repo();
        commit(d.path(), "a.txt", "one\n", "feat: one");
        std::fs::write(d.path().join("small.txt"), "kept\n").unwrap();
        std::fs::write(
            d.path().join("big.bin"),
            vec![7u8; (UNTRACKED_FILE_MAX + 1) as usize],
        )
        .unwrap();
        let snap = undo_snapshot(d.path(), "op").unwrap();
        assert_eq!(snap.untracked_files, vec!["small.txt"]);
        assert_eq!(snap.untracked_skipped.len(), 1);
        assert!(
            snap.untracked_skipped[0].starts_with("big.bin"),
            "{:?}",
            snap.untracked_skipped
        );
        let plan = undo_plan(d.path(), snap.id).unwrap();
        assert!(plan.display.contains("# not kept"), "{}", plan.display);
        assert!(plan.display.contains("big.bin"), "{}", plan.display);
    }

    #[test]
    fn undo_keeps_the_newest_fifty() {
        let d = repo();
        commit(d.path(), "a.txt", "a\n", "feat: a");
        for i in 0..52 {
            undo_snapshot(d.path(), &format!("op {i}")).unwrap();
        }
        let l = undo_list(d.path()).unwrap();
        assert_eq!((l.len(), l[0].id, l.last().unwrap().id), (50, 52, 3));
    }

    #[test]
    fn predicts_which_branches_would_conflict_without_touching_anything() {
        let d = repo();
        commit(d.path(), "f.txt", "one\ntwo\nthree\n", "feat: base");
        g(d.path(), &["checkout", "-q", "-b", "clash"]);
        commit(
            d.path(),
            "f.txt",
            "one\nTWO from clash\nthree\n",
            "feat: clash",
        );
        g(d.path(), &["checkout", "-q", "main"]);
        g(d.path(), &["checkout", "-q", "-b", "calm"]);
        commit(d.path(), "g.txt", "new\n", "feat: calm");
        g(d.path(), &["checkout", "-q", "main"]);
        commit(d.path(), "f.txt", "one\ntwo on main\nthree\n", "feat: main");
        let head = out(d.path(), &["rev-parse", "HEAD"]);
        let p =
            predict_conflicts(d.path(), &["clash".into(), "calm".into(), "nope".into()]).unwrap();
        assert_eq!(
            (p[0].clean, p[0].files.clone()),
            (false, vec!["f.txt".to_string()])
        );
        assert!(p[1].clean && p[1].files.is_empty());
        assert!(p[2].error.is_some());
        assert_eq!(out(d.path(), &["rev-parse", "HEAD"]), head, "nothing moved");
        assert_eq!(
            out(d.path(), &["status", "--porcelain"]),
            None,
            "the working tree is untouched"
        );
        assert!(predict_conflicts(d.path(), &["-x".into()]).is_err());
        assert_eq!(
            parse_merge_tree("abc\na.rs\nb.rs\n\nmsg\n"),
            vec!["a.rs", "b.rs"]
        );
    }

    #[test]
    fn lists_the_files_of_a_branch_and_of_commits() {
        let d = repo();
        commit(d.path(), "f.txt", "one\n", "feat: base");
        g(d.path(), &["checkout", "-q", "-b", "work"]);
        commit(d.path(), "g.txt", "g\n", "feat: g");
        let sha_g = out(d.path(), &["rev-parse", "HEAD"]).unwrap();
        commit(d.path(), "h.txt", "h\n", "feat: h");
        let sha_h = out(d.path(), &["rev-parse", "HEAD"]).unwrap();
        g(d.path(), &["checkout", "-q", "main"]);
        // main moves on: the branch's own files only (three dots)
        commit(d.path(), "m.txt", "m\n", "feat: main");
        assert_eq!(
            branch_files(d.path(), "work").unwrap(),
            vec!["g.txt", "h.txt"]
        );
        assert!(branch_files(d.path(), "nope").is_err());
        assert!(branch_files(d.path(), "--output=x").is_err());
        assert_eq!(
            commit_files(d.path(), &[sha_h, sha_g, "0000000".into()]).unwrap(),
            vec!["g.txt", "h.txt"]
        );
        assert!(commit_files(d.path(), &["-p".into()]).is_err());
    }

    /// Q3 phase 3: from a folder inside the repository, a commit's files are relative to it and only its own.
    #[test]
    fn the_files_of_commits_under_a_folder() {
        let d = repo();
        std::fs::create_dir_all(d.path().join("apps/web/src")).unwrap();
        std::fs::write(d.path().join("apps/web/src/cart.rs"), "c\n").unwrap();
        std::fs::write(d.path().join("top.txt"), "t\n").unwrap();
        g(d.path(), &["add", "-A"]);
        g(d.path(), &["commit", "-qm", "feat: cart"]);
        let sha = out(d.path(), &["rev-parse", "HEAD"]).unwrap();
        let web = d.path().join("apps/web");
        assert_eq!(
            commit_files_under(&web, std::slice::from_ref(&sha)).unwrap(),
            vec!["src/cart.rs"]
        );
        assert_eq!(
            commit_files_under(d.path(), std::slice::from_ref(&sha)).unwrap(),
            vec!["apps/web/src/cart.rs", "top.txt"]
        );
        assert_eq!(
            commit_files(&web, &[sha]).unwrap(),
            vec!["apps/web/src/cart.rs", "top.txt"]
        );
        assert!(commit_files_under(&web, &["--output=x".into()]).is_err());
    }

    #[test]
    fn a_conflicted_merge_shows_its_stages_resolves_and_commits() {
        let d = repo();
        commit(d.path(), "f.txt", "one\ntwo\nthree\n", "feat: base");
        g(d.path(), &["checkout", "-q", "-b", "feature/x"]);
        commit(d.path(), "f.txt", "one\nTWO from x\nthree\n", "feat: x");
        g(d.path(), &["checkout", "-q", "main"]);
        commit(d.path(), "f.txt", "one\ntwo on main\nthree\n", "feat: main");
        let o = Command::new("git")
            .arg("-C")
            .arg(d.path())
            .args([
                "merge",
                "--no-ff",
                "-m",
                "Merge feature/x into main",
                "feature/x",
            ])
            .output()
            .unwrap();
        assert!(!o.status.success(), "the merge conflicts");
        let st = merge(d.path(), &MergeOp::Status).unwrap();
        assert!(st.merging);
        assert_eq!(st.conflicts, vec!["f.txt"]);
        assert!(
            st.message.starts_with("Merge feature/x into main"),
            "{}",
            st.message
        );
        let s3 = conflict_stages(d.path(), "f.txt").unwrap();
        assert_eq!(s3.base.as_deref(), Some("one\ntwo\nthree\n"));
        assert_eq!(s3.ours.as_deref(), Some("one\ntwo on main\nthree\n"));
        assert_eq!(s3.theirs.as_deref(), Some("one\nTWO from x\nthree\n"));
        assert!(s3.working.unwrap().contains("<<<<<<<"));
        assert!(merge(d.path(), &MergeOp::Commit { message: None })
            .unwrap_err()
            .contains("unmerged"));
        assert!(merge(
            d.path(),
            &MergeOp::Resolve {
                path: "../x".into(),
                content: "x".into()
            }
        )
        .is_err());
        let r = merge(
            d.path(),
            &MergeOp::Resolve {
                path: "f.txt".into(),
                content: "one\ntwo on main, TWO from x\nthree\n".into(),
            },
        )
        .unwrap();
        assert!(r.conflicts.is_empty());
        let done = merge(d.path(), &MergeOp::Commit { message: None }).unwrap();
        assert!(!done.merging);
        assert_eq!(
            out(d.path(), &["log", "-1", "--format=%P"])
                .unwrap()
                .split(' ')
                .count(),
            2,
            "a merge commit"
        );
        assert_eq!(
            std::fs::read_to_string(d.path().join("f.txt")).unwrap(),
            "one\ntwo on main, TWO from x\nthree\n"
        );
        assert!(
            merge(d.path(), &MergeOp::Abort).is_err(),
            "nothing to abort"
        );
    }

    #[test]
    fn a_conflicted_merge_can_be_aborted() {
        let d = repo();
        commit(d.path(), "f.txt", "a\n", "feat: a");
        g(d.path(), &["checkout", "-q", "-b", "x"]);
        commit(d.path(), "f.txt", "x\n", "feat: x");
        g(d.path(), &["checkout", "-q", "main"]);
        commit(d.path(), "f.txt", "m\n", "feat: m");
        let _ = Command::new("git")
            .arg("-C")
            .arg(d.path())
            .args(["merge", "x"])
            .output()
            .unwrap();
        assert!(merge(d.path(), &MergeOp::Status).unwrap().merging);
        let st = merge(d.path(), &MergeOp::Abort).unwrap();
        assert!(!st.merging && st.conflicts.is_empty());
        assert_eq!(
            std::fs::read_to_string(d.path().join("f.txt")).unwrap(),
            "m\n"
        );
    }

    #[test]
    fn a_paused_rebase_is_resolved_and_goes_on() {
        let d = repo();
        commit(d.path(), "f.txt", "one\ntwo\n", "feat: base");
        g(d.path(), &["checkout", "-q", "-b", "topic"]);
        commit(d.path(), "f.txt", "one\nTWO topic\n", "feat: topic change");
        commit(d.path(), "g.txt", "g\n", "feat: another");
        g(d.path(), &["checkout", "-q", "main"]);
        commit(d.path(), "f.txt", "one\ntwo main\n", "feat: main change");
        g(d.path(), &["checkout", "-q", "topic"]);
        let o = Command::new("git")
            .arg("-C")
            .arg(d.path())
            .args(["rebase", "main"])
            .output()
            .unwrap();
        assert!(!o.status.success(), "the rebase stops on the conflict");
        let st = merge(d.path(), &MergeOp::Status).unwrap();
        assert!(st.merging);
        assert_eq!(st.kind, "rebase");
        assert_eq!(st.message, "feat: topic change");
        assert_eq!(st.conflicts, vec!["f.txt"]);
        let s3 = conflict_stages(d.path(), "f.txt").unwrap();
        assert_eq!(
            s3.ours.as_deref(),
            Some("one\ntwo main\n"),
            "ours is the new base"
        );
        assert_eq!(
            s3.theirs.as_deref(),
            Some("one\nTWO topic\n"),
            "theirs is the commit replayed"
        );
        merge(
            d.path(),
            &MergeOp::Resolve {
                path: "f.txt".into(),
                content: "one\ntwo main, TWO topic\n".into(),
            },
        )
        .unwrap();
        let done = merge(d.path(), &MergeOp::Commit { message: None }).unwrap();
        assert!(!done.merging && done.kind.is_empty(), "{done:?}");
        assert_eq!(
            out(d.path(), &["log", "--format=%s", "-3"]).unwrap(),
            "feat: another\nfeat: topic change\nfeat: main change"
        );
        assert_eq!(
            out(d.path(), &["symbolic-ref", "--short", "HEAD"]).unwrap(),
            "topic"
        );
    }

    #[test]
    fn a_paused_cherry_pick_can_be_aborted() {
        let d = repo();
        commit(d.path(), "f.txt", "a\n", "feat: a");
        g(d.path(), &["checkout", "-q", "-b", "x"]);
        commit(d.path(), "f.txt", "x\n", "feat: x");
        g(d.path(), &["checkout", "-q", "main"]);
        commit(d.path(), "f.txt", "m\n", "feat: m");
        let _ = Command::new("git")
            .arg("-C")
            .arg(d.path())
            .args(["cherry-pick", "x"])
            .output()
            .unwrap();
        let st = merge(d.path(), &MergeOp::Status).unwrap();
        assert_eq!(
            (st.kind.as_str(), st.message.as_str()),
            ("cherry-pick", "feat: x")
        );
        let st = merge(d.path(), &MergeOp::Abort).unwrap();
        assert!(!st.merging);
        assert_eq!(
            std::fs::read_to_string(d.path().join("f.txt")).unwrap(),
            "m\n"
        );
    }

    #[test]
    fn sync_plans_the_exact_commands_and_runs_only_the_approved_one() {
        let base = tempfile::tempdir().unwrap();
        let bare = base.path().join("remote.git");
        g(
            base.path(),
            &[
                "init",
                "-q",
                "--bare",
                "-b",
                "main",
                &bare.display().to_string(),
            ],
        );
        let a = base.path().join("a");
        g(
            base.path(),
            &["clone", "-q", &bare.display().to_string(), "a"],
        );
        for (k, v) in [
            ("user.name", "Ana"),
            ("user.email", "ana@x"),
            ("commit.gpgsign", "false"),
        ] {
            g(&a, &["config", k, v]);
        }
        commit(&a, "f.txt", "1\n", "feat: one");
        let p = sync_plan(&a, SyncOp::Push).unwrap();
        assert!(p.sets_upstream);
        assert_eq!(p.display, "git push -u origin main");
        assert!(sync_plan(&a, SyncOp::Pull)
            .unwrap_err()
            .contains("no upstream"));
        assert!(sync(&a, SyncOp::Push, "git push --force origin main")
            .unwrap_err()
            .contains("changed"));
        sync(&a, SyncOp::Push, &p.display).unwrap();
        // a second clone pushes; «a» is then behind by one and pulls it
        let b = base.path().join("b");
        g(
            base.path(),
            &["clone", "-q", &bare.display().to_string(), "b"],
        );
        for (k, v) in [
            ("user.name", "Rui"),
            ("user.email", "rui@x"),
            ("commit.gpgsign", "false"),
        ] {
            g(&b, &["config", k, v]);
        }
        commit(&b, "g.txt", "2\n", "feat: two");
        let pb = sync_plan(&b, SyncOp::Push).unwrap();
        assert_eq!(
            (pb.display.as_str(), pb.ahead),
            ("git push origin main:main", 1)
        );
        sync(&b, SyncOp::Push, &pb.display).unwrap();
        let f = sync_plan(&a, SyncOp::Fetch).unwrap();
        sync(&a, SyncOp::Fetch, &f.display).unwrap();
        let pull = sync_plan(&a, SyncOp::Pull).unwrap();
        assert_eq!(
            (pull.behind, pull.display.as_str()),
            (1, "git pull --rebase --autostash")
        );
        sync(&a, SyncOp::Pull, &pull.display).unwrap();
        assert!(a.join("g.txt").exists());
        let lone = repo();
        commit(lone.path(), "x", "x", "feat: x");
        assert!(sync_plan(lone.path(), SyncOp::Push)
            .unwrap_err()
            .contains("no remote"));
    }

    #[test]
    fn a_pull_request_goes_into_its_own_worktree() {
        let base = tempfile::tempdir().unwrap();
        let origin = base.path().join("origin");
        std::fs::create_dir(&origin).unwrap();
        g(&origin, &["init", "-q", "-b", "main"]);
        for (k, v) in [
            ("user.name", "Ana"),
            ("user.email", "a@x"),
            ("commit.gpgsign", "false"),
        ] {
            g(&origin, &["config", k, v]);
        }
        commit(&origin, "a.txt", "a\n", "feat: a");
        g(&origin, &["checkout", "-q", "-b", "contrib"]);
        commit(&origin, "pr.txt", "from the PR\n", "feat: pr");
        g(&origin, &["update-ref", "refs/pull/7/head", "HEAD"]);
        g(&origin, &["checkout", "-q", "main"]);
        g(
            base.path(),
            &["clone", "-q", &origin.display().to_string(), "w"],
        );
        let w = base.path().join("w");
        let path = base.path().join("w-pr-7").display().to_string();
        let list = gitx::worktree(
            &w,
            &WorktreeOp::AddPr {
                number: 7,
                path: path.clone(),
                remote: "origin".into(),
            },
        )
        .unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(
            std::fs::read_to_string(Path::new(&path).join("pr.txt")).unwrap(),
            "from the PR\n"
        );
        assert_eq!(
            gitx::pr_worktree_commands(7, "../w-pr-7", "origin")[0],
            "git fetch origin pull/7/head:pr/7"
        );
        assert!(gitx::worktree(
            &w,
            &WorktreeOp::AddPr {
                number: 0,
                path: "x".into(),
                remote: "origin".into()
            }
        )
        .is_err());
    }

    #[test]
    fn commit_paths_commits_only_those_files() {
        let d = repo();
        commit(d.path(), "a.txt", "a\n", "feat: a");
        std::fs::write(d.path().join("a.txt"), "a2\n").unwrap();
        std::fs::write(d.path().join("b.txt"), "b\n").unwrap();
        std::fs::write(d.path().join("c.txt"), "c\n").unwrap();
        g(d.path(), &["add", "c.txt"]);
        let sha = commit_paths(d.path(), &["b.txt".into()], "feat: b").unwrap();
        assert_eq!(out(d.path(), &["rev-parse", "--short", "HEAD"]), Some(sha));
        assert_eq!(
            out(d.path(), &["show", "--name-only", "--format=", "HEAD"]).as_deref(),
            Some("b.txt")
        );
        assert_eq!(
            out(d.path(), &["diff", "--cached", "--name-only"]).as_deref(),
            Some("c.txt"),
            "what else was staged stays staged"
        );
        assert!(commit_paths(d.path(), &["../x".into()], "feat: x").is_err());
        assert!(commit_paths(d.path(), &[], "feat: x").is_err());
    }

    #[test]
    fn a_lane_commit_goes_to_the_branch_without_a_checkout() {
        let d = repo();
        commit(d.path(), "f.txt", "one\ntwo\nthree\n", "feat: base");
        g(d.path(), &["branch", "lane"]);
        commit(d.path(), "g.txt", "only on main\n", "feat: main only");
        std::fs::write(d.path().join("f.txt"), "one\nTWO\nthree\n").unwrap();
        std::fs::write(d.path().join("new.txt"), "brand new\n").unwrap();
        let head = out(d.path(), &["rev-parse", "HEAD"]);
        let sha = lane_commit(
            d.path(),
            "lane",
            &["f.txt".into(), "new.txt".into()],
            "fix: on the lane",
        )
        .unwrap();
        assert_eq!(
            out(d.path(), &["rev-parse", "--short=7", "lane"]),
            Some(sha)
        );
        assert_eq!(
            out(d.path(), &["rev-parse", "HEAD"]),
            head,
            "HEAD did not move"
        );
        assert_eq!(
            out(d.path(), &["symbolic-ref", "--short", "HEAD"]).as_deref(),
            Some("main")
        );
        assert_eq!(
            git(d.path(), &["show", "lane:f.txt"]).unwrap(),
            "one\nTWO\nthree\n"
        );
        assert_eq!(
            git(d.path(), &["show", "lane:new.txt"]).unwrap(),
            "brand new\n"
        );
        assert!(
            git(d.path(), &["show", "lane:g.txt"]).is_err(),
            "main's other changes did not leak into the lane"
        );
        assert_eq!(
            std::fs::read_to_string(d.path().join("f.txt")).unwrap(),
            "one\nTWO\nthree\n",
            "the working tree keeps the change"
        );
        assert!(lane_commit(d.path(), "main", &["f.txt".into()], "x: y")
            .unwrap_err()
            .contains("current"));
        assert!(lane_commit(d.path(), "nope", &["f.txt".into()], "x: y").is_err());
        // a change that does not apply on the lane is refused and the lane does not move
        g(d.path(), &["checkout", "-q", "--", "f.txt"]);
        std::fs::remove_file(d.path().join("new.txt")).unwrap();
        g(d.path(), &["checkout", "-q", "lane"]);
        std::fs::write(d.path().join("f.txt"), "rewritten on lane\n").unwrap();
        g(d.path(), &["commit", "-q", "-am", "feat: lane rewrite"]);
        g(d.path(), &["checkout", "-q", "main"]);
        let lane_tip = out(d.path(), &["rev-parse", "lane"]);
        std::fs::write(d.path().join("f.txt"), "one\nTWO again\nthree\n").unwrap();
        assert!(lane_commit(d.path(), "lane", &["f.txt".into()], "fix: x")
            .unwrap_err()
            .contains("do not apply"));
        assert_eq!(out(d.path(), &["rev-parse", "lane"]), lane_tip);
    }

    #[test]
    fn refs_of_an_empty_repository_has_no_head() {
        let d = repo();
        let r = refs(d.path()).unwrap();
        assert_eq!((r.head, r.head_sha), (None, None));
        assert!(r.branches.is_empty() && r.contributors.is_empty());
    }
}
