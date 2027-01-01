//! H7 — MCP elicitation in the desktop app: a server of a Co-Dev session asks the person for values in the middle
//! of a tool call; the form is shown in the window and the answer goes back to the server.
//!
//! The [`elicitor`] of a session emits `codev-agent://elicit` `{session, request, server, message, fields}` and waits
//! (≤ [`WAIT`]; nothing = `cancel`) for `codev_agent_elicit_reply`. The reply is checked HERE against the form
//! (`tutor_agent::mcp::elicit::validate`): an answer that does not fit is refused with the reason and the form stays
//! open. Cancelling or closing the session cancels its open forms. Each decision goes to the audit log (feature
//! `mcp`, `elicit.accept|decline|cancel`, the server and the NAMES of the fields — never the values, which went only
//! to the server).

use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, LazyLock, Mutex, OnceLock};
use std::time::Duration;

use serde_json::{json, Value};
use tutor_agent::mcp::elicit::{self, Answer, Elicitor, Request};

/// How long a form waits for the person.
pub const WAIT: Duration = Duration::from_secs(600);

/// How long a question of an agent of the person's account waits: like its permissions, until they answer or stop
/// the turn (a day, so a forgotten one does not hold a thread for ever).
pub const WAIT_AGENT: Duration = Duration::from_secs(24 * 3600);

/// The session of an ACP run, as the Co-Dev panel names it (`acpSession` in `domain/acp-engine.ts`).
pub fn acp_session(run: &str) -> String {
    format!("codev-acp:{run}")
}

struct Open {
    tx: Sender<Answer>,
    req: Request,
    session: Option<String>,
}

static OPEN: LazyLock<Mutex<HashMap<String, Open>>> = LazyLock::new(Default::default);
static SEQ: AtomicU64 = AtomicU64::new(0);

/// How the elicitor shows a form (the window's event).
pub type Show = Arc<dyn Fn(Value) + Send + Sync>;

/// The elicitor of a session: shows the form and waits for the person (or `wait`).
pub fn elicitor(show: Show, session: Arc<OnceLock<String>>, wait: Duration) -> Elicitor {
    Arc::new(move |req: &Request| {
        let id = format!(
            "el-{}-{}",
            std::process::id(),
            SEQ.fetch_add(1, Ordering::Relaxed)
        );
        let (tx, rx) = channel();
        let sid = session.get().cloned();
        OPEN.lock().unwrap().insert(
            id.clone(),
            Open {
                tx,
                req: req.clone(),
                session: sid.clone(),
            },
        );
        show(json!({
            "session": sid,
            "request": id,
            "server": req.server,
            "message": req.message,
            "fields": req.fields,
        }));
        let answer = rx.recv_timeout(wait).unwrap_or(Answer::Cancel);
        OPEN.lock().unwrap().remove(&id);
        answer
    })
}

/// What the person answered, for the audit log: the action and the server, with the field names.
#[derive(Debug, Clone, PartialEq)]
pub struct Decided {
    pub action: &'static str,
    pub server: String,
    pub fields: Vec<String>,
    /// an agent of the person's account asked (an ACP run), not an MCP server
    pub agent: bool,
}

/// The person answers the form `id`: `accept` with `content` (checked against the form: an answer that does not fit
/// is refused and the form stays open), `decline` or `cancel`. `Ok(None)` when no form waits (answered, timed out).
pub fn reply(id: &str, action: &str, content: Option<&Value>) -> Result<Option<Decided>, String> {
    let mut open = OPEN.lock().unwrap();
    let Some(o) = open.get(id) else {
        return Ok(None);
    };
    let answer = match action {
        "accept" => Answer::Accept(elicit::validate(&o.req, content.unwrap_or(&Value::Null))?),
        "decline" => Answer::Decline,
        "cancel" => Answer::Cancel,
        other => return Err(crate::agents::text::unknown_action(other)),
    };
    let fields = match &answer {
        Answer::Accept(c) => c.keys().cloned().collect(),
        _ => vec![],
    };
    let o = open.remove(id).expect("checked above");
    let _ = o.tx.send(answer);
    Ok(Some(Decided {
        action: match action {
            "accept" => "accept",
            "decline" => "decline",
            _ => "cancel",
        },
        server: o.req.server,
        fields,
        agent: o.session.is_some_and(|s| s.starts_with(&acp_session(""))),
    }))
}

/// The session stopped (cancelled, closed): its open forms are cancelled.
pub fn cancel_session(session: &str) {
    let mut open = OPEN.lock().unwrap();
    let ids: Vec<String> = open
        .iter()
        .filter(|(_, o)| o.session.as_deref() == Some(session))
        .map(|(k, _)| k.clone())
        .collect();
    for id in ids {
        if let Some(o) = open.remove(&id) {
            let _ = o.tx.send(Answer::Cancel);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn req() -> Request {
        elicit::parse(
            "crm",
            &json!({"message": "Which plan?", "requestedSchema": {"type": "object",
                "properties": {"plan": {"type": "string", "enum": ["free", "pro"]}, "seats": {"type": "integer"}},
                "required": ["plan"]}}),
        )
        .unwrap()
    }

    /// Runs the elicitor in a thread and returns the form it showed and a handle to its answer.
    fn ask(session: &str, wait: Duration) -> (Value, std::thread::JoinHandle<Answer>) {
        let (stx, srx) = channel();
        let sid: Arc<OnceLock<String>> = Default::default();
        let _ = sid.set(session.into());
        let el = elicitor(
            Arc::new(move |v| {
                let _ = stx.send(v);
            }),
            sid,
            wait,
        );
        let h = std::thread::spawn(move || el(&req()));
        (srx.recv_timeout(Duration::from_secs(5)).unwrap(), h)
    }

    #[test]
    fn the_form_waits_for_an_answer_that_fits() {
        let (shown, h) = ask("s1", WAIT);
        assert_eq!(shown["session"], "s1");
        assert_eq!(shown["server"], "crm");
        assert_eq!(shown["fields"][0]["name"], "plan");
        let id = shown["request"].as_str().unwrap();
        // an answer that does not fit: refused, the form stays open
        let e = reply(id, "accept", Some(&json!({"plan": "gold"}))).unwrap_err();
        assert!(e.contains("choices"));
        let d = reply(id, "accept", Some(&json!({"plan": "pro", "seats": 2})))
            .unwrap()
            .unwrap();
        assert_eq!(d.action, "accept");
        assert_eq!(d.fields, ["plan", "seats"]);
        match h.join().unwrap() {
            Answer::Accept(c) => assert_eq!(c["plan"], "pro"),
            other => panic!("{other:?}"),
        }
        // answered: nothing waits any more
        assert_eq!(reply(id, "decline", None).unwrap(), None);
    }

    #[test]
    fn decline_cancel_timeout_and_a_stopped_session() {
        let (shown, h) = ask("s2", WAIT);
        let id = shown["request"].as_str().unwrap();
        assert!(reply(id, "maybe", None).is_err());
        assert_eq!(
            reply(id, "decline", None).unwrap().unwrap().action,
            "decline"
        );
        assert_eq!(h.join().unwrap(), Answer::Decline);
        let (_, h) = ask("s3", Duration::from_millis(100));
        assert_eq!(h.join().unwrap(), Answer::Cancel);
        let (shown, h) = ask("s4", WAIT);
        cancel_session("other");
        assert!(OPEN
            .lock()
            .unwrap()
            .contains_key(shown["request"].as_str().unwrap()));
        cancel_session("s4");
        assert_eq!(h.join().unwrap(), Answer::Cancel);
    }
}
