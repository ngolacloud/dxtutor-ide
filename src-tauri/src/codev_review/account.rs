//! ADR-0010 G2c: the independent reviewer on an agent of the person's account (ACP), in place of the model with an
//! API key. The same review: the same brief, the same candidate checked out in the temporary worktree, the same
//! verdict checked by [`ReviewVerdictTool`] against the candidate before it is kept. What differs:
//! - the agent only reads: the host refuses every write and every permission itself, audited (`acp_host`
//!   `read_only`), and the evidence is checked against the candidate's commit, never the worktree's files;
//! - the agent has no `review_verdict` tool: it ends its answer with the verdict as one ```json block holding
//!   exactly that tool's input; a verdict that does not pass the checks goes back to it with the problems, as the
//!   tool's refusal goes back to the model;
//! - its usage counts on the person's plan: dxtutor reads no tokens (0 / 0 in the review);
//! - only a review a person asked for (its approval shows the agent's exact command); the autonomy of phase 5 keeps
//!   the model with an API key.

use super::*;

/// How many answers the agent may give before the review fails without a verdict.
const ATTEMPTS: usize = 3;

/// One question to the reviewer and its whole answer (the text of its turn).
pub trait Conversation {
    fn ask(&mut self, text: &str) -> Result<String, String>;
}

/// The reviewer on an agent of the person's account: its catalogue id and the exact line the approval showed.
#[derive(Debug, Clone, PartialEq)]
pub struct Account {
    pub agent: String,
    pub line: String,
}

impl Account {
    /// `agent`'s reviewer, with the line of its entry point now (`Err`: not installed, not in the catalogue).
    pub fn of(agent: &str) -> Result<Account, String> {
        let agent = agent.trim();
        Ok(Account {
            agent: agent.to_string(),
            line: crate::acp_host::reviewer_line(agent)?,
        })
    }

    /// What the review keeps as its reviewer.
    pub fn label(&self) -> String {
        format!("acp:{}", self.agent)
    }
}

/// The line the approval of a review adds for the reviewer on an agent of the account.
pub fn plan_line(a: &Account) -> String {
    format!("reviewer (an agent of your account, read-only): {}", a.line)
}

/// The first message: the reviewer's brief, how to answer without the tool, and the review itself.
pub fn first_message(r: &Review, brief: &str, lang: ReplyLang) -> String {
    let schema = ReviewVerdictTool::for_review(".", r).input_schema();
    format!(
        "{REVIEWER_BRIEF} {}\n\nHere you have no review_verdict tool, and you cannot change files or run commands \
(they are refused). End your answer with the verdict as ONE ```json block holding exactly what review_verdict \
would receive, with this schema:\n{}\n\n{brief}",
        lang.reply_rule(),
        serde_json::to_string(&schema).unwrap_or_default()
    )
}

/// The verdict in an answer: the last ```json block (or the whole answer when it is one JSON object).
pub fn verdict_json(reply: &str) -> Option<Value> {
    let mut found = None;
    let mut rest = reply;
    while let Some(i) = rest.find("```json") {
        let after = &rest[i + 7..];
        let Some(end) = after.find("```") else { break };
        found = Some(after[..end].trim().to_string());
        rest = &after[end + 3..];
    }
    let text = found.unwrap_or_else(|| reply.trim().to_string());
    serde_json::from_str::<Value>(&text)
        .ok()
        .filter(Value::is_object)
}

/// Asks `conv` for the verdict on review `r` (evidence checked against its candidate in `root`'s repository): a
/// missing or wrong verdict is asked again with the reason, at most [`ATTEMPTS`] answers in all.
pub fn review_by(
    conv: &mut dyn Conversation,
    root: &str,
    r: &Review,
    brief: &str,
    lang: ReplyLang,
    cancel: &Arc<AtomicBool>,
) -> Result<Verdict, String> {
    let tool = ReviewVerdictTool::for_review(root, r);
    let ctx = ToolCtx {
        root: PathBuf::from(root),
        cancel: cancel.clone(),
    };
    let mut msg = first_message(r, brief, lang);
    for _ in 0..ATTEMPTS {
        let reply = conv.ask(&msg)?;
        if cancel.load(Ordering::SeqCst) {
            return Err("cancelled".into());
        }
        msg = match verdict_json(&reply) {
            None => "You ended without the verdict. Answer now with the verdict as one ```json block, with \
every criterion, the security list and the findings."
                .into(),
            Some(v) => {
                let out = tool.run(&v, &ctx);
                if let Some(v) = tool.verdict.lock().unwrap().take() {
                    return Ok(v);
                }
                format!(
                    "{}\nAnswer again with the corrected verdict as one ```json block.",
                    out.content.replace("call review_verdict again", "answer again")
                )
            }
        };
    }
    Err("the reviewer ended without a verdict".into())
}

/// The reviewer's conversation with an ACP agent that only reads, in the candidate's worktree.
pub struct AcpConversation {
    run: String,
    text: Arc<Mutex<String>>,
    cancel: Arc<AtomicBool>,
}

impl AcpConversation {
    /// Starts `a` in `dir` (audited in `board`, the Project store in `data`); the tools it uses go to `progress`.
    pub fn start(
        a: &Account,
        dir: &Path,
        board: &Path,
        data: Option<&Path>,
        cancel: Arc<AtomicBool>,
        progress: Emit,
    ) -> Result<Self, String> {
        let text: Arc<Mutex<String>> = Arc::default();
        let t = text.clone();
        let emit: crate::acp_host::Emit = Arc::new(move |v: Value| {
            if v["kind"] != "update" {
                return;
            }
            let u = &v["update"];
            match u["sessionUpdate"].as_str() {
                Some("agent_message_chunk") => {
                    if let Some(s) = u["content"]["text"].as_str() {
                        t.lock().unwrap().push_str(s);
                    }
                }
                Some("tool_call") => progress(json!({
                    "stage": "reviewer-tool",
                    "tool": u["title"].as_str().unwrap_or("tool"),
                })),
                _ => {}
            }
        });
        let started = crate::acp_host::start_reviewer(&a.agent, dir, board, data, &a.line, emit)?;
        Ok(AcpConversation {
            run: started.run,
            text,
            cancel,
        })
    }
}

impl Conversation for AcpConversation {
    fn ask(&mut self, text: &str) -> Result<String, String> {
        self.text.lock().unwrap().clear();
        // a cancelled review stops the agent's turn
        let done = Arc::new(AtomicBool::new(false));
        let (d, c, run) = (done.clone(), self.cancel.clone(), self.run.clone());
        let watch = std::thread::spawn(move || {
            while !d.load(Ordering::SeqCst) {
                if c.load(Ordering::SeqCst) {
                    let _ = crate::acp_host::cancel(&run);
                    return;
                }
                std::thread::sleep(Duration::from_millis(100));
            }
        });
        let res = crate::acp_host::prompt(&self.run, text);
        done.store(true, Ordering::SeqCst);
        let _ = watch.join();
        match res?.as_str() {
            "refusal" => Err("the agent refused to review".into()),
            _ => Ok(std::mem::take(&mut *self.text.lock().unwrap())),
        }
    }
}

impl Drop for AcpConversation {
    fn drop(&mut self) {
        let _ = crate::acp_host::stop_keeping(&self.run, false);
    }
}

/// Runs the reviewer on `a` for review `r` (its candidate in `dir`).
#[allow(clippy::too_many_arguments)]
pub fn run_account_reviewer(
    a: &Account,
    dir: &Path,
    board: &Path,
    data: Option<&Path>,
    root: &str,
    r: &Review,
    brief: &str,
    lang: ReplyLang,
    cancel: Arc<AtomicBool>,
    progress: Emit,
) -> Result<ReviewerOutcome, String> {
    let mut conv = AcpConversation::start(a, dir, board, data, cancel.clone(), progress)?;
    let verdict = review_by(&mut conv, root, r, brief, lang, &cancel)?;
    Ok(ReviewerOutcome {
        verdict,
        tokens: (0, 0),
    })
}
