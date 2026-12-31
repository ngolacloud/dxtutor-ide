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

pub(crate) mod text;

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
    /// how its vendor says to install it: shown when it is missing, and run in a terminal of dxtutor only when the
    /// person asks for it and approves this exact line (ADR-0010 C1)
    pub install: Recipe,
    /// W4: how the agent speaks the Agent Client Protocol, when it does — then its writes come to the
    /// editor as hunks ([`crate::acp_host`]) instead of reaching the disk behind the Dev's back
    pub acp: Option<AcpSpec>,
    /// ADR-0010 A1: the arguments of `program` that let the person sign in to their own account, in the
    /// vendor's own flow, in a terminal of dxtutor (`[]`: the program itself asks on its first run, or
    /// with `/login`). dxtutor never reads, keeps or passes the account's tokens.
    pub login: Option<&'static [&'static str]>,
    /// ADR-0010 C1: the arguments of `program` that only say whether the person is signed in, by the exit code
    /// (0: yes, 1: no), as the vendor documents it. Only the code is read, never what it prints (it may name the
    /// account). `None`: the vendor documents no such command.
    pub signed_in: Option<&'static [&'static str]>,
}

/// The vendor's own command that installs a program, as its documentation gives it (`source`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Recipe {
    pub command: &'static str,
    /// the program it needs on the PATH (`npm`, `curl`, `brew`)
    pub needs: &'static str,
    /// the vendor's page with this command
    pub source: &'static str,
    /// the oldest Node.js major version the package accepts, when it says one
    pub node: Option<u32>,
}

impl std::fmt::Display for Recipe {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.command)
    }
}

const fn npm(command: &'static str, source: &'static str, node: Option<u32>) -> Recipe {
    Recipe {
        command,
        needs: "npm",
        source,
        node,
    }
}

const fn script(command: &'static str, source: &'static str) -> Recipe {
    Recipe {
        command,
        needs: "curl",
        source,
        node: None,
    }
}

/// The ACP entry point of an agent: a program (the agent itself with a flag, or its adapter) and its
/// fixed arguments. Never a command line from the UI.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct AcpSpec {
    pub program: &'static str,
    pub args: &'static [&'static str],
    /// how to install the adapter when it is a separate program
    pub install: Recipe,
}

// The install commands, as each vendor's page gave them on 2026-12-22 (ADR-0010 C1): never from memory, and never
// from the UI. The entry points were checked against the vendors' pages and the protocol's registry
// (https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json).
const CLAUDE: Recipe = npm(
    "npm install -g @anthropic-ai/claude-code@latest",
    "https://code.claude.com/docs/en/setup",
    Some(18),
);
const CLAUDE_ACP: Recipe = npm(
    "npm install -g @agentclientprotocol/claude-agent-acp",
    "https://github.com/agentclientprotocol/claude-agent-acp",
    Some(22),
);
const CODEX: Recipe = npm(
    "npm install -g @openai/codex",
    "https://github.com/openai/codex",
    Some(16),
);
const CODEX_ACP: Recipe = npm(
    "npm install -g @agentclientprotocol/codex-acp",
    "https://github.com/agentclientprotocol/codex-acp",
    None,
);
const ANTIGRAVITY: Recipe = script(
    "curl -fsSL https://antigravity.google/cli/install.sh | bash",
    "https://antigravity.google/docs/getting-started/?tab=cli",
);
const GEMINI: Recipe = npm(
    "npm install -g @google/gemini-cli",
    "https://github.com/google-gemini/gemini-cli",
    Some(20),
);
const OPENCODE: Recipe = npm(
    "npm i -g @opencode/cli@latest",
    "https://github.com/anomalyco/opencode",
    None,
);
const COPILOT: Recipe = npm(
    "npm install -g @github/copilot",
    "https://github.com/github/copilot-cli",
    None,
);
const QWEN: Recipe = npm(
    "npm install -g @qwen-code/qwen-code@latest",
    "https://github.com/QwenLM/qwen-code",
    Some(22),
);
const VIBE: Recipe = script(
    "curl -LsSf https://mistral.ai/vibe/install.sh | bash",
    "https://github.com/mistralai/mistral-vibe",
);
const GOOSE: Recipe = Recipe {
    command: "brew install block-goose-cli",
    needs: "brew",
    source: "https://goose-docs.ai/docs/getting-started/installation/",
    node: None,
};
const AIDER: Recipe = Recipe {
    command: "python3 -m pip install --user aider-install && aider-install",
    needs: "python3",
    source: "https://aider.chat/docs/install.html",
    node: None,
};

/// The agents dxtutor starts. A new one is a row here.
///
/// Google's personal accounts (free, AI Pro, AI Ultra) left the Gemini CLI for the Antigravity CLI on 2026-06-18 (the
/// Gemini CLI's own README): the Gemini CLI stays for Gemini Code Assist licences and API keys.
pub const CATALOG: &[AgentSpec] = &[
    AgentSpec {
        id: "claude-code",
        label: "Claude Code",
        program: "claude",
        install: CLAUDE,
        acp: Some(AcpSpec {
            program: "claude-agent-acp",
            args: &[],
            install: CLAUDE_ACP,
        }),
        login: Some(&[]),
        signed_in: Some(&["auth", "status"]),
    },
    AgentSpec {
        id: "codex-cli",
        label: "Codex CLI",
        program: "codex",
        install: CODEX,
        acp: Some(AcpSpec {
            program: "codex-acp",
            args: &[],
            install: CODEX_ACP,
        }),
        login: Some(&["login"]),
        signed_in: Some(&["login", "status"]),
    },
    AgentSpec {
        id: "antigravity-cli",
        label: "Antigravity CLI",
        program: "agy",
        install: ANTIGRAVITY,
        acp: Some(AcpSpec {
            program: "agy",
            args: &["acp"],
            install: ANTIGRAVITY,
        }),
        login: Some(&["login"]),
        signed_in: Some(&["login", "--status"]),
    },
    AgentSpec {
        id: "gemini-cli",
        label: "Gemini CLI",
        program: "gemini",
        install: GEMINI,
        acp: Some(AcpSpec {
            program: "gemini",
            args: &["--acp"],
            install: GEMINI,
        }),
        login: Some(&[]),
        signed_in: None,
    },
    AgentSpec {
        id: "opencode",
        label: "OpenCode",
        program: "opencode",
        install: OPENCODE,
        acp: Some(AcpSpec {
            program: "opencode",
            args: &["acp"],
            install: OPENCODE,
        }),
        login: Some(&["auth", "login"]),
        signed_in: None,
    },
    AgentSpec {
        id: "copilot-cli",
        label: "GitHub Copilot CLI",
        program: "copilot",
        install: COPILOT,
        acp: Some(AcpSpec {
            program: "copilot",
            args: &["--acp"],
            install: COPILOT,
        }),
        login: Some(&["login"]),
        signed_in: None,
    },
    AgentSpec {
        id: "qwen-code",
        label: "Qwen Code",
        program: "qwen",
        install: QWEN,
        acp: Some(AcpSpec {
            program: "qwen",
            args: &["--acp"],
            install: QWEN,
        }),
        login: Some(&[]),
        signed_in: None,
    },
    AgentSpec {
        id: "mistral-vibe",
        label: "Mistral Vibe",
        program: "vibe",
        install: VIBE,
        acp: Some(AcpSpec {
            program: "vibe-acp",
            args: &[],
            install: VIBE,
        }),
        login: Some(&[]),
        signed_in: None,
    },
    AgentSpec {
        id: "goose",
        label: "goose",
        program: "goose",
        install: GOOSE,
        acp: Some(AcpSpec {
            program: "goose",
            args: &["acp"],
            install: GOOSE,
        }),
        login: Some(&["configure"]),
        signed_in: None,
    },
    AgentSpec {
        id: "aider",
        label: "Aider",
        program: "aider",
        install: AIDER,
        acp: None,
        login: None,
        signed_in: None,
    },
];

/// The catalogue, then the agents the person added (ADR-0010 C3: [`crate::agents_setup::own_specs`]).
fn all() -> impl Iterator<Item = &'static AgentSpec> {
    CATALOG.iter().chain(crate::agents_setup::own_specs())
}

/// No recipe: the person's own agents (ADR-0010 C3) are installed by the person.
pub const NO_RECIPE: Recipe = Recipe {
    command: "",
    needs: "",
    source: "",
    node: None,
};

/// How the id of an agent the person added starts (no agent of the catalogue does).
pub const OWN_PREFIX: &str = "own-";

pub fn spec(id: &str) -> Result<&'static AgentSpec, String> {
    all()
        .find(|s| s.id == id)
        .ok_or_else(|| crate::agents::text::unknown_agent(format_args!("{id:?}")))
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
    /// ADR-0010 C1: the vendor's page with the install command, and whether it can run here
    pub recipe: RecipeInfo,
    /// W4: the ACP entry point, when the agent has one
    #[serde(skip_serializing_if = "Option::is_none")]
    pub acp: Option<AcpCli>,
    /// ADR-0010 A1: the arguments that open the vendor's sign-in (`None`: the agent has none here)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub login: Option<Vec<String>>,
    /// ADR-0010 C1: what the person chose for it (`option → value`), for the settings screen
    pub chosen: std::collections::BTreeMap<String, String>,
    /// ADR-0010 C3: an agent the person added
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub own: bool,
}

/// What the person sees of a [`Recipe`] before asking for it.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecipeInfo {
    pub source: String,
    pub needs: String,
    /// the program it needs is here (and this system has the shell its command is written for)
    pub available: bool,
    /// where that program is: what the installation runs with
    #[serde(skip_serializing_if = "Option::is_none")]
    pub runner: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub node: Option<u32>,
}

impl RecipeInfo {
    fn of(r: &Recipe, path: &str) -> Self {
        let runner = (!r.needs.is_empty())
            .then(|| find_on(path, r.needs))
            .flatten()
            .map(|p| p.display().to_string());
        RecipeInfo {
            source: r.source.into(),
            needs: r.needs.into(),
            available: (cfg!(unix) || !r.command.contains('|')) && runner.is_some(),
            runner,
            node: r.node,
        }
    }
}

/// An agent's ACP entry point and where it was found.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AcpCli {
    pub program: String,
    pub args: Vec<String>,
    pub found: Option<String>,
    pub install: String,
    pub recipe: RecipeInfo,
}

/// The login shell's environment with `~/.local/bin` at the end of its PATH: where the vendors' install scripts put
/// their program. The shell's environment is read once per run of the app, so a program installed meanwhile whose
/// folder the script has just added to the person's PATH is found without starting dxtutor again.
pub fn env() -> std::collections::HashMap<String, String> {
    let mut env = crate::shellenv::get().clone();
    let path = with_local_bin(
        env.get("PATH").map(String::as_str).unwrap_or(""),
        env.get("HOME").map(String::as_str),
    );
    env.insert("PATH".into(), path);
    env
}

/// The PATH of [`env`].
pub fn search_path() -> String {
    env().remove("PATH").unwrap_or_default()
}

fn with_local_bin(path: &str, home: Option<&str>) -> String {
    let Some(home) = home.filter(|h| Path::new(h).is_absolute()) else {
        return path.into();
    };
    let bin = Path::new(home).join(".local").join("bin");
    let mut dirs: Vec<PathBuf> = std::env::split_paths(path)
        .filter(|d| !d.as_os_str().is_empty())
        .collect();
    if !dirs.contains(&bin) {
        dirs.push(bin);
    }
    std::env::join_paths(dirs)
        .ok()
        .and_then(|p| p.into_string().ok())
        .unwrap_or_else(|| path.into())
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

/// Every agent of the catalogue and of the person, found or not, against a PATH value.
pub fn detect(path: &str) -> Vec<AgentCli> {
    all()
        .map(|s| AgentCli {
            id: s.id.into(),
            label: s.label.into(),
            program: s.program.into(),
            found: find_on(path, s.program).map(|p| p.display().to_string()),
            install: s.install.command.into(),
            recipe: RecipeInfo::of(&s.install, path),
            acp: s.acp.map(|a| AcpCli {
                program: a.program.into(),
                args: a.args.iter().map(|x| x.to_string()).collect(),
                found: find_on(path, a.program).map(|p| p.display().to_string()),
                install: a.install.command.into(),
                recipe: RecipeInfo::of(&a.install, path),
            }),
            login: s.login.map(|l| l.iter().map(|x| x.to_string()).collect()),
            chosen: Default::default(),
            own: s.id.starts_with(OWN_PREFIX),
        })
        .collect()
}

/// ADR-0010 A1: the program and arguments that open `agent`'s sign-in, found on `path`, and the line
/// the approval shows. Only the catalogue's: the UI names the agent, never a command.
pub fn login_command(agent: &str, path: &str) -> Result<(PathBuf, Vec<String>, String), String> {
    let s = spec(agent)?;
    let args = s
        .login
        .ok_or_else(|| crate::agents::text::no_login(s.label))?;
    let program = find_on(path, s.program)
        .ok_or_else(|| crate::agents::text::not_installed(s.label, s.install))?;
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
    let ok = key.rsplit_once('-').is_some_and(|(id, n)| {
        !n.is_empty()
            && n.chars().all(|c| c.is_ascii_digit())
            // the worktree of an agent the person has since removed can still be cleaned
            && (CATALOG.iter().any(|s| s.id == id) || crate::agents_setup::is_own_id(id))
    });
    if ok {
        Ok(())
    } else {
        Err(crate::agents::text::not_agent_worktree(format_args!(
            "{key:?}"
        )))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_catalogue_never_reuses_a_provider_id() {
        for s in CATALOG {
            assert!(!["claude", "codex", "gemini", "ollama", "gateway"].contains(&s.id));
            assert!(!s.id.starts_with(OWN_PREFIX));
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
        // every agent that speaks ACP can be signed in to, and only the documented ones say whether you are
        for s in CATALOG {
            assert_eq!(s.acp.is_some(), s.login.is_some(), "{}", s.id);
        }
    }

    #[test]
    fn an_install_command_is_one_documented_line_and_says_what_it_needs() {
        for s in CATALOG {
            for r in std::iter::once(s.install).chain(s.acp.map(|a| a.install)) {
                assert!(r.source.starts_with("https://"), "{}", s.id);
                assert!(
                    !r.command.contains('\n') && !r.command.contains("sudo"),
                    "{r}"
                );
                assert!(r.command.starts_with(r.needs), "{r}");
                // a script comes over https, from the vendor
                assert!(!r.command.contains("http://"), "{r}");
            }
        }
        // nothing to install with: said, not hidden
        let none = detect("/nonexistent");
        assert!(none.iter().all(|a| !a.recipe.available));
    }

    #[test]
    fn the_search_path_ends_in_the_folder_of_the_install_scripts() {
        assert_eq!(with_local_bin("/a:/b", Some("/h")), "/a:/b:/h/.local/bin");
        assert_eq!(
            with_local_bin("/h/.local/bin:/b", Some("/h")),
            "/h/.local/bin:/b"
        );
        assert_eq!(with_local_bin("/a", None), "/a");
        assert_eq!(with_local_bin("/a", Some("relative")), "/a");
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
        assert!(check_agent_key("own-my-agent-3").is_ok());
        assert!(check_agent_key("own--3").is_err());
        assert!(check_agent_key("own-../x-3").is_err());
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
