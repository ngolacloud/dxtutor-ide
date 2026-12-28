//! The interpreter a Python project's tests run with: its virtual environment (`.venv`, `venv`, in the project's folder
//! or in the root of the opened one), else the machine's `python3`.

use std::path::{Path, PathBuf};
use std::process::Command;

use super::{on_path, rel};
use crate::dbglang::{venv_has, venv_of};

pub(super) struct Python {
    /// What runs: a path, or `python3`.
    pub program: PathBuf,
    /// How it is shown: relative to the opened folder.
    pub shown: String,
    venv: Option<PathBuf>,
}

impl Python {
    pub fn of(root: &Path, dir: &Path) -> Python {
        match venv_of(&[dir, root]) {
            Some((venv, program)) => Python {
                shown: rel(root, &program),
                program,
                venv: Some(venv),
            },
            None => Python {
                program: "python3".into(),
                shown: "python3".into(),
                venv: None,
            },
        }
    }

    /// Is it installed?
    pub fn exists(&self) -> bool {
        self.venv.is_some() || on_path("python3")
    }

    /// Does it have `module`? Asked when the pane lists the runners, so the folder's own interpreter is never run (it
    /// may have come with a repository): its packages are read from the disk.
    pub fn has(&self, module: &str) -> bool {
        match &self.venv {
            Some(v) => {
                venv_has(v, module)
                    || std::fs::read_to_string(v.join("pyvenv.cfg")).is_ok_and(|c| sees_system(&c))
                        && machine_has(module)
            }
            None => machine_has(module),
        }
    }
}

/// `include-system-site-packages = true`: the environment also sees the machine's packages.
fn sees_system(cfg: &str) -> bool {
    cfg.lines().filter_map(|l| l.split_once('=')).any(|(k, v)| {
        k.trim() == "include-system-site-packages" && v.trim().eq_ignore_ascii_case("true")
    })
}

fn machine_has(module: &str) -> bool {
    on_path("python3")
        && Command::new("python3")
            .args([
                "-c",
                &format!(
                    "import importlib.util as u, sys; sys.exit(u.find_spec('{module}') is None)"
                ),
            ])
            .output()
            .is_ok_and(|o| o.status.success())
}

#[cfg(all(test, unix))]
mod tests {
    use super::super::{detect_runners, run, RunnerKind, Scope};
    use std::os::unix::fs::PermissionsExt;
    use std::path::Path;

    fn write(p: std::path::PathBuf, s: &str) {
        std::fs::create_dir_all(p.parent().unwrap()).unwrap();
        std::fs::write(p, s).unwrap();
    }

    /// A stand-in interpreter that says it ran and writes pytest's report.
    fn fake_venv(root: &Path, venv: &str) {
        let python = root.join(venv).join("bin/python");
        write(
            python.clone(),
            "#!/bin/sh\ntouch \"$(dirname \"$0\")/ran\"\nfor a in \"$@\"; do case \"$a\" in --junitxml=*) echo '<testsuites><testsuite><testcase classname=\"tests.test_a\" name=\"test_ok\" time=\"0.01\"/></testsuite></testsuites>' > \"${a#--junitxml=}\";; esac; done\n",
        );
        std::fs::set_permissions(&python, std::fs::Permissions::from_mode(0o755)).unwrap();
    }

    #[test]
    fn the_projects_virtual_environment_runs_its_tests() {
        for venv in [".venv", "venv"] {
            let d = tempfile::tempdir().unwrap();
            let root = d.path();
            write(root.join("pyproject.toml"), "[tool.pytest.ini_options]\n");
            fake_venv(root, venv);
            let ran = root.join(venv).join("bin/ran");

            let r = detect_runners(root).remove(0);
            assert_eq!(r.kind, RunnerKind::Pytest);
            assert_eq!(r.command, format!("{venv}/bin/python -m pytest"));
            assert!(!r.available && r.reason.contains(venv), "{}", r.reason);

            write(
                root.join(venv)
                    .join("lib/python3.12/site-packages/pytest/__init__.py"),
                "",
            );
            let r = detect_runners(root).remove(0);
            assert!(r.available, "{}", r.reason);
            assert!(!ran.exists(), "listing the runners ran the folder's python");

            let rep = run(root, &r, &Scope::All);
            assert!(ran.exists(), "{rep:?}");
            assert_eq!(rep.counts(), (1, 0, 0), "{rep:?}");
            assert!(rep
                .command
                .starts_with(&format!("{venv}/bin/python -m pytest")));
        }
    }

    #[test]
    fn a_member_uses_the_environment_of_the_root_and_no_environment_is_python3() {
        let d = tempfile::tempdir().unwrap();
        let api = d.path().join("api");
        assert_eq!(super::Python::of(d.path(), &api).shown, "python3");
        fake_venv(d.path(), ".venv");
        assert_eq!(super::Python::of(d.path(), &api).shown, ".venv/bin/python");
        fake_venv(&api, "venv");
        assert_eq!(
            super::Python::of(d.path(), &api).shown,
            "api/venv/bin/python"
        );
    }

    #[test]
    fn an_environment_that_sees_the_machines_packages() {
        assert!(super::sees_system(
            "home = /usr/bin\ninclude-system-site-packages = true\n"
        ));
        assert!(!super::sees_system(
            "include-system-site-packages = false\n"
        ));
    }
}
