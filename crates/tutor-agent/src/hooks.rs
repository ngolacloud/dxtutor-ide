//! Hooks do projecto (F7): comandos de shell que correm em momentos do loop.
//!
//! `.dxtutor/hooks.json` (só corre se o humano confiou nele — [`crate::trust`]):
//! ```json
//! { "pre_tool":  [{ "match": "bash|write", "command": "./scripts/guard.sh" }],
//!   "post_tool": [{ "match": "edit|write", "command": "npx prettier --write \"$DXTUTOR_FILE\"" }],
//!   "stop":      [{ "command": "notify-send 'Co-Dev terminou'" }] }
//! ```
//! - Cada hook recebe no stdin um JSON com o evento (`event`, `tool`, `input`, e no
//!   `post_tool` também `result`/`is_error`), corre na raiz do projecto, com timeout.
//! - `pre_tool`: exit **2** bloqueia a chamada (o stderr vai ao modelo como razão); outro
//!   código ≠ 0 só gera um aviso. Corre antes de o humano ser perguntado (H5d, abaixo).
//! - `post_tool`: exit **2** acrescenta o stderr ao resultado que o modelo vê (feedback).
//! - `stop`: corre no fim de cada turno; a saída aparece como aviso.
//! - `match`: expressão regular sobre o nome da ferramenta (vazio = todas).
//!
//! H5d (docs/v2/AUDIT-harness.md §3, P2 item 10):
//! - `pre_tool` corre ANTES de o humano ser perguntado (para cada chamada válida). Com exit 0, o stdout pode
//!   ser JSON `{"decision": "allow"|"ask"|"deny", "reason": "…"}`: `deny` bloqueia como o exit 2; `ask` obriga a
//!   perguntar ao humano (mesmo no Auto); `allow` dispensa a pergunta — mas nunca uma perigosa nem uma recusa da
//!   política (`permissions::Policy::decide`).
//! - `session_start` (payload `{event, source: "new"|"resume"}`): o stdout (exit 0) entra na conversa como nota
//!   do operador no primeiro pedido.
//! - `prompt_submit` (payload `{event, prompt}`): exit 2 bloqueia o pedido (o stderr vai ao humano, nada vai ao
//!   modelo); com exit 0 o stdout segue como nota do operador junto do pedido.
//!
//! W1 (docs/v2/AUDIT-harness-2.md): com os blocos ligados, o que um `post_tool` ou um `stop` escreve nos
//! ficheiros do projecto volta pelo editor, como o de um `bash` ([`crate::bash_review`]): é reposto e proposto
//! ao humano (chamada `<id>~h<n>`, ou `stop-<n>~h<n>`), e só fica o aceite.
//!
//! H7 (paridade com o Claude Desktop, docs/v2/AUDIT-harness-2.md §3):
//! - `subagent_stop` (`match` sobre o papel; payload `{event, role, result, is_error}`): quando um sub-agente
//!   (`task`) acaba. Exit 2 junta o stderr ao relatório que o modelo recebe (como o `post_tool`).
//! - `pre_compact` (payload `{event, trigger: "auto"|"manual"}`): antes de o cliente resumir a conversa. O stdout
//!   (exit 0) junta-se às instruções do resumo (o que tem de sobreviver); exit 2 adia-a (o stderr diz porquê) —
//!   numa compactação automática o pedido segue sem ela.
//! - `notification` (payload `{event, message}`): quando o Co-Dev espera pela pessoa (uma decisão, blocos para
//!   rever). Não decide nada; corre fora do turno, sem o atrasar.
//! - `session_end` (payload `{event, reason}`): quando a conversa fecha. Não decide nada.

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::Duration;

use regex::Regex;
use serde::Deserialize;
use serde_json::{json, Value};

use crate::tool::ToolCtx;
use crate::tools::run_process_io;

pub const HOOKS_FILE: &str = ".dxtutor/hooks.json";
const TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, Deserialize)]
struct HookDef {
    #[serde(default, rename = "match")]
    matcher: String,
    command: String,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct HookFile {
    #[serde(default)]
    pre_tool: Vec<HookDef>,
    #[serde(default)]
    post_tool: Vec<HookDef>,
    #[serde(default)]
    stop: Vec<HookDef>,
    #[serde(default)]
    session_start: Vec<HookDef>,
    #[serde(default)]
    prompt_submit: Vec<HookDef>,
    #[serde(default)]
    subagent_stop: Vec<HookDef>,
    #[serde(default)]
    pre_compact: Vec<HookDef>,
    #[serde(default)]
    notification: Vec<HookDef>,
    #[serde(default)]
    session_end: Vec<HookDef>,
}

struct Compiled {
    re: Option<Regex>,
    command: String,
}

pub struct Hooks {
    root: PathBuf,
    pre: Vec<Compiled>,
    post: Vec<Compiled>,
    stop: Vec<Compiled>,
    session_start: Vec<Compiled>,
    prompt_submit: Vec<Compiled>,
    subagent_stop: Vec<Compiled>,
    pre_compact: Vec<Compiled>,
    notification: Vec<Compiled>,
    session_end: Vec<Compiled>,
    /// H1: the hooks run inside the project's OS sandbox, like the agent's commands.
    sandbox: Option<Arc<crate::os_sandbox::OsSandbox>>,
}

/// O resultado de um hook `pre_tool`.
#[derive(Debug, Clone, PartialEq)]
pub enum PreOutcome {
    /// no opinion: the policy decides
    Allow,
    Block(String),
    /// H5d: the human must decide this one (every mode)
    Ask(String),
    /// H5d: no need to ask the human (never over a dangerous ask or a refusal of the policy)
    Approve(String),
}

/// H5d: the result of the `prompt_submit` hooks.
#[derive(Debug, Clone, PartialEq)]
pub enum PromptOutcome {
    /// the request goes on, with the hooks' output (if any) as an operator note
    Allow(Option<String>),
    Block(String),
}

/// A hook's stdout as a `{decision, reason}` (exit 0), if it is one.
fn decision(stdout: &str) -> Option<(String, String)> {
    let v: Value = serde_json::from_str(stdout.trim()).ok()?;
    let d = v["decision"].as_str()?.to_ascii_lowercase();
    Some((d, v["reason"].as_str().unwrap_or_default().to_string()))
}

/// The notice of a hook that failed.
fn failed(event: &str, h: &Compiled, code: Option<i32>, err: &str) -> String {
    let code = code.map_or_else(crate::text::hook_no_code, |c| c.to_string());
    crate::text::hook_failed(event, &h.command, code, err.trim())
}

fn compile(defs: Vec<HookDef>) -> Result<Vec<Compiled>, String> {
    defs.into_iter()
        .map(|d| {
            let re = if d.matcher.trim().is_empty() || d.matcher == "*" {
                None
            } else {
                Some(
                    Regex::new(&format!("^(?:{})$", d.matcher))
                        .map_err(|e| crate::text::hook_bad_match(&d.matcher, &e))?,
                )
            };
            Ok(Compiled {
                re,
                command: d.command,
            })
        })
        .collect()
}

impl Hooks {
    /// H1: run the hooks inside the project's OS sandbox.
    pub fn sandboxed(mut self, sandbox: Option<Arc<crate::os_sandbox::OsSandbox>>) -> Self {
        self.sandbox = sandbox;
        self
    }

    /// Lê `.dxtutor/hooks.json`. `Ok(None)` se não existir.
    pub fn load(root: &Path) -> Result<Option<Self>, String> {
        let Ok(text) = std::fs::read_to_string(root.join(HOOKS_FILE)) else {
            return Ok(None);
        };
        let f: HookFile = serde_json::from_str(&text).map_err(|e| format!("{HOOKS_FILE}: {e}"))?;
        Ok(Some(Hooks {
            root: root.to_path_buf(),
            pre: compile(f.pre_tool)?,
            post: compile(f.post_tool)?,
            stop: compile(f.stop)?,
            session_start: compile(f.session_start)?,
            prompt_submit: compile(f.prompt_submit)?,
            subagent_stop: compile(f.subagent_stop)?,
            pre_compact: compile(f.pre_compact)?,
            notification: compile(f.notification)?,
            session_end: compile(f.session_end)?,
            sandbox: None,
        }))
    }

    fn run(
        &self,
        h: &Compiled,
        payload: &Value,
        file: Option<&str>,
    ) -> (Option<i32>, String, String) {
        let mut c = if cfg!(windows) {
            let mut c = Command::new("cmd");
            c.arg("/C").arg(&h.command);
            c
        } else {
            let mut c = Command::new("sh");
            c.arg("-c").arg(&h.command);
            c
        };
        c.env("DXTUTOR_EVENT", payload["event"].as_str().unwrap_or(""));
        c.env("DXTUTOR_TOOL", payload["tool"].as_str().unwrap_or(""));
        c.env("DXTUTOR_FILE", file.unwrap_or(""));
        c.env("DXTUTOR_PAYLOAD", payload.to_string());
        let ctx = ToolCtx {
            root: self.root.clone(),
            cancel: Arc::new(AtomicBool::new(false)),
        };
        // o JSON vai por stdin via ficheiro temporário (run_process não liga stdin a pipes)
        let tmp = crate::tools::unique_temp("dxtutor-hook", "json");
        let _ = std::fs::write(&tmp, payload.to_string());
        let c = match &self.sandbox {
            Some(sb) => sb.wrap(&c),
            None => c,
        };
        let r = run_process_io(c, &self.root, TIMEOUT, &ctx, std::fs::File::open(&tmp).ok());
        let _ = std::fs::remove_file(&tmp);
        (r.code, r.stdout, r.stderr)
    }

    fn matching<'a>(
        list: &'a [Compiled],
        tool: &'a str,
    ) -> impl Iterator<Item = &'a Compiled> + 'a {
        list.iter()
            .filter(move |h| h.re.as_ref().is_none_or(|re| re.is_match(tool)))
    }

    /// W1: the `post_tool` hooks that run after a call of `tool` (their commands; empty = none) — what they
    /// write goes back through the editor.
    pub fn post_commands(&self, tool: &str) -> Vec<String> {
        Self::matching(&self.post, tool)
            .map(|h| h.command.clone())
            .collect()
    }

    /// W1: the `stop` hooks' commands (empty = none).
    pub fn stop_commands(&self) -> Vec<String> {
        self.stop.iter().map(|h| h.command.clone()).collect()
    }

    /// Antes de o humano ser perguntado (H5d). Um `deny`/exit 2 ganha logo; depois um `ask` ganha a um `allow`.
    /// Devolve também avisos (hooks que falharam sem bloquear).
    pub fn pre_tool(&self, tool: &str, input: &Value) -> (PreOutcome, Vec<String>) {
        let payload = json!({ "event": "pre_tool", "tool": tool, "input": input });
        let mut notes = vec![];
        let mut verdict = PreOutcome::Allow;
        for h in Self::matching(&self.pre, tool) {
            let (code, out, err) = self.run(h, &payload, input["path"].as_str());
            match code {
                Some(0) => match decision(&out) {
                    Some((d, why)) if d == "deny" || d == "block" => {
                        return (PreOutcome::Block(why), notes)
                    }
                    Some((d, why)) if d == "ask" => verdict = PreOutcome::Ask(why),
                    Some((d, why)) if d == "allow" && verdict == PreOutcome::Allow => {
                        verdict = PreOutcome::Approve(why)
                    }
                    _ => {}
                },
                Some(2) => return (PreOutcome::Block(err.trim().to_string()), notes),
                c => notes.push(failed("pre_tool", h, c, &err)),
            }
        }
        (verdict, notes)
    }

    /// H5d: when a session starts (`new`) or is resumed (`resume`): the hooks' output for the conversation, and
    /// notices of the ones that failed.
    pub fn session_start(&self, source: &str) -> (Option<String>, Vec<String>) {
        let payload = json!({ "event": "session_start", "source": source });
        let (mut context, mut notes) = (vec![], vec![]);
        for h in &self.session_start {
            let (code, out, err) = self.run(h, &payload, None);
            match code {
                Some(0) if !out.trim().is_empty() => context.push(out.trim().to_string()),
                Some(0) => {}
                c => notes.push(failed("session_start", h, c, &err)),
            }
        }
        ((!context.is_empty()).then(|| context.join("\n\n")), notes)
    }

    /// H5d: when the person sends a request, before it reaches the model.
    pub fn prompt_submit(&self, prompt: &str) -> (PromptOutcome, Vec<String>) {
        let payload = json!({ "event": "prompt_submit", "prompt": prompt });
        let (mut context, mut notes) = (vec![], vec![]);
        for h in &self.prompt_submit {
            let (code, out, err) = self.run(h, &payload, None);
            match code {
                Some(2) => return (PromptOutcome::Block(err.trim().to_string()), notes),
                Some(0) if !out.trim().is_empty() => context.push(out.trim().to_string()),
                Some(0) => {}
                c => notes.push(failed("prompt_submit", h, c, &err)),
            }
        }
        (
            PromptOutcome::Allow((!context.is_empty()).then(|| context.join("\n\n"))),
            notes,
        )
    }

    /// Depois de uma chamada. Devolve feedback para o modelo (exit 2) e avisos.
    pub fn post_tool(
        &self,
        tool: &str,
        input: &Value,
        result: &str,
        is_error: bool,
    ) -> (Option<String>, Vec<String>) {
        let payload = json!({ "event": "post_tool", "tool": tool, "input": input, "result": result, "is_error": is_error });
        let (mut feedback, mut notes) = (vec![], vec![]);
        for h in Self::matching(&self.post, tool) {
            let (code, _out, err) = self.run(h, &payload, input["path"].as_str());
            match code {
                Some(0) => {}
                Some(2) => feedback.push(err.trim().to_string()),
                c => notes.push(failed("post_tool", h, c, &err)),
            }
        }
        ((!feedback.is_empty()).then(|| feedback.join("\n")), notes)
    }

    /// H7: a sub-agent (`task`) with the role `role` ended. Feedback for the model (exit 2) and notices.
    pub fn subagent_stop(
        &self,
        role: &str,
        result: &str,
        is_error: bool,
    ) -> (Option<String>, Vec<String>) {
        let payload = json!({ "event": "subagent_stop", "role": role, "result": result, "is_error": is_error });
        let (mut feedback, mut notes) = (vec![], vec![]);
        for h in Self::matching(&self.subagent_stop, role) {
            let (code, _out, err) = self.run(h, &payload, None);
            match code {
                Some(0) => {}
                Some(2) => feedback.push(err.trim().to_string()),
                c => notes.push(failed("subagent_stop", h, c, &err)),
            }
        }
        ((!feedback.is_empty()).then(|| feedback.join("\n")), notes)
    }

    /// H7: before the client summarizes the conversation (`trigger`: `auto` or `manual`). `Allow(Some(text))`: what
    /// the summary must keep; `Block(why)`: not now.
    pub fn pre_compact(&self, trigger: &str) -> (PromptOutcome, Vec<String>) {
        let payload = json!({ "event": "pre_compact", "trigger": trigger });
        let (mut keep, mut notes) = (vec![], vec![]);
        for h in &self.pre_compact {
            let (code, out, err) = self.run(h, &payload, None);
            match code {
                Some(2) => return (PromptOutcome::Block(err.trim().to_string()), notes),
                Some(0) if !out.trim().is_empty() => keep.push(out.trim().to_string()),
                Some(0) => {}
                c => notes.push(failed("pre_compact", h, c, &err)),
            }
        }
        (
            PromptOutcome::Allow((!keep.is_empty()).then(|| keep.join("\n\n"))),
            notes,
        )
    }

    /// H7: whether there is a `notification` hook (the host runs it off the turn's thread).
    pub fn has_notification(&self) -> bool {
        !self.notification.is_empty()
    }

    /// H7: the Co-Dev waits for the person. Notices of the hooks that failed.
    pub fn notification(&self, message: &str) -> Vec<String> {
        let payload = json!({ "event": "notification", "message": message });
        self.fire("notification", &self.notification, &payload)
    }

    /// H7: the conversation closed (`reason`). Notices of the hooks that failed.
    pub fn session_end(&self, reason: &str) -> Vec<String> {
        let payload = json!({ "event": "session_end", "reason": reason });
        self.fire("session_end", &self.session_end, &payload)
    }

    /// Runs hooks that decide nothing; only the failures are said.
    fn fire(&self, event: &str, list: &[Compiled], payload: &Value) -> Vec<String> {
        list.iter()
            .filter_map(|h| {
                let (code, _out, err) = self.run(h, payload, None);
                (code != Some(0)).then(|| failed(event, h, code, &err))
            })
            .collect()
    }

    /// No fim do turno. Devolve as linhas de saída para mostrar como aviso.
    pub fn stop(&self) -> Vec<String> {
        let payload = json!({ "event": "stop" });
        self.stop
            .iter()
            .filter_map(|h| {
                let (code, out, err) = self.run(h, &payload, None);
                let text = if code == Some(0) {
                    out
                } else {
                    format!("{err}{out}")
                };
                let text = text.trim();
                (!text.is_empty()).then(|| format!("hook stop: {text}"))
            })
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hooks(json: &str) -> (tempfile::TempDir, Hooks) {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join(".dxtutor")).unwrap();
        std::fs::write(d.path().join(HOOKS_FILE), json).unwrap();
        let h = Hooks::load(d.path()).unwrap().unwrap();
        (d, h)
    }

    /// ADR-0023: a hook that fails is said in the interface's language, with its exit code.
    #[test]
    fn a_failed_hook_is_said_in_the_interfaces_language() {
        use tutor_text::{with, Lang};
        let (_d, h) = hooks(
            r#"{"session_start":[{"command":"echo broke >&2; exit 3"}],"notification":[{"command":"exit 4"}]}"#,
        );
        let said = |lang| with(lang, || (h.session_start("new").1, h.notification("x")));
        let (start, notification) = said(Lang::En);
        assert_eq!(
            start,
            ["the session_start hook \"echo broke >&2; exit 3\" ended with 3: broke"]
        );
        assert!(notification[0].starts_with("the notification hook"));
        let (start, _) = said(Lang::PtAo);
        assert_eq!(
            start,
            ["o hook session_start «echo broke >&2; exit 3» terminou com 3: broke"]
        );
    }

    #[cfg(unix)]
    #[test]
    fn pre_tool_blocks_on_exit_2_and_reads_the_payload() {
        let (_d, h) = hooks(
            r#"{"pre_tool":[{"match":"bash","command":"grep -q 'rm ' && { echo 'proibido apagar' >&2; exit 2; } || exit 0"},
                            {"match":"edit|write","command":"exit 7"}]}"#,
        );
        assert_eq!(
            h.pre_tool("bash", &json!({"command": "rm a.txt"})).0,
            PreOutcome::Block("proibido apagar".into())
        );
        assert_eq!(
            h.pre_tool("bash", &json!({"command": "ls"})).0,
            PreOutcome::Allow
        );
        assert_eq!(
            h.pre_tool("read", &json!({"path": "a"})),
            (PreOutcome::Allow, vec![]),
            "match não bate"
        );
        let (o, notes) = h.pre_tool("edit", &json!({"path": "a"}));
        assert_eq!(o, PreOutcome::Allow, "≠ 2 não bloqueia");
        assert_eq!(notes.len(), 1);
    }

    #[cfg(unix)]
    #[test]
    fn post_tool_feedback_env_and_stop() {
        let (d, h) = hooks(
            r#"{"post_tool":[{"match":"write","command":"echo \"formata $DXTUTOR_FILE\" >&2; exit 2"}],
                "stop":[{"command":"echo terminou-$DXTUTOR_EVENT"}]}"#,
        );
        let (fb, _) = h.post_tool("write", &json!({"path": "src/a.rs"}), "criado", false);
        assert_eq!(fb.as_deref(), Some("formata src/a.rs"));
        assert_eq!(h.post_tool("read", &json!({}), "x", false), (None, vec![]));
        assert_eq!(h.stop(), vec!["hook stop: terminou-stop"]);
        drop(d);
    }

    #[cfg(unix)]
    #[test]
    fn pre_tool_decides_before_the_human_and_the_new_events() {
        let (_d, h) = hooks(
            r#"{"pre_tool":[{"match":"read","command":"echo '{\"decision\":\"allow\",\"reason\":\"leituras ok\"}'"},
                            {"match":"bash","command":"echo '{\"decision\":\"ask\",\"reason\":\"revê o comando\"}'"},
                            {"match":"bash|write","command":"grep -q secret && echo '{\"decision\":\"deny\",\"reason\":\"nada de segredos\"}' || echo ok"}],
                "session_start":[{"command":"echo \"ramo: main ($(cat | grep -o resume || echo new))\""}],
                "prompt_submit":[{"command":"grep -q 'apaga tudo' && { echo 'pedido recusado pela equipa' >&2; exit 2; } || echo 'lembra: testes primeiro'"}]}"#,
        );
        assert_eq!(
            h.pre_tool("read", &json!({"path": "a"})).0,
            PreOutcome::Approve("leituras ok".into())
        );
        assert_eq!(
            h.pre_tool("bash", &json!({"command": "ls"})).0,
            PreOutcome::Ask("revê o comando".into())
        );
        assert_eq!(
            h.pre_tool("bash", &json!({"command": "cat secret"})).0,
            PreOutcome::Block("nada de segredos".into())
        );
        assert_eq!(
            h.pre_tool("write", &json!({"path": "a"})).0,
            PreOutcome::Allow,
            "plain stdout: no opinion"
        );
        assert_eq!(
            h.session_start("resume").0.as_deref(),
            Some("ramo: main (resume)")
        );
        assert_eq!(
            h.session_start("new").0.as_deref(),
            Some("ramo: main (new)")
        );
        assert_eq!(
            h.prompt_submit("apaga tudo").0,
            PromptOutcome::Block("pedido recusado pela equipa".into())
        );
        assert_eq!(
            h.prompt_submit("faz o login").0,
            PromptOutcome::Allow(Some("lembra: testes primeiro".into()))
        );
    }

    #[cfg(unix)]
    #[test]
    fn subagent_stop_matches_the_role_and_feeds_the_report() {
        let (_d, h) = hooks(
            r#"{"subagent_stop":[{"match":"implementer","command":"grep -q '\"is_error\":false' && { echo 'corre os testes' >&2; exit 2; } || exit 0"},
                                 {"match":"explorer","command":"exit 5"}]}"#,
        );
        let (fb, notes) = h.subagent_stop("implementer", "feito", false);
        assert_eq!(fb.as_deref(), Some("corre os testes"));
        assert!(notes.is_empty());
        assert_eq!(h.subagent_stop("implementer", "falhou", true).0, None);
        let (fb, notes) = h.subagent_stop("explorer", "x", false);
        assert_eq!(fb, None, "≠ 2 não dá feedback");
        assert_eq!(notes.len(), 1);
        assert_eq!(h.subagent_stop("reviewer", "x", false), (None, vec![]));
    }

    #[cfg(unix)]
    #[test]
    fn pre_compact_keeps_or_postpones() {
        let (_d, h) = hooks(
            r#"{"pre_compact":[{"command":"grep -q manual && { echo 'agora não' >&2; exit 2; }; echo 'guarda o RF-3'"}]}"#,
        );
        assert_eq!(
            h.pre_compact("auto").0,
            PromptOutcome::Allow(Some("guarda o RF-3".into()))
        );
        assert_eq!(
            h.pre_compact("manual").0,
            PromptOutcome::Block("agora não".into())
        );
        let (_d, none) = hooks(r#"{"stop":[]}"#);
        assert_eq!(
            none.pre_compact("auto"),
            (PromptOutcome::Allow(None), vec![])
        );
        assert!(!none.has_notification());
    }

    #[cfg(unix)]
    #[test]
    fn notification_and_session_end_receive_the_payload() {
        let (d, h) = hooks(
            r#"{"notification":[{"command":"cat > notified.json"}],
                "session_end":[{"command":"cat > ended.json; exit 3"}]}"#,
        );
        assert!(h.has_notification());
        assert!(h.notification("espera por ti").is_empty());
        let n: Value =
            serde_json::from_str(&std::fs::read_to_string(d.path().join("notified.json")).unwrap())
                .unwrap();
        assert_eq!(
            n,
            json!({"event": "notification", "message": "espera por ti"})
        );
        let notes = h.session_end("closed");
        assert_eq!(notes.len(), 1, "a falha diz-se");
        let e: Value =
            serde_json::from_str(&std::fs::read_to_string(d.path().join("ended.json")).unwrap())
                .unwrap();
        assert_eq!(e, json!({"event": "session_end", "reason": "closed"}));
    }

    #[test]
    fn missing_file_and_bad_regex() {
        let d = tempfile::tempdir().unwrap();
        assert!(Hooks::load(d.path()).unwrap().is_none());
        std::fs::create_dir_all(d.path().join(".dxtutor")).unwrap();
        std::fs::write(
            d.path().join(HOOKS_FILE),
            r#"{"pre_tool":[{"match":"(","command":"x"}]}"#,
        )
        .unwrap();
        assert!(Hooks::load(d.path()).is_err());
    }
}
