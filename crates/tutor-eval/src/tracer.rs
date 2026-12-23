//! Visualizador de execução passo-a-passo (estilo "Python Tutor") — **honesto**.
//!
//! Corre um programa do aluno sob `sys.settrace` e devolve um TRAÇO REAL da
//! execução: cada passo é uma linha/call/return efectivamente executada, com as
//! variáveis locais do frame do aluno, a profundidade da pilha e o comprimento do
//! stdout acumulado até esse ponto. Nada é inventado — o traço é o que o CPython
//! observou mesmo.
//!
//! # Desenho
//!
//! 1. Um **harness** Python embebido ([`HARNESS`], o ficheiro `trace_harness.py`)
//!    instala `sys.settrace`, executa o código do aluno num namespace próprio (via
//!    `exec`) e, a cada evento de linha/call/return do **ficheiro do aluno**
//!    (ignorando frames internos), regista `{line, event, func, depth, locals,
//!    stdout_len}`. O stdout do programa é capturado por redirecção de `sys.stdout`
//!    e não contamina o JSON. Ao fim, emite para o stdout real um único objecto
//!    JSON `{steps, stdout, error?, truncated?}`. Um tecto de passos
//!    ([`MAX_STEPS`](trace_harness) = 2000) aborta ordenadamente a execução e
//!    assinala a truncagem.
//! 2. O lado Rust corre `python3` como **subprocesso sandboxado** com o mesmo
//!    endurecimento do avaliador ([`crate::runner`]): ambiente mínimo
//!    (`env_clear` + o essencial + `PYTHON*` seguras), grupo/sessão próprios
//!    (`setsid`/`killpg`), `setrlimit` (CPU/AS/FSIZE/NPROC) e um timeout de
//!    parede. Lê o JSON do stdout e devolve-o como [`ExecutionTrace`].
//!
//! Para outras linguagens (ex.: Rust) devolve-se `supported = false` com uma nota
//! honesta: o traço passo-a-passo precisaria de um depurador (gdb/lldb) que não
//! está aqui integrado.

use std::path::Path;
use std::process::Command;
use std::time::Duration;

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};

use crate::runner::{run_guarded, Rlimits};
use crate::timeline::{lanes, Lane, Mark, ThreadSeen};

/// O harness Python embebido no binário (fonte única da verdade do traço).
const HARNESS: &str = include_str!("trace_harness.py");

/// Tempo de parede máximo para o traçado (inclui o arranque do interpretador).
/// Um programa legítimo instrumentado por `settrace` é algumas ordens mais lento
/// que a execução directa, por isso damos a mesma folga da sonda.
const TRACE_TIMEOUT: Duration = Duration::from_secs(15);

/// Limites de recursos para o processo `python3`. Mais folga de espaço de
/// endereçamento que a sonda Rust: o interpretador CPython mapeia bem mais
/// memória virtual ao arrancar que um binário Rust nu.
const TRACE_LIMITS: Rlimits = Rlimits {
    cpu_secs: 20,
    as_bytes: 2 * 1024 * 1024 * 1024,
    fsize_bytes: 64 * 1024 * 1024,
    nproc: 256,
};

// ── Modelo de domínio (reexportado) ──────────────────────────────────────────

/// Uma variável local observada num passo: nome, `repr()` truncado e o
/// `type(...).__name__`. Tudo lido do frame real do aluno.
#[derive(Debug, Clone, Deserialize)]
pub struct Var {
    pub name: String,
    pub value: String,
    pub ty: String,
    /// O objecto do heap para onde aponta (o `id` de um [`HeapObject`] do passo).
    #[serde(default)]
    pub at: Option<String>,
}

/// Um objecto do heap a que se chega pelas variáveis do passo (ADR-0018 G9d), lido do programa a correr.
#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct HeapObject {
    /// o endereço, em hexadecimal: duas variáveis com o mesmo partilham o objecto
    pub id: String,
    pub ty: String,
    /// o que o runtime diz dele: `len 3 · capacity 4`, `strong 2 · weak 0`
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub items: Vec<HeapItem>,
    /// quantos elementos ficaram de fora
    #[serde(default)]
    pub more: u32,
}

#[derive(Debug, Clone, PartialEq, Deserialize, Serialize)]
pub struct HeapItem {
    /// o índice, a chave ou o nome do campo (vazio: o próprio conteúdo)
    pub key: String,
    pub value: String,
    /// o objecto para onde aponta, quando é um dos que se mostram
    #[serde(default)]
    pub to: Option<String>,
}

/// Um passo do traço: a linha prestes a executar (ou o call/return), a função, a
/// profundidade da pilha, as variáveis locais e o comprimento do stdout até aqui.
#[derive(Debug, Clone, Deserialize)]
pub struct TraceStep {
    /// `f_lineno` do frame — a linha (base 1) a que o evento ocorreu.
    pub line: u32,
    /// `"line"`, `"call"` ou `"return"`.
    pub event: String,
    /// `co_name` do frame (`"<module>"` no topo).
    pub func: String,
    /// Profundidade da pilha de frames do aluno (módulo = 0).
    pub depth: u32,
    /// Variáveis locais do frame nesse instante.
    pub locals: Vec<Var>,
    /// Comprimento, em caracteres, do stdout acumulado até este passo.
    pub stdout_len: u32,
    /// A thread do passo e quando foi (o relógio e o CPU dela).
    #[serde(default)]
    pub mark: Mark,
    /// Os objectos a que se chega pelas variáveis; `None`: os do passo anterior da mesma thread.
    #[serde(default)]
    pub heap: Option<Vec<HeapObject>>,
}

/// O traço completo de uma execução. `supported = false` para linguagens sem
/// suporte de traçado aqui (com a razão honesta em `notes`).
#[derive(Debug, Clone)]
pub struct ExecutionTrace {
    pub supported: bool,
    pub notes: String,
    pub steps: Vec<TraceStep>,
    pub stdout: String,
    /// As threads do programa, cada uma com as linhas em que esteve e quanto tempo.
    pub threads: Vec<Lane>,
}

// ── Desserialização do JSON do harness ───────────────────────────────────────

#[derive(Deserialize)]
struct HarnessOutput {
    steps: Vec<TraceStep>,
    stdout: String,
    #[serde(default)]
    error: Option<String>,
    #[serde(default)]
    truncated: Option<u32>,
    /// O heap só se guardou até este passo (o tecto do traço inteiro).
    #[serde(default)]
    heap_until: Option<u32>,
    #[serde(default)]
    threads: Vec<ThreadSeen>,
    /// O programa não acabava e o harness parou-o (µs desde o início).
    #[serde(default)]
    stopped_us: Option<u64>,
}

// ── API pública ──────────────────────────────────────────────────────────────

/// Traça a execução de `code` na linguagem `language`. Só `"python"` (ou `"py"`)
/// é suportado aqui; as restantes devolvem `supported = false` com nota honesta.
pub fn trace_execution(language: &str, code: &str) -> Result<ExecutionTrace> {
    match language.trim().to_ascii_lowercase().as_str() {
        "python" | "py" | "python3" => trace_python(code),
        // Rust não tem `settrace`; traçamo-lo por instrumentação de código-fonte
        // (parse com `syn`, injecção de chamadas de traço). Ver [`crate::rust_tracer`].
        "rust" | "rs" => crate::rust_tracer::trace_rust(code),
        // Go ainda não tem traçador aqui: precisaria de um depurador (delve) ou de
        // instrumentação do AST (go/ast), nenhum integrado. Honestamente não suportado.
        "go" | "golang" => Ok(ExecutionTrace {
            supported: false,
            notes: "Step-through execution tracing for Go is coming; it would need a \
                    debugger (delve) or AST instrumentation, which isn't wired up yet."
                .to_string(),
            steps: Vec::new(),
            stdout: String::new(),
            threads: Vec::new(),
        }),
        other => Ok(ExecutionTrace {
            supported: false,
            notes: format!(
                "Step-through execution tracing is available for Python and Rust here; {other} \
                 would need a debugger (gdb/lldb), which isn't installed."
            ),
            steps: Vec::new(),
            stdout: String::new(),
            threads: Vec::new(),
        }),
    }
}

/// Corre o harness `settrace` sobre `code` com `python3` sandboxado e devolve o
/// traço real. Nunca rebenta por o programa do aluno falhar — o erro de execução
/// vai em `notes` e os passos recolhidos até ali são preservados.
pub fn trace_python(code: &str) -> Result<ExecutionTrace> {
    // Motor != Host ⇒ corre o mesmo harness `settrace` dentro do container
    // `python:3.12-slim`; o JSON sai no stdout do container. Host mantém-se exacto.
    if crate::container::current_engine() != crate::container::SandboxEngine::Host {
        return trace_python_container(code);
    }

    let dir = tempfile::Builder::new()
        .prefix("dxtutor-trace-")
        .tempdir()
        .context("criar directório temporário do traçado")?;
    let root = dir.path();

    // O ficheiro do aluno: o harness compila-o com este caminho, logo os frames
    // do aluno ficam identificáveis por `co_filename`.
    let student_path = root.join("student.py");
    std::fs::write(&student_path, code).context("escrever o código do aluno")?;

    let harness_path = root.join("trace_harness.py");
    std::fs::write(&harness_path, HARNESS).context("escrever o harness de traçado")?;

    let mut cmd = Command::new("python3");
    cmd.current_dir(root);
    cmd.arg(&harness_path);
    cmd.arg(&student_path);
    configure_python_env(&mut cmd, root);

    let outcome = run_guarded(cmd, root, "trace", TRACE_TIMEOUT, Some(TRACE_LIMITS))
        .context("correr o harness de traçado com python3")?;

    if outcome.timed_out {
        return Ok(ExecutionTrace {
            supported: true,
            notes: format!(
                "trace timed out after {}s and was terminated (possible infinite loop)",
                TRACE_TIMEOUT.as_secs()
            ),
            steps: Vec::new(),
            stdout: String::new(),
            threads: Vec::new(),
        });
    }

    // O JSON sai no stdout do harness (que o `run_guarded` redireccionou para
    // ficheiro). A interpretação é partilhada com o caminho container.
    Ok(parse_harness_output(&outcome.stdout, &outcome.stderr))
}

/// Caminho container do [`trace_python`]: escreve `student.py` + `trace_harness.py`
/// num tempdir montado em `/work` e corre `python3 trace_harness.py student.py` no
/// container `python:3.12-slim` (sem rede). O JSON do harness sai no stdout do
/// container e é interpretado por [`parse_harness_output`], igual ao host.
fn trace_python_container(code: &str) -> Result<ExecutionTrace> {
    use crate::container::{image_for, run_in_container, ContainerSpec};

    let dir = tempfile::Builder::new()
        .prefix("dxtutor-trace-")
        .tempdir()
        .context("criar directório temporário do traçado")?;
    let root = dir.path();
    std::fs::write(root.join("student.py"), code).context("escrever o código do aluno")?;
    std::fs::write(root.join("trace_harness.py"), HARNESS)
        .context("escrever o harness de traçado")?;

    let image = image_for("python").expect("python tem imagem conhecida");
    let mut spec = ContainerSpec::new(
        image,
        root,
        vec![
            "python3".into(),
            "trace_harness.py".into(),
            "student.py".into(),
        ],
    );
    spec.timeout = TRACE_TIMEOUT;
    spec.env = vec![
        ("PYTHONDONTWRITEBYTECODE".into(), "1".into()),
        ("PYTHONIOENCODING".into(), "utf-8".into()),
        ("PYTHONHASHSEED".into(), "0".into()),
    ];

    let out = run_in_container(spec)?;
    Ok(parse_harness_output(&out.stdout, &out.stderr))
}

/// Interpreta o stdout/stderr do harness de traçado num [`ExecutionTrace`]. Um
/// stdout vazio ou inválido ⇒ o python3 não arrancou/falhou: a razão (stderr) é
/// honesta na nota. Partilhado pelos caminhos host e container.
fn parse_harness_output(stdout: &str, stderr: &str) -> ExecutionTrace {
    let raw = stdout.trim();
    if raw.is_empty() {
        let stderr = stderr.trim();
        let note = if stderr.is_empty() {
            "trace produced no output (python3 may be missing or failed to start)".to_string()
        } else {
            format!("trace failed to run:\n{}", truncate(stderr, 1200))
        };
        return ExecutionTrace {
            supported: true,
            notes: note,
            steps: Vec::new(),
            stdout: String::new(),
            threads: Vec::new(),
        };
    }

    let parsed: HarnessOutput = match serde_json::from_str(raw) {
        Ok(v) => v,
        Err(e) => {
            return ExecutionTrace {
                supported: true,
                notes: format!(
                    "could not parse trace output ({e}); raw:\n{}",
                    truncate(raw, 1200)
                ),
                steps: Vec::new(),
                stdout: String::new(),
                threads: Vec::new(),
            };
        }
    };

    // Notas honestas: erro de execução do aluno e/ou truncagem por tecto de passos.
    let mut notes = String::new();
    if let Some(n) = parsed.truncated {
        notes.push_str(&format!("trace truncated at {n} steps"));
    }
    if let Some(n) = parsed.heap_until {
        if !notes.is_empty() {
            notes.push('\n');
        }
        notes.push_str(&format!(
            "too many objects: the heap is shown up to step {n}"
        ));
    }
    if let Some(us) = parsed.stopped_us {
        if !notes.is_empty() {
            notes.push('\n');
        }
        notes.push_str(&format!(
            "the program had not finished after {} s and was stopped",
            us / 1_000_000
        ));
    }
    if let Some(err) = parsed.error {
        if !notes.is_empty() {
            notes.push('\n');
        }
        notes.push_str("program raised an exception:\n");
        notes.push_str(err.trim_end());
    }

    // duas threads podem ter guardado os passos fora da ordem em que os mediram
    let mut steps = parsed.steps;
    steps.sort_by_key(|s| s.mark.t_us);
    ExecutionTrace {
        supported: true,
        notes,
        threads: lanes(&steps, &parsed.threads, parsed.stopped_us),
        steps,
        stdout: parsed.stdout,
    }
}

/// Ambiente mínimo para o `python3`: limpo, só o essencial + variáveis `PYTHON*`
/// que endurecem o interpretador (sem bytecode em disco, sem site do utilizador,
/// UTF-8 estável) e com HOME dentro do tempdir.
fn configure_python_env(cmd: &mut Command, home: &Path) {
    cmd.env_clear();
    cmd.env("PATH", "/usr/local/bin:/usr/bin:/bin");
    cmd.env("HOME", home);
    cmd.env("LANG", "C.UTF-8");
    // Endurecimento do interpretador:
    cmd.env("PYTHONDONTWRITEBYTECODE", "1"); // não escreve .pyc
    cmd.env("PYTHONNOUSERSITE", "1"); // ignora ~/.local/site-packages
    cmd.env("PYTHONIOENCODING", "utf-8"); // stdout/JSON deterministas
    cmd.env("PYTHONHASHSEED", "0"); // execução reprodutível
}

/// Trunca um texto a `max` bytes (em fronteira de char), com marca honesta.
fn truncate(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_string();
    }
    let mut end = max;
    while !text.is_char_boundary(end) && end > 0 {
        end -= 1;
    }
    format!("{}… (truncated)", &text[..end])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn linguagem_desconhecida_nao_e_suportada_com_nota_honesta() {
        let trace = trace_execution("haskell", "main = putStrLn \"hi\"").expect("não devia falhar");
        assert!(!trace.supported);
        assert!(trace.steps.is_empty());
        assert!(
            trace.notes.contains("debugger") && trace.notes.contains("Python"),
            "nota devia ser honesta: {}",
            trace.notes
        );
    }

    #[test]
    fn rust_e_despachado_para_o_tracador_de_rust() {
        // Rust agora é suportado via instrumentação de código-fonte; o despacho não
        // deve devolver `supported = false`. (A execução real fica para os testes
        // `#[ignore]` do `rust_tracer`, que compilam cargo.)
        let trace =
            trace_execution("rust", "fn this_will_not_compile(").expect("não devia devolver Err");
        assert!(
            trace.supported,
            "rust devia ser suportado (ainda que o programa não compile)"
        );
    }

    #[test]
    #[ignore = "corre o python3 real; lento"]
    fn trace_python_loop_e_funcao() {
        // Um programa com uma função e um ciclo; a variável `total` deve aparecer
        // com o valor esperado (0+1+2 = 3) e o print deve chegar ao stdout.
        let code = "\
def soma(n):
    total = 0
    for i in range(n):
        total = total + i
    return total

resultado = soma(3)
print(\"soma:\", resultado)
";
        let trace = trace_python(code).expect("o traçado não devia devolver Err");

        assert!(trace.supported, "python devia ser suportado");
        assert!(!trace.steps.is_empty(), "o traço não devia estar vazio");

        // Há um passo em que `total` vale 3 (após o ciclo, antes do return) —
        // valor REAL observado pelo settrace.
        let viu_total_3 = trace.steps.iter().any(|s| {
            s.locals
                .iter()
                .any(|v| v.name == "total" && v.value == "3" && v.ty == "int")
        });
        assert!(
            viu_total_3,
            "devia existir um passo com total=3 (int); passos: {:#?}",
            trace
                .steps
                .iter()
                .map(|s| (s.line, &s.event, &s.func))
                .collect::<Vec<_>>()
        );

        // Há eventos de call e return da função `soma`.
        assert!(
            trace
                .steps
                .iter()
                .any(|s| s.event == "call" && s.func == "soma"),
            "devia haver um evento call de `soma`"
        );
        assert!(
            trace
                .steps
                .iter()
                .any(|s| s.event == "return" && s.func == "soma"),
            "devia haver um evento return de `soma`"
        );

        // A pilha fundo-a-fundo: dentro de `soma`, depth > 0; no módulo, depth 0.
        assert!(
            trace.steps.iter().any(|s| s.func == "soma" && s.depth >= 1),
            "frames de `soma` deviam ter profundidade >= 1"
        );

        // O stdout real do programa.
        assert!(
            trace.stdout.contains("soma: 3"),
            "stdout devia conter 'soma: 3', obteve-se: {:?}",
            trace.stdout
        );
    }

    /// As threads do programa em faixas: quem esperou, em que linha, e quem não acabou. Corre no motor da máquina.
    #[test]
    #[ignore = "corre o python3 real; lento"]
    fn trace_python_threads() {
        let code = "\
import threading, time

lock = threading.Lock()

def worker(ms):
    with lock:
        time.sleep(ms)

ts = [threading.Thread(target=worker, args=(0.2,), name=f'w{i}') for i in range(2)]
for t in ts:
    t.start()
for t in ts:
    t.join()
";
        let trace = trace_python(code).unwrap();
        assert_eq!(trace.notes, "");
        let names: Vec<_> = trace.threads.iter().map(|l| l.name.as_str()).collect();
        assert_eq!(names, ["MainThread", "w0", "w1"]);
        let waited = |lane: usize, line: u32| {
            trace.threads[lane]
                .spans
                .iter()
                .filter(|s| s.line == line && s.idle == Some(true))
                .map(|s| s.to_us - s.from_us)
                .sum::<u64>()
        };
        assert!(waited(1, 7) > 150_000, "w0 dorme: {:?}", trace.threads);
        assert!(waited(2, 6) > 100_000, "w1 espera: {:?}", trace.threads);
        assert!(waited(0, 13) > 150_000, "o join: {:?}", trace.threads);
    }

    #[test]
    #[ignore = "corre o python3 real durante 10 s"]
    fn trace_python_que_nao_acaba_fica_com_o_que_se_viu() {
        let code = "\
import threading, time
a, b = threading.Lock(), threading.Lock()
def one(x, y):
    with x:
        time.sleep(0.1)
        with y:
            pass
t = threading.Thread(target=one, args=(a, b))
u = threading.Thread(target=one, args=(b, a))
t.start(); u.start()
";
        let trace = trace_python(code).unwrap();
        assert!(trace.notes.contains("had not finished"), "{}", trace.notes);
        let stuck: Vec<_> = trace
            .threads
            .iter()
            .filter_map(|l| l.spans.last().filter(|s| s.unfinished).map(|s| s.line))
            .collect();
        assert_eq!(stuck, [6, 6], "{:?}", trace.threads);
    }

    /// O heap do Python: quem aponta para quem, os partilhados e os ciclos, sem correr código do aluno.
    #[test]
    #[ignore = "corre o python3 real; lento"]
    fn trace_python_heap() {
        let code = "\
class Node:
    def __init__(self, v):
        self.v = v
        self.next = None
    @property
    def boom(self):
        print('ran')
a = Node(1)
b = Node(2)
a.next = b
b.next = a
xs = [a, a, 3]
big = list(range(100))
n = 5
end = 0
";
        let trace = trace_python(code).unwrap();
        assert_eq!((trace.notes.as_str(), trace.stdout.as_str()), ("", ""));
        let last = trace.steps.last().unwrap();
        let heap = trace
            .steps
            .iter()
            .rev()
            .find_map(|s| s.heap.as_ref())
            .unwrap();
        let var = |n: &str| last.locals.iter().find(|v| v.name == n).unwrap().at.clone();
        let obj = |id: &Option<String>| heap.iter().find(|o| Some(&o.id) == id.as_ref()).unwrap();
        let to = |o: &HeapObject, k: &str| o.items.iter().find(|i| i.key == k).unwrap().to.clone();
        assert_eq!(to(obj(&var("a")), "next"), var("b"));
        assert_eq!(to(obj(&var("b")), "next"), var("a"));
        let xs = obj(&var("xs"));
        assert_eq!(
            (to(xs, "0"), to(xs, "1"), to(xs, "2")),
            (var("a"), var("a"), None)
        );
        assert_eq!((xs.note.as_str(), obj(&var("big")).more), ("len 3", 92));
        assert!(var("n").is_none() && var("Node").is_none());
        // o que não mudou não se repete
        assert!(last.heap.is_none());
    }

    /// Uma lista enorme lê-se só no princípio, e o heap do traço inteiro tem tecto, dito nas notas.
    #[test]
    #[ignore = "corre o python3 real; lento"]
    fn trace_python_heap_com_tecto() {
        let big = trace_python("big = list(range(300000))\nend = 0\n").unwrap();
        let first = big
            .steps
            .iter()
            .find_map(|s| s.heap.as_ref().filter(|h| !h.is_empty()));
        let first = &first.unwrap()[0];
        assert_eq!(
            (first.note.as_str(), first.items.len(), first.more),
            ("len 300000", 8, 299_992)
        );

        let code = "\
xs = [[0] * 8 for _ in range(20)]
for i in range(600):
    xs[i % 8][0] = i
";
        let trace = trace_python(code).unwrap();
        assert_eq!(trace.stdout, "");
        assert!(
            trace.notes.contains("the heap is shown up to step"),
            "{}",
            trace.notes
        );
        let last = trace.steps.last().unwrap();
        assert!(last.locals.iter().all(|v| v.at.is_none()));
    }
}
