//! Diagnósticos em cache, para o agente (ferramenta `lsp_diagnostics`, ADR-0003 F7). ADR-0012 B5a: saiu do `lsp.rs`;
//! só mudou a visibilidade.
//!
//! O servidor publica diagnósticos por ficheiro (`textDocument/publishDiagnostics`); além de
//! os enviar à UI, guardamos a última publicação de cada ficheiro. O agente lê esta cache —
//! não arranca nem controla sessões LSP (isso continua com a UI).

use super::*;

pub(super) fn diag_cache() -> &'static Mutex<HashMap<String, Value>> {
    static C: OnceLock<Mutex<HashMap<String, Value>>> = OnceLock::new();
    C.get_or_init(|| Mutex::new(HashMap::new()))
}

pub(super) fn active_roots() -> &'static Mutex<HashSet<String>> {
    static A: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    A.get_or_init(|| Mutex::new(HashSet::new()))
}

/// Quando cada ficheiro mudou pela última vez (`didChange`) e quando o servidor publicou
/// diagnósticos dele pela última vez. Um code action pedido logo depois de uma edição tem de
/// esperar pelos diagnósticos do texto novo: com os antigos, o contexto vem vazio ou errado e o
/// servidor não propõe a correcção (medido: o jdtls publica ~0,8 s depois do didChange).
pub(super) fn diag_stamps() -> &'static Mutex<(HashMap<String, Instant>, HashMap<String, Instant>)>
{
    static S: OnceLock<Mutex<(HashMap<String, Instant>, HashMap<String, Instant>)>> =
        OnceLock::new();
    S.get_or_init(|| Mutex::new((HashMap::new(), HashMap::new())))
}

/// Os diagnósticos em cache são de um texto mais antigo do que o actual?
pub(super) fn diagnostics_stale(changed: Option<Instant>, published: Option<Instant>) -> bool {
    match (changed, published) {
        (Some(c), Some(p)) => p < c,
        (Some(_), None) => true,
        _ => false,
    }
}

/// Espera (até `max`) que o servidor publique os diagnósticos do texto actual de `uri`.
pub(super) fn wait_fresh_diagnostics(uri: &str, max: Duration) {
    let t0 = Instant::now();
    loop {
        let stale = {
            let s = diag_stamps().lock().unwrap();
            diagnostics_stale(s.0.get(uri).copied(), s.1.get(uri).copied())
        };
        if !stale || t0.elapsed() >= max {
            return;
        }
        thread::sleep(Duration::from_millis(50));
    }
}

pub(super) fn cache_diagnostics(params: &Value) {
    if let Some(uri) = params["uri"].as_str() {
        diag_stamps()
            .lock()
            .unwrap()
            .1
            .insert(uri.to_string(), Instant::now());
        let diags = params["diagnostics"].clone();
        let mut c = diag_cache().lock().unwrap();
        if diags.as_array().is_some_and(|a| a.is_empty()) {
            c.remove(uri);
        } else {
            c.insert(uri.to_string(), diags);
        }
    }
}

/// Uma linha por diagnóstico: `caminho:linha:coluna gravidade: mensagem`.
pub(super) fn format_diagnostics(
    root: &std::path::Path,
    only: Option<&std::path::Path>,
    cache: &HashMap<String, Value>,
) -> Vec<String> {
    let mut out = vec![];
    let mut uris: Vec<&String> = cache.keys().collect();
    uris.sort();
    for uri in uris {
        let path = std::path::PathBuf::from(uri.strip_prefix("file://").unwrap_or(uri));
        if !path.starts_with(root) || only.is_some_and(|o| o != path) {
            continue;
        }
        let rel = path
            .strip_prefix(root)
            .unwrap_or(&path)
            .display()
            .to_string();
        for d in cache[uri].as_array().into_iter().flatten() {
            let sev = match d["severity"].as_u64() {
                Some(1) => "erro",
                Some(2) => "aviso",
                Some(3) => "info",
                _ => "nota",
            };
            let line = d["range"]["start"]["line"].as_u64().unwrap_or(0) + 1;
            let col = d["range"]["start"]["character"].as_u64().unwrap_or(0) + 1;
            let msg = d["message"]
                .as_str()
                .unwrap_or("")
                .lines()
                .next()
                .unwrap_or("");
            out.push(format!("{rel}:{line}:{col} {sev}: {msg}"));
        }
    }
    out
}

/// `lsp_diagnostics`: os erros e avisos que o servidor de linguagem já publicou.
pub struct LspDiagnosticsTool;

impl tutor_agent::Tool for LspDiagnosticsTool {
    fn name(&self) -> &str {
        "lsp_diagnostics"
    }
    fn description(&self) -> &str {
        "Erros e avisos do servidor de linguagem (rust-analyzer, gopls, tsserver…) para o \
         projecto ou um ficheiro (`path`). Só tem o que o servidor já publicou (ficheiros \
         abertos/indexados); se não houver servidor activo, usa `lint`/`run_tests`."
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {"path": {"type": "string"}},
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        true
    }
    fn run(&self, input: &Value, ctx: &tutor_agent::ToolCtx) -> tutor_agent::ToolOutput {
        let root = std::fs::canonicalize(&ctx.root).unwrap_or_else(|_| ctx.root.clone());
        let only = match input["path"].as_str().filter(|p| !p.trim().is_empty()) {
            Some(p) => match tutor_agent::sandbox::resolve(&ctx.root, p) {
                Ok(abs) => Some(abs),
                Err(e) => return tutor_agent::ToolOutput::err(e),
            },
            None => None,
        };
        let active: Vec<String> = active_roots()
            .lock()
            .unwrap()
            .iter()
            .filter(|r| r.starts_with(&root.display().to_string()))
            .cloned()
            .collect();
        if active.is_empty() {
            return tutor_agent::ToolOutput::ok(
                "não há servidor de linguagem activo para este projecto (a UI arranca-o ao abrir \
                 ficheiros) — usa `lint` ou `run_tests` para verificar",
            );
        }
        let lines = format_diagnostics(&root, only.as_deref(), &diag_cache().lock().unwrap());
        tutor_agent::ToolOutput::ok(if lines.is_empty() {
            "sem erros nem avisos publicados pelo servidor de linguagem".to_string()
        } else {
            lines.join("\n")
        })
    }
}
