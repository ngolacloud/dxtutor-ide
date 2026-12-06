//! UI phase 7b: a pull request a person opens from the Source Control — the current branch, pushed and proposed into a
//! base, which may be another pull request's branch (a stacked pull request).
//!
//! The rules (here, with the real `git` and `gh`):
//! - **only a branch of work:** never a detached `HEAD`, never the remote's default branch nor `main`/`master`/`trunk`
//!   as the head, never the base itself;
//! - **the base is a branch the remote has** (its remote-tracking ref here: a fetch brings a new one). The bases offered
//!   are the remote's default and the remote branches the current one was built on ([`plan`]): a base with an open pull
//!   request of its own is a *stacked* pull request, and the nearest one is suggested;
//! - **there is something to propose:** at least one commit that the base does not have;
//! - **the exact commands** ([`PrPlan::display`]): the push of exactly the commit planned
//!   (`<sha>:refs/heads/<branch>`, never forced — git refuses a push that is not a fast-forward), the upstream when the
//!   branch has none, and the `gh pr create` with the title; [`create`] runs them only if they are still the approved
//!   ones;
//! - **nothing secret leaves the machine:** before the push, the secret scan reads what the commits bring on top of the
//!   base (a human's allowance, once, like a commit's); the title and the body are masked;
//! - `gh` installed and signed in before anything is pushed (it never logs in); a branch with an open pull request
//!   already gets no second one.

use std::path::Path;

use serde::Serialize;

use super::codev::{q, trimmed};
use super::publish::{self, PushPlan};
use crate::gh;
use crate::gitx::git;

/// A base the new pull request can go into.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BaseOption {
    pub branch: String,
    /// `default` (the remote's), `stack` (a branch with an open pull request: stacked), `branch` (another remote
    /// branch the current one was built on)
    pub kind: String,
    /// its open pull request, for a stack
    pub pr: Option<u64>,
    /// commits of the current branch that it does not have
    pub ahead: u32,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrCommit {
    pub hash: String,
    pub short: String,
    pub subject: String,
}

/// What «Create pull request» would do, for the form, the approval dialog and the audit log.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrPlan {
    pub branch: String,
    /// the commit that is pushed and proposed
    pub head: String,
    pub remote: String,
    pub base: String,
    pub bases: Vec<BaseOption>,
    /// the commits the base does not have, newest first (at most [`MAX_COMMITS`])
    pub commits: Vec<PrCommit>,
    pub total: u32,
    /// `M\tpath` lines (at most [`MAX_FILES`])
    pub files: Vec<String>,
    /// changes not committed: they are not part of the pull request
    pub uncommitted: u32,
    /// an open pull request of this branch already (then nothing is created)
    pub existing: Option<gh::OpenPr>,
    pub gh: gh::GhStatus,
    /// the exact commands, in order
    pub commands: Vec<String>,
    pub display: String,
}

/// A pull request just opened.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Opened {
    pub number: u64,
    pub url: String,
    pub base: String,
    pub branch: String,
    pub head: String,
    /// secrets masked in the title and the body
    pub masked: usize,
    /// the secret scan found something and the person's allowance let it through (the reason)
    pub allowed: Option<String>,
}

pub const MAX_COMMITS: usize = 50;
pub const MAX_FILES: usize = 300;
/// How many remote branches are looked at as bases.
const MAX_BASES: usize = 20;

fn check_name(root: &Path, b: &str) -> Result<(), String> {
    if b.is_empty()
        || b.starts_with('-')
        || b.starts_with('+')
        || b.contains(':')
        || git(root, &["check-ref-format", "--branch", b]).is_err()
    {
        return Err(format!("not a branch name: {b:?}"));
    }
    Ok(())
}

fn count(root: &Path, range: &str) -> u32 {
    trimmed(root, &["rev-list", "--count", range, "--"])
        .and_then(|n| n.parse().ok())
        .unwrap_or(0)
}

/// The remote's default branch: its `HEAD` as this repository knows it, else asked.
fn remote_default(root: &Path, remote: &str) -> Option<String> {
    trimmed(
        root,
        &[
            "symbolic-ref",
            "--quiet",
            "--short",
            &format!("refs/remotes/{remote}/HEAD"),
        ],
    )
    .and_then(|r| r.strip_prefix(&format!("{remote}/")).map(str::to_string))
    .or_else(|| publish::remote_default(root, remote).ok().flatten())
}

/// The remote branches `HEAD` was built on that bring something the default does not have, nearest first.
fn built_on(root: &Path, remote: &str, default: &str, branch: &str) -> Vec<(String, u32)> {
    let prefix = format!("refs/remotes/{remote}/");
    let mut args = vec![
        "for-each-ref".to_string(),
        "--merged".into(),
        "HEAD".into(),
        "--format=%(refname)".into(),
    ];
    let dref = format!("{prefix}{default}");
    if trimmed(root, &["rev-parse", "-q", "--verify", &dref]).is_some() {
        args.push("--no-merged".into());
        args.push(dref);
    }
    args.push(prefix.clone());
    let a: Vec<&str> = args.iter().map(String::as_str).collect();
    let mut out: Vec<(String, u32)> = git(root, &a)
        .unwrap_or_default()
        .lines()
        .filter_map(|l| l.trim().strip_prefix(&prefix).map(str::to_string))
        .filter(|b| b != "HEAD" && b != default && b != branch)
        .take(MAX_BASES * 3)
        .map(|b| {
            let n = count(root, &format!("{remote}/{b}..HEAD"));
            (b, n)
        })
        .filter(|(_, n)| *n > 0)
        .collect();
    out.sort_by(|a, b| a.1.cmp(&b.1).then_with(|| a.0.cmp(&b.0)));
    out.truncate(MAX_BASES);
    out
}

fn push_plan(root: &Path, remote: &str, branch: &str, head: &str) -> PushPlan {
    PushPlan {
        remote: remote.into(),
        url: String::new(),
        branch: branch.into(),
        head: head.into(),
        exists: false,
        remote_head: None,
        command: publish::push_command(root, remote, head, branch),
    }
}

fn upstream_command(root: &Path, remote: &str, branch: &str) -> String {
    format!(
        "git -C {} branch --set-upstream-to {} -- {}",
        q(&root.display().to_string()),
        q(&format!("{remote}/{branch}")),
        q(branch)
    )
}

fn has_upstream(root: &Path, branch: &str) -> bool {
    trimmed(
        root,
        &["config", "--get", &format!("branch.{branch}.remote")],
    )
    .is_some()
}

/// The pull request of the current branch into `base` (none: the suggested one) with `title`, as a draft when
/// `draft`. Read-only: it reads git and asks `gh` for the open pull requests.
pub fn plan(
    root: &Path,
    gh_program: &str,
    base: Option<&str>,
    title: &str,
    draft: bool,
) -> Result<PrPlan, String> {
    let branch = trimmed(root, &["symbolic-ref", "--quiet", "--short", "HEAD"])
        .ok_or("HEAD is detached: check out a branch to propose it")?;
    check_name(root, &branch)?;
    let head = trimmed(root, &["rev-parse", "--verify", "HEAD^{commit}"])
        .ok_or("this branch has no commit yet")?;
    let remote = publish::remote_for(root, &branch)?;
    let default = remote_default(root, &remote).unwrap_or_default();
    if publish::NEVER.contains(&branch.as_str()) || (!default.is_empty() && branch == default) {
        return Err(format!(
            "{branch} is a default branch: create a branch for the work and propose that"
        ));
    }
    let status = gh::status_with(gh_program);
    let open = if status.installed && status.signed_in {
        gh::open_prs_with(gh_program, root).unwrap_or_default()
    } else {
        vec![]
    };
    let mut bases = vec![];
    if !default.is_empty()
        && trimmed(
            root,
            &[
                "rev-parse",
                "-q",
                "--verify",
                &format!("refs/remotes/{remote}/{default}"),
            ],
        )
        .is_some()
    {
        bases.push(BaseOption {
            branch: default.clone(),
            kind: "default".into(),
            pr: None,
            ahead: count(root, &format!("{remote}/{default}..HEAD")),
        });
    }
    for (b, ahead) in built_on(root, &remote, &default, &branch) {
        let pr = open.iter().find(|p| p.head == b).map(|p| p.number);
        bases.push(BaseOption {
            kind: if pr.is_some() { "stack" } else { "branch" }.into(),
            branch: b,
            pr,
            ahead,
        });
    }
    // the suggestion: the nearest branch it was built on, else the default
    let suggested = bases
        .iter()
        .filter(|o| o.kind != "default")
        .min_by_key(|o| o.ahead)
        .or_else(|| bases.first())
        .map(|o| o.branch.clone());
    let base = match base.map(str::trim).filter(|b| !b.is_empty()) {
        Some(b) => b.to_string(),
        None => suggested.ok_or(format!(
            "{remote} has no branch this one can go into: fetch first"
        ))?,
    };
    check_name(root, &base)?;
    if base == branch {
        return Err(format!("{branch} cannot be proposed into itself"));
    }
    let rbase = format!("{remote}/{base}");
    if trimmed(
        root,
        &[
            "rev-parse",
            "-q",
            "--verify",
            &format!("refs/remotes/{rbase}"),
        ],
    )
    .is_none()
    {
        return Err(format!(
            "{remote} has no branch {base} here: fetch first, or push {base} before stacking on it"
        ));
    }
    if !bases.iter().any(|o| o.branch == base) {
        bases.push(BaseOption {
            branch: base.clone(),
            kind: "branch".into(),
            pr: open.iter().find(|p| p.head == base).map(|p| p.number),
            ahead: count(root, &format!("{rbase}..HEAD")),
        });
    }
    let range = format!("{rbase}..HEAD");
    let total = count(root, &range);
    if total == 0 {
        return Err(format!(
            "{branch} has no commit that {base} does not have: commit the work first"
        ));
    }
    let commits = git(
        root,
        &[
            "log",
            "--no-color",
            &format!("-n{MAX_COMMITS}"),
            "--format=%H%x1f%h%x1f%s",
            &range,
            "--",
        ],
    )?
    .lines()
    .filter_map(|l| {
        let mut it = l.split('\x1f');
        Some(PrCommit {
            hash: it.next()?.to_string(),
            short: it.next()?.to_string(),
            subject: it.next().unwrap_or("").to_string(),
        })
    })
    .collect();
    let files = git(
        root,
        &[
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            "--name-status",
            "-M",
            &format!("{rbase}...HEAD"),
            "--",
        ],
    )?
    .lines()
    .filter(|l| !l.trim().is_empty())
    .take(MAX_FILES)
    .map(str::to_string)
    .collect();
    let uncommitted = git(root, &["status", "--porcelain", "--untracked-files=normal"])
        .unwrap_or_default()
        .lines()
        .filter(|l| !l.trim().is_empty())
        .count() as u32;
    let existing = open.into_iter().find(|p| p.head == branch);
    let mut commands = vec![publish::push_command(root, &remote, &head, &branch)];
    if !has_upstream(root, &branch) {
        commands.push(upstream_command(root, &remote, &branch));
    }
    if existing.is_none() {
        commands.push(gh::new_pr_command(gh_program, &base, &branch, title, draft));
    }
    let display = commands.join("\n");
    Ok(PrPlan {
        branch,
        head,
        remote,
        base,
        bases,
        commits,
        total,
        files,
        uncommitted,
        existing,
        gh: status,
        commands,
        display,
    })
}

/// Pushes the current branch and opens its pull request into `base` — only if the commands are still `expected` (the
/// ones the person approved). The secret scan reads what the commits bring on top of the base first; the title and
/// the body are masked. Never forced, never a login.
pub fn create(
    root: &Path,
    gh_program: &str,
    base: &str,
    title: &str,
    body: &str,
    draft: bool,
    expected: &str,
) -> Result<Opened, String> {
    let title = title.trim();
    if title.is_empty() {
        return Err("a pull request needs a title".into());
    }
    let p = plan(root, gh_program, Some(base), title, draft)?;
    if p.display != expected.trim() {
        return Err(format!(
            "the commands changed since they were approved: they are now\n{}",
            p.display
        ));
    }
    if let Some(e) = &p.existing {
        return Err(format!(
            "{} already has the open pull request #{}: {}",
            p.branch, e.number, e.url
        ));
    }
    if !p.gh.installed {
        return Err(p.gh.notes.clone());
    }
    if !p.gh.signed_in {
        return Err(
            "gh is not signed in: run `gh auth login` yourself (dxtutor never logs in for you)"
                .into(),
        );
    }
    let from = trimmed(
        root,
        &["merge-base", &format!("{}/{}", p.remote, p.base), &p.head],
    )
    .ok_or("the branch and its base have no common commit")?;
    let allowed = tutor_protect::scan::guard_commit(
        root,
        &tutor_protect::scan::Scope::Between(&from, &p.head),
    )?;
    let mut redactor = tutor_protect::redact::current();
    redactor.add_env_of(root);
    let (title, t) = redactor.mask_count(title);
    let (body, b) = redactor.mask_count(body);
    let push = push_plan(root, &p.remote, &p.branch, &p.head);
    publish::push(root, &push, &push.command)?;
    if !has_upstream(root, &p.branch) {
        git(
            root,
            &[
                "branch",
                "--set-upstream-to",
                &format!("{}/{}", p.remote, p.branch),
                "--",
                &p.branch,
            ],
        )?;
    }
    let c = gh::create_pr_opts_with(gh_program, root, &p.base, &p.branch, &title, &body, draft)?;
    Ok(Opened {
        number: c.number,
        url: c.url,
        base: p.base,
        branch: p.branch,
        head: p.head,
        masked: t + b,
        allowed,
    })
}

#[cfg(test)]
mod tests;
