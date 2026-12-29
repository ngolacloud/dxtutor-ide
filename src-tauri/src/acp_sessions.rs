//! The conversations with the agents of the person's account, so they can be taken up again (ADR-0010 A7): which agent,
//! its own session id, the folder and the first words. The conversation itself stays with the agent's program: resuming
//! asks it to load the session, and what it replays is the history shown ([`Replay`]).
//!
//! The list is the person's (`<config>/acp-sessions.json`, 0600), never a project's. Only the conversations of a folder
//! are kept: one that works on an issue starts again from the Project.

use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tutor_agent::redact::Redactor;
use tutor_agent::session::HistoryItem;

/// What separates what dxtutor tells the agent from what the person wrote (`acpIdeContext` in the page ends with it).
pub const REQUEST: &str = "The person's request:";
const KEEP: usize = 200;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Saved {
    pub agent: String,
    /// the agent's own session id
    pub session: String,
    pub root: String,
    pub title: String,
    pub messages: usize,
    pub created: u64,
    pub updated: u64,
    /// ADR-0010 A9: what it is for ([`crate::acp_tools::SCOPES`]): taken up again, it keeps its tools
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub scopes: Vec<String>,
}

/// One line of the page's list; `id` is what a start with `resume` takes.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Listed {
    pub id: String,
    pub label: String,
    #[serde(flatten)]
    pub saved: Saved,
}

static STORE: OnceLock<PathBuf> = OnceLock::new();
static WRITE: Mutex<()> = Mutex::new(());

pub fn set_store(file: PathBuf) {
    let _ = STORE.set(file);
}

fn load(file: &Path) -> Result<Vec<Saved>, String> {
    match std::fs::read_to_string(file) {
        Ok(s) => serde_json::from_str(&s).map_err(|e| format!("{}: {e}", file.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(vec![]),
        Err(e) => Err(format!("{}: {e}", file.display())),
    }
}

/// A turn of `session` ended: its line is made (the title is the start of `text`, masked) or brought up to date. A file
/// that cannot be read is left as it is.
pub fn note_in(
    file: &Path,
    (agent, session, root): (&str, &str, &str),
    scopes: &[String],
    text: &str,
    now: u64,
    redactor: &Redactor,
) -> Result<(), String> {
    let _one = WRITE.lock().unwrap_or_else(|e| e.into_inner());
    let mut all = load(file)?;
    match all
        .iter_mut()
        .find(|s| s.agent == agent && s.session == session)
    {
        Some(s) => {
            s.messages += 1;
            s.updated = now;
        }
        None => all.push(Saved {
            agent: agent.into(),
            session: session.into(),
            root: root.into(),
            title: redactor
                .mask(persons(text))
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .chars()
                .take(120)
                .collect(),
            messages: 1,
            created: now,
            updated: now,
            scopes: scopes.to_vec(),
        }),
    }
    all.sort_by_key(|s| std::cmp::Reverse(s.updated));
    all.truncate(KEEP);
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let tmp = file.with_extension("json.tmp");
    crate::grants::write_private(
        &tmp,
        &serde_json::to_string_pretty(&all).map_err(|e| e.to_string())?,
    )?;
    std::fs::rename(&tmp, file).map_err(|e| e.to_string())
}

pub fn note(
    (agent, session): (&str, &str),
    root: &Path,
    scopes: &[String],
    text: &str,
) -> Result<(), String> {
    let Some(file) = STORE.get() else {
        return Ok(());
    };
    let root = root.display().to_string();
    let redactor = crate::place::Place {
        root: root.clone(),
        board: root.clone(),
    }
    .redactor();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    note_in(file, (agent, session, &root), scopes, text, now, &redactor)
}

fn id_of(s: &Saved) -> String {
    format!("acp:{}:{}", s.agent, s.session)
}

/// The conversations of `root`, the latest first.
pub fn list_in(file: &Path, root: &Path) -> Result<Vec<Listed>, String> {
    let root = canonical(root);
    Ok(load(file)?
        .into_iter()
        .filter(|s| s.root == root)
        .filter_map(|saved| {
            // an agent that left the catalogue cannot be started
            let label = crate::agents::spec(&saved.agent).ok()?.label.to_string();
            Some(Listed {
                id: id_of(&saved),
                label,
                saved,
            })
        })
        .collect())
}

pub fn list(root: &Path) -> Result<Vec<Listed>, String> {
    STORE.get().map_or(Ok(vec![]), |f| list_in(f, root))
}

/// The listed conversation `id`, to take up again: only one dxtutor kept, of this agent and this folder.
pub fn find(id: &str, agent: &str, root: &Path) -> Result<Saved, String> {
    list(root)?
        .into_iter()
        .find(|l| l.id == id && l.saved.agent == agent)
        .map(|l| l.saved)
        .ok_or_else(|| "esta conversa já não está na lista desta pasta".into())
}

fn canonical(root: &Path) -> String {
    root.canonicalize()
        .unwrap_or_else(|_| root.to_path_buf())
        .display()
        .to_string()
}

/// What the person wrote in a prompt dxtutor sent (without the IDE's context and notes).
pub fn persons(text: &str) -> &str {
    let mut t = text.trim();
    while t.starts_with("[dxtutor]") {
        match t.split_once(REQUEST) {
            Some((_, rest)) => t = rest.trim(),
            None => break,
        }
    }
    t
}

/// The history an agent replays when it loads a session, as the conversation shows it.
#[derive(Default)]
pub struct Replay {
    items: Vec<HistoryItem>,
    /// the message the last text belongs to, when the agent names it
    message: Value,
}

impl Replay {
    pub fn update(&mut self, u: &Value) {
        let (role, text) = match u["sessionUpdate"].as_str() {
            Some("user_message_chunk") => ("user", &u["content"]),
            Some("agent_message_chunk") => ("assistant", &u["content"]),
            Some("tool_call") => {
                let name = u["title"].as_str().or(u["kind"].as_str()).unwrap_or("tool");
                self.item("assistant").tools.push(name.to_string());
                self.message = Value::Null;
                return;
            }
            _ => return,
        };
        let text = match text["type"].as_str() {
            Some("text") => text["text"].as_str().unwrap_or(""),
            Some("image") => "🖼",
            _ => return,
        };
        let same = self.message == u["messageId"] && !u["messageId"].is_null();
        let had_tools = role == "assistant" && self.message.is_null();
        self.message = u["messageId"].clone();
        let item = self.item(role);
        // another message of the same side is another paragraph; the pieces of one are not
        if !item.text.is_empty() && !same && (had_tools || role == "user") {
            item.text.push_str("\n\n");
        }
        item.text.push_str(text);
    }

    fn item(&mut self, role: &str) -> &mut HistoryItem {
        if self.items.last().is_none_or(|i| i.role != role) {
            self.items.push(HistoryItem {
                role: role.into(),
                text: String::new(),
                tools: vec![],
            });
        }
        self.items.last_mut().expect("just pushed")
    }

    /// The conversation, without what dxtutor said to the agent.
    pub fn history(self) -> Vec<HistoryItem> {
        self.items
            .into_iter()
            .filter(|i| !(i.role == "user" && i.text.starts_with("[harness]")))
            .map(|mut i| {
                if i.role == "user" {
                    i.text = persons(&i.text).to_string();
                }
                i
            })
            .filter(|i| !i.text.is_empty() || !i.tools.is_empty())
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_conversation_is_kept_with_its_first_words_and_only_for_its_folder() {
        let d = tempfile::tempdir().unwrap();
        let f = d.path().join("cfg").join("acp-sessions.json");
        let root = canonical(d.path());
        let r = Redactor::default();
        let say = |s: &str, t: &str, at| {
            note_in(&f, ("codex-cli", s, &root), &["debug".into()], t, at, &r)
        };
        say(
            "s1",
            &format!("[dxtutor] You are…\n\n{REQUEST}\nfix  the\nbug"),
            1,
        )
        .unwrap();
        say("s2", "another", 2).unwrap();
        say("s1", "and now this", 3).unwrap();
        let l = list_in(&f, d.path()).unwrap();
        assert_eq!(
            l.iter()
                .map(|x| (x.id.as_str(), x.saved.title.as_str(), x.saved.messages))
                .collect::<Vec<_>>(),
            [
                ("acp:codex-cli:s1", "fix the bug", 2),
                ("acp:codex-cli:s2", "another", 1)
            ]
        );
        assert_eq!(l[0].saved.scopes, ["debug"]);
        assert!(list_in(&f, Path::new("/")).unwrap().is_empty());
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(&f).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        // a file that cannot be read is never replaced
        std::fs::write(&f, "{ not json").unwrap();
        assert!(say("s3", "x", 4).is_err());
        assert_eq!(std::fs::read_to_string(&f).unwrap(), "{ not json");
    }

    #[test]
    fn the_replay_is_the_conversation_without_what_dxtutor_told_the_agent() {
        let mut r = Replay::default();
        let text =
            |k: &str, t: &str| json!({"sessionUpdate": k, "content": {"type": "text", "text": t}});
        for u in [
            text(
                "user_message_chunk",
                &format!("[dxtutor] Your shell…\n\n{REQUEST}\n[dxtutor] You are…\n{REQUEST}\nolá"),
            ),
            text("agent_thought_chunk", "hmm"),
            text("agent_message_chunk", "Vou "),
            json!({"sessionUpdate": "tool_call", "toolCallId": "t", "title": "Read a.rs"}),
            text("agent_message_chunk", "Feito."),
            text(
                "user_message_chunk",
                "[harness] A verificação final do turno falhou",
            ),
            text("agent_message_chunk", "Corrigido."),
        ] {
            r.update(&u);
        }
        let h = r.history();
        assert_eq!((h[0].role.as_str(), h[0].text.as_str()), ("user", "olá"));
        assert_eq!(h[1].text, "Vou \n\nFeito.");
        assert_eq!(h[1].tools, ["Read a.rs"]);
        assert_eq!((h.len(), h[2].text.as_str()), (3, "Corrigido."));
    }
}
