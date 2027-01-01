//! Sessões em disco (F5): JSONL append-only, uma por conversa.
//!
//! Linha 1 — o cabeçalho com **tudo o que define o prefixo do pedido**: modelo, effort,
//! system prompt (já montado), opções das ferramentas (os comandos de testes/lint entram
//! nas descrições) e compactação. Linhas seguintes — cada mensagem do histórico, com os
//! blocos tal como vieram do servidor.
//!
//! Retomar uma sessão reconstrói o pedido **byte a byte** a partir deste ficheiro, sem
//! voltar a ler o `AGENTS.md` nem a detectar comandos: o *preserved thinking* verifica que
//! o system prompt, as ferramentas e as mensagens anteriores de cada bloco `thinking` são
//! as mesmas que o produziram, e contas recentes recebem 400 quando não são.
//!
//! Ficam fora do repositório (`~/.config/dxtutor/sessions/<projecto>/`) e só legíveis
//! pelo dono: contêm código e conversa.

use crate::text;
use std::fs::OpenOptions;
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::types::{Message, Role, Transcript};

/// O que define o prefixo do pedido — gravado no início e reutilizado ao retomar.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SessionMeta {
    pub id: String,
    pub root: String,
    pub model: String,
    pub effort: String,
    /// `(texto, breakpoint de cache)` de cada bloco do system prompt.
    pub system: Vec<(String, bool)>,
    pub test_cmd: Option<String>,
    pub lint_cmd: Option<String>,
    pub compaction: bool,
    /// Segundos desde a época.
    pub created: u64,
    /// Versão do conjunto de ferramentas com que a sessão começou
    /// ([`crate::tools::TOOLSET_VERSION`]); ficheiros anteriores à F6 não a têm → 1.
    #[serde(default = "toolset_v1")]
    pub toolset: u32,
    /// As definições das ferramentas MCP anunciadas no início (a retoma reenvia estas, mesmo
    /// que o servidor tenha mudado entretanto).
    #[serde(default)]
    pub mcp_tools: Vec<crate::mcp::McpToolDef>,
    /// O provedor da sessão (`claude`/`codex`/`gemini`/`ollama`, F8); ficheiros anteriores
    /// não o têm → `claude`. Uma retoma usa sempre o mesmo provedor.
    #[serde(default = "provider_claude")]
    pub provider: String,
    /// A língua da interface quando a sessão começou (`en`, `ptAO`): o Co-Dev e os
    /// sub-agentes respondem nela. Ficheiros anteriores não a têm → português, como eram.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub lang: Option<String>,
    /// Toolset 9: os conjuntos extra desta sessão, decididos quando começou (`issue` →
    /// `finish_issue`; `arch` → `arch_propose`). Uma retoma usa os gravados (o prefixo do pedido
    /// não pode mudar). Ficheiros anteriores não os têm, e nas versões < 9 não contam.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub scopes: Vec<String>,
    /// Multi Co-Dev (phase 3): the folder the session works in when it is a linked git worktree
    /// of `root` (the issue's branch), not `root` itself. A resume works there again; the request
    /// prefix does not change. Older files do not have it → `root`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub worktree: Option<String>,
    /// H2: the project of the workspace this session works in (relative, never `"."`): its instructions and
    /// commands are the session's, and a chat request may change only its files without asking. `None`:
    /// the whole workspace (as before).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub project: Option<String>,
    /// ADR-0022 W1: the Project issue the session works on, so a resume is still about it. It is not part of the
    /// request prefix: it changes with [`SessionLog::set_issue`]. Older files do not have it → none.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub issue: Option<SessionIssue>,
    /// The person's cost and performance settings when the session began: a resume keeps them.
    #[serde(default, skip_serializing_if = "Tuning::is_default")]
    pub tuning: Tuning,
}

/// The issue of a saved session: the stable id finds it again; the key is the name it had (the only one there is
/// when the folder has no Project).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SessionIssue {
    pub key: String,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub uid: String,
}

/// Cost and performance settings of the person (Settings › Cost and performance). A field that is not there keeps the
/// harness's own value.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Tuning {
    /// Co-Dev stops before a turn costs more than this (USD, at the API's prices; a model without a known price has
    /// no limit).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub turn_usd: Option<f64>,
    /// Requests to the model in one turn.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_requests: Option<u32>,
    /// Characters of a tool's result that enter the conversation ([`crate::AgentConfig::max_result_chars`]).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result_chars: Option<usize>,
    /// The conversation is summarized when a request passes this many tokens.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub compact_at: Option<u64>,
    /// The effort of the sub-agents (`None`: the conversation's).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subagent_effort: Option<String>,
}

impl Tuning {
    pub fn is_default(&self) -> bool {
        *self == Tuning::default()
    }

    /// What the page sent, within what the harness can work with (a value out of range goes to the nearest one).
    pub fn within_limits(self) -> Self {
        Tuning {
            turn_usd: self.turn_usd.filter(|v| v.is_finite() && *v > 0.0),
            max_requests: self.max_requests.map(|n| n.clamp(5, 200)),
            result_chars: self.result_chars.map(|n| n.clamp(4_000, 60_000)),
            compact_at: self.compact_at.map(|n| n.clamp(20_000, 800_000)),
            subagent_effort: self
                .subagent_effort
                .filter(|e| ["low", "medium", "high", "xhigh", "max"].contains(&e.as_str())),
        }
    }
}

/// O conjunto extra das sessões que trabalham numa issue do Project (`finish_issue`).
pub const SCOPE_ISSUE: &str = "issue";
/// O conjunto extra das sessões de arquitectura (`arch_propose`, Studio).
pub const SCOPE_ARCH: &str = "arch";
/// Toolset 11: o conjunto extra das sessões de backlog (`/backlog`, `/project`): `backlog_propose`
/// e `project_propose`.
pub const SCOPE_BACKLOG: &str = "backlog";
/// Toolset 22 (A1): o conjunto extra das sessões de depuração (`/debug`): a ferramenta `debug` (o
/// depurador real, dentro da sandbox).
pub const SCOPE_DEBUG: &str = "debug";
/// Toolset 23 (A2): o conjunto extra das sessões de preço (`/pricing`): a ferramenta `pricing` (factos medidos,
/// a conta da estimativa e a verificação das fontes de `docs/pricing/estimate.md`).
pub const SCOPE_PRICING: &str = "pricing";
/// ADR-0022: a conversation that draws the project's workflows (`/workflow`): the tool `workflow_propose`. Asked with
/// [`SessionMeta::has_workflow`], never `has_scope`: a session from before the toolset 9 has every scope, but never had it.
pub const SCOPE_WORKFLOW: &str = "workflow";
/// H7: the session has Anthropic's web search server tool (the person turned it on, and the provider is Claude).
/// Asked with [`SessionMeta::has_web_search`], never `has_scope`: a session from before the toolset 9 has every
/// scope, but never had this tool.
pub const SCOPE_WEB_SEARCH: &str = "web_search";
/// H7: the session's MCP tools load on demand through Anthropic's tool search (a Claude session that connected many of
/// them). Asked with [`SessionMeta::has_deferred_tools`], never `has_scope`: a session from before the toolset 9 has
/// every scope, but never deferred anything.
pub const SCOPE_DEFERRED_TOOLS: &str = "deferred_tools";
/// H7: as sessões novas da app desktop (Linux) têm a ferramenta `preview` (fotografar uma página localhost na
/// pré-visualização). Gravado com a sessão: uma retoma mantém as ferramentas, uma sessão antiga nunca a ganha.
pub const SCOPE_PREVIEW: &str = "preview";
/// H8: as sessões novas da app desktop têm a ferramenta `browser` (um Chromium desta máquina que abre, clica e escreve
/// em páginas localhost). Gravado com a sessão: uma retoma mantém as ferramentas, uma sessão antiga nunca a ganha.
pub const SCOPE_BROWSER: &str = "browser";
/// ADR-0020 L1: as sessões de depuração (`/debug`) novas da app desktop conduzem o depurador do IDE (`debugger`, a
/// sessão do F5 que a pessoa vê) em vez da sonda escondida (`debug`). Gravado com a sessão: uma retoma mantém as
/// ferramentas, uma sessão antiga nunca o ganha.
pub const SCOPE_LIVE_DEBUG: &str = "live_debug";
/// H7: uma conversa de contexto longo (escolha da pessoa, só com o Claude): o servidor compacta mais tarde, usando
/// mais da janela de 1M. Gravado com a sessão: uma retoma mantém-no.
pub const SCOPE_LONG_CONTEXT: &str = "long_context";
/// Os sub-agentes que só investigam (`task` explorer/tester/architect) correm no modelo leve do mesmo fornecedor
/// (escolha da pessoa, ligada por omissão na app). Gravado com a sessão: uma retoma mantém-no, uma sessão antiga nunca o
/// ganha.
pub const SCOPE_LIGHT_SUBAGENTS: &str = "light_subagents";

impl SessionMeta {
    /// Esta sessão tem o conjunto extra `scope`? Antes do toolset 9 todas as sessões tinham
    /// todas as ferramentas, por isso responde sim.
    pub fn has_scope(&self, scope: &str) -> bool {
        self.toolset < 9 || self.scopes.iter().any(|s| s == scope)
    }

    /// H7: this session's requests carry the web search server tool (decided when it started: a resume keeps it,
    /// since it is part of the request prefix).
    pub fn has_web_search(&self) -> bool {
        self.provider == "claude" && self.scopes.iter().any(|s| s == SCOPE_WEB_SEARCH)
    }

    /// H7: this session's MCP tools are deferred (decided when it started: a resume keeps it, since it is part of the
    /// request prefix).
    pub fn has_deferred_tools(&self) -> bool {
        self.provider == "claude" && self.scopes.iter().any(|s| s == SCOPE_DEFERRED_TOOLS)
    }

    /// H7: esta sessão tem a ferramenta `preview`? Só quando o âmbito foi gravado (nunca pelo «antes do toolset 9
    /// todas»: a ferramenta nasceu depois).
    pub fn has_preview(&self) -> bool {
        self.scopes.iter().any(|s| s == SCOPE_PREVIEW)
    }

    /// ADR-0022: this conversation draws the project's workflows? Only when the scope was recorded.
    pub fn has_workflow(&self) -> bool {
        self.scopes.iter().any(|s| s == SCOPE_WORKFLOW)
    }

    /// H8: esta sessão tem a ferramenta `browser`? Só quando o âmbito foi gravado (como a `preview`).
    pub fn has_browser(&self) -> bool {
        self.scopes.iter().any(|s| s == SCOPE_BROWSER)
    }

    /// ADR-0020 L1: esta sessão conduz o depurador do IDE (`debugger`)? Só quando o âmbito foi gravado (como a
    /// `preview`).
    pub fn has_live_debug(&self) -> bool {
        self.scopes.iter().any(|s| s == SCOPE_LIVE_DEBUG)
    }

    /// H7: uma conversa de contexto longo? Só com o Claude e só quando o âmbito foi gravado (nunca pelo «antes do
    /// toolset 9 todas»).
    pub fn has_long_context(&self) -> bool {
        self.provider == "claude" && self.scopes.iter().any(|s| s == SCOPE_LONG_CONTEXT)
    }

    /// Os sub-agentes que só investigam correm no modelo leve? Só quando o âmbito foi gravado (nunca pelo «antes do
    /// toolset 9 todas»).
    pub fn has_light_subagents(&self) -> bool {
        self.scopes.iter().any(|s| s == SCOPE_LIGHT_SUBAGENTS)
    }

    /// A língua em que esta sessão responde ([`crate::context::ReplyLang`]).
    pub fn lang(&self) -> crate::context::ReplyLang {
        crate::context::ReplyLang::from_ui(self.lang.as_deref())
    }
}

fn toolset_v1() -> u32 {
    1
}

fn provider_claude() -> String {
    "claude".into()
}

/// Uma linha do ficheiro.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum Line {
    // em caixa: o cabeçalho é bem maior do que as outras linhas (clippy::large_enum_variant); o serde
    // trata `Box` como transparente, o ficheiro gravado não muda
    Meta { meta: Box<SessionMeta> },
    Message { message: Message },
}

/// Resumo para a lista de sessões.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub id: String,
    /// O início da primeira mensagem do utilizador.
    pub title: String,
    pub messages: usize,
    pub model: String,
    pub created: u64,
    /// Última modificação do ficheiro (segundos desde a época).
    pub updated: u64,
    /// ADR-0022 W1: the key of the issue it works on, for the list (absent: none).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub issue: Option<String>,
}

/// Uma vista simplificada do histórico, para a UI redesenhar a conversa retomada.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct HistoryItem {
    pub role: String,
    pub text: String,
    /// Nomes das ferramentas chamadas nesta mensagem do assistente.
    pub tools: Vec<String>,
}

pub fn now() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Pasta das sessões de um projecto: `<base>/<hash do caminho>` (o caminho não entra no
/// nome do ficheiro).
pub fn project_dir(base: &Path, root: &str) -> PathBuf {
    use std::hash::{Hash, Hasher};
    let mut h = std::collections::hash_map::DefaultHasher::new();
    root.trim_end_matches('/').hash(&mut h);
    let name = Path::new(root)
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    let safe: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    base.join(format!("{safe}-{:016x}", h.finish()))
}

/// `~/.config/dxtutor/sessions`.
pub fn default_base() -> Option<PathBuf> {
    let home = std::env::var("HOME").ok().filter(|h| !h.is_empty())?;
    Some(PathBuf::from(home).join(".config/dxtutor/sessions"))
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 80
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

/// O ficheiro de uma sessão (recusa ids com caminhos: o id vem da UI).
pub fn session_path(dir: &Path, id: &str) -> Result<PathBuf, String> {
    if !valid_id(id) {
        return Err(text::bad_session_id(id));
    }
    Ok(dir.join(format!("{id}.jsonl")))
}

/// O registo em disco de uma sessão: acrescenta as mensagens novas do histórico.
pub struct SessionLog {
    path: PathBuf,
    persisted: usize,
    /// The file ends in a line cut in half (the app died, or the disk filled, while writing it): the next `sync`
    /// writes the file again, or what follows would be glued to that line and lost.
    torn: bool,
    meta: SessionMeta,
    /// Masks secrets in the messages (RF-T05); `None` writes them as they are.
    redactor: Option<crate::redact::Redactor>,
}

fn open_append(path: &Path, create: bool) -> std::io::Result<std::fs::File> {
    let mut o = OpenOptions::new();
    o.append(true);
    if create {
        o.create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            o.mode(0o600);
        }
    }
    o.open(path)
}

/// One line of the file, with the secrets masked when there is a redactor (RF-T05).
fn write_line(
    f: &mut std::fs::File,
    line: &Line,
    redactor: Option<&crate::redact::Redactor>,
) -> std::io::Result<()> {
    let mut s = match redactor {
        Some(r) => {
            let mut v = serde_json::to_value(line).map_err(std::io::Error::other)?;
            r.mask_json(&mut v);
            serde_json::to_string(&v)
        }
        None => serde_json::to_string(line),
    }
    .map_err(std::io::Error::other)?;
    s.push('\n');
    f.write_all(s.as_bytes())
}

impl SessionLog {
    /// Cria o ficheiro com o cabeçalho.
    pub fn create(dir: &Path, meta: &SessionMeta) -> Result<Self, String> {
        let path = session_path(dir, &meta.id)?;
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        let mut f = open_append(&path, true).map_err(|e| format!("{}: {e}", path.display()))?;
        write_line(
            &mut f,
            &Line::Meta {
                meta: Box::new(meta.clone()),
            },
            None,
        )
        .map_err(|e| e.to_string())?;
        Ok(SessionLog {
            path,
            persisted: 0,
            torn: false,
            meta: meta.clone(),
            redactor: None,
        })
    }

    /// Abre uma sessão existente: devolve o cabeçalho, o histórico e o registo pronto a
    /// continuar a acrescentar.
    pub fn open(dir: &Path, id: &str) -> Result<(SessionMeta, Transcript, Self), String> {
        let path = session_path(dir, id)?;
        let file = std::fs::read(&path).map_err(|e| text::session_error(id, e))?;
        let mut torn = !file.ends_with(b"\n");
        let mut meta = None;
        let mut t = Transcript::new();
        for (n, line) in file.as_slice().lines().enumerate() {
            let line = line.map_err(|e| e.to_string())?;
            if line.trim().is_empty() {
                continue;
            }
            match serde_json::from_str::<Line>(&line) {
                Ok(Line::Meta { meta: m }) if n == 0 => meta = Some(*m),
                Ok(Line::Message { message }) => t.push(message),
                Ok(Line::Meta { .. }) => return Err(text::session_header_misplaced(id, n + 1)),
                // uma última linha cortada (o processo morreu a meio da escrita) não estraga o resto
                Err(_) => {
                    torn = true;
                    break;
                }
            }
        }
        let meta = meta.ok_or_else(|| text::session_no_header(id))?;
        let persisted = t.len();
        Ok((
            meta.clone(),
            t,
            SessionLog {
                path,
                persisted,
                torn,
                meta,
                redactor: None,
            },
        ))
    }

    /// Acrescenta ao ficheiro as mensagens do histórico que ainda não estão lá.
    pub fn sync(&mut self, t: &Transcript) -> Result<(), String> {
        let new = &t.messages()[self.persisted.min(t.len())..];
        if new.is_empty() {
            return Ok(());
        }
        if self.torn {
            return self.rewrite(t);
        }
        let mut f = open_append(&self.path, false).map_err(|e| e.to_string())?;
        // until every line is in: a write that fails half way leaves a cut line too
        self.torn = true;
        for m in new {
            write_line(
                &mut f,
                &Line::Message { message: m.clone() },
                self.redactor.as_ref(),
            )
            .map_err(|e| e.to_string())?;
        }
        self.torn = false;
        self.persisted = t.len();
        Ok(())
    }

    pub fn path(&self) -> &Path {
        &self.path
    }

    /// Masks secrets in the messages written from now on (RF-T05). The header (system prompt,
    /// tool definitions) is written as is: it is the request prefix a resume must send again
    /// byte for byte.
    pub fn set_redactor(&mut self, r: crate::redact::Redactor) {
        self.redactor = Some(r);
    }

    /// The issue the file says the session works on.
    pub fn issue(&self) -> Option<&SessionIssue> {
        self.meta.issue.as_ref()
    }

    /// ADR-0022 W1: the session works on `issue` from now on (`None`: on none). Only the header line changes — the
    /// messages stay byte for byte — in a temporary file that takes the place of the old one, so a crash never leaves
    /// a half-written session.
    pub fn set_issue(&mut self, issue: Option<SessionIssue>) -> Result<(), String> {
        if self.meta.issue == issue {
            return Ok(());
        }
        let mut meta = self.meta.clone();
        meta.issue = issue;
        let old = std::fs::read(&self.path).map_err(|e| e.to_string())?;
        let messages = old
            .iter()
            .position(|b| *b == b'\n')
            .map_or(&[][..], |n| &old[n + 1..]);
        let tmp = self.path.with_extension("jsonl.tmp");
        let _ = std::fs::remove_file(&tmp);
        {
            let mut f = open_append(&tmp, true).map_err(|e| format!("{}: {e}", tmp.display()))?;
            write_line(
                &mut f,
                &Line::Meta {
                    meta: Box::new(meta.clone()),
                },
                None,
            )
            .map_err(|e| e.to_string())?;
            f.write_all(messages).map_err(|e| e.to_string())?;
            f.sync_all().map_err(|e| e.to_string())?;
        }
        std::fs::rename(&tmp, &self.path).map_err(|e| e.to_string())?;
        self.meta = meta;
        Ok(())
    }

    /// Replaces the file with the header and `t` ("Rewind to here" cuts the conversation back
    /// to a checkpoint). Written to a temporary file and renamed, so a crash never leaves a
    /// half-written session.
    pub fn rewrite(&mut self, t: &Transcript) -> Result<(), String> {
        let tmp = self.path.with_extension("jsonl.tmp");
        let _ = std::fs::remove_file(&tmp);
        {
            let mut f = open_append(&tmp, true).map_err(|e| format!("{}: {e}", tmp.display()))?;
            write_line(
                &mut f,
                &Line::Meta {
                    meta: Box::new(self.meta.clone()),
                },
                None,
            )
            .map_err(|e| e.to_string())?;
            for m in t.messages() {
                write_line(
                    &mut f,
                    &Line::Message { message: m.clone() },
                    self.redactor.as_ref(),
                )
                .map_err(|e| e.to_string())?;
            }
            f.sync_all().map_err(|e| e.to_string())?;
        }
        std::fs::rename(&tmp, &self.path).map_err(|e| e.to_string())?;
        self.torn = false;
        self.persisted = t.len();
        Ok(())
    }
}

/// As sessões de um projecto, das mais recentes para as mais antigas.
pub fn list(dir: &Path) -> Vec<SessionSummary> {
    let Ok(rd) = std::fs::read_dir(dir) else {
        return vec![];
    };
    let mut out: Vec<SessionSummary> = rd
        .filter_map(Result::ok)
        .filter(|e| e.path().extension().is_some_and(|x| x == "jsonl"))
        .filter_map(|e| {
            let id = e.path().file_stem()?.to_string_lossy().to_string();
            let updated = e
                .metadata()
                .ok()?
                .modified()
                .ok()?
                .duration_since(std::time::UNIX_EPOCH)
                .ok()?
                .as_secs();
            let (meta, t, _) = SessionLog::open(dir, &id).ok()?;
            let title = t
                .messages()
                .iter()
                .find(|m| m.role == Role::User && !m.text().trim().is_empty())
                .map(|m| m.text().chars().take(80).collect::<String>())
                .unwrap_or_else(text::no_messages);
            Some(SessionSummary {
                id,
                title,
                messages: t.len(),
                model: meta.model,
                created: meta.created,
                updated,
                issue: meta.issue.map(|i| i.key),
            })
        })
        .collect();
    out.sort_by(|a, b| b.updated.cmp(&a.updated).then(b.created.cmp(&a.created)));
    out
}

/// O histórico simplificado para a UI: mensagens do utilizador com texto (não os
/// tool_result) e as do assistente com o texto e as ferramentas chamadas.
pub fn history(t: &Transcript) -> Vec<HistoryItem> {
    t.messages()
        .iter()
        .filter_map(|m| match m.role {
            Role::User => {
                let text = m.text();
                (!text.trim().is_empty()).then(|| HistoryItem {
                    role: "user".into(),
                    text,
                    tools: vec![],
                })
            }
            Role::Assistant => Some(HistoryItem {
                role: "assistant".into(),
                text: m.text(),
                tools: m.tool_uses().into_iter().map(|u| u.name).collect(),
            }),
            Role::System => None,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn meta(id: &str) -> SessionMeta {
        SessionMeta {
            id: id.into(),
            root: "/proj".into(),
            model: "claude-opus-5-5".into(),
            effort: "high".into(),
            system: vec![("núcleo".into(), false), ("instruções".into(), true)],
            test_cmd: Some("cargo test".into()),
            lint_cmd: None,
            compaction: true,
            created: 100,
            toolset: 2,
            provider: "claude".into(),
            lang: None,
            mcp_tools: vec![],
            scopes: vec![],
            worktree: None,
            project: None,
            issue: None,
            tuning: Default::default(),
        }
    }

    /// ADR-0022 W1: the issue goes into the header and comes back; the messages stay as they were, those written
    /// after it too, and the request prefix does not change.
    #[test]
    fn the_issue_is_saved_in_the_header_without_touching_the_messages() {
        let d = tempfile::tempdir().unwrap();
        let mut log = SessionLog::create(d.path(), &meta("s")).unwrap();
        let mut t = Transcript::new();
        t.push(Message::user_text("olá"));
        log.sync(&t).unwrap();
        let lines = |p: &Path| -> Vec<String> {
            let s = std::fs::read_to_string(p).unwrap();
            s.lines().map(str::to_string).collect()
        };
        let before = lines(log.path());
        assert!(!before[0].contains("\"issue\""));
        let issue = SessionIssue {
            key: "SHOP-12".into(),
            uid: "k7f3q9x2ma".into(),
        };
        log.set_issue(Some(issue.clone())).unwrap();
        assert_eq!(lines(log.path())[1..], before[1..]);
        t.push(Message::user_text("outra"));
        log.sync(&t).unwrap();
        let (m, back, mut log) = SessionLog::open(d.path(), "s").unwrap();
        assert_eq!((m.issue.as_ref(), back.len()), (Some(&issue), 2));
        assert_eq!(list(d.path())[0].issue.as_deref(), Some("SHOP-12"));
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(log.path()).unwrap().permissions().mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        log.set_issue(None).unwrap();
        let (m, _, _) = SessionLog::open(d.path(), "s").unwrap();
        assert_eq!(m, meta("s"));
    }

    #[test]
    fn the_persons_tuning_stays_within_what_the_harness_can_work_with() {
        let t: Tuning = serde_json::from_str(
            r#"{"turnUsd": -1, "maxRequests": 1, "resultChars": 10, "compactAt": 9000000, "subagentEffort": "huge"}"#,
        )
        .unwrap();
        let t = t.within_limits();
        assert_eq!((t.turn_usd, t.subagent_effort.as_deref()), (None, None));
        assert_eq!(
            (t.max_requests, t.result_chars, t.compact_at),
            (Some(5), Some(4_000), Some(800_000))
        );
        assert!(Tuning::default().within_limits().is_default());
    }

    #[test]
    fn scopes_count_only_from_toolset_9_and_old_files_have_none() {
        let mut m = meta("s");
        assert!(
            m.has_scope(SCOPE_ARCH),
            "antes do 9 todas as sessões tinham tudo"
        );
        m.toolset = 9;
        assert!(!m.has_scope(SCOPE_ARCH) && !m.has_scope(SCOPE_ISSUE));
        m.scopes = vec![SCOPE_ISSUE.into()];
        assert!(m.has_scope(SCOPE_ISSUE) && !m.has_scope(SCOPE_ARCH));
        // gravado e relido; sem conjuntos, nem aparece no ficheiro
        let j = serde_json::to_string(&m).unwrap();
        assert!(j.contains("\"scopes\":[\"issue\"]"));
        let back: SessionMeta = serde_json::from_str(&j).unwrap();
        assert_eq!(back.scopes, m.scopes);
        m.scopes.clear();
        assert!(!serde_json::to_string(&m).unwrap().contains("scopes"));
    }

    #[test]
    fn round_trip_is_byte_faithful_and_append_only() {
        let d = tempfile::tempdir().unwrap();
        let mut log = SessionLog::create(d.path(), &meta("s1")).unwrap();
        let mut t = Transcript::new();
        t.push(Message::user_text("corrige o lexer"));
        let thinking = json!({"type":"thinking","thinking":"hmm","signature":"EqQB=="});
        t.push(Message::assistant(vec![
            thinking.clone(),
            json!({"type":"tool_use","id":"t1","name":"read","input":{"path":"a.rs"}}),
        ]));
        log.sync(&t).unwrap();
        log.sync(&t).unwrap(); // idempotente
        t.push(Message::tool_results(&[crate::types::ToolResult {
            tool_use_id: "t1".into(),
            content: "x".into(),
            is_error: false,
            images: Vec::new(),
        }]));
        t.push(Message::system("O modo passou a Auto."));
        log.sync(&t).unwrap();

        let (m, back, mut log2) = SessionLog::open(d.path(), "s1").unwrap();
        assert_eq!(m, meta("s1"));
        assert_eq!(
            back, t,
            "o histórico volta igual, incluindo a assinatura do thinking"
        );
        assert_eq!(back.messages()[1].content[0], thinking);
        // continua a acrescentar a partir de onde ficou
        let mut t2 = back.clone();
        t2.push(Message::user_text("e agora?"));
        log2.sync(&t2).unwrap();
        assert_eq!(SessionLog::open(d.path(), "s1").unwrap().1.len(), 5);
        let lines = std::fs::read_to_string(log2.path())
            .unwrap()
            .lines()
            .count();
        assert_eq!(lines, 6, "1 cabeçalho + 5 mensagens, sem duplicados");
    }

    #[cfg(unix)]
    #[test]
    fn files_are_owner_only() {
        use std::os::unix::fs::PermissionsExt;
        let d = tempfile::tempdir().unwrap();
        let log = SessionLog::create(d.path(), &meta("s2")).unwrap();
        assert_eq!(
            std::fs::metadata(log.path()).unwrap().permissions().mode() & 0o777,
            0o600
        );
        assert!(
            SessionLog::create(d.path(), &meta("s2")).is_err(),
            "não sobrescreve uma sessão"
        );
    }

    #[test]
    fn a_truncated_last_line_does_not_lose_the_session() {
        let d = tempfile::tempdir().unwrap();
        let mut log = SessionLog::create(d.path(), &meta("s3")).unwrap();
        let mut t = Transcript::new();
        t.push(Message::user_text("olá"));
        log.sync(&t).unwrap();
        let mut f = OpenOptions::new().append(true).open(log.path()).unwrap();
        f.write_all(b"{\"type\":\"message\",\"message\":{\"role\":\"assi")
            .unwrap();
        let (_, mut t, mut log) = SessionLog::open(d.path(), "s3").unwrap();
        assert_eq!(t.len(), 1);
        // and what is said after resuming it is kept (it was glued to the cut line, and lost)
        t.push(Message::user_text("continua"));
        log.sync(&t).unwrap();
        t.push(Message::user_text("mais"));
        log.sync(&t).unwrap();
        let again = SessionLog::open(d.path(), "s3").unwrap().1;
        assert_eq!(again.messages(), t.messages());
    }

    #[test]
    fn ids_cannot_escape_the_folder_and_list_is_newest_first() {
        let d = tempfile::tempdir().unwrap();
        assert!(session_path(d.path(), "../x").is_err());
        assert!(session_path(d.path(), "a/b").is_err());
        assert!(SessionLog::open(d.path(), "nada").is_err());
        for (id, text) in [("a", "primeira conversa"), ("b", "segunda")] {
            let mut log = SessionLog::create(d.path(), &meta(id)).unwrap();
            let mut t = Transcript::new();
            t.push(Message::user_text(text));
            log.sync(&t).unwrap();
            std::thread::sleep(std::time::Duration::from_millis(1100));
        }
        let l = list(d.path());
        assert_eq!(
            l.iter().map(|s| s.id.as_str()).collect::<Vec<_>>(),
            ["b", "a"]
        );
        assert_eq!(l[1].title, "primeira conversa");
        assert!(list(&d.path().join("nao-existe")).is_empty());
    }

    #[test]
    fn project_dirs_are_stable_and_distinct() {
        let b = Path::new("/base");
        assert_eq!(
            project_dir(b, "/home/x/proj"),
            project_dir(b, "/home/x/proj/")
        );
        assert_ne!(
            project_dir(b, "/home/x/proj"),
            project_dir(b, "/home/y/proj")
        );
        assert!(project_dir(b, "/home/x/my proj")
            .to_string_lossy()
            .contains("my_proj-"));
    }

    #[test]
    fn history_view_hides_tool_results_and_system_notes() {
        let mut t = Transcript::new();
        t.push(Message::user_text("lê a.rs"));
        t.push(Message::assistant(vec![
            json!({"type":"text","text":"Vou ler."}),
            json!({"type":"tool_use","id":"1","name":"read","input":{}}),
        ]));
        t.push(Message::tool_results(&[crate::types::ToolResult {
            tool_use_id: "1".into(),
            content: "…".into(),
            is_error: false,
            images: Vec::new(),
        }]));
        t.push(Message::system("modo"));
        t.push(Message::assistant(vec![
            json!({"type":"text","text":"Feito."}),
        ]));
        let h = history(&t);
        assert_eq!(h.len(), 3);
        assert_eq!(h[1].tools, vec!["read"]);
        assert_eq!(h[2].text, "Feito.");
    }
}
