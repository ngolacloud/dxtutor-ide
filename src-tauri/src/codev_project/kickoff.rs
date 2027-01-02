//! ADR-0024 N5: the start of a project born from a request (`tutor_board::project::kickoff`, the rule): the five
//! conditions read from the folder, git and the board, and what solves each one. Nothing starts by itself: each is a
//! click of the person, and what writes, installs or runs is recorded before and after.
//!
//! The checks run where the integration gate runs them: a clean worktree of the commit. So passing them also shows
//! that a worktree opens from it, and that the gate can open later.

use std::path::{Path, PathBuf};
use std::sync::{atomic::AtomicBool, Arc};

use serde::Serialize;
use sha2::{Digest, Sha256};
use tutor_board::project::kickoff::{missing, Facts, Kickoff, Run, Stack, Step};
use tutor_board::project::{phase, spec, Check, Project, ProjectStore};
use tutor_eval::gitwork::integrate as gi;
use tutor_scaffold as sc;

use super::text;
use crate::board::{actor, now_ms};

/// The name of the worktree the checks run in (never an issue's key: those have a number).
const WORKTREE: &str = "project-start";
/// The most decisions the card offers.
const MAX_ADRS: usize = 6;

/// Where a project and the app's data are.
pub struct At {
    pub root: PathBuf,
    pub db: PathBuf,
    /// the app's `integration/` folder
    pub ibase: PathBuf,
}

/// A decision of the project that may be its stack.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Decision {
    pub id: String,
    pub title: String,
    pub path: String,
}

/// A template that fits the accepted stack.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Fits {
    pub id: String,
    pub name: String,
}

/// The check that failed in the last run.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct Failed {
    pub name: String,
    pub tail: String,
}

/// What the card shows: what is missing, and what may solve it.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Start {
    pub missing: Vec<Step>,
    pub decisions: Vec<Decision>,
    pub templates: Vec<Fits>,
    /// The skeleton's issue.
    pub skeleton: Option<String>,
    /// The Project's mandatory checks, or the ones proposed while it has none.
    pub checks: Vec<Check>,
    pub failed: Option<Failed>,
    /// Are there architect's rules (`.dxtutor/architecture.toml`)? Without them the project goes on, and the card says so.
    pub rules: bool,
}

/// What a template does (or did) in the project's folder.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FromTemplate {
    #[serde(flatten)]
    pub files: sc::Missing,
    /// The command that installs its dependencies.
    pub install: Option<String>,
    /// Why the dependencies were not installed (the files are there).
    pub problem: Option<String>,
}

fn store(db: &Path) -> Result<ProjectStore, String> {
    ProjectStore::open(db)
}

fn hash(text: &str) -> String {
    Sha256::digest(text.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

/// git in `root`, read only: its answer, or `None`.
fn git(root: &Path, args: &[&str]) -> Option<String> {
    let o = crate::shellenv::command("git")
        .arg("-C")
        .arg(root)
        .args(args)
        .output()
        .ok()?;
    o.status
        .success()
        .then(|| String::from_utf8_lossy(&o.stdout).trim().to_string())
}

/// Is `rel` in the last commit, as it is in the folder?
fn committed(root: &Path, rel: &str) -> bool {
    git(root, &["cat-file", "-e", &format!("HEAD:./{rel}")]).is_some()
        && git(root, &["status", "--porcelain", "--", rel]).is_some_and(|s| s.is_empty())
}

/// The folder's build manifests, relative to it: what makes it more than documents. Those of a folder that only holds
/// the infrastructure do not build the product.
fn manifests(root: &Path) -> Vec<(tutor_agent::workspace::WsProject, Vec<String>)> {
    tutor_agent::workspace::detect(root)
        .projects
        .into_iter()
        .filter(|p| !matches!(p.language.as_str(), "" | "terraform"))
        .map(|p| {
            let files = p
                .markers
                .iter()
                .filter(|m| !m.starts_with('*'))
                .map(|m| match p.path.as_str() {
                    "." => m.clone(),
                    dir => format!("{dir}/{m}"),
                })
                .collect();
            (p, files)
        })
        .collect()
}

/// The checks to propose, in the order they run. They must pass in a clean checkout, so what a folder of the person
/// already has (`node_modules`, a `.venv`) is installed first. Empty when there is no test to run: without one there
/// is nothing mandatory to prove.
fn proposed(root: &Path) -> Vec<Check> {
    let all = manifests(root);
    // a project at the top runs its parts; otherwise each part runs its own
    let parts: Vec<_> = match all.iter().find(|(p, _)| p.path == ".") {
        Some(top) => vec![top],
        None => all.iter().collect(),
    };
    let mut out = vec![];
    for (p, _) in parts {
        let Some(test) = p.test.as_deref() else {
            continue;
        };
        let dir = root.join(&p.path);
        let has = |f: &str| dir.join(f).is_file();
        let mut own: Vec<(&str, String)> = vec![];
        let clean = |cmd: &str| match (p.language.as_str(), cmd.split_once(" -m ")) {
            ("python", Some((_, module))) if has("uv.lock") => format!("uv run python -m {module}"),
            ("python", Some((_, module))) => format!("python3 -m {module}"),
            ("python", None) if has("uv.lock") => format!("uv run {cmd}"),
            _ => cmd.to_string(),
        };
        if p.language == "typescript" {
            let install = if has("pnpm-lock.yaml") {
                "pnpm install --frozen-lockfile"
            } else if has("yarn.lock") {
                "yarn install --frozen-lockfile"
            } else if has("package-lock.json") {
                "npm ci"
            } else {
                "npm install"
            };
            own.push(("install", install.into()));
            let scripts: serde_json::Value = std::fs::read_to_string(dir.join("package.json"))
                .ok()
                .and_then(|t| serde_json::from_str(&t).ok())
                .unwrap_or_default();
            if scripts["scripts"]["build"].is_string() {
                let pm = install.split(' ').next().unwrap_or("npm");
                own.push(("build", format!("{pm} run build")));
            }
        }
        if p.language == "go" {
            own.push(("build", "go build ./...".into()));
        }
        own.push(("test", clean(test)));
        if let Some(l) = p.lint.as_deref() {
            own.push(("lint", clean(l)));
        }
        out.extend(own.into_iter().map(|(name, command)| {
            if p.path == "." {
                Check {
                    name: name.into(),
                    command,
                }
            } else {
                Check {
                    name: format!("{name} ({})", p.path),
                    command: format!("cd '{}' && {command}", p.path.replace('\'', r"'\''")),
                }
            }
        }));
    }
    out
}

/// What a decision says to look for, by template. A framework comes before its language: both may fit.
const STACKS: [(&str, &[&str]); 8] = [
    ("nextjs", &["next.js", "nextjs"]),
    ("nestjs", &["nestjs", "nest.js"]),
    ("fastapi", &["fastapi"]),
    ("django", &["django"]),
    ("laravel", &["laravel"]),
    ("rust", &["rust"]),
    ("go", &["golang"]),
    ("node", &["node.js", "nodejs"]),
];

/// The templates an ADR's decision names: its title and what it decided, not the alternatives it left.
fn fitting(adr: &str) -> Vec<Fits> {
    let mut decided = String::new();
    let mut on = false;
    for l in adr.lines() {
        if l.starts_with("# ") {
            decided.push_str(l);
        } else if let Some(h) = l.strip_prefix("## ") {
            on = h.trim().to_lowercase().starts_with("decis");
        } else if on {
            decided.push_str(l);
        }
        decided.push('\n');
    }
    let words: Vec<&str> = decided
        .split(|c: char| !(c.is_alphanumeric() || c == '.'))
        .map(|w| w.trim_matches('.'))
        .collect();
    let all = sc::catalog();
    STACKS
        .iter()
        .filter(|(id, names)| {
            words.iter().any(|w| names.contains(&w.to_lowercase().as_str()))
                // «go» is also a verb: only the name of the language, as it is written
                || (*id == "go" && words.contains(&"Go"))
        })
        .filter_map(|(id, _)| all.iter().find(|t| t.id == *id))
        .map(|t| Fits {
            id: t.id.clone(),
            name: t.name.clone(),
        })
        .collect()
}

/// Was the project in `root` born from a request, with none of its issues started yet? Then it has a start.
fn born(root: &Path, p: &Project) -> bool {
    if !root.join(tutor_brief::FILE).is_file()
        || !p.issues.iter().any(|i| i.state == "todo")
        || p.issues
            .iter()
            .any(|i| !matches!(i.state.as_str(), "todo" | "done"))
    {
        return false;
    }
    // a small program has no phases, whatever its board has
    phase::phase(&phase::Facts {
        issues: 0,
        ..super::phases::written(root)
    })
    .is_some()
}

impl At {
    fn key(&self) -> String {
        self.root.display().to_string()
    }

    fn redactor(&self) -> tutor_agent::redact::Redactor {
        crate::place::Place::workspace(&self.key()).redactor()
    }

    fn record(
        &self,
        action: &str,
        command: &str,
        outcome: &str,
        why: Option<String>,
    ) -> Result<(), String> {
        let root = self.key();
        crate::codev_worktree::record(
            &self.db,
            &root,
            &root,
            &format!("start.{action}"),
            command,
            &root,
            outcome,
            why,
            None,
        )
    }

    /// Does `f`, recorded before (what cannot be recorded is not done) and with its result.
    fn recorded<T>(
        &self,
        action: &str,
        command: &str,
        f: impl FnOnce() -> Result<T, String>,
    ) -> Result<T, String> {
        self.record(action, command, "sent", None)?;
        let r = f();
        let _ = match &r {
            Ok(_) => self.record(action, command, "ok", None),
            Err(e) => self.record(action, command, "failed", Some(e.clone())),
        };
        r
    }

    /// The start still to go through, its conditions read now. `None`: this project has none, or it is over.
    fn current(&self) -> Result<Option<(ProjectStore, Project, Kickoff)>, String> {
        let st = store(&self.db)?;
        let root = self.key();
        let msg = |e: tutor_board::project::ProjectError| e.message;
        let Some(p) = st.read(&root).map_err(msg)? else {
            return Ok(None);
        };
        let mut k = match st.kickoff(&root).map_err(msg)? {
            Some(k) => k,
            None if born(&self.root, &p) => {
                st.kickoff_arm(&root, now_ms()).map_err(msg)?;
                Kickoff::default()
            }
            None => return Ok(None),
        };
        if k.done.is_some() {
            return Ok(None);
        }
        let now = missing(&self.facts(&p, &k));
        st.kickoff_read(&root, &now, now_ms()).map_err(msg)?;
        k.missing = now;
        Ok((!k.missing.is_empty()).then_some((st, p, k)))
    }

    fn facts(&self, p: &Project, k: &Kickoff) -> Facts {
        let root = self.root.as_path();
        let stack = k.stack.as_ref().filter(|s| {
            std::fs::read_to_string(root.join(&s.path)).is_ok_and(|t| hash(&t) == s.hash)
        });
        let manifests: Vec<String> = manifests(root).into_iter().flat_map(|(_, f)| f).collect();
        let commit = stack.is_some_and(|s| committed(root, &s.path))
            && manifests.iter().any(|m| committed(root, m));
        Facts {
            stack: stack.is_some(),
            skeleton: !manifests.is_empty(),
            checks: !p.checks.is_empty(),
            commit,
            passed: commit
                && k.run.as_ref().is_some_and(|r| {
                    r.passed()
                        && r.required == p.checks
                        && gi::tip(root).is_ok_and(|t| t == r.commit)
                }),
        }
    }

    /// Why `key` does not start (`None`: nothing of the project's start holds it).
    pub fn refusal(&self, key: &str) -> Result<Option<String>, String> {
        Ok(self.current()?.and_then(|(_, _, k)| k.refuses(key)))
    }

    /// What the card shows (`None`: there is no start to go through).
    pub fn view(&self) -> Result<Option<Start>, String> {
        let Some((_, p, k)) = self.current()? else {
            return Ok(None);
        };
        let lacks = |s: Step| k.missing.contains(&s);
        let decisions = if lacks(Step::Stack) {
            spec::load(&self.root)
                .adrs
                .into_iter()
                .filter(|a| !matches!(a.status.as_str(), "rejected" | "superseded" | "deprecated"))
                .take(MAX_ADRS)
                .map(|a| Decision {
                    id: a.id,
                    title: a.title,
                    path: a.file,
                })
                .collect()
        } else {
            vec![]
        };
        let templates = match &k.stack {
            Some(s) if lacks(Step::Skeleton) && !lacks(Step::Stack) => {
                std::fs::read_to_string(self.root.join(&s.path))
                    .map(|t| fitting(&t))
                    .unwrap_or_default()
            }
            _ => vec![],
        };
        let failed = k
            .run
            .as_ref()
            .filter(|_| lacks(Step::Passed))
            .and_then(|r| {
                r.checks.iter().find(|c| !c.passed).map(|c| Failed {
                    name: c.name.clone(),
                    tail: c.tail.clone(),
                })
            });
        Ok(Some(Start {
            skeleton: k
                .skeleton
                .clone()
                .filter(|s| p.issues.iter().any(|i| &i.key == s)),
            checks: if p.checks.is_empty() {
                proposed(&self.root)
            } else {
                p.checks.clone()
            },
            missing: k.missing,
            decisions,
            templates,
            failed,
            rules: self.root.join(".dxtutor/architecture.toml").is_file(),
        }))
    }

    fn open(&self) -> Result<(ProjectStore, Project, Kickoff), String> {
        self.current()?.ok_or_else(text::start_over)
    }

    /// The person accepts the decision at `path` as the project's stack: its status says so (the architect's, where
    /// there is a team), and the start remembers that text. A status the model wrote is not an acceptance.
    pub fn accept_stack(&self, path: &str) -> Result<(), String> {
        let (st, _, _) = self.open()?;
        if !spec::load(&self.root).adrs.iter().any(|a| a.file == path) {
            return Err(text::start_no_adr(path));
        }
        self.recorded("stack", &format!("accept {path} as the stack"), || {
            crate::arch_rules::accept_adr(&self.root, path)?;
            let now = std::fs::read_to_string(self.root.join(path))
                .map_err(|e| format!("{path}: {e}"))?;
            let root = self.key();
            st.kickoff_stack(
                &root,
                &Stack {
                    path: path.into(),
                    hash: hash(&now),
                    by: actor(&root),
                    at: now_ms(),
                },
            )
            .map_err(|e| e.message)
        })
    }

    /// The skeleton from the template `id`: what the project does not have, never over what it has.
    pub fn template(&self, id: &str, write: bool) -> Result<FromTemplate, String> {
        let (_, _, k) = self.open()?;
        if k.missing.contains(&Step::Stack) {
            return Err(text::start_stack_first());
        }
        if !k.missing.contains(&Step::Skeleton) {
            return Err(text::start_has_skeleton());
        }
        if !STACKS.iter().any(|(t, _)| *t == id) {
            return Err(text::start_no_template(id));
        }
        let name = self
            .root
            .file_name()
            .map(|n| sc::slug(&n.to_string_lossy()))
            .unwrap_or_default();
        let r = sc::render(&sc::Request::new(id, &name, None), &mut sc::os_random)?;
        let install = sc::install_command(&r).map(|(bin, args)| sc::command_line(bin, args));
        let mut out = FromTemplate {
            files: sc::plan_missing(&self.root, &r),
            install: install.clone(),
            problem: None,
        };
        if !write {
            return Ok(out);
        }
        let what = format!(
            "skeleton from the template «{id}»: {} files{}",
            out.files.writes.len(),
            install.map(|i| format!("; {i}")).unwrap_or_default()
        );
        self.recorded("skeleton", &what, || {
            use crate::commands::scaffold::{install_deps, DepsOutcome};
            out.files = sc::write_missing(&self.root, &r)?;
            out.problem = match install_deps(&self.root, &r, true, &|_| {}).0 {
                DepsOutcome::Missing { command } => Some(text::start_not_installed(command)),
                DepsOutcome::Failed { command, detail } => Some(text::start_install_failed(
                    command,
                    self.redactor().mask(&detail),
                )),
                _ => None,
            };
            Ok(out)
        })
    }

    /// The issue that creates the skeleton. Approving it as Ready is the Product Owner's or the Tech Lead's.
    pub fn skeleton_issue(&self) -> Result<String, String> {
        let (mut st, _, k) = self.open()?;
        if k.missing.contains(&Step::Stack) {
            return Err(text::start_stack_first());
        }
        let root = self.key();
        crate::roles::require_on_issue(
            &crate::place::Place::workspace(&root),
            &["product_owner", "tech_lead"],
            &crate::board::text::act_ready(),
        )?;
        self.recorded("skeleton", "create the issue of the skeleton", || {
            st.kickoff_skeleton(&root, &actor(&root), now_ms())
                .map_err(|e| e.message)
        })
    }

    /// Runs the mandatory checks on the last commit, in a clean worktree of it that is removed at the end. They stop at
    /// the first that fails. Whether they all passed: then the start is over.
    pub fn run_checks(
        &self,
        approved: &[Check],
        env: Option<&std::collections::HashMap<String, String>>,
    ) -> Result<bool, String> {
        let (st, p, k) = self.open()?;
        if k.missing != [Step::Passed] {
            return Err(text::start_before_checks());
        }
        if approved != p.checks {
            return Err(text::start_checks_changed());
        }
        let commit = gi::tip(&self.root)?;
        let commands: Vec<&str> = p.checks.iter().map(|c| c.command.as_str()).collect();
        let what = format!("{} · {}", commands.join(" ; "), commit);
        self.recorded("checks", &what, || {
            let dir = gi::clean_checkout(&self.root, &self.ibase, WORKTREE, &commit)?;
            let (cancel, redactor) = (Arc::new(AtomicBool::new(false)), self.redactor());
            let mut ran = vec![];
            for c in &p.checks {
                let r = crate::codev_review::check_in(&dir, c, env, &cancel, &redactor);
                let passed = r.passed;
                ran.push(r);
                if !passed {
                    break;
                }
            }
            let left = gi::discard(&self.root, &self.ibase, WORKTREE);
            let run = Run {
                commit: commit.clone(),
                required: p.checks.clone(),
                checks: ran,
            };
            st.kickoff_run(&self.key(), &run).map_err(|e| e.message)?;
            left?;
            Ok(run.passed())
        })?;
        Ok(self.current()?.is_none())
    }
}

/// Why the issue `key` of the Project in `board` does not start yet. Every way of starting one asks it: the project's
/// start is read again, so that the answer is about now, and the store refuses on its own what does not ask.
pub fn refusal(db: &Path, board: &str, key: &str) -> Result<Option<String>, String> {
    At {
        root: PathBuf::from(board),
        db: db.to_path_buf(),
        ibase: PathBuf::new(),
    }
    .refusal(key)
}

/// [`refusal`] as an error.
pub fn allow(db: &Path, board: &str, key: &str) -> Result<(), String> {
    refusal(db, board, key)?.map_or(Ok(()), Err)
}

#[cfg(test)]
mod tests {
    use super::*;
    use tutor_board::project::Op;

    fn put(root: &Path, rel: &str, text: &str) {
        let to = root.join(rel);
        std::fs::create_dir_all(to.parent().unwrap()).unwrap();
        std::fs::write(to, text).unwrap();
    }
    fn sh(root: &Path, args: &[&str]) {
        let o = std::process::Command::new("git")
            .arg("-C")
            .arg(root)
            .args(args)
            .output()
            .unwrap();
        assert!(o.status.success(), "{args:?}: {o:?}");
    }
    fn apply(at: &At, v: serde_json::Value) -> Result<Project, tutor_board::project::ProjectError> {
        let op: Op = serde_json::from_value(v).unwrap();
        store(&at.db).unwrap().apply(&at.key(), "ana", now_ms(), op)
    }
    const ADR: &str = "# ADR-1: A stack\n\n- Estado: aceite\n\n## Contexto\n\nDjango pesa.\n\n## Decisão\n\nPython e FastAPI.\n\n## Consequências\n\nNenhuma.\n";

    /// A product born from a request, with its Project and one Ready issue.
    fn born_product(d: &Path) -> (At, String) {
        let at = At {
            root: d.join("loja"),
            db: d.join("board.db"),
            ibase: d.join("integration"),
        };
        put(&at.root, tutor_brief::FILE, &tutor_brief::new("uma loja"));
        put(
            &at.root,
            "docs/spec/README.md",
            "# Loja\n\n## Contexto\n\n- Mercado: Angola\n",
        );
        sh(&at.root, &["init", "-q", "-b", "main"]);
        sh(&at.root, &["config", "user.name", "Ana"]);
        sh(&at.root, &["config", "user.email", "ana@example.com"]);
        sh(&at.root, &["add", "-A"]);
        sh(&at.root, &["commit", "-qm", "chore: scaffold"]);
        let p = apply(&at, serde_json::json!({"op": "create_issue", "title": "Vender", "kind": "task", "acceptance": ["Dado a, Quando b, Então c"]})).unwrap();
        let key = p.issues[0].key.clone();
        apply(&at, serde_json::json!({"op": "update_issue", "key": key, "scope": ["src/**"], "ready": true, "dor_done": vec![true; p.dor.len()]})).unwrap();
        (at, key)
    }

    #[test]
    fn a_product_reaches_its_first_issue_with_green_checks_a_commit_and_a_worktree() {
        let d = tempfile::tempdir().unwrap();
        let (at, key) = born_product(d.path());
        let lacks = || at.view().unwrap().map(|v| v.missing);
        let start = || {
            allow(&at.db, &at.key(), &key)?;
            apply(
                &at,
                serde_json::json!({"op": "move", "key": key, "to": "progress", "reason": "quero"}),
            )
            .map(|_| ())
            .map_err(|e| e.message)
        };
        assert_eq!(lacks(), Some(Step::ALL.to_vec()));
        assert!(start().unwrap_err().contains(&key));

        // the status a model wrote is not a person's yes
        put(&at.root, "docs/adr/0001-stack.md", ADR);
        let v = at.view().unwrap().unwrap();
        assert!(v.missing.contains(&Step::Stack));
        assert_eq!(v.decisions[0].path, "docs/adr/0001-stack.md");
        assert!(
            at.template("fastapi", false).is_err(),
            "the stack comes first"
        );
        at.accept_stack("docs/adr/0001-stack.md").unwrap();
        let v = at.view().unwrap().unwrap();
        let fits: Vec<&str> = v.templates.iter().map(|t| t.id.as_str()).collect();
        assert_eq!(
            fits,
            ["fastapi"],
            "only what was decided, not what the context names"
        );
        // and a decision that changed is another one
        put(
            &at.root,
            "docs/adr/0001-stack.md",
            &ADR.replace("FastAPI", "Flask"),
        );
        assert!(lacks().unwrap().contains(&Step::Stack));
        at.accept_stack("docs/adr/0001-stack.md").unwrap();

        // no template for it: the skeleton's issue is the one that starts
        let sk = at.skeleton_issue().unwrap();
        allow(&at.db, &at.key(), &sk).unwrap();
        assert!(start().is_err());
        put(
            &at.root,
            "pyproject.toml",
            "[project]\nname = \"loja\"\nversion = \"0\"\n",
        );
        put(&at.root, "test_loja.py", "import unittest\nclass T(unittest.TestCase):\n    def test_a(self):\n        self.assertTrue(False)\n");
        let v = at.view().unwrap().unwrap();
        assert_eq!(v.missing, [Step::Checks, Step::Commit, Step::Passed]);
        assert!(!v.rules, "no architecture rules, and the card says it");
        assert_eq!(v.checks[0].command, "python3 -m unittest discover");
        apply(
            &at,
            serde_json::json!({"op": "settings", "checks": v.checks}),
        )
        .unwrap();
        assert!(
            at.run_checks(&v.checks, None).is_err(),
            "nothing is committed yet"
        );
        sh(&at.root, &["add", "-A"]);
        sh(&at.root, &["commit", "-qm", "skeleton"]);
        assert_eq!(lacks(), Some(vec![Step::Passed]));

        // red: what failed is said, and nothing starts
        assert_eq!(at.run_checks(&v.checks, None), Ok(false));
        let red = at.view().unwrap().unwrap();
        assert!(red.failed.unwrap().tail.contains("FAILED"));
        assert!(start().is_err());
        assert!(
            at.run_checks(&[], None).is_err(),
            "only what was approved runs"
        );

        // green in the folder but not committed: the commit is what counts
        let good = "import unittest\nclass T(unittest.TestCase):\n    def test_a(self):\n        self.assertTrue(True)\n";
        put(&at.root, "test_loja.py", good);
        assert_eq!(at.run_checks(&v.checks, None), Ok(false));
        sh(&at.root, &["commit", "-qam", "fix"]);
        assert_eq!(at.run_checks(&v.checks, None), Ok(true));
        assert_eq!(at.view().unwrap(), None);
        start().unwrap();
        let wbase = d.path().join("worktrees");
        let plan = crate::codev_worktree::plan(
            &at.db,
            &wbase,
            &at.key(),
            &at.key(),
            &key,
            &Default::default(),
        )
        .unwrap();
        let w = crate::codev_worktree::create(
            &at.db,
            &wbase,
            &at.key(),
            &at.key(),
            &key,
            &plan.command,
            None,
            &Default::default(),
        )
        .unwrap();
        assert!(Path::new(&w.dir).join("test_loja.py").is_file());
        // the one the checks ran in is gone
        let left = git(&at.root, &["worktree", "list"]).unwrap();
        assert!(!left.contains(WORKTREE), "{left}");
    }

    #[test]
    fn a_worktree_is_not_made_for_an_issue_that_cannot_start() {
        let d = tempfile::tempdir().unwrap();
        let (at, key) = born_product(d.path());
        let e = crate::codev_worktree::create(
            &at.db,
            &d.path().join("worktrees"),
            &at.key(),
            &at.key(),
            &key,
            "x",
            None,
            &Default::default(),
        )
        .unwrap_err();
        assert!(e.contains("a commit with the skeleton"), "{e}");
    }

    #[test]
    fn only_a_product_born_from_a_request_has_a_start() {
        let d = tempfile::tempdir().unwrap();
        let (at, _) = born_product(d.path());
        // not born this way
        std::fs::remove_file(at.root.join(tutor_brief::FILE)).unwrap();
        assert_eq!(at.view().unwrap(), None);
        // small: one requirement and no product
        put(&at.root, tutor_brief::FILE, &tutor_brief::new("um script"));
        std::fs::remove_file(at.root.join("docs/spec/README.md")).unwrap();
        put(&at.root, "docs/spec/requirements.md", "## RF-1 — Somar\n\nPrioridade: Must\nEstado: proposto\nCritérios:\n- Dado a, Quando b, Então c\n");
        assert_eq!(at.view().unwrap(), None);
        // once it has one, deleting the brief does not skip it
        put(&at.root, "docs/spec/README.md", "# Loja\n");
        assert!(at.view().unwrap().is_some());
        std::fs::remove_file(at.root.join(tutor_brief::FILE)).unwrap();
        assert!(at.view().unwrap().is_some());
    }

    #[test]
    fn a_project_already_at_work_gets_no_start() {
        let d = tempfile::tempdir().unwrap();
        let (at, key) = born_product(d.path());
        apply(
            &at,
            serde_json::json!({"op": "move", "key": key, "to": "progress"}),
        )
        .unwrap();
        assert_eq!(at.view().unwrap(), None);
    }

    #[test]
    fn the_checks_proposed_pass_in_a_clean_checkout() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path();
        let of = |root: &Path| -> Vec<String> {
            proposed(root)
                .into_iter()
                .map(|c| format!("{}: {}", c.name, c.command))
                .collect()
        };
        assert_eq!(of(root), [""; 0]);
        put(root, "package.json", r#"{"scripts":{"build":"tsc"}}"#);
        assert_eq!(of(root), [""; 0], "no test, nothing mandatory to prove");
        put(
            root,
            "package.json",
            r#"{"scripts":{"build":"tsc","test":"vitest","lint":"eslint"}}"#,
        );
        put(root, "pnpm-lock.yaml", "");
        assert_eq!(
            of(root),
            [
                "install: pnpm install --frozen-lockfile",
                "build: pnpm run build",
                "test: pnpm test",
                "lint: pnpm run lint"
            ]
        );
        std::fs::remove_file(root.join("package.json")).unwrap();
        put(root, "pyproject.toml", "pytest ruff");
        put(root, ".venv/bin/python", "");
        assert_eq!(of(root), ["test: python3 -m pytest", "lint: ruff check ."]);
        put(root, "uv.lock", "");
        assert_eq!(
            of(root),
            ["test: uv run python -m pytest", "lint: uv run ruff check ."]
        );
        std::fs::remove_file(root.join("pyproject.toml")).unwrap();
        put(root, "api/go.mod", "module x");
        assert_eq!(of(root)[1], "test (api): cd 'api' && go test ./...");
    }
}
