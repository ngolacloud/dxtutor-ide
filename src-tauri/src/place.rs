//! Where an issue's work happens (H2): the folder that is open and the one whose Project has the issue.
//!
//! The two are the same until the workspace holds several projects. Then `root` (the open workspace) is
//! what git, the architect's rules, the secret scan and the reviewer's paths are about, and `board` (the
//! project's folder) is what the Project store and the audit log are about: the same key in two projects
//! is two issues. One type for both, so that they are never passed the wrong way round.

use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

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
        Place::of(root, rel.to_str())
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

    /// What names the issue in the repository both projects share — the candidate's ref and its temporary
    /// worktree: the key, and for a project inside the workspace also which one.
    pub fn git_name(&self, key: &str) -> String {
        let p = self.project();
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

    /// Masks the secrets of the `.env` files of both folders.
    pub fn redactor(&self) -> tutor_agent::redact::Redactor {
        let mut r = tutor_agent::redact::Redactor::for_root(self.dir());
        if self.board != self.root {
            r.add_env_of(self.board_dir());
        }
        r
    }

    /// The temporary checkout `dir` of the workspace's project folder: where the project's checks run.
    pub fn checks_dir(&self, dir: &Path) -> PathBuf {
        dir.join(self.project())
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
        // the same key in two projects never shares a ref nor a worktree, and stays a valid name
        let n = web.git_name("DX-1");
        assert_ne!(n, "DX-1");
        assert!(tutor_eval::gitwork::codev::check_key(&n).is_ok());
        assert_eq!(n, web.git_name("DX-1"));
        for bad in ["../x", "/etc", "apps/wbe"] {
            assert!(Place::of(&root, Some(bad)).is_err(), "{bad}");
        }
        assert!(Place::within(&root, "/somewhere/else").is_err());
        // the secrets of both folders are masked
        std::fs::write(d.path().join(".env"), "API_TOKEN=tok_root_9f8e\n").unwrap();
        std::fs::write(d.path().join("apps/web/.env"), "API_TOKEN=tok_web_7d6c\n").unwrap();
        assert_eq!(
            web.redactor().mask("tok_root_9f8e tok_web_7d6c"),
            "•••• ••••"
        );
    }
}
