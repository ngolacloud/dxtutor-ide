//! The final check of a turn whose changes the person accepted (Manual, Assisted, and Auto where a block was reviewed):
//! the project's tests and lint run once at the end, so no turn that changed code ends without saying whether it works.
//! Unlike Auto's validation ([`validate`]) nothing is ever undone: the changes are the person's. The loop is in
//! `turn.rs`; here is what it decides.

use super::*;

/// The agent proposes a fix once: each block of it is one more thing the person reviews.
pub(crate) const MAX_FIXES: u32 = 1;

/// The longest each check may run.
pub(crate) const TIMEOUT: std::time::Duration = issue_flow::ISSUE_CHECKS_TIMEOUT;

/// What a turn did, for its final check.
#[derive(Default)]
pub(crate) struct Work {
    /// The files of the changes the person accepted.
    pub files: Vec<String>,
    /// The checks the agent ran itself after its last change, and passed: they are not run again.
    pub green: HashMap<String, Check>,
    /// The person refused a change or a check: no fix is proposed on top of that.
    pub refused: bool,
}

impl Work {
    pub(super) fn observe(&mut self, s: &Session, e: &AgentEvent, path: Option<&str>) {
        match e {
            AgentEvent::HunkApplied {
                provisional: false, ..
            } => {
                self.green.clear();
                self.files.extend(path.map(str::to_string));
            }
            AgentEvent::HunkApplied { .. } => self.green.clear(),
            AgentEvent::HunkRejected {
                by: RejectedBy::Human,
                ..
            } => self.refused = true,
            AgentEvent::ToolResult {
                name,
                content,
                is_error: false,
                ..
            } => {
                if let Some((command, _)) = s.checks_by_tool().find(|(_, t)| *t == name.as_str()) {
                    let last = content.lines().rev().find(|l| !l.trim().is_empty());
                    self.green.insert(
                        command.to_string(),
                        Check {
                            command: command.to_string(),
                            ok: true,
                            summary: last.unwrap_or("").trim().chars().take(200).collect(),
                            restored: vec![],
                            unfinished: false,
                            output: String::new(),
                        },
                    );
                }
            }
            _ => {}
        }
    }

    /// Is there code to check? Text and documentation have no tests.
    pub fn has_code(&self) -> bool {
        self.files.iter().any(|f| {
            let ext = f.rsplit_once('.').map(|(_, e)| e.to_ascii_lowercase());
            !matches!(
                ext.as_deref(),
                Some("md" | "mdx" | "txt" | "adoc" | "rst" | "svg" | "png")
            )
        })
    }

    /// Only tests changed: a failing one may be the first step of a test-first change.
    fn only_tests(&self) -> bool {
        self.files
            .iter()
            .all(|f| tutor_board::project::methods::is_test_path(f))
    }
}

impl Session {
    /// Each check and the agent's tool that runs it (a rule «always allow run_tests» counts for the final check too).
    pub(super) fn checks_by_tool(&self) -> impl Iterator<Item = (&str, &'static str)> {
        self.checks.iter().map(|c| {
            let test = self.test_cmd.as_deref() == Some(c.as_str());
            (c.as_str(), if test { "run_tests" } else { "lint" })
        })
    }
}

pub(crate) fn failed(checks: &[Check]) -> Vec<Check> {
    checks
        .iter()
        .filter(|c| !c.ok && !c.unfinished)
        .cloned()
        .collect()
}

/// Is the agent asked to propose a fix? Not for what already failed the last time this conversation checked, nor for
/// a test written to fail first, nor after a refusal of the person.
pub(crate) fn worth_a_fix(work: &Work, broken: &[Check], before: &HashMap<String, bool>) -> bool {
    !work.refused
        && !work.only_tests()
        && broken
            .iter()
            .any(|c| before.get(&c.command) != Some(&false))
}

fn said(checks: &[Check]) -> String {
    checks
        .iter()
        .map(|c| format!("`{}` ({})", c.command, c.summary))
        .collect::<Vec<_>>()
        .join("; ")
}

pub(crate) fn fix_note(broken: &[Check], before: &HashMap<String, bool>) -> String {
    let known = if broken.iter().all(|c| before.get(&c.command) == Some(&true)) {
        "Passavam na última verificação desta conversa, por isso a causa deve estar nas tuas alterações."
    } else {
        "Não se sabe se já falhavam antes deste turno: confirma primeiro que a causa são as tuas alterações."
    };
    let outputs: String = broken
        .iter()
        .filter(|c| !c.output.is_empty())
        .map(|c| format!("\n\n`{}`:\n{}", c.command, c.output))
        .collect();
    format!(
        "[harness] A verificação final do turno falhou: {}. {known} Se são, propõe a correcção mais pequena que resolve, \
         sem mudar nem apagar testes só para os fazer passar; a pessoa revê-a como as outras. Se não têm a ver com o \
         que mudaste, ou se é um teste escrito para falhar primeiro, não mexas em nada. Acaba com uma resposta escrita: \
         o que falha e porquê.{outputs}",
        said(broken)
    )
}

/// What the model hears in the next message when the turn ended with checks failing.
pub(crate) fn left_failing(broken: &[Check]) -> String {
    format!(
        "A verificação final do turno anterior ficou a falhar: {}. As alterações que a pessoa aceitou continuam no disco.",
        said(broken)
    )
}
