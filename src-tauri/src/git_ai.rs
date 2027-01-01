//! AI in the git actions (UI phase 7a): the commit message drafted from what is about to be committed.
//!
//! The rules are here, not in the page: the backend reads the diff itself (never a text the UI sends), cuts it, builds
//! the request and calls the model; the page only gets the message back, to put in the box — nothing is committed.
//! - **What is read:** the index when it has something; otherwise the files the Source Control would commit (`paths`:
//!   relative, inside the folder) — their diff against `HEAD` and, for new files, the start of each. Lock files and
//!   binaries only by name. At most [`DIFF_MAX`] characters of patch ([`FILE_MAX`] per file); the cut is said.
//! - **The model is the cheap one of the provider in use** ([`light_model`]): Anthropic → Haiku, Gemini → Flash; the
//!   others use the person's model (Ollama is local; the gateway's route is never guessed). Low effort, a short answer,
//!   no tools, no thinking shown. The model-call policy decides first and the provider redacts the request, like every
//!   other path to a model.
//! - **The answer is cleaned** ([`clean_message`]): no code fences or quotes, no AI attribution trailers.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;
use serde_json::Value;
use tutor_agent::{CacheTtl, Effort, Message, Provider, Request, SystemBlock, ThinkingDisplay};

/// The most patch text a request carries, and per file.
pub const DIFF_MAX: usize = 20_000;
pub const FILE_MAX: usize = 6_000;
/// The start of a new (untracked) file that goes with it.
const NEW_FILE_MAX: usize = 3_000;
/// The longest answer asked for.
const ANSWER_TOKENS: u32 = 400;

/// What a draft is made from (read by [`staged_context`]).
#[derive(Debug, Clone, PartialEq, Default)]
pub struct CommitContext {
    pub branch: String,
    /// recent subjects, newest first (the style to follow)
    pub recent: Vec<String>,
    /// `M\tpath` lines
    pub files: Vec<String>,
    pub patch: String,
    /// part of the patch was left out
    pub cut: bool,
    /// read from the index (`true`) or from the files the Source Control would commit
    pub staged: bool,
}

/// The draft the page puts in the message box.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Draft {
    pub message: String,
    pub provider: String,
    pub model: String,
    pub files: usize,
    pub cut: bool,
    pub staged: bool,
    pub input_tokens: u64,
    pub output_tokens: u64,
    /// what the call cost, when the model has a known price
    pub cost_usd: Option<f64>,
}

/// The cheap model of each provider for a short job like this one.
pub fn light_model(provider: &str, configured: Option<&str>) -> String {
    let configured = crate::codev_agent::resolve_model(provider, configured);
    match provider {
        "claude" => "claude-haiku-5-5".into(),
        "gemini" if !configured.contains("flash") => "gemini-2.5-flash".into(),
        _ => configured,
    }
}

const SYSTEM: &str = "You write git commit messages. Reply with the message only: a subject line of at most 72 \
characters in the imperative mood, then — when the change is not obvious from the subject — a blank line and a short \
body (lines of at most 72 characters) that says what changed and why. Follow the style and the language of the recent \
subjects (Conventional Commits if they use it; English when there are none). Describe only what the diff shows. No code \
fences, no quotes around the message, no trailers (no Co-Authored-By, Signed-off-by or similar).";

fn git(root: &Path, args: &[&str]) -> Result<String, String> {
    let o = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(args)
        .output()
        .map_err(|e| format!("git: {e}"))?;
    if !o.status.success() {
        return Err(format!(
            "git {}: {}",
            args.first().unwrap_or(&""),
            String::from_utf8_lossy(&o.stderr).trim()
        ));
    }
    Ok(String::from_utf8_lossy(&o.stdout).into_owned())
}

/// A path the page may name: relative, inside the folder, never read as an option.
fn safe_path(p: &str) -> Result<&str, String> {
    let p = p.trim();
    let rel = Path::new(p);
    if p.is_empty()
        || p.starts_with('-')
        || rel.is_absolute()
        || rel
            .components()
            .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err(tutor_eval::gitwork::text::not_inside(p));
    }
    Ok(p)
}

/// Lock files: their diff says nothing a message needs, and it is long.
fn is_lock(path: &str) -> bool {
    let name = path.rsplit('/').next().unwrap_or(path);
    matches!(
        name,
        "Cargo.lock"
            | "package-lock.json"
            | "pnpm-lock.yaml"
            | "yarn.lock"
            | "bun.lockb"
            | "poetry.lock"
            | "uv.lock"
            | "Pipfile.lock"
            | "composer.lock"
            | "go.sum"
            | "Gemfile.lock"
    )
}

/// Keeps each file's part of a patch to [`FILE_MAX`] and the whole to [`DIFF_MAX`]; lock files and binaries only by
/// name. Returns the text and whether something was left out.
pub fn trim_patch(patch: &str) -> (String, bool) {
    let mut out = String::new();
    let mut cut = false;
    for part in patch
        .split("\ndiff --git ")
        .filter(|p| !p.trim().is_empty())
    {
        let part = part.strip_prefix("diff --git ").unwrap_or(part);
        let header = part.lines().next().unwrap_or("");
        let path = header.rsplit(" b/").next().unwrap_or(header).trim();
        let binary = part
            .lines()
            .take(6)
            .any(|l| l.starts_with("Binary files") || l == "GIT binary patch");
        let mut body = if is_lock(path) || binary {
            cut |= is_lock(path);
            format!("diff --git {header}\n(contents left out)\n")
        } else if part.len() > FILE_MAX {
            cut = true;
            let end = (0..=FILE_MAX)
                .rev()
                .find(|i| part.is_char_boundary(*i))
                .unwrap_or(0);
            let end = part[..end].rfind('\n').unwrap_or(end);
            format!(
                "diff --git {}\n… (rest of this file left out)\n",
                &part[..end]
            )
        } else {
            format!("diff --git {part}\n")
        };
        if out.len() + body.len() > DIFF_MAX {
            cut = true;
            body = format!("diff --git {header}\n(left out: the diff is long)\n");
            if out.len() + body.len() > DIFF_MAX {
                break;
            }
        }
        out.push_str(&body);
    }
    (out, cut)
}

/// Reads what the commit would carry: the index, or (empty index) the `paths` the Source Control would commit.
pub fn staged_context(root: &Path, paths: &[String]) -> Result<CommitContext, String> {
    let has_head = git(root, &["rev-parse", "-q", "--verify", "HEAD"]).is_ok();
    let branch = git(root, &["symbolic-ref", "--short", "-q", "HEAD"])
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    let recent = if has_head {
        git(root, &["log", "-n", "12", "--no-merges", "--format=%s"])
            .unwrap_or_default()
            .lines()
            .map(str::trim)
            .filter(|l| !l.is_empty())
            .map(str::to_string)
            .collect()
    } else {
        vec![]
    };
    let staged = !git(root, &["diff", "--cached", "--name-only"])?
        .trim()
        .is_empty();
    let (files, raw, cut_new) = if staged {
        let files = git(root, &["diff", "--cached", "--name-status", "-M"])?;
        let patch = git(
            root,
            &[
                "diff",
                "--cached",
                "--no-ext-diff",
                "--no-textconv",
                "-M",
                "-U3",
            ],
        )?;
        (lines(&files), patch, false)
    } else {
        let rels = paths
            .iter()
            .map(|p| safe_path(p))
            .collect::<Result<Vec<_>, _>>()?;
        if rels.is_empty() {
            return Err("NOTHING_TO_COMMIT: nothing is staged and no file was named".into());
        }
        let mut files = vec![];
        let mut patch = String::new();
        if has_head {
            let mut a = vec!["diff", "HEAD", "--name-status", "-M", "--"];
            a.extend(rels.iter().copied());
            files = lines(&git(root, &a)?);
            let mut a = vec![
                "diff",
                "HEAD",
                "--no-ext-diff",
                "--no-textconv",
                "-M",
                "-U3",
                "--",
            ];
            a.extend(rels.iter().copied());
            patch = git(root, &a)?;
        }
        let mut a = vec!["ls-files", "--others", "--exclude-standard", "--"];
        a.extend(rels.iter().copied());
        let mut cut = false;
        for p in lines(&git(root, &a)?) {
            files.push(format!("A\t{p}"));
            let (text, c) = new_file(root, &p);
            cut |= c;
            patch.push_str(&text);
        }
        (files, patch, cut)
    };
    if files.is_empty() {
        return Err("NOTHING_TO_COMMIT: the files named have no changes".into());
    }
    let (patch, cut) = trim_patch(&raw);
    Ok(CommitContext {
        branch,
        recent,
        files,
        patch,
        cut: cut || cut_new,
        staged,
    })
}

fn lines(s: &str) -> Vec<String> {
    s.lines()
        .map(str::trim_end)
        .filter(|l| !l.trim().is_empty())
        .map(str::to_string)
        .collect()
}

/// The start of a new file, as a diff part (text only, never through a link, never outside the folder).
fn new_file(root: &Path, rel: &str) -> (String, bool) {
    let path: PathBuf = root.join(rel);
    let meta = std::fs::symlink_metadata(&path).ok();
    let head = format!("diff --git a/{rel} b/{rel}\nnew file\n");
    if is_lock(rel) || !meta.is_some_and(|m| m.is_file()) {
        return (format!("{head}(contents left out)\n"), is_lock(rel));
    }
    let bytes = match std::fs::read(&path) {
        Ok(b) => b,
        Err(_) => return (format!("{head}(not readable)\n"), false),
    };
    if bytes.iter().take(8000).any(|b| *b == 0) {
        return (format!("{head}(binary)\n"), false);
    }
    let text = String::from_utf8_lossy(&bytes);
    let mut end = text.len().min(NEW_FILE_MAX);
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    let cut = end < text.len();
    let body: String = text[..end].lines().map(|l| format!("+{l}\n")).collect();
    (
        format!(
            "{head}{body}{}",
            if cut { "… (rest left out)\n" } else { "" }
        ),
        cut,
    )
}

/// The request text: the branch, the recent subjects, the files and the patch.
pub fn build_prompt(c: &CommitContext) -> String {
    let mut s = String::new();
    if !c.branch.is_empty() {
        s.push_str(&format!("Branch: {}\n", c.branch));
    }
    if !c.recent.is_empty() {
        s.push_str("Recent commit subjects (newest first):\n");
        for r in &c.recent {
            s.push_str(&format!("- {r}\n"));
        }
    }
    s.push_str(&format!(
        "\nFiles in this commit ({}):\n{}\n",
        c.files.len(),
        c.files.join("\n")
    ));
    s.push_str(&format!(
        "\nDiff{}:\n{}",
        if c.cut { " (parts left out)" } else { "" },
        c.patch
    ));
    s.push_str("\nWrite the commit message for this change.");
    s
}

/// The model's answer as a commit message: no fences or quotes around it, no attribution trailers, trimmed. `None`
/// when nothing is left.
pub fn clean_message(answer: &str) -> Option<String> {
    let mut t = answer.trim();
    if let Some(rest) = t.strip_prefix("```") {
        let rest = rest.split_once('\n').map(|(_, r)| r).unwrap_or("");
        t = rest.trim_end().strip_suffix("```").unwrap_or(rest).trim();
    }
    for q in ['"', '\'', '`'] {
        if t.len() >= 2 && t.starts_with(q) && t.ends_with(q) {
            t = t[1..t.len() - 1].trim();
        }
    }
    let attribution = |l: &str| {
        let l = l.trim().to_ascii_lowercase();
        l.starts_with("co-authored-by:")
            || l.starts_with("signed-off-by:")
            || l.contains("generated with")
            || l.contains("generated by")
    };
    let kept: Vec<&str> = t.lines().filter(|l| !attribution(l)).collect();
    let msg = kept.join("\n");
    let msg = msg.trim();
    // the subject alone on the first line, a blank line before the body
    let mut it = msg.lines();
    let subject = it.next()?.trim().trim_start_matches("Subject:").trim();
    if subject.is_empty() {
        return None;
    }
    let body: Vec<&str> = it.collect();
    let body = body.join("\n");
    let body = body.trim();
    Some(if body.is_empty() {
        subject.to_string()
    } else {
        format!("{subject}\n\n{body}")
    })
}

/// One short request to the cheap model: the text of its answer, the model that answered and the usage.
pub(crate) fn ask(
    provider: &dyn Provider,
    model: &str,
    system: &str,
    prompt: String,
    max_tokens: u32,
) -> Result<(String, String, tutor_agent::Usage), String> {
    let mut req = Request::new(model, vec![Message::user_text(prompt)]);
    req.system = vec![SystemBlock {
        text: system.into(),
        cache: false,
    }];
    req.max_tokens = max_tokens;
    req.effort = Effort::Low;
    req.thinking = ThinkingDisplay::Omitted;
    req.fallbacks = false;
    req.compaction = false;
    req.cache_ttl = CacheTtl::FiveMinutes;
    let r = provider
        .stream(&req, &mut |_| true)
        .map_err(|e| e.to_string())?;
    let text: String = r
        .content
        .iter()
        .filter(|b| b.get("type").and_then(Value::as_str) == Some("text"))
        .filter_map(|b| b.get("text").and_then(Value::as_str))
        .collect();
    let used = if r.model.trim().is_empty() {
        model.to_string()
    } else {
        r.model.clone()
    };
    Ok((text, used, r.usage))
}

/// Asks `provider` (with `model`) for the message of `c`.
pub fn draft_with(
    provider: &dyn Provider,
    provider_id: &str,
    model: &str,
    c: &CommitContext,
) -> Result<Draft, String> {
    let (text, used, usage) = ask(provider, model, SYSTEM, build_prompt(c), ANSWER_TOKENS)?;
    let message = clean_message(&text).ok_or_else(tutor_eval::gitwork::text::no_ai_message)?;
    Ok(Draft {
        message,
        provider: provider_id.into(),
        cost_usd: tutor_agent::cost::cost_usd(&used, &usage),
        model: used,
        files: c.files.len(),
        cut: c.cut,
        staged: c.staged,
        input_tokens: usage.input_tokens,
        output_tokens: usage.output_tokens,
    })
}

/// The provider for a short job: the model-call policy first (of `root`, or the open folder), then the provider with
/// its key.
pub(crate) fn light_provider(
    config: &Path,
    root: Option<&Path>,
    provider: &str,
    model: Option<&str>,
) -> Result<(std::sync::Arc<dyn Provider>, String), String> {
    let model = light_model(provider, model);
    if model.trim().is_empty() {
        return Err("the gateway needs a route: pick one in Settings".into());
    }
    let key = crate::keys::resolve(config, provider);
    let host = tutor_llm::chat::ollama_host();
    let policy = crate::llm_policy::current(root);
    policy.check(provider, Some(&host))?;
    let p = crate::codev_agent::make_provider(
        provider,
        key,
        Some(&host),
        crate::keys::anthropic_workspace_id(),
        policy.gateway.as_ref(),
    )?;
    Ok((p, model))
}

/// The whole job for the command: the policy, the provider, the context and the call.
pub fn commit_message(
    config: &Path,
    root: &Path,
    paths: &[String],
    provider: &str,
    model: Option<&str>,
) -> Result<Draft, String> {
    let c = staged_context(root, paths)?;
    let (p, model) = light_provider(config, Some(root), provider, model)?;
    draft_with(p.as_ref(), provider, &model, &c)
}

/* ───── UI phase 7b: the title and the body of a pull request ───── */

/// The longest answer asked for a pull request.
const PR_ANSWER_TOKENS: u32 = 900;
/// The most commits (subject and body) a request carries, and the most template text.
const PR_COMMITS_MAX: usize = 30;
const TEMPLATE_MAX: usize = 4_000;

const PR_SYSTEM: &str = "You write pull request descriptions. Reply with the title on the first line (at most 72 \
characters, no prefix such as \"Title:\"), then a blank line, then the body in Markdown. When a pull request template is \
given, fill in its sections and keep its headings. Otherwise use \"## Summary\" (what changes and why, one to three \
sentences), \"## Changes\" (a short list) and \"## Testing\" (what the commits show was tested; when they show nothing, \
say it is not stated — never invent a test). Follow the language and the style of the commit messages. Describe only \
what the commits and the diff show. No trailers, no attribution to an assistant or a tool, no closing remarks.";

/// What a pull request draft is made from (read by [`pr_context`]).
#[derive(Debug, Clone, PartialEq, Default)]
pub struct PrContext {
    pub branch: String,
    pub base: String,
    /// subject and body of each commit, newest first
    pub commits: Vec<String>,
    pub total: usize,
    pub files: Vec<String>,
    pub patch: String,
    pub cut: bool,
    /// the repository's pull request template, when it has one
    pub template: Option<String>,
}

/// The draft the page puts in the form.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PrDraft {
    pub title: String,
    pub body: String,
    pub provider: String,
    pub model: String,
    pub commits: usize,
    pub cut: bool,
    pub template: bool,
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub cost_usd: Option<f64>,
}

/// The repository's pull request template (the usual places, a plain file, the start of it).
fn pr_template(root: &Path) -> Option<String> {
    let top = git(root, &["rev-parse", "--show-toplevel"])
        .map(|t| PathBuf::from(t.trim()))
        .unwrap_or_else(|_| root.to_path_buf());
    for dir in [".github", "docs", ""] {
        for name in ["pull_request_template.md", "PULL_REQUEST_TEMPLATE.md"] {
            let p = top.join(dir).join(name);
            let Ok(m) = std::fs::symlink_metadata(&p) else {
                continue;
            };
            if !m.is_file() || m.len() > 64 * 1024 {
                continue;
            }
            let text = std::fs::read_to_string(&p).ok()?;
            let mut end = text.len().min(TEMPLATE_MAX);
            while !text.is_char_boundary(end) {
                end -= 1;
            }
            let t = text[..end].trim();
            return (!t.is_empty()).then(|| t.to_string());
        }
    }
    None
}

/// Reads what the pull request of the current branch into `base` would carry: its commits, files and diff.
pub fn pr_context(root: &Path, base: &str) -> Result<PrContext, String> {
    let branch = git(root, &["symbolic-ref", "--short", "-q", "HEAD"])
        .map(|s| s.trim().to_string())
        .map_err(|_| tutor_eval::gitwork::text::detached_propose())?;
    let base = base.trim();
    if base.is_empty() || base.starts_with('-') || base.contains(':') {
        return Err(tutor_eval::gitwork::text::bad_branch(format_args!(
            "{base:?}"
        )));
    }
    let remote = tutor_eval::gitwork::publish::remote_for(root, &branch)?;
    let rbase = format!("{remote}/{base}");
    git(
        root,
        &[
            "rev-parse",
            "-q",
            "--verify",
            &format!("refs/remotes/{rbase}"),
        ],
    )
    .map_err(|_| tutor_eval::gitwork::text::no_such_base(&remote, base))?;
    let range = format!("{rbase}..HEAD");
    let log = git(
        root,
        &["log", "--no-color", "--format=%s%n%n%b%x1e", &range, "--"],
    )?;
    let all: Vec<String> = log
        .split('\x1e')
        .map(str::trim)
        .filter(|c| !c.is_empty())
        .map(str::to_string)
        .collect();
    if all.is_empty() {
        return Err(tutor_eval::gitwork::text::nothing_new(&branch, base));
    }
    let total = all.len();
    let commits: Vec<String> = all.into_iter().take(PR_COMMITS_MAX).collect();
    let files = lines(&git(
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
    )?);
    let raw = git(
        root,
        &[
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            "-M",
            "-U3",
            &format!("{rbase}...HEAD"),
            "--",
        ],
    )?;
    let (patch, cut) = trim_patch(&raw);
    Ok(PrContext {
        branch,
        base: base.to_string(),
        cut: cut || total > PR_COMMITS_MAX,
        commits,
        total,
        files,
        patch,
        template: pr_template(root),
    })
}

/// The request text of a pull request draft.
pub fn build_pr_prompt(c: &PrContext) -> String {
    let mut s = format!("Branch {} into {}.\n", c.branch, c.base);
    s.push_str(&format!(
        "\nCommits ({}{}, newest first):\n",
        c.total,
        if c.total > c.commits.len() {
            format!(", the newest {}", c.commits.len())
        } else {
            String::new()
        }
    ));
    for m in &c.commits {
        s.push_str(&format!("---\n{m}\n"));
    }
    if let Some(t) = &c.template {
        s.push_str(&format!("\nPull request template:\n{t}\n"));
    }
    s.push_str(&format!(
        "\nFiles ({}):\n{}\n",
        c.files.len(),
        c.files.join("\n")
    ));
    s.push_str(&format!(
        "\nDiff{}:\n{}",
        if c.cut { " (parts left out)" } else { "" },
        c.patch
    ));
    s.push_str("\nWrite the title and the body of this pull request.");
    s
}

/// The model's answer as a title and a body: no fences around it, no «Title:», no heading marks on the title, no
/// attribution lines. `None` without a title.
pub fn clean_pr(answer: &str) -> Option<(String, String)> {
    let mut t = answer.trim();
    if let Some(rest) = t.strip_prefix("```") {
        let rest = rest.split_once('\n').map(|(_, r)| r).unwrap_or("");
        t = rest.trim_end().strip_suffix("```").unwrap_or(rest).trim();
    }
    let attribution = |l: &str| {
        let l = l.trim().to_ascii_lowercase();
        l.starts_with("co-authored-by:")
            || l.starts_with("signed-off-by:")
            || l.contains("generated with")
            || l.contains("generated by")
    };
    let mut it = t.lines().skip_while(|l| l.trim().is_empty());
    let first = it.next()?;
    let title = first
        .trim()
        .trim_start_matches('#')
        .trim()
        .trim_start_matches("Title:")
        .trim_start_matches("**Title:**")
        .trim()
        .trim_matches(|c| c == '"' || c == '`' || c == '*')
        .trim();
    if title.is_empty() {
        return None;
    }
    let title: String = title.chars().take(240).collect();
    let body: Vec<&str> = it.filter(|l| !attribution(l)).collect();
    let body = body.join("\n");
    let body = body.trim();
    let body = body
        .strip_prefix("Body:")
        .or_else(|| body.strip_prefix("**Body:**"))
        .unwrap_or(body)
        .trim();
    Some((title, body.to_string()))
}

/// Asks `provider` (with `model`) for the title and the body of `c`.
pub fn pr_draft_with(
    provider: &dyn Provider,
    provider_id: &str,
    model: &str,
    c: &PrContext,
) -> Result<PrDraft, String> {
    let (text, used, usage) = ask(
        provider,
        model,
        PR_SYSTEM,
        build_pr_prompt(c),
        PR_ANSWER_TOKENS,
    )?;
    let (title, body) = clean_pr(&text).ok_or_else(tutor_eval::gitwork::text::no_ai_title)?;
    Ok(PrDraft {
        title,
        body,
        provider: provider_id.into(),
        cost_usd: tutor_agent::cost::cost_usd(&used, &usage),
        model: used,
        commits: c.total,
        cut: c.cut,
        template: c.template.is_some(),
        input_tokens: usage.input_tokens,
        output_tokens: usage.output_tokens,
    })
}

/// The whole job for the pull request command: the context, the policy, the provider and the call.
pub fn pr_message(
    config: &Path,
    root: &Path,
    base: &str,
    provider: &str,
    model: Option<&str>,
) -> Result<PrDraft, String> {
    let c = pr_context(root, base)?;
    let (p, model) = light_provider(config, Some(root), provider, model)?;
    pr_draft_with(p.as_ref(), provider, &model, &c)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::Mutex;
    use tutor_agent::{ProviderError, Response, StopReason, StreamEvent, Usage};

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
        g(d.path(), &["config", "user.email", "t@example.com"]);
        g(d.path(), &["config", "user.name", "T"]);
        std::fs::write(d.path().join("a.rs"), "fn a() {}\n").unwrap();
        g(d.path(), &["add", "a.rs"]);
        g(d.path(), &["commit", "-q", "-m", "feat: add a"]);
        d
    }

    struct Fake {
        answer: String,
        seen: Mutex<Vec<Request>>,
    }
    impl Provider for Fake {
        fn stream(
            &self,
            req: &Request,
            _: &mut dyn FnMut(StreamEvent) -> bool,
        ) -> Result<Response, ProviderError> {
            self.seen.lock().unwrap().push(req.clone());
            Ok(Response {
                id: "m".into(),
                model: req.model.clone(),
                content: vec![json!({"type": "text", "text": self.answer})],
                stop_reason: StopReason::EndTurn,
                stop_details: None,
                usage: Usage {
                    input_tokens: 900,
                    output_tokens: 30,
                    ..Default::default()
                },
                invalid_tool_inputs: vec![],
            })
        }
    }

    #[test]
    fn the_cheap_model_of_each_provider() {
        assert_eq!(
            light_model("claude", Some("claude-opus-5-5")),
            "claude-haiku-5-5"
        );
        assert_eq!(
            light_model("gemini", Some("gemini-2.5-pro")),
            "gemini-2.5-flash"
        );
        assert_eq!(
            light_model("gemini", Some("gemini-2.5-flash-lite")),
            "gemini-2.5-flash-lite"
        );
        assert_eq!(light_model("ollama", Some("qwen3:4b")), "qwen3:4b");
        assert_eq!(light_model("gateway", Some("team-small")), "team-small");
        assert_eq!(light_model("gateway", None), "");
    }

    #[test]
    fn the_index_is_read_when_it_has_something() {
        let d = repo();
        std::fs::write(d.path().join("a.rs"), "fn a() { b() }\n").unwrap();
        std::fs::write(d.path().join("b.rs"), "fn b() {}\n").unwrap();
        g(d.path(), &["add", "a.rs"]);
        let c = staged_context(d.path(), &["b.rs".into()]).unwrap();
        assert!(c.staged);
        assert_eq!(c.files, vec!["M\ta.rs"]);
        assert!(c.patch.contains("+fn a() { b() }"));
        assert!(!c.patch.contains("b.rs"), "the unstaged file stays out");
        assert_eq!(c.recent, vec!["feat: add a"]);
        assert_eq!(c.branch, "main");
    }

    #[test]
    fn with_an_empty_index_the_named_files_are_read() {
        let d = repo();
        std::fs::write(d.path().join("a.rs"), "fn a() { 1 }\n").unwrap();
        std::fs::write(d.path().join("new.rs"), "pub fn new() {}\n").unwrap();
        std::fs::write(d.path().join("other.rs"), "x\n").unwrap();
        let c = staged_context(d.path(), &["a.rs".into(), "new.rs".into()]).unwrap();
        assert!(!c.staged);
        assert_eq!(c.files, vec!["M\ta.rs", "A\tnew.rs"]);
        assert!(c.patch.contains("+pub fn new() {}"));
        assert!(!c.patch.contains("other.rs"));
        assert!(staged_context(d.path(), &["../etc/passwd".into()]).is_err());
        assert!(staged_context(d.path(), &["--output=x".into()]).is_err());
        assert!(staged_context(d.path(), &[])
            .unwrap_err()
            .starts_with("NOTHING_TO_COMMIT"));
    }

    #[test]
    fn a_new_repository_without_commits_works() {
        let d = tempfile::tempdir().unwrap();
        g(d.path(), &["init", "-q", "-b", "main"]);
        std::fs::write(d.path().join("main.go"), "package main\n").unwrap();
        let c = staged_context(d.path(), &["main.go".into()]).unwrap();
        assert_eq!(c.files, vec!["A\tmain.go"]);
        assert!(c.recent.is_empty());
    }

    #[test]
    fn long_patches_and_lock_files_are_cut() {
        let big = format!("diff --git a/x.rs b/x.rs\n{}", "+line\n".repeat(3000));
        let lock = "diff --git a/Cargo.lock b/Cargo.lock\n+[[package]]\n";
        let (t, cut) = trim_patch(&format!("{big}\n{lock}"));
        assert!(cut);
        assert!(t.contains("rest of this file left out"));
        assert!(t.contains("Cargo.lock\n(contents left out)"));
        assert!(t.len() <= DIFF_MAX);
        let many: String = (0..20)
            .map(|i| format!("diff --git a/f{i} b/f{i}\n{}", "+x\n".repeat(1500)))
            .collect::<Vec<_>>()
            .join("\n");
        let (t, cut) = trim_patch(&many);
        assert!(cut && t.len() <= DIFF_MAX);
    }

    #[test]
    fn the_answer_is_cleaned() {
        assert_eq!(clean_message("```\nfix: x\n```").unwrap(), "fix: x");
        assert_eq!(clean_message("\"fix: x\"").unwrap(), "fix: x");
        assert_eq!(
            clean_message(
                "feat: y\nwhy it matters\n\nCo-Authored-By: Bot <b@x>\n🤖 Generated with Tool"
            )
            .unwrap(),
            "feat: y\n\nwhy it matters"
        );
        assert_eq!(clean_message("Subject: chore: z").unwrap(), "chore: z");
        assert!(clean_message("   ").is_none());
    }

    #[test]
    fn the_draft_asks_the_cheap_model_briefly() {
        let d = repo();
        std::fs::write(d.path().join("a.rs"), "fn a() { 2 }\n").unwrap();
        g(d.path(), &["add", "a.rs"]);
        let c = staged_context(d.path(), &[]).unwrap();
        let fake = Fake {
            answer:
                "```text\nfix(a): return two\n\nThe caller expects 2.\nCo-Authored-By: X <x@y>\n```"
                    .into(),
            seen: Mutex::new(vec![]),
        };
        let r = draft_with(&fake, "claude", "claude-haiku-5-5", &c).unwrap();
        assert_eq!(r.message, "fix(a): return two\n\nThe caller expects 2.");
        assert_eq!(r.model, "claude-haiku-5-5");
        assert_eq!((r.files, r.staged, r.input_tokens), (1, true, 900));
        assert!(r.cost_usd.is_some());
        let seen = fake.seen.lock().unwrap();
        let req = &seen[0];
        assert_eq!(req.effort, Effort::Low);
        assert!(req.tools.is_empty() && req.max_tokens <= 400 && !req.compaction);
        let prompt = req.messages[0].text();
        assert!(prompt.contains("feat: add a") && prompt.contains("+fn a() { 2 }"));
    }

    /// `main` pushed to a bare `origin`, and `feature/x` with two commits on top, checked out.
    fn repo_with_remote() -> (tempfile::TempDir, std::path::PathBuf) {
        let d = repo();
        let remote = d.path().join("remote.git");
        g(
            d.path(),
            &[
                "init",
                "-q",
                "--bare",
                "-b",
                "main",
                &remote.display().to_string(),
            ],
        );
        g(
            d.path(),
            &["remote", "add", "origin", &remote.display().to_string()],
        );
        g(d.path(), &["push", "-q", "-u", "origin", "main"]);
        g(d.path(), &["checkout", "-q", "-b", "feature/x"]);
        std::fs::write(d.path().join("b.rs"), "fn b() {}\n").unwrap();
        g(d.path(), &["add", "b.rs"]);
        g(
            d.path(),
            &[
                "commit",
                "-q",
                "-m",
                "feat: add b",
                "-m",
                "So that a can call it.",
            ],
        );
        std::fs::write(d.path().join("a.rs"), "fn a() { b() }\n").unwrap();
        g(d.path(), &["commit", "-q", "-am", "feat: a calls b"]);
        (d, remote)
    }

    #[test]
    fn the_pull_request_context_reads_the_commits_files_and_template() {
        let (d, _r) = repo_with_remote();
        let c = pr_context(d.path(), "main").unwrap();
        assert_eq!(
            (c.branch.as_str(), c.base.as_str(), c.total),
            ("feature/x", "main", 2)
        );
        assert_eq!(c.commits[0], "feat: a calls b");
        assert_eq!(c.commits[1], "feat: add b\n\nSo that a can call it.");
        assert_eq!(c.files, vec!["M\ta.rs", "A\tb.rs"]);
        assert!(c.patch.contains("+fn b() {}"));
        assert!(c.template.is_none());
        std::fs::create_dir_all(d.path().join(".github")).unwrap();
        std::fs::write(
            d.path().join(".github/pull_request_template.md"),
            "## What\n\n## Why\n",
        )
        .unwrap();
        let c = pr_context(d.path(), "main").unwrap();
        assert_eq!(c.template.as_deref(), Some("## What\n\n## Why"));
        assert!(build_pr_prompt(&c).contains("Pull request template:\n## What"));
        assert!(pr_context(d.path(), "nope")
            .unwrap_err()
            .contains("fetch first"));
        assert!(pr_context(d.path(), "--all").is_err());
        g(d.path(), &["checkout", "-q", "main"]);
        assert!(pr_context(d.path(), "main")
            .unwrap_err()
            .contains("no commit"));
    }

    #[test]
    fn the_pull_request_answer_is_cleaned() {
        let (t, b) = clean_pr("```markdown\n# Title: Add b and call it\n\n## Summary\nAdds b.\n\n🤖 Generated with Tool\nCo-Authored-By: X <x@y>\n```").unwrap();
        assert_eq!(t, "Add b and call it");
        assert_eq!(b, "## Summary\nAdds b.");
        let (t, b) = clean_pr("\n\"feat: b\"\nBody: text").unwrap();
        assert_eq!((t.as_str(), b.as_str()), ("feat: b", "text"));
        assert!(clean_pr("  \n ").is_none());
    }

    #[test]
    fn the_pull_request_draft_asks_the_cheap_model() {
        let (d, _r) = repo_with_remote();
        let c = pr_context(d.path(), "main").unwrap();
        let fake = Fake {
            answer: "Call b from a\n\n## Summary\na now calls b.\n\n## Testing\nNot stated in the commits.".into(),
            seen: Mutex::new(vec![]),
        };
        let r = pr_draft_with(&fake, "claude", "claude-haiku-5-5", &c).unwrap();
        assert_eq!(r.title, "Call b from a");
        assert!(r.body.starts_with("## Summary\na now calls b."));
        assert_eq!((r.commits, r.template, r.input_tokens), (2, false, 900));
        let seen = fake.seen.lock().unwrap();
        let req = &seen[0];
        assert_eq!(req.effort, Effort::Low);
        assert!(req.tools.is_empty() && req.max_tokens <= 900);
        assert!(req.system[0].text.contains("never invent a test"));
        assert!(req.messages[0].text().contains("So that a can call it."));
    }
}
