//! As ferramentas do agente (F2): ficheiros, pesquisa, shell, verificação e git.
//!
//! Todas correm dentro da raiz do projecto ([`crate::sandbox`]) e limitam o que
//! devolvem ao modelo. O [`FileState`] é partilhado entre `read`, `edit` e `write`
//! da mesma sessão: só se edita ou sobrescreve um ficheiro que o agente leu, e que
//! não mudou desde então.

mod exec;
pub mod flow;
mod fs;
mod git;
pub mod memory;
mod search;
pub mod subwork;
pub mod web;

use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use crate::tool::Tool;

pub use exec::{run_process, run_process_io, shell, ExecOutcome, MAX_TIMEOUT};
pub(crate) use fs::{check_fresh, edit_check, write_check};
pub use fs::{MAP_HEAD_LINES, MAP_OVER_LINES};

/// Toolset 25: the symbols of a file — its path relative to the root and its text — with their 1-based line
/// ranges, as the host's syntax map gives them (`tutor-agent` does not parse languages). With it, a `read` of a
/// long file without `offset`/`limit` gives the start of the file and this map instead of 500 lines.
#[derive(Clone)]
pub struct Outliner(pub Arc<OutlineFn>);

/// `(path relative to the root, text) → symbols`.
pub type OutlineFn = dyn Fn(&str, &str) -> Vec<crate::issue_prompt::Symbol> + Send + Sync;

impl std::fmt::Debug for Outliner {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Outliner")
    }
}

/// One write of the agent's accepted hunks: from which content to which, and the lines each hunk took and left.
#[derive(Debug, Clone)]
pub struct OwnWrite {
    pub before: u64,
    pub after: u64,
    /// `(the hunk's lines in `before`, how many lines it left there)`; an insert has `end == start - 1`.
    pub hunks: Vec<(crate::hunks::LineRange, usize)>,
}

/// The writes kept per file: far more than one answer of the model changes.
const OWN_WRITES: usize = 64;

/// Impressão digital do conteúdo de cada ficheiro tal como o agente o viu pela última vez.
#[derive(Default, Debug)]
pub struct FileState {
    seen: Mutex<HashMap<PathBuf, u64>>,
    /// The latest writes of the agent's own hunks, by file, in order ([`OwnWrite`]).
    own: Mutex<HashMap<PathBuf, Vec<OwnWrite>>>,
    /// Toolset 19 (E1): `write` only creates files; over an existing one it needs `rewrite`.
    strict_writes: std::sync::atomic::AtomicBool,
}

impl FileState {
    pub fn fingerprint(bytes: &[u8]) -> u64 {
        let mut h = std::collections::hash_map::DefaultHasher::new();
        bytes.hash(&mut h);
        h.finish()
    }
    pub fn record(&self, p: &std::path::Path, bytes: &[u8]) {
        self.seen
            .lock()
            .unwrap()
            .insert(p.to_path_buf(), Self::fingerprint(bytes));
    }
    pub fn seen(&self, p: &std::path::Path) -> Option<u64> {
        self.seen.lock().unwrap().get(p).copied()
    }
    pub fn record_own(&self, p: &std::path::Path, w: OwnWrite) {
        let mut own = self.own.lock().unwrap();
        let v = own.entry(p.to_path_buf()).or_default();
        if v.len() == OWN_WRITES {
            v.remove(0);
        }
        v.push(w);
    }
    /// The agent's own writes that took the file from `from` to `to`, when nothing else changed it in between.
    pub fn own_since(&self, p: &std::path::Path, from: u64, to: u64) -> Option<Vec<OwnWrite>> {
        let own = self.own.lock().unwrap();
        let v = own.get(p)?;
        let i = v.iter().rposition(|w| w.before == from)?;
        let chain = &v[i..];
        let whole =
            chain.windows(2).all(|w| w[0].after == w[1].before) && chain.last()?.after == to;
        whole.then(|| chain.to_vec())
    }
    /// Toolset 19: from now on `write` refuses an existing file unless the call says `rewrite`
    /// (with a reason) — the change goes by `edit`/`edit_lines`, only on the lines that change.
    pub fn set_strict_writes(&self, on: bool) {
        self.strict_writes
            .store(on, std::sync::atomic::Ordering::Relaxed);
    }
    pub fn strict_writes(&self) -> bool {
        self.strict_writes
            .load(std::sync::atomic::Ordering::Relaxed)
    }
}

/// Opções do conjunto de ferramentas de uma sessão.
#[derive(Debug, Clone)]
pub struct ToolsetOptions {
    /// Comando de testes detectado do projecto (`run_tests`); sem ele a ferramenta não existe.
    pub test_cmd: Option<String>,
    /// Comando de lint/typecheck detectado (`lint`); idem.
    pub lint_cmd: Option<String>,
    /// Timeout por omissão do `bash` (o modelo pode pedir até [`exec::MAX_TIMEOUT`]).
    pub bash_timeout: Duration,
    /// The read/edit/write state to share with the host (live hunks, RF-CODEV-STREAM);
    /// `None` creates a private one.
    pub files: Option<Arc<FileState>>,
    /// The toolset version whose tool descriptions to use (a session keeps the one it started
    /// with; [`agent_tools`] sets it). Sub-agents and the TUI/CLI use the current one.
    pub version: u32,
    /// Toolset 9: this session works on a Project issue, so it gets `finish_issue` (the other
    /// sessions do not pay for a tool they never use).
    pub issue: bool,
    /// H1: the OS sandbox `bash` and `run_tests`/`lint` run in (`None`: not available here).
    pub sandbox: Option<Arc<crate::os_sandbox::OsSandbox>>,
    /// Toolset 25: the host's syntax map, for the map of a long file in `read` (`None`: `read` pages as before —
    /// the TUI/CLI and the sub-agents, which read for the session).
    pub outliner: Option<Outliner>,
}

impl Default for ToolsetOptions {
    fn default() -> Self {
        ToolsetOptions {
            test_cmd: None,
            lint_cmd: None,
            bash_timeout: Duration::from_secs(120),
            files: None,
            version: TOOLSET_VERSION,
            issue: false,
            sandbox: None,
            outliner: None,
        }
    }
}

/// As ferramentas de programação, por ordem fixa (mudar a ordem invalida a cache).
pub fn coding_tools(opts: &ToolsetOptions) -> Vec<Arc<dyn Tool>> {
    let state = opts.files.clone().unwrap_or_default();
    // toolset 19: the rule lives in the shared state, so the host's live hunks plan it the same way
    state.set_strict_writes(opts.version >= 19);
    let mut v: Vec<Arc<dyn Tool>> = vec![
        Arc::new(fs::Read {
            state: state.clone(),
            v9: opts.version >= 9,
            images: opts.version >= 16,
            // toolset 25: a long file read whole gives its start and its symbols (only with the host's map)
            map: if opts.version >= 25 {
                opts.outliner.clone()
            } else {
                None
            },
        }),
        Arc::new(search::Glob),
        Arc::new(search::Grep),
        Arc::new(fs::Edit {
            state: state.clone(),
        }),
        Arc::new(fs::Write {
            state,
            // toolset 19 (E1): only new files, a rewrite says so (a new schema: older sessions keep theirs)
            v19: opts.version >= 19,
        }),
        Arc::new(exec::Bash {
            default_timeout: opts.bash_timeout,
            sandbox: opts.sandbox.clone(),
            // toolset 12: the `unsandboxed` parameter (a new schema: older sessions keep theirs)
            escape: opts.version >= 12,
            // toolset 19: the description says files change by `edit`, never by the shell
            v19: opts.version >= 19,
        }),
        Arc::new(git::GitStatus),
        Arc::new(git::GitDiff),
    ];
    if let Some(c) = opts.test_cmd.as_ref().filter(|c| !c.trim().is_empty()) {
        v.push(Arc::new(
            exec::Verify::tests(c.trim()).sandboxed(opts.sandbox.clone()),
        ));
    }
    if let Some(c) = opts.lint_cmd.as_ref().filter(|c| !c.trim().is_empty()) {
        v.push(Arc::new(
            exec::Verify::lint(c.trim()).sandboxed(opts.sandbox.clone()),
        ));
    }
    v
}

/// Versão do conjunto de ferramentas gravada com cada sessão: retomar uma sessão usa o
/// conjunto com que ela começou (mudar as ferramentas muda o prefixo do pedido, e o
/// *preserved thinking* recusa-o). 1 = F2–F5; 2 = + todo_write/exit_plan/task (F6);
/// 3 = + skill e as ferramentas injectadas pelo anfitrião (lsp_diagnostics, MCP) (F7);
/// 4 = + as ferramentas do anfitrião da versão 4 (`arch_propose`, Studio de arquitectura);
/// 5 = `exit_plan` com passos e ficheiros, `task` com papéis (A3: HARNESS-01/06);
/// 6 = + `ask_human`/`suggest`; 7 = + `finish_issue`; 8 = + `edit_lines`;
/// 9 = conjuntos por tipo de sessão (`finish_issue` só nas issues, `arch_propose` só nas
/// sessões de arquitectura — o anfitrião decide) e as descrições de `read`/`edit_lines` que
/// poupam tokens (ler por excertos, uma só ferramenta de edição preferida);
/// 10 = `finish_issue` responde também a cada item da Definition of Done (Board B: o anfitrião
/// dá a DoD do projecto; o Project verifica-a antes da Review);
/// 11 = + as ferramentas do anfitrião das sessões de backlog (`backlog_propose`,
/// `project_propose`; `/backlog` e `/project`), só nessas sessões — as outras ficam iguais;
/// 12 = o `bash` ganha `unsandboxed` (H1: correr um comando fora da sandbox do sistema, sempre
/// com aprovação humana). A sandbox em si vale para todas as sessões (não muda o prefixo);
/// 13 = + a ferramenta do anfitrião `ide` (H3: o que o IDE sabe, por acção; as skills embutidas dizem quais).
/// 14 = a `ide` ganha as acções de Platform/SRE/DevOps (H4: runbooks, incidentes, fila, IaC, Kubernetes, deploy),
///      cada uma com o seu nível — leitura, acção (aprovação + auditoria) ou só do humano.
/// 15 = + `web_fetch` (H5a: ler uma página; o domínio decide-se na política de permissões).
/// 16 = o `read` devolve imagens (H5c: PNG, JPEG, GIF, WebP como imagem; a descrição di-lo).
/// 17 = o `task` ganha o papel `implementer` (H5f: altera numa worktree só dele e devolve um patch).
/// 18 = o `backlog_propose` das sessões de backlog aceita o que já está construído (`done`: os ficheiros
///      e os testes que o provam); as outras sessões ficam iguais.
/// 19 = E1 (o código escreve-se no editor, só nas linhas que mudam): o `write` só cria ficheiros — num que
///      existe recusa e manda usar `edit`/`edit_lines`, salvo `rewrite: true` com `reason`, que pergunta
///      SEMPRE ao humano —, e o `bash` diz que não se mudam ficheiros pela shell.
/// 20 = E2: a `ide` do anfitrião ganha as leituras da especificação (`spec.check`, `spec.show`, `spec.trace`:
///      docs/spec e docs/adr). Nenhuma ferramenta do agente muda; a 19 retoma com a `ide` da 14.
/// 21 = E4: a `ide` ganha `work.bind` (a porta guiada: ligar a conversa a um requisito com critérios, ou uma
///      mudança trivial com motivo — pergunta sempre). A porta só vale nas sessões a partir desta.
/// 22 = A1: as sessões de depuração (`/debug`) ganham a ferramenta `debug` do anfitrião (um programa ou um
///      teste no depurador real, dentro da sandbox: breakpoints, pilha, variáveis); as outras ficam iguais.
/// 23 = A2: as sessões de preço (`/pricing`) ganham a ferramenta `pricing` do anfitrião (factos medidos da pasta,
///      a conta da estimativa — PERT, taxas, contingência, margem, imposto, assinatura — e a verificação das fontes
///      do documento da estimativa); as outras ficam iguais.
/// 24 = H7: o `task` ganha `agent` (um agente do projecto, `.dxtutor/agents/<nome>.md`, ou da pessoa: o prompt e
///      as ferramentas de leitura dele) e chega a `memory` (a memória da pessoa, para todos os projectos: ler corre,
///      gravar e apagar perguntam sempre).
/// 25 = o `read` de um ficheiro com mais de 500 linhas, sem `offset`/`limit`, devolve o início e o mapa dos símbolos
///      (cada um com o intervalo de linhas, pelo mapa sintáctico do anfitrião) em vez das primeiras 500 linhas; o
///      modelo lê depois só o intervalo de que precisa. A descrição do `read` di-lo (só onde o anfitrião dá o mapa).
/// 26 = o Co-Dev governa o backlog (decisão do dono, 2026-12-22): a `ide` ganha `project.next` (a issue em curso,
///      a próxima que pode começar, o que espera pela pessoa, ou que o projecto TERMINOU) e `project.start` (pergunta
///      SEMPRE à pessoa, com a story; no sim, o cartão passa a Em curso, a conversa fica ligada à issue e o modelo
///      recebe o prompt só dela). A descrição da `ide` diz que o backlog conduz o trabalho e que o desenvolvimento é
///      test-first. A 25 retoma com a `ide` da 21. Como uma issue pode começar a meio de uma conversa, o
///      `finish_issue` passa a estar em todas as sessões (sem issue, diz que não há nada para fechar).
/// 27 = o `ask_human` leva várias perguntas de uma vez (até 12), cada uma com as opções, o que cada opção implica e
///      `multi_select` (decisão do dono, 2026-12-26): a pessoa responde num cartão. A 26 fica com a pergunta única.
pub const TOOLSET_VERSION: u32 = 27;

/// O estado partilhado entre as ferramentas de fluxo e a sessão.
#[derive(Clone, Default)]
pub struct FlowState {
    /// Modo plano: a política recusa alterações; `exit_plan` desliga-o quando aprovado.
    pub plan_mode: Arc<std::sync::atomic::AtomicBool>,
    pub todos: Arc<Mutex<Vec<flow::Todo>>>,
    /// Toolset 6 (RF-G08): the human approved a plan in this turn (`exit_plan`); the host
    /// clears it at each new request.
    pub plan_approved: Arc<std::sync::atomic::AtomicBool>,
    /// The plan itself, while it is open: the policy holds the changes to its files, and the reminders repeat it.
    pub plan: Arc<Mutex<Option<flow::ApprovedPlan>>>,
    /// Toolset 6 (RF-G06): the question the agent asked the human in this turn (`ask_human`).
    pub question: Arc<Mutex<Option<String>>>,
    /// Toolset 27: the same questions with their choices, for the card the person answers.
    pub questions: Arc<Mutex<Option<serde_json::Value>>>,
    /// Toolset 6 (RF-G02/B05): what the agent suggested outside the request (`suggest`):
    /// `(title, why)`, taken by the host to the Project inbox.
    pub suggestions: Arc<Mutex<Vec<(String, String)>>>,
    /// Toolset 7 (RF-B06): the acceptance criteria of the issue this turn works on (set by
    /// the host); `finish_issue` must answer each one.
    pub criteria: Arc<Mutex<Vec<String>>>,
    /// Toolset 7: the table `finish_issue` answered; the issue is over for the agent (in Auto
    /// too, RF-G04) and the host sends it to Review.
    pub finished: Arc<Mutex<Option<serde_json::Value>>>,
    /// Toolset 10 (Board B): the project's Definition of Done (set by the host with the
    /// criteria); `finish_issue` answers each item.
    pub dod: Arc<Mutex<Vec<String>>>,
    /// S4b: the host's check before an issue ends (the security analysis of the work; `finish_issue` is held
    /// while it says no).
    pub finish_gate: Arc<Mutex<Option<flow::FinishGate>>>,
}

/// O conjunto de ferramentas de uma sessão, na versão `version`, por ordem fixa.
pub fn agent_tools(
    opts: &ToolsetOptions,
    version: u32,
    flow_state: &FlowState,
    subagent: Option<flow::SubagentSpec>,
    extras: Vec<Arc<dyn Tool>>,
) -> Vec<Arc<dyn Tool>> {
    // the edit tools share one file state (what was read, and when)
    let state = opts.files.clone().unwrap_or_default();
    let opts = &ToolsetOptions {
        files: Some(state.clone()),
        version,
        ..opts.clone()
    };
    let mut v = coding_tools(opts);
    if version >= 2 {
        v.push(Arc::new(flow::TodoWrite {
            todos: flow_state.todos.clone(),
        }));
        v.push(Arc::new(flow::ExitPlan {
            plan_mode: flow_state.plan_mode.clone(),
            steps: version >= 5,
            approved: (version >= 6).then(|| flow_state.plan_approved.clone()),
            plan: flow_state.plan.clone(),
            todos: flow_state.todos.clone(),
        }));
        if let Some(spec) = subagent {
            v.push(Arc::new(flow::Task {
                spec,
                roles: version >= 5,
                implementer: version >= 17,
                agents: version >= 24,
            }));
        }
    }
    if version >= 3 {
        v.push(Arc::new(crate::extensions::SkillTool));
        v.extend(extras); // pela ordem que o anfitrião der (determinística por sessão)
    }
    // toolset 6 (docs/v2/RF-DELONIX-PLANO.md F1.7/F1.10): at the end, so the toolset 5
    // prefix stays byte for byte
    if version >= 6 {
        v.push(Arc::new(flow::AskHuman {
            question: flow_state.question.clone(),
            questions: flow_state.questions.clone(),
            v27: version >= 27,
        }));
        v.push(Arc::new(flow::Suggest {
            suggestions: flow_state.suggestions.clone(),
        }));
    }
    // toolset 7 (F4.5): the end of an issue, after the toolset 6 tools; from toolset 9 only in
    // the sessions that work on an issue; from toolset 26 in every session (an issue may start mid-conversation,
    // `ide project.next`; without one, `finish_issue` says there is nothing to close)
    if version >= 7 && (version < 9 || opts.issue || version >= 26) {
        v.push(Arc::new(flow::FinishIssue {
            criteria: flow_state.criteria.clone(),
            finished: flow_state.finished.clone(),
            dod: (version >= 10).then(|| flow_state.dod.clone()),
            gate: flow_state.finish_gate.clone(),
            next_hint: version >= 26,
        }));
    }
    // toolset 8 (F2.1): line edits anchored on the lines' text
    if version >= 8 {
        v.push(Arc::new(fs::EditLines {
            state,
            v9: version >= 9,
        }));
    }
    // toolset 15 (H5a): read a web page — at the end, so the toolset 14 prefix stays byte for byte
    if version >= 15 {
        v.push(Arc::new(web::WebFetch));
    }
    // toolset 24 (H7): the person's memory — at the end, so the toolset 23 prefix stays (but for the `task` schema)
    if version >= 24 {
        v.push(Arc::new(memory::Memory::of_user()));
    }
    v
}

/// Um caminho temporário único por chamada (pid + contador + nanossegundos): ficheiros
/// usados por operações em paralelo nunca colidem.
pub fn unique_temp(prefix: &str, ext: &str) -> std::path::PathBuf {
    static N: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let n = N.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let ns = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.subsec_nanos())
        .unwrap_or(0);
    std::env::temp_dir().join(format!("{prefix}-{}-{n}-{ns}.{ext}", std::process::id()))
}

/// Corta texto longo mantendo início e fim, com um aviso do que se omitiu.
pub(crate) fn head_tail(s: &str, max_chars: usize) -> String {
    let n = s.chars().count();
    if n <= max_chars {
        return s.to_string();
    }
    let head: String = s.chars().take(max_chars * 2 / 3).collect();
    let tail: String = s.chars().skip(n - max_chars / 3).collect();
    format!("{head}\n…[{} caracteres omitidos]…\n{tail}", n - max_chars)
}

/// Heurística de binário: um NUL nos primeiros 8 KB.
pub(crate) fn looks_binary(bytes: &[u8]) -> bool {
    bytes.iter().take(8192).any(|&b| b == 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toolset_order_is_fixed_and_verify_tools_are_optional() {
        let names = |o: &ToolsetOptions| {
            coding_tools(o)
                .iter()
                .map(|t| t.name().to_string())
                .collect::<Vec<_>>()
        };
        let base = names(&ToolsetOptions::default());
        assert_eq!(
            base,
            [
                "read",
                "glob",
                "grep",
                "edit",
                "write",
                "bash",
                "git_status",
                "git_diff"
            ]
        );
        let full = names(&ToolsetOptions {
            test_cmd: Some("cargo test".into()),
            lint_cmd: Some(" ".into()),
            ..Default::default()
        });
        assert_eq!(full.last().unwrap(), "run_tests");
        assert_eq!(full.len(), base.len() + 1);
    }

    #[test]
    fn read_only_flags_and_eager_inputs() {
        for t in coding_tools(&ToolsetOptions {
            test_cmd: Some("x".into()),
            lint_cmd: Some("y".into()),
            ..Default::default()
        }) {
            let ro = matches!(
                t.name(),
                "read" | "glob" | "grep" | "git_status" | "git_diff"
            );
            assert_eq!(t.read_only(), ro, "{}", t.name());
            assert_eq!(
                t.eager_input(),
                matches!(t.name(), "edit" | "write"),
                "{}",
                t.name()
            );
            // schemas fechados: o validador recusa propriedades inventadas
            assert_eq!(
                t.input_schema()["additionalProperties"],
                false,
                "{}",
                t.name()
            );
        }
    }

    #[test]
    fn head_tail_keeps_both_ends() {
        let s = format!("A{}Z", "x".repeat(1000));
        let c = head_tail(&s, 100);
        assert!(c.starts_with('A') && c.ends_with('Z') && c.contains("omitidos"));
        assert_eq!(head_tail("curto", 100), "curto");
    }
}
