//! `read`, `edit` e `write`.

use std::sync::Arc;

use serde_json::{json, Value};

use super::{looks_binary, FileState, Outliner};
use crate::sandbox;
use crate::tool::{Tool, ToolCtx, ToolOutput};

/// Linhas devolvidas no máximo por `read` (o `limit` que o modelo pode pedir).
pub const READ_MAX_LINES: usize = 2000;
/// Linhas devolvidas por `read` sem `limit`: cada leitura fica no histórico e é reenviada em
/// todos os pedidos seguintes, por isso um ficheiro grande lê-se por excertos.
pub const READ_DEFAULT_LINES: usize = 500;
/// Bytes máximos devolvidos por `read` (abaixo da rede de segurança do loop,
/// [`crate::agent::MAX_RESULT_CHARS`], para a nota de continuação nunca ser cortada).
pub const READ_MAX_BYTES: usize = 28_000;
/// Linhas mais longas são cortadas (minificados, dados).
const LINE_MAX_CHARS: usize = 2000;
/// Toolset 25: a file with more lines than this, read without `offset`/`limit`, gives its map (when the host has one).
pub const MAP_OVER_LINES: usize = READ_DEFAULT_LINES;
/// Toolset 25: the lines of the start of a file that go with its map (the module doc, the imports).
pub const MAP_HEAD_LINES: usize = 40;
/// Toolset 25: at most this many symbols in a map (the rest is counted).
const MAP_MAX_SYMBOLS: usize = 300;

pub struct Read {
    pub state: Arc<FileState>,
    /// Toolset 9: a descrição diz a leitura por omissão (500 linhas) e manda orientar-se
    /// primeiro. As sessões anteriores mantêm a descrição com que começaram (o prefixo do
    /// pedido não pode mudar).
    pub v9: bool,
    /// Toolset 16 (H5c): an image (PNG, JPEG, GIF, WebP) comes back as an image for the model to look at.
    pub images: bool,
    /// Toolset 25: the host's syntax map. A file of more than [`MAP_OVER_LINES`] lines read without
    /// `offset`/`limit` gives its first [`MAP_HEAD_LINES`] lines and its symbols with their line ranges, and
    /// the model reads only the range it needs. The map does not count as reading the file: an edit still
    /// needs the lines (a ranged `read`, or an `old_string` found exactly once).
    pub map: Option<Outliner>,
}

/// The description of `read` with the map (toolset 25, the hosts that give one).
const DESCRIPTION_MAP: &str = "Lê um ficheiro de texto do projecto, com números de linha. Um ficheiro até 500 \
linhas vem inteiro. Num maior, sem `offset`/`limit`, vêm as primeiras 40 linhas e o mapa dos símbolos (funções, \
métodos, tipos) com o intervalo de linhas de cada um: lê depois só o intervalo de que precisas, com `offset` \
(1 = primeira linha) e `limit` (até 2000). Lê sempre as linhas que vais editar antes de as alterar. Uma imagem \
(PNG, JPEG, GIF ou WebP, até 3,75 MB) volta como imagem, para a veres (um ecrã, um diagrama, um erro numa \
captura).";

impl Tool for Read {
    fn name(&self) -> &str {
        "read"
    }
    fn description(&self) -> &str {
        if self.map.is_some() {
            return DESCRIPTION_MAP;
        }
        if self.images {
            return concat!(
                "Lê um ficheiro de texto do projecto, com números de linha: por omissão as primeiras \
                 500 linhas; `offset` (1 = primeira linha) e `limit` (até 2000) lêem outro excerto. \
                 Num ficheiro grande, localiza primeiro o que precisas (`outline`, `grep` com \
                 mode=\"content\") e lê só esse excerto. Lê sempre um ficheiro antes de o editar.",
                " Uma imagem (PNG, JPEG, GIF ou WebP, até 3,75 MB) volta como imagem, para a veres \
                 (um ecrã, um diagrama, um erro numa captura)."
            );
        }
        if self.v9 {
            "Lê um ficheiro de texto do projecto, com números de linha: por omissão as primeiras \
             500 linhas; `offset` (1 = primeira linha) e `limit` (até 2000) lêem outro excerto. \
             Num ficheiro grande, localiza primeiro o que precisas (`outline`, `grep` com \
             mode=\"content\") e lê só esse excerto. Lê sempre um ficheiro antes de o editar."
        } else {
            "Lê um ficheiro de texto do projecto, com números de linha. `offset` (1 = primeira \
             linha) e `limit` (até 2000) lêem um excerto de ficheiros grandes. Lê sempre um \
             ficheiro antes de o editar."
        }
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "caminho relativo à raiz do projecto"},
                "offset": {"type": "integer", "minimum": 1},
                "limit": {"type": "integer", "minimum": 1, "maximum": READ_MAX_LINES}
            },
            "required": ["path"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        true
    }
    fn run(&self, input: &Value, ctx: &ToolCtx) -> ToolOutput {
        let given = input["path"].as_str().unwrap_or_default();
        let p = match sandbox::resolve(&ctx.root, given) {
            Ok(p) => p,
            Err(e) => return ToolOutput::err(e),
        };
        if p.is_dir() {
            return ToolOutput::err(format!("{given} é uma pasta — usa glob para listar"));
        }
        let bytes = match std::fs::read(&p) {
            Ok(b) => b,
            Err(e) => return ToolOutput::err(format!("{given}: {e}")),
        };
        // H5c: an image goes back as an image (sized at the door: the history never changes it later)
        if self.images {
            if let Some(mt) = crate::types::Image::sniff(&bytes) {
                return match crate::types::Image::from_bytes(&bytes) {
                    Ok(img) => ToolOutput::with_image(
                        format!("{given}: imagem {mt}, {} bytes", bytes.len()),
                        img,
                    ),
                    Err(e) => ToolOutput::err(format!("{given}: {e}")),
                };
            }
        }
        if looks_binary(&bytes) {
            return ToolOutput::err(format!(
                "{given} parece binário ({} bytes): não é lido",
                bytes.len()
            ));
        }
        let text = String::from_utf8_lossy(&bytes);
        let total = text.lines().count();
        // toolset 25: a long file read whole gives its start and its map; reading it is the next call, on a range
        let ranged = !input["offset"].is_null() || !input["limit"].is_null();
        if let Some(m) = self
            .map
            .as_ref()
            .filter(|_| !ranged && total > MAP_OVER_LINES)
        {
            let rel = p
                .strip_prefix(&ctx.root)
                .map(|r| r.to_string_lossy().into_owned())
                .unwrap_or_else(|_| given.to_string());
            let syms = (m.0)(&rel, &text);
            if !syms.is_empty() {
                return ToolOutput::ok(file_map(given, &text, total, &syms));
            }
        }
        self.state.record(&p, &bytes);
        let offset = input["offset"].as_u64().unwrap_or(1).max(1) as usize;
        let limit = input["limit"]
            .as_u64()
            .map(|l| l as usize)
            .unwrap_or(READ_DEFAULT_LINES)
            .min(READ_MAX_LINES);
        if total == 0 {
            return ToolOutput::ok(format!("{given}: (ficheiro vazio)"));
        }
        if offset > total {
            return ToolOutput::err(format!(
                "{given} tem {total} linhas; offset {offset} está para lá do fim"
            ));
        }
        let mut out = String::new();
        let mut shown = 0;
        for (i, line) in text.lines().enumerate().skip(offset - 1).take(limit) {
            let row = numbered(i + 1, line);
            if out.len() + row.len() > READ_MAX_BYTES {
                break;
            }
            out.push_str(&row);
            shown += 1;
        }
        let last = offset + shown - 1;
        if last < total {
            out.push_str(&format!(
                "…[mostradas as linhas {offset}–{last} de {total}; usa offset={} para continuar, \
                 ou localiza o que precisas com `outline`/`grep` e lê só esse excerto]\n",
                last + 1
            ));
        }
        ToolOutput::ok(out)
    }
}

/// One numbered line of a `read`, cut when it is too long.
fn numbered(n: usize, line: &str) -> String {
    if line.chars().count() > LINE_MAX_CHARS {
        format!(
            "{n:>6}\t{}…[linha cortada]\n",
            line.chars().take(LINE_MAX_CHARS).collect::<String>()
        )
    } else {
        format!("{n:>6}\t{line}\n")
    }
}

/// Toolset 25: the start of a long file and where its symbols are, sorted by line (at most [`MAP_MAX_SYMBOLS`],
/// the rest counted), inside [`READ_MAX_BYTES`].
fn file_map(given: &str, text: &str, total: usize, syms: &[crate::issue_prompt::Symbol]) -> String {
    let mut out = String::new();
    for (i, line) in text.lines().enumerate().take(MAP_HEAD_LINES) {
        out.push_str(&numbered(i + 1, line));
    }
    out.push_str(&format!(
        "…[{given} tem {total} linhas: acima as primeiras {MAP_HEAD_LINES}, abaixo o mapa dos símbolos (linhas \
         início–fim). Lê só o intervalo de que precisas, com offset/limit (ex.: offset=120, limit=60), ou procura \
         com `grep`.]\nsímbolos:\n"
    ));
    let mut v: Vec<&crate::issue_prompt::Symbol> = syms
        .iter()
        .filter(|s| s.start >= 1 && s.start <= total)
        .collect();
    v.sort_by_key(|s| (s.start, s.end));
    let mut shown = 0;
    for s in &v {
        let range = if s.end > s.start {
            format!("{}–{}", s.start, s.end.min(total))
        } else {
            s.start.to_string()
        };
        let row = if s.kind.is_empty() {
            format!("  {range} {}\n", s.name)
        } else {
            format!("  {range} {} {}\n", s.kind, s.name)
        };
        if shown >= MAP_MAX_SYMBOLS || out.len() + row.len() > READ_MAX_BYTES - 64 {
            break;
        }
        out.push_str(&row);
        shown += 1;
    }
    if shown < v.len() {
        out.push_str(&format!(
            "  … (+{} símbolos: procura-os com `grep`)\n",
            v.len() - shown
        ));
    }
    out
}

/// Recusa mexer num ficheiro existente que o agente não leu, ou que mudou desde a leitura.
pub(crate) fn check_fresh(
    state: &FileState,
    p: &std::path::Path,
    given: &str,
) -> Result<Vec<u8>, String> {
    let cur = std::fs::read(p).map_err(|e| format!("{given}: {e}"))?;
    match state.seen(p) {
        None => Err(format!("{given}: lê o ficheiro com `read` antes de o alterar")),
        Some(fp) if fp != FileState::fingerprint(&cur) => Err(format!(
            "{given} mudou desde a última leitura (alguém o editou): lê-o outra vez antes de alterar"
        )),
        Some(_) => Ok(cur),
    }
}

/// The checks `edit` makes before changing anything (also used to plan live hunks, so both
/// paths refuse the same inputs with the same message). Returns the resolved path, the
/// current bytes, the text and how many times `old_string` occurs.
pub(crate) fn edit_check(
    state: &FileState,
    root: &std::path::Path,
    input: &Value,
) -> Result<(std::path::PathBuf, Vec<u8>, String, usize), String> {
    let given = input["path"].as_str().unwrap_or_default();
    let old = input["old_string"].as_str().unwrap_or_default();
    let new = input["new_string"].as_str().unwrap_or_default();
    let all = input["replace_all"].as_bool().unwrap_or(false);
    if old.is_empty() {
        return Err("old_string vazio: para criar um ficheiro usa `write`".into());
    }
    if old == new {
        return Err("old_string e new_string são iguais: nada a mudar".into());
    }
    let p = sandbox::resolve(root, given)?;
    let cur = match state.seen(&p) {
        Some(_) => check_fresh(state, &p, given)?,
        // H8: never read with `read` (seen through a `cat` in the shell, a `grep` excerpt): an `old_string`
        // found exactly once proves the text was seen, so the change goes on; anything less asks for a
        // read. A file read before and changed since is still refused by `check_fresh` (the case above).
        None => {
            let cur = std::fs::read(&p).map_err(|e| format!("{given}: {e}"))?;
            if all || String::from_utf8_lossy(&cur).matches(old).count() != 1 {
                return Err(format!(
                    "{given}: lê o ficheiro com `read` antes de o alterar (sem leitura, só um \
                     old_string que apareça uma única vez)"
                ));
            }
            cur
        }
    };
    let text = String::from_utf8_lossy(&cur).to_string();
    let n = text.matches(old).count();
    if n == 0 {
        return Err(format!(
            "{given}: old_string não encontrado (confirma espaços e indentação)"
        ));
    }
    if n > 1 && !all {
        return Err(format!(
            "{given}: old_string aparece {n} vezes — acrescenta contexto para o tornar único, ou usa replace_all"
        ));
    }
    // ADR-0024 N2: what the person said in the project's brief is not the model's to change (`n` is 1 without `all`)
    tutor_brief::check_write(&p, given, Some(&text), Some(&text.replace(old, new)))?;
    Ok((p, cur, text, n))
}

/// The checks `write` makes before writing: the resolved path and, for an existing file,
/// its current bytes (it must have been read and be unchanged since).
pub(crate) fn write_check(
    state: &FileState,
    root: &std::path::Path,
    input: &Value,
) -> Result<(std::path::PathBuf, Option<Vec<u8>>), String> {
    let given = input["path"].as_str().unwrap_or_default();
    let content = input["content"].as_str();
    let p = sandbox::resolve(root, given)?;
    if p.is_dir() {
        return Err(format!("{given} é uma pasta"));
    }
    if p.exists() {
        if state.strict_writes() {
            rewrite_check(given, input)?;
        }
        let cur = check_fresh(state, &p, given)?;
        tutor_brief::check_write(&p, given, Some(&String::from_utf8_lossy(&cur)), content)?;
        return Ok((p, Some(cur)));
    }
    tutor_brief::check_write(&p, given, None, content)?;
    Ok((p, None))
}

/// Toolset 19 (E1): a `write` over a file that exists is a rewrite — refused unless the call says
/// so (`rewrite: true`) and why (`reason`); the permission policy then always asks the human.
fn rewrite_check(given: &str, input: &Value) -> Result<(), String> {
    let rewrite = input["rewrite"].as_bool() == Some(true);
    let reason = input["reason"].as_str().map(str::trim).unwrap_or_default();
    if !rewrite {
        return Err(format!(
            "REWRITE_REFUSED: {given} já existe. Muda só as linhas que mudam, com `edit` ou \
             `edit_lines` (o humano vê-as no editor). Reescrever o ficheiro inteiro só com \
             `rewrite: true` e `reason` (ficheiro gerado, mudança de quase tudo) — e o humano decide \
             sempre."
        ));
    }
    if reason.is_empty() {
        return Err(format!(
            "REWRITE_REFUSED: {given}: `rewrite: true` precisa de `reason` (porque é que o ficheiro \
             inteiro muda e `edit` não serve)"
        ));
    }
    Ok(())
}

pub struct Edit {
    pub state: Arc<FileState>,
}

impl Tool for Edit {
    fn name(&self) -> &str {
        "edit"
    }
    fn description(&self) -> &str {
        "Substitui texto exacto num ficheiro já lido: `old_string` tem de existir uma única vez \
         (inclui contexto suficiente para o tornar único) ou usa `replace_all`. Preserva a \
         indentação exacta. Falha se o ficheiro mudou desde o último `read`."
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "path": {"type": "string"},
                "old_string": {"type": "string"},
                "new_string": {"type": "string"},
                "replace_all": {"type": "boolean"}
            },
            "required": ["path", "old_string", "new_string"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        false
    }
    fn eager_input(&self) -> bool {
        true
    }
    fn run(&self, input: &Value, ctx: &ToolCtx) -> ToolOutput {
        let given = input["path"].as_str().unwrap_or_default();
        let old = input["old_string"].as_str().unwrap_or_default();
        let new = input["new_string"].as_str().unwrap_or_default();
        let all = input["replace_all"].as_bool().unwrap_or(false);
        let (p, _, text, n) = match edit_check(&self.state, &ctx.root, input) {
            Ok(t) => t,
            Err(e) => return ToolOutput::err(e),
        };
        // linha (1-based) onde começa a primeira substituição, no texto original
        let first = text
            .find(old)
            .map(|i| text[..i].matches('\n').count() + 1)
            .unwrap_or(1);
        let updated = if all {
            text.replace(old, new)
        } else {
            text.replacen(old, new, 1)
        };
        if let Err(e) = std::fs::write(&p, updated.as_bytes()) {
            return ToolOutput::err(format!("{given}: {e}"));
        }
        self.state.record(&p, updated.as_bytes());
        ToolOutput::ok(format!(
            "{given}: {} substituição(ões); a primeira a partir da linha {first}",
            if all { n } else { 1 }
        ))
    }
}

/// Toolset 8 (RF-E01/E02, docs/v2/RF-DELONIX-PLANO.md F2.1): replace (or insert) a range of
/// lines, anchored on their current text. With live hunks on, the IDE turns the call into a hunk
/// the human reviews; without (TUI/CLI) it writes directly. Toolset 9 stops calling it «the main
/// way» (the core prompt prefers `edit`; one guidance, not two that contradict each other).
pub struct EditLines {
    pub state: Arc<FileState>,
    pub v9: bool,
}

impl Tool for EditLines {
    fn name(&self) -> &str {
        "edit_lines"
    }
    fn description(&self) -> &str {
        if self.v9 {
            "Substitui as linhas start..end (1-based, como o `read` as numera) por new_text; com \
             start = end + 1 insere antes da linha start. `anchor` é o texto actual dessas linhas \
             (vazio ao inserir): se o ficheiro mudou, a alteração é recusada e relês o ficheiro. \
             Usa-o para inserir linhas num ponto ou trocar um bloco grande que acabaste de ler; \
             para mudanças pequenas prefere `edit`. Depois de uma alteração no mesmo ficheiro os \
             números das linhas seguintes mudam. O fim de linha (LF/CRLF) mantém-se. Exige ter \
             lido o ficheiro antes."
        } else {
            "A forma principal de alterar um ficheiro: substitui as linhas start..end (1-based, como \
             o `read` as numera) por new_text; com start = end + 1 insere antes da linha start. \
             `anchor` é o texto actual dessas linhas (vazio ao inserir): se o ficheiro mudou, a \
             alteração é recusada e relês o ficheiro. Muda só as linhas necessárias; o fim de linha \
             (LF/CRLF) do ficheiro mantém-se. Exige ter lido o ficheiro antes."
        }
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "path": {"type": "string"},
                "start": {"type": "integer", "minimum": 1},
                "end": {"type": "integer", "minimum": 0, "description": "start - 1 para inserir"},
                "new_text": {"type": "string", "description": "as linhas novas (vazio = apagar o intervalo)"},
                "anchor": {"type": "string", "description": "o texto actual das linhas start..end"}
            },
            "required": ["path", "start", "end", "new_text", "anchor"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        false
    }
    fn mutates_files(&self) -> bool {
        true
    }
    fn eager_input(&self) -> bool {
        true
    }
    fn run(&self, input: &Value, ctx: &ToolCtx) -> ToolOutput {
        let given = input["path"].as_str().unwrap_or_default();
        let (abs, _, changes) = match crate::hunks::plan_edit_lines(&self.state, &ctx.root, input) {
            Ok(p) => p,
            Err(e) => return ToolOutput::err(e),
        };
        let text = match std::fs::read(&abs) {
            Ok(b) => String::from_utf8_lossy(&b).to_string(),
            Err(e) => return ToolOutput::err(format!("{given}: {e}")),
        };
        let refs: Vec<&crate::hunks::Change> = changes.iter().collect();
        let updated = match crate::hunks::splice(&text, &refs) {
            Ok(t) => t,
            Err(e) => return ToolOutput::err(format!("{given}: {e}")),
        };
        if let Err(e) = std::fs::write(&abs, updated.as_bytes()) {
            return ToolOutput::err(format!("{given}: {e}"));
        }
        self.state.record(&abs, updated.as_bytes());
        let c = &changes[0];
        let l = c.lines();
        ToolOutput::ok(format!(
            "{given}: linhas {}–{} (+{} −{})",
            c.range.start, c.range.end, l.added, l.removed
        ))
    }
}

pub struct Write {
    pub state: Arc<FileState>,
    /// Toolset 19 (E1): only new files; a rewrite says so, with the reason.
    pub v19: bool,
}

impl Tool for Write {
    fn name(&self) -> &str {
        "write"
    }
    fn description(&self) -> &str {
        if self.v19 {
            return "Cria um ficheiro NOVO com o conteúdo completo (cria as pastas que faltem). Num \
                    ficheiro que já existe é recusado: muda só as linhas que mudam com `edit` ou \
                    `edit_lines`. Reescrever um ficheiro inteiro (gerado, ou que muda quase todo) só \
                    com `rewrite: true` e `reason`, depois de o ler — o humano decide sempre.";
        }
        "Cria um ficheiro com o conteúdo COMPLETO indicado (cria as pastas que faltem). Para \
         alterar um ficheiro existente prefere `edit`; sobrescrever exige tê-lo lido antes."
    }
    fn input_schema(&self) -> Value {
        let mut s = json!({
            "type": "object",
            "properties": {
                "path": {"type": "string"},
                "content": {"type": "string", "description": "conteúdo completo do ficheiro"}
            },
            "required": ["path", "content"],
            "additionalProperties": false
        });
        if self.v19 {
            s["properties"]["rewrite"] = json!({
                "type": "boolean",
                "description": "true só para substituir um ficheiro que existe por inteiro"
            });
            s["properties"]["reason"] = json!({
                "type": "string",
                "description": "com rewrite: porque é que o ficheiro inteiro muda"
            });
        }
        s
    }
    fn read_only(&self) -> bool {
        false
    }
    fn eager_input(&self) -> bool {
        true
    }
    fn run(&self, input: &Value, ctx: &ToolCtx) -> ToolOutput {
        let given = input["path"].as_str().unwrap_or_default();
        let content = input["content"].as_str().unwrap_or_default();
        let (p, cur) = match write_check(&self.state, &ctx.root, input) {
            Ok(t) => t,
            Err(e) => return ToolOutput::err(e),
        };
        let existed = cur.is_some();
        if let Some(dir) = p.parent() {
            if let Err(e) = std::fs::create_dir_all(dir) {
                return ToolOutput::err(format!("{given}: {e}"));
            }
            // a pasta acabada de criar também tem de ficar dentro da raiz
            if let Err(e) = sandbox::ensure_within(&ctx.root, dir) {
                return ToolOutput::err(e);
            }
        }
        if let Err(e) = std::fs::write(&p, content.as_bytes()) {
            return ToolOutput::err(format!("{given}: {e}"));
        }
        self.state.record(&p, content.as_bytes());
        ToolOutput::ok(format!(
            "{given}: {} ({} linhas)",
            if existed { "sobrescrito" } else { "criado" },
            content.lines().count()
        ))
    }
}
