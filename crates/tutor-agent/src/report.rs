//! The report of a turn (docs/v2/UI-AUDIT.md, item 11, HARNESS-07): what the agent actually
//! did, built only from the turn's events — the commands it ran and how they ended, the
//! files it changed (accepted hunks, with lines added and removed), what was rejected, the
//! validation, the checkpoint and the tokens. Nothing is summarised by a model: every line
//! comes from an event.

use std::collections::BTreeMap;

use serde_json::Value;

use crate::agent::AgentEvent;
use crate::hunks::{RejectedBy, ValidationStatus};
use crate::tools::flow::Todo;

#[derive(Debug, Clone, Default)]
struct FileStat {
    added: usize,
    removed: usize,
    hunks: usize,
}

/// Collects the events of one turn.
#[derive(Debug, Default)]
pub struct TurnLog {
    request: String,
    started: u64,
    commands: Vec<(String, Option<bool>)>,
    tool_ids: BTreeMap<String, usize>,
    reads: usize,
    hunk_path: BTreeMap<String, (String, usize, usize)>,
    files: BTreeMap<String, FileStat>,
    rejected: Vec<(String, RejectedBy, String)>,
    validation: Option<(ValidationStatus, Vec<String>)>,
    checkpoint: Option<u32>,
    tokens: (u64, u64),
    subagents: Vec<String>,
}

fn command_of(name: &str, input: &Value) -> Option<String> {
    match name {
        "bash" => input["command"].as_str().map(str::to_string),
        "run_tests" => Some("run_tests".into()),
        "lint" => Some("lint".into()),
        _ => None,
    }
}

impl TurnLog {
    pub fn new(request: &str, started_ms: u64) -> Self {
        TurnLog {
            request: request.trim().to_string(),
            started: started_ms,
            ..Default::default()
        }
    }

    pub fn observe(&mut self, e: &AgentEvent) {
        match e {
            AgentEvent::ToolStart { id, name, input } => {
                if let Some(c) = command_of(name, input) {
                    self.tool_ids.insert(id.clone(), self.commands.len());
                    self.commands.push((c, None));
                } else if name == "read" || name == "grep" || name == "glob" {
                    self.reads += 1;
                } else if name == "task" {
                    let role = input["role"].as_str().unwrap_or("explorer");
                    let what = input["description"].as_str().unwrap_or("");
                    self.subagents.push(format!("{role}: {what}"));
                }
            }
            AgentEvent::ToolResult { id, is_error, .. } => {
                if let Some(&i) = self.tool_ids.get(id) {
                    self.commands[i].1 = Some(!is_error);
                }
            }
            AgentEvent::HunkStart { hunk, path, .. } => {
                self.hunk_path.insert(hunk.clone(), (path.clone(), 0, 0));
            }
            AgentEvent::HunkEnd { hunk, lines, .. } => {
                if let Some(h) = self.hunk_path.get_mut(hunk) {
                    h.1 = lines.added;
                    h.2 = lines.removed;
                }
            }
            AgentEvent::HunkApplied { hunk, .. } => {
                if let Some((p, a, r)) = self.hunk_path.get(hunk) {
                    let f = self.files.entry(p.clone()).or_default();
                    f.added += a;
                    f.removed += r;
                    f.hunks += 1;
                }
            }
            AgentEvent::HunkRejected { hunk, by, reason } => {
                let path = self
                    .hunk_path
                    .get(hunk)
                    .map(|h| h.0.clone())
                    .unwrap_or_default();
                // a hunk rejected by validation after being applied no longer counts as changed
                if *by == RejectedBy::Validation {
                    if let Some((p, a, r)) = self.hunk_path.get(hunk) {
                        if let Some(f) = self.files.get_mut(p) {
                            f.added = f.added.saturating_sub(*a);
                            f.removed = f.removed.saturating_sub(*r);
                            f.hunks = f.hunks.saturating_sub(1);
                        }
                    }
                }
                self.rejected.push((path, *by, reason.clone()));
            }
            AgentEvent::Validation { status, checks, .. } => {
                if !matches!(
                    status,
                    ValidationStatus::Running | ValidationStatus::Repairing
                ) {
                    let lines = checks
                        .iter()
                        .map(|c| {
                            format!(
                                "`{}` {} {}",
                                c.command,
                                if c.ok { "✓" } else { "✗" },
                                c.summary
                            )
                        })
                        .collect();
                    self.validation = Some((*status, lines));
                }
            }
            AgentEvent::Checkpoint { id, .. } => self.checkpoint = Some(*id),
            AgentEvent::Usage { turn, .. } => {
                self.tokens = (
                    turn.input_tokens
                        + turn.cache_read_input_tokens
                        + turn.cache_creation_input_tokens,
                    turn.output_tokens,
                );
            }
            _ => {}
        }
    }

    /// Whether the turn did anything worth a report (changed files, ran commands, rejected).
    pub fn worth_reporting(&self) -> bool {
        self.files.values().any(|f| f.hunks > 0)
            || !self.commands.is_empty()
            || !self.rejected.is_empty()
    }

    /// The sentence the harness closes a turn with when the model ended it without a word (a small model often does):
    /// what the turn did and one concrete way to go on — only from the turn's events and the task list, like the
    /// report. `pt`: in Portuguese, else English.
    pub fn closing(&self, todos: &[Todo], pt: bool) -> String {
        let short = |c: &str| {
            let l = c.lines().next().unwrap_or("").trim();
            if l.chars().count() > 60 {
                format!("{}…", l.chars().take(60).collect::<String>())
            } else {
                l.to_string()
            }
        };
        let changed: Vec<&String> = self
            .files
            .iter()
            .filter(|(_, f)| f.hunks > 0)
            .map(|(p, _)| p)
            .collect();
        let failed = self
            .commands
            .iter()
            .rev()
            .find(|(_, ok)| *ok == Some(false));
        let doing = todos.iter().find(|t| t.status == "in_progress");
        let done = todos.iter().filter(|t| t.status == "completed").count();
        let mut parts = vec![];
        let n = self.commands.len();
        let list = |v: &[&String]| {
            let mut s: Vec<String> = v.iter().take(3).map(|p| format!("`{p}`")).collect();
            if v.len() > 3 {
                s.push(format!("+{}", v.len() - 3));
            }
            s.join(", ")
        };
        if pt {
            parts.push("O Co-Dev terminou este turno sem resposta escrita.".to_string());
            match (changed.is_empty(), n) {
                (true, 0) if self.reads == 0 => {}
                (true, _) => parts.push(format!(
                    "Leu {} vez(es) e correu {n} comando(s); não mudou ficheiros.",
                    self.reads
                )),
                (false, _) => parts.push(format!(
                    "Mudou {} ficheiro(s): {}.",
                    changed.len(),
                    list(&changed)
                )),
            }
            if let Some((c, _)) = failed {
                parts.push(format!("O último comando que falhou: `{}`.", short(c)));
            }
            if !self.rejected.is_empty() {
                parts.push(format!(
                    "{} alteração(ões) não aplicada(s).",
                    self.rejected.len()
                ));
            }
            if let Some(t) = doing {
                parts.push(format!(
                    "Tarefa em curso ({done} de {} feitas): «{}».",
                    todos.len(),
                    short(&t.content)
                ));
            }
            parts.push(match (failed, doing) {
                (Some((c, _)), _) => format!(
                    "Para continuar, diz por exemplo «corrige o erro de `{}` e explica o que fizeste».",
                    short(c)
                ),
                (None, Some(t)) => format!("Para continuar, diz por exemplo «continua: {}».", short(&t.content)),
                (None, None) => "Para continuar, diz o que queres a seguir — por exemplo «continua» ou «resume o que fizeste».".into(),
            });
        } else {
            parts.push("Co-Dev ended this turn without a written answer.".to_string());
            match (changed.is_empty(), n) {
                (true, 0) if self.reads == 0 => {}
                (true, _) => parts.push(format!(
                    "It read {} time(s) and ran {n} command(s); no files changed.",
                    self.reads
                )),
                (false, _) => parts.push(format!(
                    "It changed {} file(s): {}.",
                    changed.len(),
                    list(&changed)
                )),
            }
            if let Some((c, _)) = failed {
                parts.push(format!("The last command that failed: `{}`.", short(c)));
            }
            if !self.rejected.is_empty() {
                parts.push(format!("{} change(s) not applied.", self.rejected.len()));
            }
            if let Some(t) = doing {
                parts.push(format!(
                    "Task in progress ({done} of {} done): “{}”.",
                    todos.len(),
                    short(&t.content)
                ));
            }
            parts.push(match (failed, doing) {
                (Some((c, _)), _) => format!(
                    "To go on, say for example “fix the error of `{}` and explain what you did”.",
                    short(c)
                ),
                (None, Some(t)) => format!("To go on, say for example “continue: {}”.", short(&t.content)),
                (None, None) => "To go on, say what you want next — for example “continue” or “sum up what you did”.".into(),
            });
        }
        parts.join(" ")
    }

    /// The report title: the request, shortened.
    pub fn title(&self) -> String {
        let t: String = self
            .request
            .lines()
            .next()
            .unwrap_or("")
            .chars()
            .take(80)
            .collect();
        if t.is_empty() {
            "Co-Dev turn".into()
        } else {
            t
        }
    }

    /// The report in markdown. `todos`: the task list at the end of the turn.
    pub fn markdown(&self, todos: &[Todo], now_ms: u64) -> String {
        let mut out = vec![format!("**Request:** {}", self.title())];
        let secs = now_ms.saturating_sub(self.started) / 1000;
        out.push(format!(
            "**Duration:** {}m{:02}s · **Tokens:** {} in, {} out",
            secs / 60,
            secs % 60,
            self.tokens.0,
            self.tokens.1
        ));
        let changed: Vec<(&String, &FileStat)> =
            self.files.iter().filter(|(_, f)| f.hunks > 0).collect();
        if changed.is_empty() {
            out.push("**Files changed:** none".into());
        } else {
            out.push("**Files changed:**".into());
            for (p, f) in changed {
                out.push(format!(
                    "- `{p}` +{} −{} ({} change(s))",
                    f.added, f.removed, f.hunks
                ));
            }
        }
        if !self.rejected.is_empty() {
            out.push("**Not applied:**".into());
            for (p, by, why) in &self.rejected {
                let by = match by {
                    RejectedBy::Human => "rejected",
                    RejectedBy::Rule => "refused by a rule",
                    RejectedBy::Validation => "rolled back by validation",
                    RejectedBy::Cancel => "cancelled",
                };
                out.push(format!(
                    "- `{}` — {by}: {why}",
                    if p.is_empty() { "?" } else { p }
                ));
            }
        }
        if !self.commands.is_empty() {
            out.push("**Commands:**".into());
            for (c, ok) in &self.commands {
                let mark = match ok {
                    Some(true) => "✓",
                    Some(false) => "✗",
                    None => "…",
                };
                out.push(format!("- {mark} `{c}`"));
            }
        }
        if let Some((st, lines)) = &self.validation {
            let st = match st {
                ValidationStatus::Passed => "passed",
                ValidationStatus::Failed => "failed",
                ValidationStatus::Skipped => "skipped",
                ValidationStatus::Running => "running",
                ValidationStatus::Repairing => "repairing",
            };
            out.push(format!("**Validation:** {st}"));
            out.extend(lines.iter().map(|l| format!("- {l}")));
        }
        if !self.subagents.is_empty() {
            out.push(format!("**Sub-agents:** {}", self.subagents.join("; ")));
        }
        if !todos.is_empty() {
            let done = todos.iter().filter(|t| t.status == "completed").count();
            out.push(format!("**Tasks:** {done} of {} done", todos.len()));
            for t in todos {
                let m = match t.status.as_str() {
                    "completed" => "[x]",
                    "in_progress" => "[~]",
                    _ => "[ ]",
                };
                out.push(format!("- {m} {}", t.content));
            }
        }
        if let Some(cp) = self.checkpoint {
            out.push(format!(
                "**Checkpoint:** #{cp} (the files as they were before this turn)"
            ));
        }
        if self.reads > 0 {
            out.push(format!("**Read/searched:** {} time(s)", self.reads));
        }
        out.join("\n")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hunks::{Check, LineCount, LineRange};
    use crate::provider::Usage;
    use serde_json::json;

    #[test]
    fn a_turn_without_a_word_is_closed_with_what_it_did_and_a_concrete_way_on() {
        let mut l = TurnLog::new("sim quero", 0);
        for e in [
            AgentEvent::ToolStart {
                id: "g".into(),
                name: "glob".into(),
                input: json!({"pattern": "**/*.rs"}),
            },
            AgentEvent::ToolStart {
                id: "r".into(),
                name: "read".into(),
                input: json!({"path": "src/lib.rs"}),
            },
            AgentEvent::ToolStart {
                id: "b".into(),
                name: "bash".into(),
                input: json!({"command": "ls -la"}),
            },
            AgentEvent::ToolResult {
                id: "b".into(),
                name: "bash".into(),
                is_error: false,
                content: String::new(),
            },
            AgentEvent::ToolStart {
                id: "t".into(),
                name: "run_tests".into(),
                input: json!({}),
            },
            AgentEvent::ToolResult {
                id: "t".into(),
                name: "run_tests".into(),
                is_error: true,
                content: String::new(),
            },
        ] {
            l.observe(&e);
        }
        let todos = [
            Todo {
                content: "PING-3 Unit: Test ping to localhost".into(),
                status: "in_progress".into(),
            },
            Todo {
                content: "PING-4".into(),
                status: "pending".into(),
            },
        ];
        assert_eq!(
            l.closing(&todos, true),
            "O Co-Dev terminou este turno sem resposta escrita. Leu 2 vez(es) e correu 2 comando(s); não mudou \
             ficheiros. O último comando que falhou: `run_tests`. Tarefa em curso (0 de 2 feitas): «PING-3 Unit: Test \
             ping to localhost». Para continuar, diz por exemplo «corrige o erro de `run_tests` e explica o que fizeste»."
        );
        // nothing failed: go on with the task in progress; in English when the session answers in English
        let mut ok = TurnLog::new("x", 0);
        ok.observe(&AgentEvent::ToolStart {
            id: "r".into(),
            name: "read".into(),
            input: json!({"path": "a"}),
        });
        assert_eq!(
            ok.closing(&todos, false),
            "Co-Dev ended this turn without a written answer. It read 1 time(s) and ran 0 command(s); no files changed. \
             Task in progress (0 of 2 done): “PING-3 Unit: Test ping to localhost”. To go on, say for example \
             “continue: PING-3 Unit: Test ping to localhost”."
        );
        // a turn that did nothing still ends with a way on
        assert_eq!(
            TurnLog::new("x", 0).closing(&[], true),
            "O Co-Dev terminou este turno sem resposta escrita. Para continuar, diz o que queres a seguir — por exemplo \
             «continua» ou «resume o que fizeste»."
        );
    }

    #[test]
    fn the_report_comes_only_from_events() {
        let mut l = TurnLog::new("corrige o E0382\nmais detalhe", 1_000);
        let ev = [
            AgentEvent::Checkpoint {
                id: 3,
                label: "x".into(),
            },
            AgentEvent::ToolStart {
                id: "r".into(),
                name: "read".into(),
                input: json!({"path": "a.rs"}),
            },
            AgentEvent::ToolStart {
                id: "b".into(),
                name: "bash".into(),
                input: json!({"command": "cargo test"}),
            },
            AgentEvent::ToolResult {
                id: "b".into(),
                name: "bash".into(),
                is_error: true,
                content: "1 failed".into(),
            },
            AgentEvent::HunkStart {
                hunk: "e:1".into(),
                call: "e".into(),
                path: "src/lib.rs".into(),
                op: crate::hunks::HunkOp::Replace,
                range: LineRange { start: 3, end: 3 },
                base: None,
                old: "a\n".into(),
            },
            AgentEvent::HunkEnd {
                hunk: "e:1".into(),
                text: "b\nc\n".into(),
                lines: LineCount {
                    added: 2,
                    removed: 1,
                },
            },
            AgentEvent::HunkApplied {
                hunk: "e:1".into(),
                provisional: false,
                fingerprint: "f".into(),
            },
            AgentEvent::HunkStart {
                hunk: "e:2".into(),
                call: "e".into(),
                path: "src/lib.rs".into(),
                op: crate::hunks::HunkOp::Replace,
                range: LineRange { start: 9, end: 9 },
                base: None,
                old: "x\n".into(),
            },
            AgentEvent::HunkRejected {
                hunk: "e:2".into(),
                by: RejectedBy::Human,
                reason: "not this".into(),
            },
            AgentEvent::Validation {
                status: ValidationStatus::Passed,
                checks: vec![Check {
                    command: "cargo test".into(),
                    ok: true,
                    summary: "4 passed".into(),
                    restored: vec![],
                    unfinished: false,
                    output: String::new(),
                }],
                baseline: vec![],
                accepted: false,
            },
            AgentEvent::Usage {
                request: Usage::default(),
                turn: Usage {
                    input_tokens: 100,
                    output_tokens: 20,
                    ..Default::default()
                },
            },
        ];
        ev.iter().for_each(|e| l.observe(e));
        assert!(l.worth_reporting());
        assert_eq!(l.title(), "corrige o E0382");
        let md = l.markdown(
            &[Todo {
                content: "fix".into(),
                status: "completed".into(),
            }],
            66_000,
        );
        assert!(
            md.contains("**Duration:** 1m05s · **Tokens:** 100 in, 20 out"),
            "{md}"
        );
        assert!(md.contains("- `src/lib.rs` +2 −1 (1 change(s))"), "{md}");
        assert!(md.contains("- `src/lib.rs` — rejected: not this"), "{md}");
        assert!(md.contains("- ✗ `cargo test`"), "{md}");
        assert!(
            md.contains("**Validation:** passed\n- `cargo test` ✓ 4 passed"),
            "{md}"
        );
        assert!(md.contains("**Tasks:** 1 of 1 done\n- [x] fix"), "{md}");
        assert!(md.contains("**Checkpoint:** #3"), "{md}");
    }

    #[test]
    fn a_rollback_takes_the_files_back_out_and_a_chat_turn_is_not_worth_a_report() {
        let mut l = TurnLog::new("q", 0);
        l.observe(&AgentEvent::HunkStart {
            hunk: "h".into(),
            call: "c".into(),
            path: "a".into(),
            op: crate::hunks::HunkOp::Replace,
            range: LineRange { start: 1, end: 1 },
            base: None,
            old: "".into(),
        });
        l.observe(&AgentEvent::HunkEnd {
            hunk: "h".into(),
            text: "x\n".into(),
            lines: LineCount {
                added: 1,
                removed: 0,
            },
        });
        l.observe(&AgentEvent::HunkApplied {
            hunk: "h".into(),
            provisional: true,
            fingerprint: "f".into(),
        });
        l.observe(&AgentEvent::HunkRejected {
            hunk: "h".into(),
            by: RejectedBy::Validation,
            reason: "tests broke".into(),
        });
        let md = l.markdown(&[], 0);
        assert!(md.contains("**Files changed:** none"), "{md}");
        assert!(
            md.contains("rolled back by validation: tests broke"),
            "{md}"
        );
        assert!(!TurnLog::new("hi", 0).worth_reporting());
    }
}
