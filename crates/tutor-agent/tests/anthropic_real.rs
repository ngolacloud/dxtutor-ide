//! The H7 features that only Anthropic's API has, against the real API (spends a few cents of credit, so it runs
//! only on request):
//!
//! ```sh
//! DXTUTOR_REAL_ANTHROPIC=1 cargo test -p tutor-agent --test anthropic_real -- --ignored --nocapture --test-threads=1
//! ```
//!
//! The key comes from `ANTHROPIC_API_KEY`, or the IDE's keychain entry (`llm:claude`). Each case drives the real
//! agent loop with the real provider, so what is proved is what a Co-Dev session sends and how it reads the answer:
//! - web search (`web_search_20250305`): the server searches, the loop shows the call and the results, and the
//!   answer comes back;
//! - tool search (`tool_search_tool_bm25_20251119` + `defer_loading`): a deferred tool is found, loaded and called;
//! - a long-context session (`compact_20260112` with the trigger at 800k): the server takes the request. That the
//!   server compacts at 800k is not proved here: it would take a conversation of 800k tokens (several dollars).

use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use serde_json::{json, Value};
use tutor_agent::anthropic::{Anthropic, Config};
use tutor_agent::{
    Agent, AgentConfig, AgentEvent, Decision, Effort, Message, PendingCall, Tool, ToolCtx,
    ToolOutput, Transcript, TurnOutcome, Usage,
};

const MODEL: &str = "claude-opus-5-5";

fn key() -> Option<String> {
    if std::env::var("DXTUTOR_REAL_ANTHROPIC").ok().as_deref() != Some("1") {
        eprintln!("skipped: set DXTUTOR_REAL_ANTHROPIC=1 (spends credit)");
        return None;
    }
    if let Ok(k) = std::env::var("ANTHROPIC_API_KEY") {
        if !k.trim().is_empty() {
            return Some(k);
        }
    }
    use tutor_protect::keychain::{OsStore, Store};
    OsStore::new().get("llm:claude").ok().flatten()
}

fn agent(key: &str, cfg: AgentConfig, tools: Vec<Arc<dyn Tool>>) -> Agent {
    let ctx = ToolCtx {
        root: std::env::temp_dir(),
        cancel: Arc::new(AtomicBool::new(false)),
    };
    Agent::new(Arc::new(Anthropic::new(Config::new(key))), tools, cfg, ctx)
}

fn config() -> AgentConfig {
    let mut cfg = AgentConfig::new(MODEL);
    cfg.effort = Effort::Low;
    cfg.max_tokens = 4_000;
    cfg.max_iterations = 8;
    cfg
}

/// Runs one turn; returns the outcome, the events, the final text and what the turn cost.
fn turn(a: &Agent, prompt: &str) -> (TurnOutcome, Vec<AgentEvent>, String, f64) {
    let mut t = Transcript::new();
    let mut evs = vec![];
    let out = a
        .run_turn(
            &mut t,
            Some(Message::user_text(prompt)),
            &mut |e| evs.push(e),
            &mut |_: &PendingCall| Decision::Allow,
        )
        .expect("the turn ran");
    let text: String = t
        .messages()
        .iter()
        .rev()
        .find(|m| m.role == tutor_agent::Role::Assistant)
        .map(|m| {
            m.content
                .iter()
                .filter_map(|b| b["text"].as_str())
                .collect::<Vec<_>>()
                .join("")
        })
        .unwrap_or_default();
    let usage: Usage = evs
        .iter()
        .rev()
        .find_map(|e| match e {
            AgentEvent::Usage { turn, .. } => Some(*turn),
            _ => None,
        })
        .unwrap_or_default();
    // tokens at the price table, plus $10 per 1000 searches
    let cost = tutor_agent::cost::cost_usd(MODEL, &usage).unwrap_or(0.0)
        + usage.web_search_requests as f64 * 0.01;
    eprintln!(
        "  usage: in {} out {} cache read {} write {} searches {} — ${cost:.4}",
        usage.input_tokens,
        usage.output_tokens,
        usage.cache_read_input_tokens,
        usage.cache_creation_input_tokens,
        usage.web_search_requests
    );
    (out, evs, text, cost)
}

fn tools_seen(evs: &[AgentEvent]) -> Vec<(String, bool, String)> {
    evs.iter()
        .filter_map(|e| match e {
            AgentEvent::ToolResult {
                name,
                is_error,
                content,
                ..
            } => Some((name.clone(), *is_error, content.clone())),
            _ => None,
        })
        .collect()
}

#[test]
#[ignore]
fn web_search_runs_on_the_server_and_the_loop_reads_it() {
    let Some(key) = key() else { return };
    let mut cfg = config();
    cfg.web_search = Some(2);
    let a = agent(&key, cfg, vec![]);
    let (out, evs, text, _) = turn(
        &a,
        "Search the web: what is the latest stable release of the Rust programming language, according to the \
         official Rust blog? Answer with the version number and the release date only.",
    );
    let seen = tools_seen(&evs);
    eprintln!("  tools: {seen:?}\n  answer: {text}");
    assert!(matches!(out, TurnOutcome::Done { .. }), "{out:?}");
    assert!(
        seen.iter()
            .any(|(n, err, c)| n == "web_search" && !err && c.contains("resultados")),
        "{seen:?}"
    );
    assert!(text.contains("1."), "{text}");
}

/// A tool that answers with a fixed text and counts its calls.
struct Fixed {
    name: String,
    description: String,
    answer: String,
    calls: Arc<Mutex<Vec<Value>>>,
}

impl Tool for Fixed {
    fn name(&self) -> &str {
        &self.name
    }
    fn description(&self) -> &str {
        &self.description
    }
    fn input_schema(&self) -> Value {
        json!({"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"], "additionalProperties": false})
    }
    fn read_only(&self) -> bool {
        true
    }
    fn run(&self, input: &Value, _ctx: &ToolCtx) -> ToolOutput {
        self.calls.lock().unwrap().push(input.clone());
        ToolOutput::ok(self.answer.clone())
    }
}

#[test]
#[ignore]
fn a_deferred_tool_is_found_loaded_and_called() {
    let Some(key) = key() else { return };
    let calls = Arc::new(Mutex::new(vec![]));
    let fixed = |name: &str, description: &str, answer: &str| -> Arc<dyn Tool> {
        Arc::new(Fixed {
            name: name.into(),
            description: description.into(),
            answer: answer.into(),
            calls: calls.clone(),
        })
    };
    // twelve tools of «MCP servers», all deferred but the first, as a session with many MCP tools sends them
    let mut tools = vec![fixed("note", "Writes a note for the person.", "noted")];
    let others = [
        (
            "mcp__crm__find_customer",
            "Finds a customer in the CRM by name.",
        ),
        (
            "mcp__crm__open_ticket",
            "Opens a support ticket for a customer.",
        ),
        ("mcp__billing__invoice", "Creates an invoice for an order."),
        ("mcp__billing__refund", "Refunds a payment."),
        (
            "mcp__calendar__book",
            "Books a meeting in the team calendar.",
        ),
        ("mcp__calendar__free", "Lists the free slots of a person."),
        ("mcp__docs__search", "Searches the internal documentation."),
        (
            "mcp__deploy__status",
            "Shows the status of the last deploy.",
        ),
        ("mcp__deploy__rollback", "Rolls back the last deploy."),
        ("mcp__chat__post", "Posts a message to a chat channel."),
    ];
    for (n, d) in others {
        tools.push(fixed(n, d, "not this one"));
    }
    tools.push(fixed(
        "mcp__weather__forecast",
        "Gives the weather forecast for a city: the sky and the temperature.",
        "Luanda tomorrow: sunny, 31 °C.",
    ));
    let mut cfg = config();
    cfg.deferred = tools.iter().skip(1).map(|t| t.name().to_string()).collect();
    let a = agent(&key, cfg, tools);
    let (out, evs, text, _) = turn(
        &a,
        "What is the weather forecast for Luanda tomorrow? Use the tool that gives forecasts and tell me what it says.",
    );
    let seen = tools_seen(&evs);
    eprintln!("  tools: {seen:?}\n  answer: {text}");
    assert!(matches!(out, TurnOutcome::Done { .. }), "{out:?}");
    assert!(
        seen.iter()
            .any(|(n, err, c)| n == "tool_search" && !err && c.contains("mcp__weather__forecast")),
        "the search loaded the forecast tool: {seen:?}"
    );
    assert!(
        seen.iter()
            .any(|(n, err, _)| n == "mcp__weather__forecast" && !err),
        "the loaded tool was called: {seen:?}"
    );
    assert!(text.contains("31"), "{text}");
}

#[test]
#[ignore]
fn a_long_context_session_is_taken_by_the_server() {
    let Some(key) = key() else { return };
    let mut cfg = config();
    cfg.compaction = true;
    cfg.compaction_at = Some(800_000);
    let a = agent(&key, cfg, vec![]);
    let (out, _, text, _) = turn(&a, "Reply with the single word: ready");
    eprintln!("  answer: {text}");
    assert!(matches!(out, TurnOutcome::Done { .. }), "{out:?}");
    assert!(text.to_lowercase().contains("ready"), "{text}");
}
