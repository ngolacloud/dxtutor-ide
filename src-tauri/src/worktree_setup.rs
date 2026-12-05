//! Worktrees ready to use (phase 5a of the agents UI): the person's setup per repository — what a new
//! worktree of it gets from the main tree (links, copies; [`tutor_eval::gitwork::setup`]) — in the app's
//! configuration (`worktree-setup.json`), never in a file of the project. The Co-Dev's worktrees and the
//! external agents' both read it when they plan a worktree, so the approved plan shows each step.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tutor_eval::gitwork::codev::{self, Options};
use tutor_eval::gitwork::setup::{self, Setup, Skipped, Step};

/// The person's file.
pub fn file(config_dir: &Path) -> PathBuf {
    config_dir.join("worktree-setup.json")
}

/// The options of a new worktree of the repository at `root`: its saved setup, and where a new branch
/// starts (`from`; `None` = the main tree's HEAD). Outside a repository, no setup.
pub fn options(file: &Path, root: &Path, from: Option<String>) -> Options {
    Options {
        from: from.map(|f| f.trim().to_string()).filter(|f| !f.is_empty()),
        setup: codev::repo_id(root)
            .map(|id| setup::load(file, &id))
            .unwrap_or_default(),
    }
}

/// The setup of a repository and what it would do now.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SetupState {
    /// the repository's id (the key in the person's file)
    pub repo: String,
    /// the main tree's top: the paths are relative to it
    pub top: String,
    pub setup: Setup,
    /// what a new worktree would get now
    pub steps: Vec<Step>,
    /// what it would not, and why
    pub skipped: Vec<Skipped>,
}

pub fn state(file: &Path, root: &Path) -> Result<SetupState, String> {
    let repo = codev::repo_id(root)?;
    let s = setup::load(file, &repo);
    let (top, steps, skipped) = codev::setup_preview(root, &s)?;
    Ok(SetupState {
        repo,
        top: top.display().to_string(),
        setup: s,
        steps,
        skipped,
    })
}

/// Saves the setup of the repository at `root` (validated: every problem in one error).
pub fn save(file: &Path, root: &Path, s: &Setup) -> Result<SetupState, String> {
    let repo = codev::repo_id(root)?;
    let (top, _, _) = codev::setup_preview(root, &Setup::default())?;
    setup::save(file, &repo, &top.display().to_string(), s)?;
    state(file, root)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::process::Command;

    fn g(d: &Path, a: &[&str]) {
        assert!(Command::new("git")
            .arg("-C")
            .arg(d)
            .args(a)
            .status()
            .unwrap()
            .success());
    }

    #[test]
    fn the_setup_is_the_persons_per_repository_and_previews_what_a_worktree_gets() {
        let d = tempfile::tempdir().unwrap();
        let repo = d.path().join("app");
        std::fs::create_dir_all(&repo).unwrap();
        g(&repo, &["init", "-q", "-b", "main"]);
        g(&repo, &["config", "user.email", "a@example.com"]);
        g(&repo, &["config", "user.name", "A"]);
        std::fs::write(repo.join(".gitignore"), ".env\n").unwrap();
        g(&repo, &["add", "."]);
        g(
            &repo,
            &["-c", "commit.gpgsign=false", "commit", "-q", "-m", "i"],
        );
        std::fs::write(repo.join(".env"), "A=1\n").unwrap();
        let f = file(&d.path().join("cfg"));
        assert!(state(&f, &repo).unwrap().setup.is_empty());
        let s = Setup {
            link: vec![],
            copy: vec![".env".into(), ".gitignore".into()],
        };
        let st = save(&f, &repo, &s).unwrap();
        assert_eq!(st.steps.len(), 1);
        assert_eq!(
            (st.skipped[0].path.as_str(), st.skipped[0].reason),
            (".gitignore", "not_ignored")
        );
        assert!(save(
            &f,
            &repo,
            &Setup {
                link: vec!["../x".into()],
                copy: vec![]
            }
        )
        .is_err());
        let o = options(&f, &repo, Some(" main ".into()));
        assert_eq!((o.from.as_deref(), o.setup.copy.len()), (Some("main"), 2));
        assert!(
            options(&f, d.path(), None).setup.is_empty(),
            "not a repository: nothing"
        );
        assert!(state(&f, d.path()).is_err());
    }
}
