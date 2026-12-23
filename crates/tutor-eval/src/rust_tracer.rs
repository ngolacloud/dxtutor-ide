//! Traçador de execução de **Rust** por instrumentação de código-fonte — honesto.
//!
//! O Python é traçável «de borla» com `sys.settrace`; o Rust não tem esse gancho
//! e aqui não há depurador (gdb/lldb). Em vez de inventar, **instrumentamos o
//! código-fonte do aluno**: parseamos o programa com [`syn`], injectamos, antes
//! ou depois de cada instrução, uma chamada a um helper de traço que imprime para
//! **stderr** uma linha JSON `{line, func, depth, vars:[{name,value,ty}]}`, e
//! compilamos+corremos o binário instrumentado no mesmo sandbox do avaliador.
//! O traço é a execução REAL — nada é fabricado.
//!
//! # O truque do Debug (autoref-specialization)
//!
//! Para capturar o valor de uma variável sem exigir que o seu tipo implemente
//! [`std::fmt::Debug`] (o que faria a instrumentação deixar de compilar em código
//! legítimo), usamos *autoref-specialization*: dois traços com o mesmo método
//! `__dxtutor_dbg`, um especializado para `&See<T>` com `T: Debug` e um de recurso para
//! `See<T>`. A chamada `(&&See(&x)).__dxtutor_dbg()` resolve para o especializado quando
//! `T: Debug` e cai para o de recurso (`"<opaque>"`) caso contrário. O embrulho `See` é o
//! que o torna inequívoco: sem ele, uma variável que é uma referência servia aos dois e o
//! programa não compilava. `&x` nunca move o valor. O heap (`__dxtutor_at`) segue o mesmo truque.
//!
//! # Degradação honesta
//!
//! 1. **Traço completo** (linhas + variáveis). As leituras que não compilam (um valor já
//!    movido ou emprestado nesse ponto) tiram-se uma a uma; se o erro é outro, cai para…
//! 2. **Traço só-de-linhas** (marcadores de linha, sem variáveis — nunca referencia
//!    variáveis do aluno, logo compila sempre que o próprio programa compila). Se
//!    nem isso compilar, cai para…
//! 3. **Só execução**: corre o programa original e devolve `supported:true`,
//!    `steps` vazios e uma nota honesta (o `stdout` e os erros do compilador vão na
//!    nota). Nunca se inventam valores.

use anyhow::{Context, Result};
use proc_macro2::Span;
use quote::quote;
use serde::Deserialize;
use std::process::Command;
use std::time::Duration;

use crate::runner::{
    configure_cargo_env, configure_probe_env, run_guarded, scaffold_bin, RunOutput, CARGO_TIMEOUT,
    PROBE_LIMITS,
};
use crate::timeline::{lanes, Mark, ThreadSeen};
use crate::tracer::{ExecutionTrace, HeapItem, HeapObject, TraceStep, Var};

/// Marcador de linha de traço no stderr do programa instrumentado. Distingue as
/// nossas linhas JSON do stderr genuíno do aluno (`eprintln!`, panics, …).
const SENTINEL: &str = "@@DXTRACE@@";

/// Tecto de passos (igual em espírito ao `MAX_STEPS` do harness Python). Além
/// deste valor o programa pára de emitir e assinala truncagem.
const MAX_STEPS: usize = 5000;

/// Tempo de parede para correr o binário instrumentado (o traço torna-o mais lento
/// que a execução directa, por isso damos folga).
///
/// Quem pára um programa que não acaba é a vigia dentro dele, aos 10 s; este é o limite de quem o corre, e conta desde
/// o arranque. O macOS examina um binário acabado de compilar antes de o deixar correr (medido: 0,5 a 1,9 s com a máquina
/// livre, mais com carga), e com 15 s esse exame gastava a folga: perdia-se o traço inteiro.
const TRACE_RUN_TIMEOUT: Duration = Duration::from_secs(30);

/// O runtime de traço injectado no topo do ficheiro do aluno. Tudo com prefixo
/// `__dxtutor_`/`__Dxtutor` para não colidir com identificadores do aluno.
const RUNTIME_PRELUDE: &str = r#"
#[allow(unused)]
use std::sync::atomic::{AtomicUsize, AtomicU32, Ordering as __DxtutorOrdering};

static __DXTUTOR_STEPS: AtomicUsize = AtomicUsize::new(0);
static __DXTUTOR_THREADS: AtomicU32 = AtomicU32::new(0);
static __DXTUTOR_BEGAN: std::sync::OnceLock<std::time::Instant> = std::sync::OnceLock::new();
thread_local! {
    static __DXTUTOR_DEPTH: std::cell::Cell<i32> = const { std::cell::Cell::new(0) };
    static __DXTUTOR_THREAD: u32 = __DXTUTOR_THREADS.fetch_add(1, __DxtutorOrdering::Relaxed);
}
const __DXTUTOR_MAX_STEPS: usize = 5000;

struct __DxtutorDepthGuard;
impl __DxtutorDepthGuard {
    #[allow(unused)]
    fn enter() -> Self {
        __DXTUTOR_DEPTH.with(|d| d.set(d.get() + 1));
        __DxtutorDepthGuard
    }
}
impl Drop for __DxtutorDepthGuard {
    fn drop(&mut self) {
        __DXTUTOR_DEPTH.with(|d| d.set(d.get() - 1));
    }
}

#[allow(unused)]
fn __dxtutor_depth() -> u32 {
    let d = __DXTUTOR_DEPTH.with(|d| d.get());
    if d > 1 { (d - 1) as u32 } else { 0 }
}

// the thread, the clock and the CPU time of this thread (Linux keeps it in schedstat, in nanoseconds)
#[allow(unused)]
fn __dxtutor_mark(before: bool) -> String {
    let t = __DXTUTOR_BEGAN.get_or_init(std::time::Instant::now).elapsed().as_micros();
    let cpu = if cfg!(target_os = "linux") {
        std::fs::read_to_string("/proc/thread-self/schedstat")
            .ok()
            .and_then(|s| s.split_whitespace().next().and_then(|n| n.parse::<u64>().ok()))
            .map(|ns| (ns / 1000).to_string())
    } else {
        None
    };
    format!(
        "{{\"thread\":{},\"t_us\":{},\"cpu_us\":{},\"before\":{}}}",
        __DXTUTOR_THREAD.with(|t| *t), t, cpu.unwrap_or_else(|| String::from("null")), before
    )
}

// the first and the last thing of `main` and of each closure given to a `spawn`
struct __DxtutorThreadGuard;
impl __DxtutorThreadGuard {
    #[allow(unused)]
    fn enter() -> Self {
        __dxtutor_thread("start");
        __DxtutorThreadGuard
    }
}
impl Drop for __DxtutorThreadGuard {
    fn drop(&mut self) { __dxtutor_thread("end"); }
}
// a program that does not end (two threads waiting for each other) is stopped before whoever runs it gives up
#[allow(unused)]
fn __dxtutor_watch() {
    __DXTUTOR_BEGAN.get_or_init(std::time::Instant::now);
    let _ = std::thread::Builder::new().spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(10));
        __dxtutor_thread("stop");
        std::process::exit(0);
    });
}
#[allow(unused)]
fn __dxtutor_thread(edge: &str) {
    use std::io::Write;
    let mark = __dxtutor_mark(false);
    let id = __DXTUTOR_THREAD.with(|t| *t);
    let mut name = String::new();
    match std::thread::current().name() {
        Some(n) => __dxtutor_json_escape(n, &mut name),
        None => name = format!("thread {}", id),
    }
    let _ = writeln!(std::io::stderr(), "@@DXTRACE@@{{\"edge\":\"{}\",\"id\":{},\"name\":\"{}\",\"mark\":{}}}", edge, id, name, mark);
}

#[allow(unused)]
fn __dxtutor_tyname<T: ?Sized>(_: &T) -> &'static str { std::any::type_name::<T>() }

struct __DxtutorSee<'a, T: ?Sized>(&'a T);
trait __DxtutorViaDebug { fn __dxtutor_dbg(&self) -> String; }
impl<T: std::fmt::Debug + ?Sized> __DxtutorViaDebug for &__DxtutorSee<'_, T> {
    fn __dxtutor_dbg(&self) -> String { __dxtutor_trunc(format!("{:?}", self.0)) }
}
trait __DxtutorViaFallback { fn __dxtutor_dbg(&self) -> String; }
impl<T: ?Sized> __DxtutorViaFallback for __DxtutorSee<'_, T> {
    fn __dxtutor_dbg(&self) -> String { String::from("<opaque>") }
}

// where a value keeps its data on the heap, and what its type says about it; nothing allocated: None
type __DxtutorAt = Option<(usize, String)>;
trait __DxtutorOwns { fn __dxtutor_owns(&self) -> __DxtutorAt; }
fn __dxtutor_buffer(at: usize, len: usize, cap: usize) -> __DxtutorAt {
    if cap == 0 { None } else { Some((at, format!("len {} · capacity {}", len, cap))) }
}
impl<T> __DxtutorOwns for Vec<T> {
    fn __dxtutor_owns(&self) -> __DxtutorAt {
        if std::mem::size_of::<T>() == 0 { return None; }
        __dxtutor_buffer(self.as_ptr() as usize, self.len(), self.capacity())
    }
}
impl __DxtutorOwns for String {
    fn __dxtutor_owns(&self) -> __DxtutorAt { __dxtutor_buffer(self.as_ptr() as usize, self.len(), self.capacity()) }
}
impl<T: ?Sized> __DxtutorOwns for Box<T> {
    fn __dxtutor_owns(&self) -> __DxtutorAt {
        if std::mem::size_of_val(&**self) == 0 { return None; }
        Some((&**self as *const T as *const u8 as usize, format!("{} bytes", std::mem::size_of_val(&**self))))
    }
}
impl<T: ?Sized> __DxtutorOwns for std::rc::Rc<T> {
    fn __dxtutor_owns(&self) -> __DxtutorAt {
        Some((std::rc::Rc::as_ptr(self) as *const u8 as usize, format!("strong {} · weak {}", std::rc::Rc::strong_count(self), std::rc::Rc::weak_count(self))))
    }
}
impl<T: ?Sized> __DxtutorOwns for std::sync::Arc<T> {
    fn __dxtutor_owns(&self) -> __DxtutorAt {
        Some((std::sync::Arc::as_ptr(self) as *const u8 as usize, format!("strong {} · weak {}", std::sync::Arc::strong_count(self), std::sync::Arc::weak_count(self))))
    }
}
impl<T: __DxtutorOwns> __DxtutorOwns for Option<T> {
    fn __dxtutor_owns(&self) -> __DxtutorAt { self.as_ref().and_then(|v| v.__dxtutor_owns()) }
}
impl<T: __DxtutorOwns + ?Sized> __DxtutorOwns for &T {
    fn __dxtutor_owns(&self) -> __DxtutorAt { (**self).__dxtutor_owns() }
}
impl<T: __DxtutorOwns + ?Sized> __DxtutorOwns for &mut T {
    fn __dxtutor_owns(&self) -> __DxtutorAt { (**self).__dxtutor_owns() }
}
trait __DxtutorViaOwns { fn __dxtutor_at(&self) -> __DxtutorAt; }
impl<T: __DxtutorOwns + ?Sized> __DxtutorViaOwns for &__DxtutorSee<'_, T> {
    fn __dxtutor_at(&self) -> __DxtutorAt { self.0.__dxtutor_owns() }
}
trait __DxtutorViaNoHeap { fn __dxtutor_at(&self) -> __DxtutorAt; }
impl<T: ?Sized> __DxtutorViaNoHeap for __DxtutorSee<'_, T> {
    fn __dxtutor_at(&self) -> __DxtutorAt { None }
}
type __DxtutorVar = (&'static str, String, String, __DxtutorAt);

#[allow(unused)]
fn __dxtutor_trunc(s: String) -> String {
    const MAX: usize = 200;
    if s.chars().count() > MAX {
        let head: String = s.chars().take(MAX).collect();
        format!("{}…", head)
    } else {
        s
    }
}

#[allow(unused)]
fn __dxtutor_json_escape(s: &str, out: &mut String) {
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
}

#[allow(unused)]
fn __dxtutor_step(line: u32, func: &str, before: bool, vars: Vec<__DxtutorVar>) {
    use std::io::Write;
    let mark = __dxtutor_mark(before);
    let n = __DXTUTOR_STEPS.fetch_add(1, __DxtutorOrdering::Relaxed);
    if n == __DXTUTOR_MAX_STEPS {
        let _ = writeln!(std::io::stderr(), "@@DXTRACE@@{{\"trunc\":true}}");
        return;
    }
    if n > __DXTUTOR_MAX_STEPS { return; }
    let mut s = String::from("@@DXTRACE@@{\"mark\":");
    s.push_str(&mark);
    s.push_str(",\"line\":");
    s.push_str(&line.to_string());
    s.push_str(",\"func\":\"");
    __dxtutor_json_escape(func, &mut s);
    s.push_str("\",\"depth\":");
    s.push_str(&__dxtutor_depth().to_string());
    s.push_str(",\"vars\":[");
    for (i, (name, val, ty, at)) in vars.iter().enumerate() {
        if i > 0 { s.push(','); }
        s.push_str("{\"name\":\"");
        __dxtutor_json_escape(name, &mut s);
        s.push_str("\",\"value\":\"");
        __dxtutor_json_escape(val, &mut s);
        s.push_str("\",\"ty\":\"");
        __dxtutor_json_escape(ty, &mut s);
        s.push('"');
        if let Some((addr, note)) = at {
            s.push_str(&format!(",\"at\":\"{:#x}\",\"note\":\"{}\"", addr, note));
        }
        s.push('}');
    }
    s.push_str("]}");
    let _ = writeln!(std::io::stderr(), "{}", s);
}
"#;

/// O princípio de uma leitura de variável, tal como o `quote` a escreve.
const READ: &str = "__dxtutor_vars . push (";

/// Quantas vezes se tiram as leituras que não compilam. O `rustc` só acusa a primeira leitura de um valor já movido, por
/// isso cada volta tira uma; a partir de `EXACT_ROUNDS` tiram-se também as seguintes dessa variável na mesma função.
const READ_ROUNDS: usize = 16;
const EXACT_ROUNDS: usize = 10;

/// O programa sem as leituras que o compilador recusou (um valor já movido, ou emprestado a outro nesse ponto).
/// `None` quando algum erro não é de uma leitura: então o problema não é esse.
fn without_failed_reads(src: &str, stderr: &str, and_later: bool) -> Option<String> {
    let mut failed = std::collections::BTreeSet::new();
    let mut in_error = false;
    for l in stderr.lines() {
        if l.starts_with("error[") {
            in_error = true;
        } else if let (true, Some(at)) = (in_error, l.trim_start().strip_prefix("--> src/main.rs:"))
        {
            failed.insert(at.split(':').next()?.parse::<usize>().ok()?);
            in_error = false;
        }
    }
    if failed.is_empty() {
        return None;
    }
    let mut lines: Vec<&str> = src.lines().collect();
    for n in failed {
        let i = n.checked_sub(1)?;
        let read = *lines.get(i)?;
        if !read.starts_with(READ) {
            // já tirada nesta volta, com as seguintes da mesma variável
            if read.is_empty() {
                continue;
            }
            return None;
        }
        lines[i] = "";
        if and_later {
            let name = read.split('"').nth(1);
            for l in lines[i + 1..]
                .iter_mut()
                .take_while(|l| !l.contains(" fn "))
            {
                if l.starts_with(READ) && l.split('"').nth(1) == name {
                    *l = "";
                }
            }
        }
    }
    Some(lines.join("\n"))
}

/// Modo de instrumentação.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Mode {
    /// Linhas + variáveis em scope (pode não compilar se houver movimentos).
    Full,
    /// Apenas marcadores de linha, sem referenciar variáveis do aluno.
    LinesOnly,
}

// ── API pública ──────────────────────────────────────────────────────────────

/// Traça a execução de um programa Rust **completo** (com `fn main`) por
/// instrumentação de código-fonte. Nunca devolve `Err` por o programa do aluno
/// falhar — degrada honestamente (ver cabeçalho do módulo).
pub fn trace_rust(code: &str) -> Result<ExecutionTrace> {
    let file = match syn::parse_file(code) {
        Ok(f) => f,
        Err(e) => {
            return Ok(run_only(
                code,
                format!(
                    "couldn't parse this Rust program for step-through tracing ({e}); showing the \
                     run only"
                ),
            ));
        }
    };

    // 1) Traço completo (linhas + variáveis).
    let mut full_src = build_instrumented(&file, Mode::Full);
    for round in 0..READ_ROUNDS {
        match compile_and_trace(&full_src)? {
            TraceOutcome::Traced(t) => return Ok(finish(t, None)),
            TraceOutcome::BuildFailed(stderr) => {
                match without_failed_reads(&full_src, &stderr, round >= EXACT_ROUNDS) {
                    Some(next) => full_src = next,
                    None => break, // cai para só-de-linhas
                }
            }
        }
    }

    // 2) Traço só-de-linhas (sem referenciar variáveis do aluno).
    let line_src = build_instrumented(&file, Mode::LinesOnly);
    match compile_and_trace(&line_src)? {
        TraceOutcome::Traced(t) => {
            return Ok(finish(
                t,
                Some(
                    "variable values weren't capturable for this program (e.g. a value was moved); \
                     showing line-by-line control flow only"
                        .to_string(),
                ),
            ));
        }
        TraceOutcome::BuildFailed(stderr) => {
            // 3) Nem as linhas compilam → corre o programa original tal e qual.
            return Ok(run_only(
                code,
                format!(
                    "couldn't instrument this program for step-through tracing; showing the run \
                     only.\n{}",
                    truncate(&stderr, 800)
                ),
            ));
        }
    }
}

// ── Construção do programa instrumentado ─────────────────────────────────────

/// Devolve o código-fonte do programa do aluno com o runtime de traço no topo e
/// cada função de topo (incluindo `main`) e método de `impl` de topo instrumentados.
fn build_instrumented(file: &syn::File, mode: Mode) -> String {
    let mut file = file.clone();

    // Os atributos internos (`#![...]`) do aluno têm de ficar no TOPO absoluto do
    // ficheiro — antes de QUALQUER item, incluindo os do nosso runtime. Removemo-los
    // do ficheiro (que vamos re-emitir depois do prelude) e re-escrevemo-los à cabeça.
    let student_inner = std::mem::take(&mut file.attrs);
    let mut inner_block = String::from(
        "#![allow(unused, unused_parens, unused_braces, unreachable_code, non_snake_case)]\n",
    );
    for attr in &student_inner {
        inner_block.push_str(&quote! { #attr }.to_string());
        inner_block.push('\n');
    }

    // Instrumenta apenas itens de topo: funções livres e métodos de `impl`s de
    // topo. Módulos aninhados ficam de fora (os traços de traço precisam dos
    // nossos traits em scope, e só o estão no módulo-raiz).
    for item in &mut file.items {
        match item {
            syn::Item::Fn(f) => {
                let func = f.sig.ident.to_string();
                let params = collect_params(&f.sig.inputs);
                spawned_closures(&mut f.block, &func, mode);
                instrument_fn_body(&mut f.block, &func, &params, mode);
                if func == "main" {
                    guard_thread(&mut f.block);
                    f.block
                        .stmts
                        .insert(0, syn::parse_quote! { __dxtutor_watch(); });
                }
            }
            syn::Item::Impl(imp) => {
                for ii in &mut imp.items {
                    if let syn::ImplItem::Fn(m) = ii {
                        let func = m.sig.ident.to_string();
                        let params = collect_params(&m.sig.inputs);
                        spawned_closures(&mut m.block, &func, mode);
                        instrument_fn_body(&mut m.block, &func, &params, mode);
                    }
                }
            }
            _ => {}
        }
    }

    // Ordem final: atributos internos (topo absoluto) + runtime + programa
    // instrumentado (já sem os seus atributos internos, que foram hasteados).
    // Cada leitura de uma variável numa linha só dela: uma que não compile tira-se sozinha ([`without_failed_reads`]).
    let body = quote! { #file }
        .to_string()
        .replace(READ, &format!("\n{READ}"))
        .replace("__dxtutor_step (", "\n__dxtutor_step (");
    format!("{inner_block}{RUNTIME_PRELUDE}\n{body}\n")
}

/// Instrumenta o corpo das closures dadas a um `spawn` (`thread::spawn`, o de um `scope`, o do `Builder`): é o que as
/// outras threads correm. Só vê os parâmetros e as variáveis da própria closure: referir uma de fora movia-a lá para
/// dentro. As outras closures (as de um iterador) ficam como estão.
fn spawned_closures(block: &mut syn::Block, func: &str, mode: Mode) {
    use syn::visit_mut::{self, VisitMut};
    struct Spawns<'a> {
        func: &'a str,
        mode: Mode,
    }
    impl Spawns<'_> {
        fn instrument(&self, args: &mut syn::punctuated::Punctuated<syn::Expr, syn::Token![,]>) {
            let Some(syn::Expr::Closure(c)) = args.first_mut() else {
                return;
            };
            let params: Vec<syn::Ident> = c
                .inputs
                .iter()
                .filter_map(|p| match p {
                    syn::Pat::Ident(i) if i.subpat.is_none() => Some(i.ident.clone()),
                    _ => None,
                })
                .collect();
            if let syn::Expr::Block(b) = &mut *c.body {
                let name = format!("{}::{{closure}}", self.func);
                instrument_fn_body(&mut b.block, &name, &params, self.mode);
                guard_thread(&mut b.block);
            }
        }
    }
    impl VisitMut for Spawns<'_> {
        fn visit_expr_call_mut(&mut self, c: &mut syn::ExprCall) {
            visit_mut::visit_expr_call_mut(self, c);
            if let syn::Expr::Path(p) = &*c.func {
                if p.path.segments.last().is_some_and(|s| s.ident == "spawn") {
                    self.instrument(&mut c.args);
                }
            }
        }
        fn visit_expr_method_call_mut(&mut self, c: &mut syn::ExprMethodCall) {
            visit_mut::visit_expr_method_call_mut(self, c);
            if c.method == "spawn" {
                self.instrument(&mut c.args);
            }
        }
        // uma função declarada dentro desta tem o nome dela, e não é instrumentada
        fn visit_item_mut(&mut self, _: &mut syn::Item) {}
    }
    Spawns { func, mode }.visit_block_mut(block);
}

/// Marca o princípio e o fim da thread que corre este bloco.
fn guard_thread(body: &mut syn::Block) {
    let guard: syn::Stmt = syn::parse_quote! {
        let __dxtutor_thread_guard = __DxtutorThreadGuard::enter();
    };
    body.stmts.insert(0, guard);
}

/// Nomes de parâmetros simples (ignora `self` e padrões destruturados).
fn collect_params(
    inputs: &syn::punctuated::Punctuated<syn::FnArg, syn::Token![,]>,
) -> Vec<syn::Ident> {
    let mut out = Vec::new();
    for arg in inputs {
        if let syn::FnArg::Typed(pt) = arg {
            if let syn::Pat::Ident(pi) = &*pt.pat {
                // Ignora `ref`/subpadrões; aceita só o binding simples (com ou sem `mut`).
                if pi.subpat.is_none() {
                    out.push(pi.ident.clone());
                }
            }
        }
    }
    out
}

/// Instrumenta o corpo de uma **função** (ou método): instrumenta o bloco e
/// prepende a guarda de profundidade, que vive durante toda a chamada.
fn instrument_fn_body(body: &mut syn::Block, func: &str, params: &[syn::Ident], mode: Mode) {
    instrument_block(body, func, params, mode);
    let guard: syn::Stmt = syn::parse_quote! {
        let __dxtutor_guard = __DxtutorDepthGuard::enter();
    };
    body.stmts.insert(0, guard);
}

/// Instrumenta um bloco: para cada instrução, recorre aos blocos aninhados e
/// injecta uma chamada de traço (antes de instruções divergentes/cauda, depois das
/// restantes). `outer_scope` são as variáveis visíveis à entrada do bloco.
fn instrument_block(block: &mut syn::Block, func: &str, outer_scope: &[syn::Ident], mode: Mode) {
    let mut scope: Vec<syn::Ident> = outer_scope.to_vec();
    let stmts = std::mem::take(&mut block.stmts);
    let n = stmts.len();
    let mut out: Vec<syn::Stmt> = Vec::with_capacity(n * 2 + 1);

    for (idx, mut stmt) in stmts.into_iter().enumerate() {
        let is_last = idx + 1 == n;
        let line = stmt_line(&stmt);

        // Instrumenta blocos aninhados dentro desta instrução.
        recurse_into_stmt(&mut stmt, func, &scope, mode);

        if is_divergent(&stmt) || (is_last && is_tail_expr(&stmt)) {
            // Traço ANTES (não quebra o valor de retorno nem gera código morto).
            if line > 0 {
                out.push(trace_stmt(line, func, true, &scope, mode));
            }
            out.push(stmt);
        } else {
            // Regista o novo binding (se for `let <ident> = …;`) e traça DEPOIS.
            let new_binding = local_binding(&stmt);
            out.push(stmt);
            if let Some(id) = new_binding {
                push_binding(&mut scope, id);
            }
            if line > 0 {
                out.push(trace_stmt(line, func, false, &scope, mode));
            }
        }
    }

    block.stmts = out;
}

/// Recorre aos blocos aninhados de uma instrução, instrumentando-os com o scope
/// corrente (acrescido das variáveis de ligação do `for`, quando simples).
fn recurse_into_stmt(stmt: &mut syn::Stmt, func: &str, scope: &[syn::Ident], mode: Mode) {
    match stmt {
        syn::Stmt::Local(local) => {
            if let Some(init) = &mut local.init {
                recurse_into_expr(&mut init.expr, func, scope, mode);
                if let Some((_, else_block)) = &mut init.diverge {
                    recurse_into_expr(else_block, func, scope, mode);
                }
            }
        }
        syn::Stmt::Expr(expr, _) => recurse_into_expr(expr, func, scope, mode),
        // Macros e itens aninhados: não instrumentamos o seu interior.
        syn::Stmt::Macro(_) | syn::Stmt::Item(_) => {}
    }
}

/// Instrumenta os blocos aninhados dentro de uma expressão (control-flow).
fn recurse_into_expr(expr: &mut syn::Expr, func: &str, scope: &[syn::Ident], mode: Mode) {
    match expr {
        syn::Expr::If(e) => {
            instrument_block(&mut e.then_branch, func, scope, mode);
            if let Some((_, else_expr)) = &mut e.else_branch {
                recurse_into_expr(else_expr, func, scope, mode);
            }
        }
        syn::Expr::ForLoop(e) => {
            let mut inner = scope.to_vec();
            if let syn::Pat::Ident(pi) = &*e.pat {
                if pi.subpat.is_none() {
                    push_binding(&mut inner, pi.ident.clone());
                }
            }
            instrument_block(&mut e.body, func, &inner, mode);
        }
        syn::Expr::While(e) => instrument_block(&mut e.body, func, scope, mode),
        syn::Expr::Loop(e) => instrument_block(&mut e.body, func, scope, mode),
        syn::Expr::Block(e) => instrument_block(&mut e.block, func, scope, mode),
        syn::Expr::Unsafe(e) => instrument_block(&mut e.block, func, scope, mode),
        syn::Expr::Match(e) => {
            for arm in &mut e.arms {
                recurse_into_expr(&mut arm.body, func, scope, mode);
            }
        }
        _ => {}
    }
}

/// Acrescenta (ou actualiza, por *shadowing*) uma ligação ao scope, sem duplicar
/// o nome.
fn push_binding(scope: &mut Vec<syn::Ident>, id: syn::Ident) {
    let name = id.to_string();
    scope.retain(|e| e != &name);
    scope.push(id);
}

/// O `Ident` ligado por um `let <ident> = …;` simples (com inicializador), ou `None`.
/// Aceita também a forma anotada `let <ident>: T = …;` (`Pat::Type` à volta do
/// `Pat::Ident`) — omnipresente em código didáctico; sem isto o binding nunca
/// entrava no scope e o traço Full não capturava a variável.
fn local_binding(stmt: &syn::Stmt) -> Option<syn::Ident> {
    if let syn::Stmt::Local(local) = stmt {
        if local.init.is_some() {
            let pat = match &local.pat {
                syn::Pat::Type(pt) => &*pt.pat,
                other => other,
            };
            if let syn::Pat::Ident(pi) = pat {
                if pi.subpat.is_none() {
                    return Some(pi.ident.clone());
                }
            }
        }
    }
    None
}

/// Uma instrução cujo valor é o do bloco (expressão de cauda sem `;`).
fn is_tail_expr(stmt: &syn::Stmt) -> bool {
    matches!(stmt, syn::Stmt::Expr(_, None))
}

/// Uma instrução que desvia o fluxo (return/break/continue) — traçar DEPOIS seria
/// código morto.
fn is_divergent(stmt: &syn::Stmt) -> bool {
    if let syn::Stmt::Expr(expr, _) = stmt {
        matches!(
            expr,
            syn::Expr::Return(_) | syn::Expr::Break(_) | syn::Expr::Continue(_)
        )
    } else {
        false
    }
}

/// Linha original (base 1) da instrução, via `proc-macro2` com `span-locations`.
fn stmt_line(stmt: &syn::Stmt) -> u32 {
    use syn::spanned::Spanned;
    stmt.span().start().line as u32
}

/// Constrói a instrução de traço para uma linha. Em [`Mode::Full`] empurra o
/// valor (via autoref-specialization) e o tipo de cada variável em scope; em
/// [`Mode::LinesOnly`] emite só o marcador de linha.
fn trace_stmt(line: u32, func: &str, before: bool, scope: &[syn::Ident], mode: Mode) -> syn::Stmt {
    let pushes: Vec<proc_macro2::TokenStream> = if mode == Mode::Full {
        scope
            .iter()
            .map(|id| {
                let name = id.to_string();
                quote! {
                    __dxtutor_vars.push((
                        #name,
                        (&&__DxtutorSee(&#id)).__dxtutor_dbg(),
                        __dxtutor_tyname(&#id).to_string(),
                        (&&__DxtutorSee(&#id)).__dxtutor_at(),
                    ));
                }
            })
            .collect()
    } else {
        Vec::new()
    };

    let line_lit = proc_macro2::Literal::u32_unsuffixed(line);
    let func_lit = proc_macro2::Literal::string(func);
    let _ = Span::call_site();

    syn::parse_quote! {
        {
            let mut __dxtutor_vars: Vec<__DxtutorVar> = Vec::new();
            #(#pushes)*
            __dxtutor_step(#line_lit, #func_lit, #before, __dxtutor_vars);
        };
    }
}

// ── Compilar + correr + ler o traço ──────────────────────────────────────────

/// O que resultou de compilar/correr uma variante instrumentada.
enum TraceOutcome {
    Traced(Traced),
    /// A instrumentação não compilou (stderr do compilador).
    BuildFailed(String),
}

struct Traced {
    steps: Vec<TraceStep>,
    threads: Vec<ThreadSeen>,
    /// O programa não acabava e foi parado (µs desde o início).
    stopped_us: Option<u64>,
    stdout: String,
    truncated: bool,
    /// Nota adicional de execução (timeout, erro em runtime), se houver.
    runtime_note: Option<String>,
}

/// Compila o programa instrumentado e corre o binário no sandbox. Só devolve `Err`
/// se o próprio sandbox não arrancar; uma falha de compilação é
/// [`TraceOutcome::BuildFailed`].
fn compile_and_trace(src: &str) -> Result<TraceOutcome> {
    // Motor != Host ⇒ compila+corre o programa instrumentado no container
    // `rust:1-slim`, lendo o traço do stderr. Host mantém-se exacto.
    if crate::container::current_engine() != crate::container::SandboxEngine::Host {
        return compile_and_trace_container(src);
    }

    let dir = tempfile::Builder::new()
        .prefix("dxtutor-rtrace-")
        .tempdir()
        .context("criar directório temporário do traçado Rust")?;
    let root = dir.path();
    scaffold_bin(root, src)?;

    // 1) Compilar (sem correr).
    let mut build = Command::new("cargo");
    build.args(["build", "--quiet"]).current_dir(root);
    configure_cargo_env(&mut build);
    let b = run_guarded(build, root, "build", CARGO_TIMEOUT, None)
        .context("compilar o programa instrumentado")?;
    if b.timed_out {
        return Ok(TraceOutcome::BuildFailed(format!(
            "a compilação excedeu o tempo limite ({}s)",
            CARGO_TIMEOUT.as_secs()
        )));
    }
    if !b.status.map(|s| s.success()).unwrap_or(false) {
        return Ok(TraceOutcome::BuildFailed(b.stderr));
    }

    // 2) Correr o binário instrumentado, lendo o traço do stderr.
    let bin = root.join("target/debug/drill");
    let mut run = Command::new(&bin);
    run.current_dir(root);
    configure_probe_env(&mut run, root);
    let r = run_guarded(run, root, "rtrace", TRACE_RUN_TIMEOUT, Some(PROBE_LIMITS))
        .with_context(|| format!("correr o binário instrumentado em {}", bin.display()))?;

    let (steps, threads, truncated, stopped_us) = parse_trace(&r.stderr);

    let mut runtime_note = None;
    if r.timed_out {
        runtime_note = Some(format!(
            "trace timed out after {}s and was terminated (possible infinite loop)",
            TRACE_RUN_TIMEOUT.as_secs()
        ));
    } else if !r.status.map(|s| s.success()).unwrap_or(false) {
        let tail = non_sentinel_tail(&r.stderr, 600);
        runtime_note = Some(if tail.is_empty() {
            "program exited with a non-zero status during the trace".to_string()
        } else {
            format!("program reported an error during the trace:\n{tail}")
        });
    }

    Ok(TraceOutcome::Traced(Traced {
        steps,
        threads,
        stopped_us,
        stdout: r.stdout,
        truncated,
        runtime_note,
    }))
}

/// Caminho container do [`compile_and_trace`]: scaffolda o pacote `bin`, compila-o
/// no container `rust:1-slim` (com cache de cargo e rede) e, se compilar, corre o
/// binário instrumentado no mesmo `/work`, lendo o traço do stderr. Espelha o fluxo
/// host em duas invocações de container (build, depois run).
fn compile_and_trace_container(src: &str) -> Result<TraceOutcome> {
    use crate::container::{
        cache_volumes_for, image_for, run_in_container, ContainerSpec, RUST_CONTAINER_TIMEOUT,
    };

    let dir = tempfile::Builder::new()
        .prefix("dxtutor-rtrace-")
        .tempdir()
        .context("criar directório temporário do traçado Rust")?;
    let root = dir.path();
    scaffold_bin(root, src)?;

    let image = image_for("rust").expect("rust tem imagem conhecida");

    // 1) Compilar (sem correr) no container, com cache de cargo + rede.
    let mut build = ContainerSpec::new(
        image,
        root,
        vec!["cargo".into(), "build".into(), "--quiet".into()],
    );
    build.timeout = RUST_CONTAINER_TIMEOUT;
    build.cache_volumes = cache_volumes_for("rust");
    build.network = true;
    let b = run_in_container(build)?;
    if !b.ok {
        return Ok(TraceOutcome::BuildFailed(b.stderr));
    }

    // 2) Correr o binário instrumentado (sem rede); o traço sai no stderr.
    let mut run = ContainerSpec::new(image, root, vec!["./target/debug/drill".into()]);
    run.timeout = TRACE_RUN_TIMEOUT;
    let r = run_in_container(run)?;

    let (steps, threads, truncated, stopped_us) = parse_trace(&r.stderr);
    let runtime_note = if !r.ok {
        let tail = non_sentinel_tail(&r.stderr, 600);
        Some(if tail.is_empty() {
            "program exited with a non-zero status during the trace".to_string()
        } else {
            format!("program reported an error during the trace:\n{tail}")
        })
    } else {
        None
    };

    Ok(TraceOutcome::Traced(Traced {
        steps,
        threads,
        stopped_us,
        stdout: r.stdout,
        truncated,
        runtime_note,
    }))
}

/// Uma linha de traço, tal como o programa instrumentado a emite.
#[derive(Deserialize)]
struct RawStep {
    mark: Mark,
    line: u32,
    func: String,
    depth: u32,
    vars: Vec<RawVar>,
}

/// O princípio ou o fim de uma thread, ou (`stop`) o momento em que o programa foi parado.
#[derive(Deserialize)]
struct RawEdge {
    edge: String,
    id: u32,
    name: String,
    mark: Mark,
}

#[derive(Deserialize)]
struct RawVar {
    name: String,
    value: String,
    ty: String,
    #[serde(default)]
    at: Option<String>,
    #[serde(default)]
    note: String,
}

/// Os objectos do heap das variáveis de um passo. O que há dentro de cada um vem do `Debug` dele: o Rust não diz, a
/// correr, o que um tipo guarda. O tipo é o de quem o tem, sem as referências por onde se lá chegou.
fn heap_of(vars: &[RawVar]) -> Vec<HeapObject> {
    let mut out: Vec<HeapObject> = Vec::new();
    for v in vars {
        let Some(at) = &v.at else { continue };
        if out.iter().any(|o| &o.id == at) {
            continue;
        }
        let ty = v.ty.trim_start_matches("&mut ").trim_start_matches('&');
        out.push(HeapObject {
            id: at.clone(),
            ty: ty.to_string(),
            note: v.note.clone(),
            items: vec![HeapItem {
                key: String::new(),
                value: v.value.clone(),
                to: None,
            }],
            more: 0,
        });
    }
    out
}

/// Lê as linhas-sentinela do stderr e converte-as em [`TraceStep`]. Devolve também
/// as threads que se viram e se o traço foi truncado pelo tecto de passos e quando o
/// programa foi parado por não acabar.
fn parse_trace(stderr: &str) -> (Vec<TraceStep>, Vec<ThreadSeen>, bool, Option<u64>) {
    let mut steps = Vec::new();
    let mut threads: Vec<ThreadSeen> = Vec::new();
    let mut stopped = None;
    let mut truncated = false;
    for line in stderr.lines() {
        let Some(payload) = line.strip_prefix(SENTINEL) else {
            continue;
        };
        if payload.contains("\"trunc\":true") {
            truncated = true;
            continue;
        }
        if let Ok(e) = serde_json::from_str::<RawEdge>(payload) {
            if e.edge == "start" {
                threads.push(ThreadSeen {
                    id: e.id,
                    name: e.name,
                    start: Some(e.mark),
                    end: None,
                });
            } else if e.edge == "stop" {
                stopped = Some(e.mark.t_us);
            } else if let Some(t) = threads.iter_mut().find(|t| t.id == e.id) {
                t.end = Some(e.mark);
            }
            continue;
        }
        let raw: RawStep = match serde_json::from_str(payload) {
            Ok(v) => v,
            Err(_) => continue,
        };
        let heap = heap_of(&raw.vars);
        steps.push(TraceStep {
            line: raw.line,
            event: "line".to_string(),
            func: raw.func,
            depth: raw.depth,
            locals: raw
                .vars
                .into_iter()
                .map(|v| Var {
                    name: v.name,
                    value: v.value,
                    ty: v.ty,
                    at: v.at,
                })
                .collect(),
            // Não interceptamos o stdout do aluno a meio da execução; honestamente 0.
            stdout_len: 0,
            mark: raw.mark,
            heap: Some(heap),
        });
    }
    steps.sort_by_key(|s| s.mark.t_us);
    if truncated {
        // o que correu depois do tecto não se viu: a última linha não ficou com esse tempo
        threads.iter_mut().for_each(|t| t.end = None);
    }
    (steps, threads, truncated, stopped)
}

/// As últimas `max` bytes do stderr que NÃO são linhas-sentinela (o stderr real do
/// aluno: panics, `eprintln!`, …).
fn non_sentinel_tail(stderr: &str, max: usize) -> String {
    let real: Vec<&str> = stderr
        .lines()
        .filter(|l| !l.starts_with(SENTINEL))
        .collect();
    let joined = real.join("\n");
    let trimmed = joined.trim();
    truncate(trimmed, max)
}

/// Monta a [`ExecutionTrace`] final a partir de um traço, juntando notas honestas.
fn finish(t: Traced, degrade_note: Option<String>) -> ExecutionTrace {
    let mut notes = String::new();
    let mut push = |s: &str| {
        if !notes.is_empty() {
            notes.push('\n');
        }
        notes.push_str(s);
    };
    if let Some(n) = degrade_note {
        push(&n);
    }
    if t.truncated {
        push(&format!("trace truncated at {MAX_STEPS} steps"));
    }
    if let Some(us) = t.stopped_us {
        push(&format!(
            "the program had not finished after {} s and was stopped",
            us / 1_000_000
        ));
    }
    if let Some(n) = &t.runtime_note {
        push(n);
    }
    ExecutionTrace {
        supported: true,
        notes,
        threads: lanes(&t.steps, &t.threads, t.stopped_us),
        steps: t.steps,
        stdout: t.stdout,
    }
}

/// Último recurso: corre o programa original (sem instrumentar) para mostrar ao
/// menos o `stdout` e os erros do compilador. `steps` fica vazio; nunca se inventa.
fn run_only(code: &str, note: String) -> ExecutionTrace {
    let mut notes = note;
    let stdout = match crate::runner::run_rust_snippet(code) {
        Ok(RunOutput { ok, stdout, stderr }) => {
            if !ok {
                if !notes.is_empty() {
                    notes.push('\n');
                }
                notes.push_str(&format!(
                    "compiler/run output:\n{}",
                    truncate(&stderr, 1200)
                ));
            }
            stdout
        }
        Err(e) => {
            if !notes.is_empty() {
                notes.push('\n');
            }
            notes.push_str(&format!("(could not run the program either: {e})"));
            String::new()
        }
    };
    ExecutionTrace {
        supported: true,
        notes,
        steps: Vec::new(),
        stdout,
        threads: Vec::new(),
    }
}

/// Trunca um texto a `max` bytes (em fronteira de char), com marca honesta.
fn truncate(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_string();
    }
    let mut end = max;
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}… (truncated)", &text[..end])
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Em [`Mode::LinesOnly`] a instrumentação não deve referenciar nenhuma variável
    /// do aluno (compila sempre que o programa compila).
    #[test]
    fn lines_only_nao_referencia_variaveis() {
        let file = syn::parse_file("fn main() { let x = 1; println!(\"{}\", x); }").unwrap();
        let src = build_instrumented(&file, Mode::LinesOnly);
        assert!(src.contains("__dxtutor_step"), "devia injectar passos");
        // O runtime (prelude) *define* `__dxtutor_dbg`, mas o modo só-de-linhas nunca
        // deve *chamar* `.__dxtutor_dbg()` sobre uma variável do aluno.
        assert!(
            !src.contains(".__dxtutor_dbg()"),
            "modo só-de-linhas não devia chamar o captador de valores"
        );
    }

    /// Em [`Mode::Full`] a instrumentação captura as variáveis em scope.
    #[test]
    fn full_captura_variaveis() {
        let file =
            syn::parse_file("fn main() { let total = 3; println!(\"{}\", total); }").unwrap();
        let src = build_instrumented(&file, Mode::Full);
        assert!(
            src.contains("__dxtutor_dbg"),
            "modo completo devia capturar valores"
        );
        assert!(src.contains("\"total\""), "devia referir a variável total");
    }

    /// Um `let` com anotação de tipo (`let x: i32 = 5;`) é um `Pat::Type` à volta do
    /// `Pat::Ident` — também tem de entrar no scope e ser capturado.
    #[test]
    fn full_captura_binding_tipado() {
        let file = syn::parse_file("fn main() { let x: i32 = 5; println!(\"{x}\"); }").unwrap();
        let src = build_instrumented(&file, Mode::Full);
        assert!(
            src.contains("\"x\""),
            "o binding tipado devia ser capturado: {src}"
        );
    }

    #[test]
    #[ignore = "compila e corre um cargo aninhado; lento"]
    fn trace_rust_let_e_loop() {
        // Um programa com um `let mut`, um ciclo que muda um inteiro, e um print.
        let code = "\
fn main() {
    let mut total = 0;
    for i in 1..=3 {
        total += i;
    }
    println!(\"total = {}\", total);
}
";
        let trace = trace_rust(code).expect("o traçado não devia devolver Err");
        assert!(trace.supported, "rust devia ser suportado");
        assert!(
            !trace.steps.is_empty(),
            "o traço não devia estar vazio; notas:\n{}",
            trace.notes
        );

        // Há um passo em que `total` vale 6 (1+2+3) — valor REAL observado.
        let viu_total_6 = trace
            .steps
            .iter()
            .any(|s| s.locals.iter().any(|v| v.name == "total" && v.value == "6"));
        assert!(
            viu_total_6,
            "devia existir um passo com total=6; passos:\n{:#?}",
            trace
                .steps
                .iter()
                .map(|s| (s.line, s.func.clone(), s.locals.clone()))
                .collect::<Vec<_>>()
        );

        // O inteiro aparece a mudar (vários valores distintos de `total`).
        let valores: std::collections::BTreeSet<String> = trace
            .steps
            .iter()
            .flat_map(|s| s.locals.iter())
            .filter(|v| v.name == "total")
            .map(|v| v.value.clone())
            .collect();
        assert!(
            valores.len() >= 2,
            "`total` devia mudar de valor ao longo do traço; vistos: {valores:?}"
        );

        // O stdout real do programa.
        assert!(
            trace.stdout.contains("total = 6"),
            "stdout devia conter 'total = 6', obteve-se: {:?}",
            trace.stdout
        );
    }

    const THREADS: &str = "\
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
fn main() {
    let total = Arc::new(Mutex::new(0));
    let hs: Vec<_> = (0..2).map(|i| {
        let total = Arc::clone(&total);
        thread::spawn(move || {
            let mut g = total.lock().unwrap();
            thread::sleep(Duration::from_millis(200));
            *g += i;
        })
    }).collect();
    for h in hs {
        h.join().unwrap();
    }
    println!(\"{}\", total.lock().unwrap());
}
";

    /// Só as closures dadas a um `spawn` são instrumentadas, e não referem o que é de fora delas.
    #[test]
    fn so_as_closures_de_um_spawn() {
        let file = syn::parse_file(THREADS).unwrap();
        let src = build_instrumented(&file, Mode::LinesOnly);
        assert!(src.contains("main::{closure}"));
        let calls = src.matches("__DxtutorThreadGuard :: enter ()").count();
        assert_eq!(calls, 2, "a main e a closure do spawn");
        let file = syn::parse_file(
            "fn main() { let s: i32 = (0..3).map(|i| { let k = i; k }).sum(); println!(\"{s}\"); }",
        )
        .unwrap();
        assert!(!build_instrumented(&file, Mode::Full).contains("{closure}"));
    }

    #[test]
    #[ignore = "compila e corre um cargo aninhado; lento"]
    fn trace_rust_threads() {
        let trace = trace_rust(THREADS).unwrap();
        assert_eq!(trace.stdout.trim(), "1", "{}", trace.notes);
        assert_eq!(trace.threads.len(), 3, "{:?}", trace.notes);
        assert_eq!(trace.threads[0].name, "main");
        // uma das duas espera pelo cadeado enquanto a outra dorme com ele
        let on = |line: u32| -> Vec<u64> {
            let mut v: Vec<u64> = trace.threads[1..]
                .iter()
                .map(|l| {
                    l.spans
                        .iter()
                        .filter(|s| s.line == line)
                        .map(|s| s.to_us - s.from_us)
                        .sum()
                })
                .collect();
            v.sort();
            v
        };
        assert!(on(9)[1] > 150_000, "{:#?}", trace.threads);
        assert!(on(10)[0] > 150_000, "{:#?}", trace.threads);
        // o CPU por thread só existe no Linux (o contentor)
        let idle = trace.threads[1..].iter().flat_map(|l| &l.spans);
        let idle = idle.filter(|s| s.idle == Some(true)).count();
        assert!(
            idle >= 2 || !cfg!(target_os = "linux"),
            "{:#?}",
            trace.threads
        );
    }

    #[test]
    #[ignore = "compila um cargo aninhado e corre-o 10 s"]
    fn trace_rust_que_nao_acaba_fica_com_o_que_se_viu() {
        let code = "\
use std::sync::mpsc;
fn main() {
    let (tx, rx) = mpsc::channel::<i32>();
    let h = std::thread::spawn(move || {
        let v = rx.recv();
        println!(\"{v:?}\");
    });
    h.join().unwrap();
    drop(tx);
}
";
        let trace = trace_rust(code).unwrap();
        assert!(trace.notes.contains("had not finished"), "{}", trace.notes);
        assert!(trace
            .threads
            .iter()
            .all(|l| l.spans.last().unwrap().unfinished));
    }

    #[test]
    fn so_se_tiram_as_leituras_recusadas() {
        let src = format!("a\n{READ}\"x\"))\n{READ}\"y\"))\nb");
        let err = "error[E0382]: borrow of moved value: `x`\n --> src/main.rs:2:9\n  |\nwarning: z\n --> src/main.rs:4:1\n";
        let out = without_failed_reads(&src, err, false).unwrap();
        assert_eq!(out, format!("a\n\n{READ}\"y\"))\nb"));
        // um erro do próprio programa não se esconde
        let own = "error[E0308]: mismatched types\n --> src/main.rs:4:1\n";
        assert!(without_failed_reads(&src, own, false).is_none());
        assert!(without_failed_reads(&src, "error: linking failed", false).is_none());
    }

    #[test]
    fn as_leituras_seguintes_so_na_mesma_funcao() {
        let x = format!("{READ}\"x\"))");
        let y = format!("{READ}\"y\"))");
        let src = format!("a\n{x}\n{y}\n{x}\n}} fn b () {{\n{x}");
        let err = "error[E0382]: borrow of moved value: `x`\n --> src/main.rs:2:9\n";
        let out = without_failed_reads(&src, err, true).unwrap();
        assert_eq!(out, format!("a\n\n{y}\n\n}} fn b () {{\n{x}"));
    }

    /// Um valor movido cedo, com muitas linhas depois: as outras variáveis continuam a ver-se.
    #[test]
    #[ignore = "compila e corre um cargo aninhado; lento"]
    fn trace_rust_movido_cedo_com_muitas_linhas_depois() {
        let lines: String = (0..30).map(|i| format!("    n += {i};\n")).collect();
        let code = format!("fn main() {{\n    let v = vec![1];\n    let w = v;\n    let mut n = 0;\n{lines}    println!(\"{{n}} {{}}\", w.len());\n}}\n");
        let trace = trace_rust(&code).unwrap();
        assert_eq!(trace.notes, "");
        let last = trace
            .steps
            .iter()
            .rev()
            .find(|s| !s.locals.is_empty())
            .unwrap();
        let names: Vec<_> = last
            .locals
            .iter()
            .map(|v| (v.name.as_str(), v.value.as_str()))
            .collect();
        assert_eq!(names, [("w", "[1]"), ("n", "435")]);
    }

    /// Referências, valores movidos e emprestados: cada variável vê-se enquanto se pode ler. E o heap: quem partilha o quê.
    #[test]
    #[ignore = "compila e corre um cargo aninhado; lento"]
    fn trace_rust_heap_e_variaveis_movidas() {
        let code = "\
use std::rc::Rc;
fn total(v: &Vec<i32>, plus: &i32) -> i32 {
    let s: i32 = v.iter().sum();
    s + plus
}
fn main() {
    let mut v = vec![1, 2, 3];
    v.push(4);
    let t = total(&v, &10);
    let a = Rc::new(String::from(\"shared\"));
    let b = Rc::clone(&a);
    let moved = v;
    let e: Vec<u8> = Vec::new();
    println!(\"{t} {b} {}\", moved.len());
}
";
        let trace = trace_rust(code).unwrap();
        assert_eq!(trace.notes, "");
        let at = |line: u32| trace.steps.iter().find(|s| s.line == line).unwrap();
        let var = |line: u32, name: &str| at(line).locals.iter().find(|v| v.name == name).cloned();
        assert_eq!(var(3, "v").unwrap().value, "[1, 2, 3, 4]");
        assert_eq!(var(3, "plus").unwrap().value, "10");
        // a função vê o MESMO buffer, pela referência
        assert_eq!(var(3, "v").unwrap().at, var(8, "v").unwrap().at);
        assert_eq!(at(3).heap.as_ref().unwrap()[0].ty, "alloc::vec::Vec<i32>");
        assert!(at(8).heap.as_ref().unwrap()[0]
            .note
            .starts_with("len 4 · capacity"));
        // dois `Rc`, um objecto
        assert_eq!(var(11, "a").unwrap().at, var(11, "b").unwrap().at);
        let rc = var(11, "a").unwrap().at;
        let heap = at(11).heap.clone().unwrap();
        let shared: Vec<_> = heap.iter().filter(|o| Some(&o.id) == rc.as_ref()).collect();
        assert_eq!(shared.len(), 1);
        assert_eq!(shared[0].note, "strong 2 · weak 0");
        // o `v` movido deixa de se ver; o buffer passou a ser do `moved`
        assert!(var(12, "v").is_none());
        assert_eq!(var(12, "moved").unwrap().at, var(8, "v").unwrap().at);
        assert!(
            var(13, "e").unwrap().at.is_none(),
            "um Vec vazio não tem heap"
        );
    }
}
