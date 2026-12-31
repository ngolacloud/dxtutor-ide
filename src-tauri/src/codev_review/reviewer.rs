//! The Co-Dev reviewer: its brief, its one tool (`review_verdict`) and the read-only agent that runs it.

use super::*;

pub(super) const REVIEWER_BRIEF: &str = "You are the Co-Dev reviewer of the dxtutor IDE. You review one change \
before it is integrated into the default branch. You are given the issue's acceptance criteria, the \
project's Definition of Done, the results of the mandatory checks (they ran on this exact tree and \
passed) and the diff against the default branch. Decide, criterion by criterion, whether the change \
meets it: met, not_met or unclear, with evidence — files and lines of this tree (`file`), tests that \
exercise it (`test`, by name) and check output (`output`, by the check's name, quoting it). When the \
diff is not enough, read the code with read, grep and glob: you are in a checkout of exactly the tree \
that would land, and you cannot change anything. Never invent evidence: what you cannot show is \
unclear. Then look for what is wrong with the change even where every criterion is met. When the brief lists the \
specification's requirements the change touches, a criterion the change meets by contradicting one of them \
(the specification not updated with it) is not_met: say which requirement in its note. Security: read every \
line the diff adds against the OWASP Top 10:2025 — A01 broken access control and SSRF (a missing \
authorisation check, a path or URL from the user not confined), A02 misconfiguration, A03 supply chain (a new \
or unpinned dependency, code fetched at run time), A04 cryptographic failures (weak hashing of passwords, \
non-cryptographic randomness for tokens, disabled certificate checks, keys in code), A05 injection (SQL, shell \
commands, HTML, paths, templates or prompts built from input), A06 insecure design (no limits or timeouts), A07 \
authentication failures, A08 integrity (untrusted deserialization), A09 secrets or personal data in logs, A10 \
errors that fail open or leak internals. Report each weakness in `security` with the file and lines of this \
tree: `high` only when it can be exploited as written (it blocks the integration), `medium` and `low` \
otherwise; never invent one, and `security` is `[]` when you found none. Findings: read every changed function \
in its file, and its callers, not only the diff. Look for `bug` (a wrong result, a crash, a lost update or a race, \
a boundary or empty input, an error swallowed, a resource never released, a caller the change breaks), `gap` \
(something the change needs and leaves undone: a failure path, a migration, the other place that needed the same \
change), `test` (behaviour the change adds that no test would catch breaking) and `design` (duplicated logic, a \
responsibility in the wrong layer, needless cost as the data grows). Report each in `findings` with its file and \
lines, what is wrong, and the `scenario`: the input or state and the wrong result. `high` blocks the integration: \
only for a bug or a gap that a person will meet as written, and only after you tried to prove yourself wrong by \
reading the code that would prevent it. Report only what this change causes or leaves undone — not older problems, \
not style, not what a tool already reports, not a weakness already in `security` — and never pad the list: \
`findings` is `[]` when you found none. When you are done, call review_verdict once with every criterion, the \
security list and the findings; if it reports problems, fix them and call \
it again; then end your turn.";

/// At most this many requirements in the reviewer's brief.
const SPEC_NOTE_MAX: usize = 10;

/// E4b: the reviewer's section on the specification — the requirements the issue names and those whose code
/// the change touches, with their criteria as the candidate has them (empty: none).
pub(super) fn spec_note(s: &spec::Spec, changed: &[String], issue: &[String]) -> String {
    let mut ids: Vec<String> = vec![];
    for i in issue {
        let i = i.to_uppercase();
        if i.starts_with("RF-") && s.requirements.iter().any(|r| r.id == i) && !ids.contains(&i) {
            ids.push(i);
        }
    }
    for p in changed {
        for h in spec::trace(s, p).direct {
            if h.id.starts_with("RF-") && !ids.contains(&h.id) {
                ids.push(h.id);
            }
        }
    }
    if ids.is_empty() {
        return String::new();
    }
    let mut out = String::from(
        "\nThe specification's requirements this change touches (docs/spec, as this tree has it):\n",
    );
    for id in ids.iter().take(SPEC_NOTE_MAX) {
        let Some(r) = s.requirements.iter().find(|r| &r.id == id) else {
            continue;
        };
        out.push_str(&format!(
            "- {} — {} ({}:{})\n",
            r.id, r.title, r.file, r.line
        ));
        for c in &r.criteria {
            out.push_str(&format!("    - {c}\n"));
        }
    }
    out
}

/// The reviewer's first message: the issue, the criteria, the DoD, the checks and the diff — never
/// the whole repository.
pub(super) fn brief(r: &Review, title: &str, dod: &[String], at: &Place) -> Result<String, String> {
    let mut s = format!(
        "Issue {}: {title}\n\nAcceptance criteria (answer each by its number):\n",
        r.key
    );
    for (i, c) in r.criteria.iter().enumerate() {
        s.push_str(&format!("{}. {c}\n", i + 1));
    }
    if !dod.is_empty() {
        s.push_str("\nDefinition of Done (context for your judgement):\n");
        for d in dod {
            s.push_str(&format!("- {d}\n"));
        }
    }
    let project = at.in_repo();
    if !project.is_empty() {
        s.push_str(&format!(
            "\nThe issue is of the project `{project}/` of this workspace: its checks ran in that folder; \
             the paths, here and in your evidence, are from the top of the workspace.\n"
        ));
    }
    s.push_str("\nMandatory checks, run on this exact tree:\n");
    for c in &r.checks {
        let last: Vec<&str> = c
            .tail
            .lines()
            .rev()
            .take(15)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect();
        s.push_str(&format!(
            "- {} (`{}`): exit {} in {:.1} s\n{}\n",
            c.name,
            c.command,
            c.exit.map(|e| e.to_string()).unwrap_or_else(|| "?".into()),
            c.ms as f64 / 1000.0,
            last.iter()
                .map(|l| format!("    {l}"))
                .collect::<Vec<_>>()
                .join("\n")
        ));
    }
    let files = gi::changed(&at.git_dir(), &r.tips.base, &r.candidate)?;
    s.push_str(&format!(
        "\nFiles the change touches ({}): {}\n",
        files.len(),
        files.join(", ")
    ));
    let (diff, cut) = gi::diff(&at.git_dir(), &r.tips.base, &r.candidate, DIFF_MAX_CHARS)?;
    s.push_str(&format!(
        "\nThe diff of {} against {}{}:\n```diff\n{diff}\n```\n",
        r.tips.branch,
        r.tips.target,
        if cut {
            " (cut: read the files for the rest)"
        } else {
            ""
        }
    ));
    Ok(s)
}

/// `review_verdict`: the reviewer's answer. Checked before it is kept: every criterion once, a
/// known status, real evidence (a file and lines of the candidate, a test it contains, a check that
/// ran), and the overall verdict consistent with the criteria.
/// Says whether a piece of evidence is real (`Err`: why not).
type EvidenceCheck = Box<dyn Fn(&Evidence) -> Result<(), String> + Send + Sync>;

pub struct ReviewVerdictTool {
    criteria: Vec<String>,
    evidence_ok: EvidenceCheck,
    pub verdict: Arc<Mutex<Option<Verdict>>>,
}

impl ReviewVerdictTool {
    /// For review `r`, checking evidence against its candidate in `root`'s repository.
    pub fn for_review(root: &str, r: &Review) -> Self {
        let (root, commit) = (PathBuf::from(root), r.candidate.clone());
        let checks: Vec<(String, String)> = r
            .checks
            .iter()
            .map(|c| (c.name.clone(), c.tail.clone()))
            .collect();
        ReviewVerdictTool {
            criteria: r.criteria.clone(),
            verdict: Arc::default(),
            evidence_ok: Box::new(move |e: &Evidence| match e.kind.as_str() {
                "file" => {
                    let n = gi::file_lines(&root, &commit, &e.reference)
                        .ok_or_else(|| format!("{} is not a file of this tree", e.reference))?;
                    if let Some(l) = &e.lines {
                        let end = l
                            .split('-')
                            .next_back()
                            .and_then(|x| x.trim().parse::<usize>().ok())
                            .unwrap_or(0);
                        if end > n {
                            return Err(format!("{} has {n} lines, not {end}", e.reference));
                        }
                    }
                    Ok(())
                }
                "test" => {
                    let name = e.reference.trim();
                    let last = name
                        .rsplit([':', '.', '/', ' ', '#'])
                        .find(|s| !s.is_empty())
                        .unwrap_or(name);
                    if gi::mentions(&root, &commit, last)
                        || checks.iter().any(|(_, t)| t.contains(last))
                    {
                        Ok(())
                    } else {
                        Err(format!(
                            "no test named {name} in this tree or in the checks' output"
                        ))
                    }
                }
                "output" => {
                    if checks.iter().any(|(n, _)| n == e.reference.trim()) {
                        Ok(())
                    } else {
                        Err(format!(
                            "{} is not one of the checks that ran ({})",
                            e.reference,
                            checks
                                .iter()
                                .map(|(n, _)| n.as_str())
                                .collect::<Vec<_>>()
                                .join(", ")
                        ))
                    }
                }
                k => Err(format!("unknown evidence kind {k}")),
            }),
        }
    }
}

impl Tool for ReviewVerdictTool {
    fn name(&self) -> &str {
        "review_verdict"
    }
    fn description(&self) -> &str {
        "Records your verdict on the change: for every acceptance criterion (by its number) met, \
         not_met or unclear, with evidence — `file` (a path of this tree, `lines` like 12 or 12-30), \
         `test` (a test's name) or `output` (a check's name, quoting it in `detail`) — and a `note` \
         when it is not met or unclear. `overall` is met only when every criterion is met, not_met \
         when one is not, unclear otherwise. `security` lists the weaknesses you found in the diff \
         (OWASP Top 10:2025, `category` A01–A10, `severity` high only when exploitable as written), `[]` \
         when none. `findings` lists the bugs, gaps, missing tests and design problems of the change (`high` \
         only for a bug or a gap, with its `scenario`: it blocks the integration), `[]` when none. The \
         evidence is checked: fix what it reports and call it again."
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "overall": {"enum": ["met", "not_met", "unclear"]},
                "summary": {"type": "string", "description": "two or three sentences for the human"},
                "criteria": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "index": {"type": "integer", "minimum": 1},
                            "status": {"enum": ["met", "not_met", "unclear"]},
                            "evidence": {
                                "type": "array",
                                "items": {
                                    "type": "object",
                                    "properties": {
                                        "kind": {"enum": ["file", "test", "output"]},
                                        "ref": {"type": "string"},
                                        "lines": {"type": "string"},
                                        "detail": {"type": "string"}
                                    },
                                    "required": ["kind", "ref"],
                                    "additionalProperties": false
                                }
                            },
                            "note": {"type": "string"}
                        },
                        "required": ["index", "status", "evidence"],
                        "additionalProperties": false
                    }
                },
                "security": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "severity": {"enum": ["high", "medium", "low"]},
                            "category": {"enum": ["A01", "A02", "A03", "A04", "A05", "A06", "A07", "A08", "A09", "A10"]},
                            "file": {"type": "string"},
                            "lines": {"type": "string"},
                            "issue": {"type": "string"},
                            "fix": {"type": "string"}
                        },
                        "required": ["severity", "category", "file", "lines", "issue"],
                        "additionalProperties": false
                    }
                },
                "findings": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "severity": {"enum": ig::SEVERITIES},
                            "kind": {"enum": ig::FINDING_KINDS},
                            "file": {"type": "string"},
                            "lines": {"type": "string"},
                            "issue": {"type": "string"},
                            "scenario": {"type": "string", "description": "the input or state, and the wrong result"},
                            "fix": {"type": "string"}
                        },
                        "required": ["severity", "kind", "file", "lines", "issue"],
                        "additionalProperties": false
                    }
                }
            },
            "required": ["overall", "summary", "criteria", "security", "findings"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        true // it only records the answer
    }
    fn run(&self, input: &Value, _ctx: &ToolCtx) -> ToolOutput {
        match ig::validate_verdict(input, &self.criteria, &*self.evidence_ok) {
            Ok(v) => {
                *self.verdict.lock().unwrap() = Some(v);
                ToolOutput::ok("Verdict recorded. End your turn now.")
            }
            Err(problems) => ToolOutput::err(format!(
                "The verdict was not recorded:\n- {}\nFix these and call review_verdict again.",
                problems.join("\n- ")
            )),
        }
    }
}

/// What the reviewer gave.
pub struct ReviewerOutcome {
    pub verdict: Verdict,
    /// input (with cache reads) and output tokens
    pub tokens: (u64, u64),
}

/// Runs the Co-Dev reviewer on review `r` (its candidate checked out in `dir`): read-only tools
/// rooted there and `review_verdict`. When it ends its turn without a verdict it is asked once
/// more; still none is an error.
#[allow(clippy::too_many_arguments)]
pub fn run_reviewer(
    provider: Arc<dyn Provider>,
    model: &str,
    lang: ReplyLang,
    dir: &Path,
    root: &str,
    r: &Review,
    brief: &str,
    cancel: Arc<AtomicBool>,
    progress: &dyn Fn(Value),
) -> Result<ReviewerOutcome, String> {
    let verdict_tool = ReviewVerdictTool::for_review(root, r);
    let slot = verdict_tool.verdict.clone();
    let mut tools: Vec<Arc<dyn Tool>> = coding_tools(&ToolsetOptions::default())
        .into_iter()
        .filter(|t| t.read_only() && READ_TOOLS.contains(&t.name()))
        .collect();
    tools.push(Arc::new(verdict_tool));
    let allowed: Vec<String> = tools.iter().map(|t| t.name().to_string()).collect();
    let mut cfg = AgentConfig::new(model.to_string());
    // R1: finding defects takes more reading than checking criteria
    cfg.effort = Effort::High;
    cfg.max_iterations = REVIEWER_ITERATIONS;
    cfg.system = vec![SystemBlock {
        text: format!("{REVIEWER_BRIEF} {}", lang.reply_rule()),
        cache: true,
    }];
    let agent = Agent::new(
        provider,
        tools,
        cfg,
        ToolCtx {
            root: dir.to_path_buf(),
            cancel: cancel.clone(),
        },
    );
    let mut t = Transcript::new();
    let mut tokens = (0u64, 0u64);
    let mut first = Some(Message::user_text(brief));
    for _ in 0..2 {
        let msg = match first.take() {
            Some(m) => m,
            None => Message::user_text(
                "You ended without a verdict. Call review_verdict now, with every criterion.",
            ),
        };
        // `turn` is the running total of this run: the last one counts
        let mut used = (0u64, 0u64);
        let res = agent.run_turn(
            &mut t,
            Some(msg),
            &mut |e| match e {
                AgentEvent::Usage { turn, .. } => {
                    used = (
                        turn.input_tokens + turn.cache_read_input_tokens,
                        turn.output_tokens,
                    );
                }
                AgentEvent::ToolStart { name, .. } => {
                    progress(json!({"stage": "reviewer-tool", "tool": name}))
                }
                _ => {}
            },
            // only the read-only tools and the verdict exist; anything else is refused
            &mut |call| {
                if allowed.iter().any(|n| n == &call.name) {
                    Decision::Allow
                } else {
                    Decision::Deny(DeniedBy::Rule, "the reviewer only reads".into())
                }
            },
        );
        tokens = (tokens.0 + used.0, tokens.1 + used.1);
        if cancel.load(Ordering::SeqCst) {
            return Err("cancelled".into());
        }
        match res {
            Err(e) => return Err(format!("the reviewer failed: {e}")),
            Ok(tutor_agent::TurnOutcome::Refused { .. }) => {
                return Err("the model refused to review".into())
            }
            Ok(_) => {}
        }
        if let Some(v) = slot.lock().unwrap().take() {
            return Ok(ReviewerOutcome { verdict: v, tokens });
        }
    }
    Err("the reviewer ended without a verdict".into())
}
