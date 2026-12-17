//! External coding agents (the CLIs of other vendors and of the community) run inside dxtutor, each in a
//! terminal and, when asked, in a git worktree of its own — next to the Co-Dev, never instead of it.
//!
//! The rules live here, not in the UI:
//! - **Only the programs of [`CATALOG`] run**, found on the login shell's PATH; the UI names an agent by
//!   its id, never sends a command line.
//! - The agent runs OUTSIDE dxtutor's policy, sandbox and secret redaction: it is the vendor's program
//!   with the person's own credentials. The UI says so in the approval dialog, and audits each start.
//! - Its worktree is a [`tutor_eval::gitwork::codev`] worktree under `app_local_data_dir/agent-worktrees`
//!   (apart from the Co-Devs'), on a NEW branch `agent/<key>`: [`next_key`] never reuses a key whose
//!   worktree or branch exists, so two agents never share a branch and an old branch is never taken over.

use std::path::{Path, PathBuf};

use serde::Serialize;

/// One agent CLI dxtutor knows how to start.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AgentSpec {
    /// stable id (never a model provider id: `claude`, `codex`, `gemini` are the Co-Dev's providers)
    pub id: &'static str,
    pub label: &'static str,
    /// the program looked up on the login shell's PATH
    pub program: &'static str,
    /// how to install it, shown when it is missing (text only: dxtutor never runs it)
    pub install: &'static str,
    /// W4: how the agent speaks the Agent Client Protocol, when it does — then its writes come to the
    /// editor as hunks ([`crate::acp_host`]) instead of reaching the disk behind the Dev's back
    pub acp: Option<AcpSpec>,
    /// ADR-0010 A1: the arguments of `program` that let the person sign in to their own account, in the
    /// vendor's own flow, in a terminal of dxtutor (`[]`: the program itself asks on its first run, or
    /// with `/login`). dxtutor never reads, keeps or passes the account's tokens.
    pub login: Option<&'static [&'static str]>,
}

/// The ACP entry point of an agent: a program (the agent itself with a flag, or its adapter) and its
/// fixed arguments. Never a command line from the UI.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AcpSpec {
    pub program: &'static str,
    pub args: &'static [&'static str],
    /// how to install the adapter when it is a separate program (text only)
    pub install: &'static str,
}

/// The agents dxtutor starts. A new one is a row here (and its name in the UI catalogue).
pub const CATALOG: &[AgentSpec] = &[
    AgentSpec {
        id: "claude-code",
        label: "Claude Code",
        program: "claude",
        install: "npm install -g @anthropic-ai/claude-code",
        acp: Some(AcpSpec {
            program: "claude-agent-acp",
            args: &[],
            install: "npm install -g @agentclientprotocol/claude-agent-acp",
        }),
        login: Some(&[]),
    },
    AgentSpec {
        id: "codex-cli",
        label: "Codex CLI",
        program: "codex",
        install: "npm install -g @openai/codex",
        acp: Some(AcpSpec {
            program: "codex-acp",
            args: &[],
            install: "npm install -g @agentclientprotocol/codex-acp",
        }),
        login: Some(&["login"]),
    },
    AgentSpec {
        id: "gemini-cli",
        label: "Gemini CLI",
        program: "gemini",
        install: "npm install -g @google/gemini-cli",
        acp: Some(AcpSpec {
            program: "gemini",
            args: &["--acp"],
            install: "npm install -g @google/gemini-cli",
        }),
        login: Some(&[]),
    },
    AgentSpec {
        id: "aider",
        label: "Aider",
        program: "aider",
        install: "python3 -m pip install --user aider-install && aider-install",
        acp: None,
        login: None,
    },
    AgentSpec {
        id: "opencode",
        label: "OpenCode",
        program: "opencode",
        install: "npm install -g opencode-ai",
        acp: Some(AcpSpec {
            program: "opencode",
            args: &["acp"],
            install: "npm install -g opencode-ai",
        }),
        login: Some(&["auth", "login"]),
    },
];

pub fn spec(id: &str) -> Result<&'static AgentSpec, String> {
    CATALOG
        .iter()
        .find(|s| s.id == id)
        .ok_or_else(|| format!("unknown agent: {id:?}"))
}

/// An agent of the catalogue and where it was found.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentCli {
    pub id: String,
    pub label: String,
    pub program: String,
    /// the absolute path on the login shell's PATH; `None`: not installed
    pub found: Option<String>,
    pub install: String,
    /// W4: the ACP entry point, when the agent has one
    #[serde(skip_serializing_if = "Option::is_none")]
    pub acp: Option<AcpCli>,
    /// ADR-0010 A1: the arguments that open the vendor's sign-in (`None`: the agent has none here)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub login: Option<Vec<String>>,
}

/// An agent's ACP entry point and where it was found.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AcpCli {
    pub program: String,
    pub args: Vec<String>,
    pub found: Option<String>,
    pub install: String,
}

/// `program` on `path` (a PATH value), as the shell would find it: the first executable file.
pub fn find_on(path: &str, program: &str) -> Option<PathBuf> {
    std::env::split_paths(path)
        .filter(|d| d.is_absolute())
        .map(|d| d.join(program))
        .find(|c| is_executable(c))
}

fn is_executable(p: &Path) -> bool {
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::metadata(p).is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
    }
    #[cfg(not(unix))]
    {
        p.is_file()
    }
}

/// Every agent of the catalogue, found or not, against a PATH value.
pub fn detect(path: &str) -> Vec<AgentCli> {
    CATALOG
        .iter()
        .map(|s| AgentCli {
            id: s.id.into(),
            label: s.label.into(),
            program: s.program.into(),
            found: find_on(path, s.program).map(|p| p.display().to_string()),
            install: s.install.into(),
            acp: s.acp.map(|a| AcpCli {
                program: a.program.into(),
                args: a.args.iter().map(|x| x.to_string()).collect(),
                found: find_on(path, a.program).map(|p| p.display().to_string()),
                install: a.install.into(),
            }),
            login: s.login.map(|l| l.iter().map(|x| x.to_string()).collect()),
        })
        .collect()
}

/// ADR-0010 A1: the program and arguments that open `agent`'s sign-in, found on `path`, and the line
/// the approval shows. Only the catalogue's: the UI names the agent, never a command.
pub fn login_command(agent: &str, path: &str) -> Result<(PathBuf, Vec<String>, String), String> {
    let s = spec(agent)?;
    let args = s
        .login
        .ok_or_else(|| format!("{} has no sign-in that dxtutor can open", s.label))?;
    let program = find_on(path, s.program)
        .ok_or_else(|| format!("{} is not installed: {}", s.label, s.install))?;
    let args: Vec<String> = args.iter().map(|x| x.to_string()).collect();
    let shown = std::iter::once(program.display().to_string())
        .chain(args.iter().cloned())
        .collect::<Vec<_>>()
        .join(" ");
    Ok((program, args, shown))
}

/// The branch of an agent worktree.
pub fn branch_of(key: &str) -> String {
    format!("agent/{key}")
}

/// The first `<agent>-<n>` (n ≥ 1) whose worktree is not in `taken` and whose branch does not exist.
pub fn next_key(agent: &str, taken: &[String], branch_exists: impl Fn(&str) -> bool) -> String {
    (1..)
        .map(|n| format!("{agent}-{n}"))
        .find(|k| !taken.iter().any(|t| t == k) && !branch_exists(&branch_of(k)))
        .expect("an unbounded range always yields a free key")
}

/// Whether the repository at `root` has the local branch `branch`.
pub fn has_branch(root: &Path, branch: &str) -> bool {
    std::process::Command::new("git")
        .arg("-C")
        .arg(root)
        .args([
            "show-ref",
            "--verify",
            "--quiet",
            &format!("refs/heads/{branch}"),
        ])
        .status()
        .is_ok_and(|s| s.success())
}

/// The worktree plan for a new `agent` worktree of the repository at `root` (under `base`).
pub fn worktree_plan(
    root: &Path,
    base: &Path,
    agent: &str,
    opts: &tutor_eval::gitwork::codev::Options,
) -> Result<tutor_eval::gitwork::codev::WorktreePlan, String> {
    let s = spec(agent)?;
    let taken: Vec<String> = tutor_eval::gitwork::codev::list(root, base)
        .unwrap_or_default()
        .into_iter()
        .map(|w| w.key)
        .collect();
    let key = next_key(s.id, &taken, |b| has_branch(root, b));
    tutor_eval::gitwork::codev::plan_with(root, base, &key, &branch_of(&key), opts)
}

/// A worktree key of ours: `<agent id>-<n>`.
pub fn check_agent_key(key: &str) -> Result<(), String> {
    let ok = CATALOG.iter().any(|s| {
        key.strip_prefix(s.id)
            .and_then(|r| r.strip_prefix('-'))
            .is_some_and(|n| !n.is_empty() && n.chars().all(|c| c.is_ascii_digit()))
    });
    if ok {
        Ok(())
    } else {
        Err(format!("not an agent worktree: {key:?}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_catalogue_never_reuses_a_provider_id() {
        for s in CATALOG {
            assert!(!["claude", "codex", "gemini", "ollama", "gateway"].contains(&s.id));
            assert!(tutor_eval::gitwork::codev::check_key(&format!("{}-1", s.id)).is_ok());
        }
        assert!(spec("claude-code").is_ok());
        assert!(spec("rm -rf").is_err());
    }

    #[test]
    fn the_sign_in_is_the_vendors_own_program_from_the_catalogue() {
        let d = tempfile::tempdir().unwrap();
        let bin = d.path().join("bin");
        std::fs::create_dir(&bin).unwrap();
        for p in ["codex", "claude"] {
            // never run: only found
            std::fs::write(bin.join(p), "#!/bin/sh\n").unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                std::fs::set_permissions(bin.join(p), std::fs::Permissions::from_mode(0o755))
                    .unwrap();
            }
        }
        let path = bin.display().to_string();
        let (prog, args, shown) = login_command("codex-cli", &path).unwrap();
        assert_eq!(prog, bin.join("codex"));
        assert_eq!(args, ["login"]);
        assert_eq!(shown, format!("{} login", bin.join("codex").display()));
        // Claude Code signs in with /login inside its own program
        let (_, args, _) = login_command("claude-code", &path).unwrap();
        assert!(args.is_empty());
        // not installed, no sign-in, unknown: refused
        assert!(login_command("gemini-cli", &path)
            .unwrap_err()
            .contains("not installed"));
        assert!(login_command("aider", &path).is_err());
        assert!(login_command("sh -c x", &path).is_err());
        // every agent that speaks ACP can be signed in to
        for s in CATALOG {
            assert_eq!(s.acp.is_some(), s.login.is_some(), "{}", s.id);
        }
    }

    #[test]
    fn a_program_is_found_only_as_an_executable_on_the_path() {
        let d = tempfile::tempdir().unwrap();
        let bin = d.path().join("bin");
        std::fs::create_dir(&bin).unwrap();
        let claude = bin.join("claude");
        std::fs::write(&claude, "#!/bin/sh\n").unwrap();
        std::fs::write(bin.join("codex"), "not executable").unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&claude, std::fs::Permissions::from_mode(0o755)).unwrap();
            std::fs::set_permissions(bin.join("codex"), std::fs::Permissions::from_mode(0o644))
                .unwrap();
        }
        let path = format!("relative/dir:{}", bin.display());
        let found = detect(&path);
        let by = |id: &str| found.iter().find(|a| a.id == id).unwrap().found.clone();
        assert_eq!(by("claude-code"), Some(claude.display().to_string()));
        assert_eq!(by("codex-cli"), None);
        assert_eq!(by("aider"), None);
    }

    #[test]
    fn the_next_key_skips_taken_worktrees_and_existing_branches() {
        let taken = vec!["claude-code-1".to_string()];
        assert_eq!(
            next_key("claude-code", &taken, |b| b == "agent/claude-code-2"),
            "claude-code-3"
        );
        assert_eq!(next_key("aider", &taken, |_| false), "aider-1");
        assert!(check_agent_key("claude-code-12").is_ok());
        assert!(check_agent_key("claude-code-").is_err());
        assert!(check_agent_key("DX-1").is_err());
    }

    #[test]
    fn an_agent_worktree_is_a_new_branch_apart_from_the_codevs() {
        let d = tempfile::tempdir().unwrap();
        let repo = d.path().join("repo");
        std::fs::create_dir(&repo).unwrap();
        let git = |args: &[&str]| {
            let ok = std::process::Command::new("git")
                .arg("-C")
                .arg(&repo)
                .args(args)
                .env("GIT_AUTHOR_NAME", "t")
                .env("GIT_AUTHOR_EMAIL", "t@t")
                .env("GIT_COMMITTER_NAME", "t")
                .env("GIT_COMMITTER_EMAIL", "t@t")
                .status()
                .unwrap()
                .success();
            assert!(ok, "git {args:?}");
        };
        git(&["init", "-q", "-b", "main"]);
        std::fs::write(repo.join("a.txt"), "a").unwrap();
        git(&["add", "."]);
        git(&["commit", "-q", "-m", "a"]);
        // an old branch of a removed agent worktree is never taken over
        git(&["branch", "agent/claude-code-1"]);
        let base = d.path().join("agent-worktrees");
        let p = worktree_plan(&repo, &base, "claude-code", &Default::default()).unwrap();
        assert!(p.available && p.new_branch && !p.exists);
        assert_eq!(p.key, "claude-code-2");
        assert_eq!(p.branch, "agent/claude-code-2");
        let w = tutor_eval::gitwork::codev::create(&repo, &base, &p.key, &p.branch, &p.command)
            .unwrap();
        assert!(Path::new(&w.path).join("a.txt").is_file());
        // the next one gets the next key
        let q = worktree_plan(&repo, &base, "claude-code", &Default::default()).unwrap();
        assert_eq!(q.key, "claude-code-3");
        assert!(worktree_plan(&repo, &base, "nope", &Default::default()).is_err());
    }
}
