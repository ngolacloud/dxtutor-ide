//! ADR-0010 A7: the final check of a turn of an agent of the person's account, as the Co-Dev's own turns have
//! ([`crate::codev_agent::verify`], which decides the same things here): when blocks were accepted, the project's tests
//! and lint run once at the end, in dxtutor's sandbox and by the rules of the mode (Manual asks, as for any command).
//! When they fail the agent is asked once to propose a fix, which the person reviews; nothing is undone.

use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use serde::Deserialize;
use serde_json::json;
use tutor_agent::agent::{AgentEvent, PendingCall};
use tutor_agent::hunks::{run_checks_within, Check, ValidationStatus};
use tutor_agent::net_proxy::Proxy;
use tutor_agent::os_sandbox::OsSandbox;
use tutor_agent::permissions::{Mode, Origin, Policy, Rules, Verdict};
use tutor_agent::tool::ToolCtx;

use crate::acp_host::RunHost;
use crate::codev_agent::verify;

/// The project's commands and the mode of the conversation, as the page knows them when the turn starts.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct Commands {
    pub tests: Option<String>,
    pub lint: Option<String>,
    pub mode: String,
}

impl Commands {
    /// What runs in `root`, by tool: the detected Python tests with the folder's virtual environment, as `run_tests` does.
    fn by_tool(&self, root: &Path) -> Vec<(String, &'static str)> {
        let tests = self
            .tests
            .as_deref()
            .map(|c| tutor_agent::workspace::with_project_python(root, c));
        [(tests, "run_tests"), (self.lint.clone(), "lint")]
            .into_iter()
            .filter_map(|(c, t)| Some((c?.trim().to_string(), t)))
            .filter(|(c, _)| !c.is_empty())
            .collect()
    }
}

type Sandbox = (Option<Arc<OsSandbox>>, Option<Proxy>);

/// What a run remembers between its turns.
#[derive(Default)]
pub struct Verifier {
    pub cancel: Arc<AtomicBool>,
    last: Mutex<HashMap<String, bool>>,
    told_none: AtomicBool,
    sandbox: OnceLock<Sandbox>,
}

/// What the check decided.
#[derive(Debug, PartialEq)]
pub enum Next {
    Done,
    Cancelled,
    /// ask the agent for a fix, with these words
    Fix(String),
}

impl Verifier {
    fn sandbox(&self, host: &RunHost, folder: &Path) -> Option<&OsSandbox> {
        let (sb, _) = self.sandbox.get_or_init(|| {
            let spec = crate::codev_agent::StartSpec {
                trust_store: tutor_agent::trust::default_store(),
                ..Default::default()
            };
            let mut notes = vec![];
            let sb = crate::codev_agent::session_sandbox(
                folder,
                host.root(),
                &spec,
                &mut notes,
                &mut vec![],
            );
            for text in notes {
                host.engine(&AgentEvent::Notice { text });
            }
            sb
        });
        sb.as_deref()
    }

    /// Checks the turn that just ended. `fixes`: how many fixes this turn already asked for; `changed`: how many blocks
    /// were accepted when the last one was asked.
    pub fn check(
        &self,
        host: &RunHost,
        folder: &Path,
        commands: &Commands,
        fixes: u32,
        changed: usize,
    ) -> Next {
        if !host.work(|w| w.has_code()) {
            return Next::Done;
        }
        let by_tool = commands.by_tool(host.root());
        if by_tool.is_empty() {
            if !self.told_none.swap(true, Ordering::SeqCst) {
                host.engine(&AgentEvent::Notice {
                    text: "Sem testes nem lint detectados neste projecto: as alterações ficaram por verificar.".into(),
                });
            }
            return Next::Done;
        }
        let status = |status, checks: Vec<Check>| {
            host.engine(&AgentEvent::Validation {
                status,
                checks,
                baseline: vec![],
                accepted: true,
            })
        };
        let cancelled = || self.cancel.load(Ordering::Relaxed);
        // the fix changed nothing: what was said stands
        if fixes > 0 && host.work(|w| w.files.len()) == changed {
            let last = self.last.lock().unwrap().clone();
            let checks: Vec<Check> = by_tool
                .iter()
                .filter(|(c, _)| last.get(c) == Some(&false))
                .map(|(c, _)| not_run(c, "falhou na última verificação", false))
                .collect();
            host.note(verify::left_failing(&checks));
            status(ValidationStatus::Failed, checks);
            return Next::Done;
        }
        let sandbox = self.sandbox(host, folder);
        let mut policy = Policy::new(
            Mode::parse(&commands.mode),
            Rules::load(
                folder,
                Rules::user_file().as_deref(),
                tutor_agent::trust::default_store().as_deref(),
            ),
            host.root().to_path_buf(),
        );
        policy.sandboxed = sandbox.is_some();
        policy.origin = serde_json::from_value::<Origin>(json!({"kind": "chat"})).ok();
        let ctx = ToolCtx {
            root: host.root().to_path_buf(),
            cancel: self.cancel.clone(),
        };
        let mut checks = vec![];
        for (command, tool) in by_tool {
            let id = host.next_id("check");
            let verdict = policy.decide(&PendingCall {
                id: id.clone(),
                name: tool.into(),
                input: json!({}),
                read_only: false,
                command: Some(command.clone()),
                hunks: vec![],
                hook: None,
                why: None,
            });
            let allowed = match verdict {
                Verdict::Allow => host.own_check(&id, tool, &command, None),
                Verdict::Ask { reason, .. } => host.own_check(&id, tool, &command, Some(&reason)),
                Verdict::Deny { reason } => Err(reason),
            };
            if cancelled() {
                break;
            }
            let check = match allowed {
                Ok(()) => {
                    host.engine(&AgentEvent::ToolStart {
                        id: id.clone(),
                        name: tool.into(),
                        input: json!({}),
                    });
                    run_checks_within(&[command], &ctx, sandbox, verify::TIMEOUT).remove(0)
                }
                Err(why) => {
                    host.work(|w| w.refused = true);
                    not_run(&command, &why, true)
                }
            };
            host.engine(&AgentEvent::ToolResult {
                id,
                name: tool.into(),
                content: check.summary.clone(),
                is_error: !check.ok,
            });
            checks.push(check);
        }
        if cancelled() {
            status(ValidationStatus::Skipped, checks);
            return Next::Cancelled;
        }
        let broken = verify::failed(&checks);
        let before = self.last.lock().unwrap().clone();
        for c in checks.iter().filter(|c| !c.unfinished) {
            self.last.lock().unwrap().insert(c.command.clone(), c.ok);
        }
        if broken.is_empty() {
            let all = checks.iter().all(|c| c.ok);
            status(
                if all {
                    ValidationStatus::Passed
                } else {
                    ValidationStatus::Skipped
                },
                checks,
            );
            return Next::Done;
        }
        if fixes < verify::MAX_FIXES && host.work(|w| verify::worth_a_fix(w, &broken, &before)) {
            status(ValidationStatus::Repairing, checks);
            return Next::Fix(verify::fix_note(&broken, &before));
        }
        status(ValidationStatus::Failed, checks);
        host.note(verify::left_failing(&broken));
        Next::Done
    }

    /// The fix did not get to its end (stopped, a limit, an error): the checks still fail.
    pub fn fix_stopped(&self, host: &RunHost, commands: &Commands) {
        self.check(host, host.root(), commands, 1, host.work(|w| w.files.len()));
    }
}

fn not_run(command: &str, why: &str, unfinished: bool) -> Check {
    Check {
        command: command.into(),
        ok: false,
        summary: why.into(),
        restored: vec![],
        unfinished,
        output: String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_detected_python_tests_run_with_the_folders_environment() {
        let d = tempfile::tempdir().unwrap();
        let of = |tests: &str| {
            let c = Commands {
                tests: Some(tests.into()),
                lint: Some(" ruff check . ".into()),
                mode: "assist".into(),
            };
            c.by_tool(d.path())
        };
        let lint = ("ruff check .".to_string(), "lint");
        let detected = "python3 -m pytest -q";
        assert_eq!(
            of(detected),
            [(detected.to_string(), "run_tests"), lint.clone()]
        );
        let (dir, python) = if cfg!(windows) {
            ("Scripts", "python.exe")
        } else {
            ("bin", "python")
        };
        let bin = d.path().join(".venv").join(dir);
        std::fs::create_dir_all(&bin).unwrap();
        std::fs::write(bin.join(python), "").unwrap();
        let sep = std::path::MAIN_SEPARATOR;
        let own = format!(".venv{sep}{dir}{sep}{python} -m pytest -q");
        assert_eq!(of(detected), [(own, "run_tests"), lint.clone()]);
        assert_eq!(of("make test"), [("make test".into(), "run_tests"), lint]);
        assert_eq!(of(" ").len(), 1, "no tests: only the lint");
    }
}
