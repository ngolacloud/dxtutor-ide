//! Where an issue's work happens (H2): the folder that is open and the one whose Project has the issue.
//!
//! The two are the same until the workspace holds several projects. Then `root` (the open workspace) is
//! what git, the architect's rules, the secret scan and the reviewer's paths are about, and `board` (the
//! project's folder) is what the Project store and the audit log are about: the same key in two projects
//! is two issues. One type for both, so that they are never passed the wrong way round.
//!
//! The issue is the same whichever folder is open — the workspace, or the project's folder on its own: what
//! it is called in the repository ([`Place::git_name`]), what its candidate holds ([`Place::git_dir`]) and
//! the rules and teams in force ([`governing`]) come from the repository, never from what is open.

use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

/// Is `dir` the top of a repository (or a linked worktree, or a submodule), by the rules git itself uses? An
/// empty `.git` folder is not one: it would hide the folders above.
pub fn is_repo(dir: &Path) -> bool {
    let git = dir.join(".git");
    if git.is_file() {
        return true;
    }
    let head = std::fs::read_to_string(git.join("HEAD")).unwrap_or_default();
    let head = head.trim();
    let sha = matches!(head.len(), 40 | 64) && head.chars().all(|c| c.is_ascii_hexdigit());
    (head.starts_with("ref: refs/") || sha)
        && git.join("objects").is_dir()
        && git.join("refs").is_dir()
}

/// The top of the repository `dir` is in, as `dir` is written (no link is followed: the Project knows a
/// folder by how it was opened).
pub fn git_top(dir: &Path) -> Option<PathBuf> {
    dir.ancestors().find(|a| is_repo(a)).map(Path::to_path_buf)
}

/// The folders whose `.dxtutor/` rules an issue of `board`, seen from `root`, the outermost first: from the
/// top of the repository (or `root`, outside one) down to `board`. Opening a project on its own never drops
/// what the folders above it ask.
pub fn governing(root: &Path, board: &Path) -> Vec<PathBuf> {
    let outer = git_top(root).unwrap_or_else(|| root.to_path_buf());
    let mut v: Vec<PathBuf> = board
        .ancestors()
        .take_while(|a| a.starts_with(&outer))
        .map(Path::to_path_buf)
        .collect();
    if v.is_empty() {
        v = vec![board.to_path_buf(), root.to_path_buf()];
        v.dedup();
    }
    v.reverse();
    v
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Place {
    /// the open folder (the workspace)
    pub root: String,
    /// the folder whose Project has the issue
    pub board: String,
}

impl Place {
    /// An issue of the Project of the open folder itself.
    pub fn workspace(root: &str) -> Self {
        let root = root.trim().to_string();
        Place {
            board: root.clone(),
            root,
        }
    }

    /// An issue of `project`, a folder of the workspace `root` that exists (`None`: of the root's).
    pub fn of(root: &str, project: Option<&str>) -> Result<Self, String> {
        let root = root.trim();
        let board = crate::codev_agent::board_folder(Path::new(root), project)?;
        Ok(Place {
            root: root.to_string(),
            board: board.display().to_string(),
        })
    }

    /// The Project of `board` seen from the workspace `root`, which must contain it.
    pub fn within(root: &str, board: &str) -> Result<Self, String> {
        let rel = Path::new(board.trim())
            .strip_prefix(root.trim())
            .map_err(|_| format!("{board} is not in the workspace {root}"))?;
        let at = Place::of(root, rel.to_str())?;
        // as it was given: the Project knows its folder by it
        Ok(Place {
            board: board.trim().to_string(),
            ..at
        })
    }

    pub fn dir(&self) -> &Path {
        Path::new(&self.root)
    }

    pub fn board_dir(&self) -> &Path {
        Path::new(&self.board)
    }

    /// The project, relative to the workspace (`""`: the root's).
    pub fn project(&self) -> String {
        self.board_dir()
            .strip_prefix(self.dir())
            .map(|p| p.display().to_string())
            .unwrap_or_default()
    }

    /// Where the candidate is made, read and integrated: the top of the repository (`root` outside one),
    /// so that a review covers all that lands even when only the project's folder is open.
    pub fn git_dir(&self) -> PathBuf {
        git_top(self.dir()).unwrap_or_else(|| self.dir().to_path_buf())
    }

    /// The project, relative to [`Place::git_dir`] (`""`: the top's).
    pub fn in_repo(&self) -> String {
        self.board_dir()
            .strip_prefix(self.git_dir())
            .map(|p| p.display().to_string())
            .unwrap_or_else(|_| self.project())
    }

    /// What names the issue in the repository its projects share — the Co-Dev worktree, the candidate's ref
    /// and its temporary worktree: the key, and for a project below the top also which one.
    pub fn git_name(&self, key: &str) -> String {
        let p = self.in_repo();
        if p.is_empty() {
            return key.to_string();
        }
        let h: String = Sha256::digest(p.as_bytes())
            .iter()
            .take(4)
            .map(|b| format!("{b:02x}"))
            .collect();
        format!("{key}-{h}")
    }

    /// The issue a worktree or a candidate of this project named `name` is for.
    pub fn key_of(&self, name: &str) -> String {
        match name.rsplit_once('-') {
            Some((key, _)) if self.git_name(key) == name => key.to_string(),
            _ => name.to_string(),
        }
    }

    /// The folders whose `.dxtutor/` rules the issue ([`governing`]).
    pub fn governing(&self) -> Vec<PathBuf> {
        governing(self.dir(), self.board_dir())
    }

    /// Masks the secrets of the `.env` files of every folder in force.
    pub fn redactor(&self) -> tutor_agent::redact::Redactor {
        let mut r = tutor_agent::redact::Redactor::for_root(self.dir());
        for d in self.governing() {
            r.add_env_of(&d);
        }
        r
    }

    /// The same folders' `.env` secrets join what every request to a model and every secret scan looks for
    /// (a review covers the whole repository, whichever of its folders is open).
    pub fn learn(&self) {
        for d in self.governing() {
            tutor_protect::redact::learn_root(&d);
        }
    }

    /// The project's folder in `checkout`, a temporary one of [`Place::git_dir`]: where its checks run.
    pub fn checks_dir(&self, checkout: &Path) -> PathBuf {
        checkout.join(self.in_repo())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_place_is_the_workspace_or_a_project_of_it_that_exists() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join("apps/web")).unwrap();
        let root = d.path().display().to_string();
        let own = Place::workspace(&root);
        assert_eq!(own, Place::of(&root, None).unwrap());
        assert_eq!(own, Place::of(&root, Some(".")).unwrap());
        assert_eq!(
            (own.project().as_str(), own.git_name("DX-1")),
            ("", "DX-1".into())
        );
        assert_eq!(own.checks_dir(Path::new("/c")), Path::new("/c"));
        let web = Place::of(&root, Some("apps/web")).unwrap();
        assert_eq!(web.project(), "apps/web");
        assert_eq!(
            web,
            Place::within(&root, &format!("{root}/apps/web")).unwrap()
        );
        assert_eq!(web.checks_dir(Path::new("/c")), Path::new("/c/apps/web"));
        let slash = format!("{root}/apps/web/");
        assert_eq!(Place::within(&root, &slash).unwrap().board, slash);
        // the same key in two projects never shares a ref nor a worktree, and stays a valid name
        let n = web.git_name("DX-1");
        assert_ne!(n, "DX-1");
        assert!(tutor_eval::gitwork::codev::check_key(&n).is_ok());
        assert_eq!(n, web.git_name("DX-1"));
        for bad in ["../x", "/etc", "apps/wbe"] {
            assert!(Place::of(&root, Some(bad)).is_err(), "{bad}");
        }
        assert!(Place::within(&root, "/somewhere/else").is_err());
        assert_eq!(web.key_of(&n), "DX-1");
        assert_eq!(web.key_of("DX-1"), "DX-1");
        assert_eq!(own.key_of(&n), n, "another project's");
        // the secrets of both folders are masked
        std::fs::write(d.path().join(".env"), "API_TOKEN=tok_root_9f8e\n").unwrap();
        std::fs::write(d.path().join("apps/web/.env"), "API_TOKEN=tok_web_7d6c\n").unwrap();
        assert_eq!(
            web.redactor().mask("tok_root_9f8e tok_web_7d6c"),
            "•••• ••••"
        );
    }

    /// The same issue from the workspace and from the project's folder opened on its own.
    #[test]
    fn the_folder_that_is_open_never_changes_the_issue() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join("apps/web")).unwrap();
        let init = |dir: &Path| {
            let ok = std::process::Command::new("git")
                .args(["init", "-q"])
                .current_dir(dir)
                .status();
            assert!(ok.unwrap().success());
        };
        init(d.path());
        let root = d.path().display().to_string();
        let web = format!("{root}/apps/web");
        let (seen, alone) = (
            Place::of(&root, Some("apps/web")).unwrap(),
            Place::workspace(&web),
        );
        assert_ne!(seen, alone);
        assert_eq!(seen.git_name("DX-1"), alone.git_name("DX-1"));
        assert_eq!(seen.git_dir(), alone.git_dir());
        assert_eq!(seen.governing(), alone.governing());
        assert_eq!(
            alone.governing(),
            [root.as_str(), &format!("{root}/apps"), &web].map(PathBuf::from)
        );
        assert_eq!(alone.checks_dir(Path::new("/c")), Path::new("/c/apps/web"));
        assert_eq!(Place::workspace(&root).git_name("DX-1"), "DX-1");
        // an empty `.git` is not a repository (git says so too): it hides nothing
        std::fs::create_dir(d.path().join("apps/web/.git")).unwrap();
        assert_eq!(Place::workspace(&web), alone);
        assert_eq!(alone.governing(), seen.governing());
        assert_eq!(alone.git_name("DX-1"), seen.git_name("DX-1"));
        // a repository of its own is another one
        init(Path::new(&web));
        assert_eq!(Place::workspace(&web).git_name("DX-1"), "DX-1");
        assert_eq!(Place::workspace(&web).governing(), [PathBuf::from(&web)]);
    }
}
