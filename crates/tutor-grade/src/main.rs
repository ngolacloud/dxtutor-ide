//! `dxtutor-grade` — o avaliador que corre no devcontainer do curso (ADR-0008).
//!
//! ```text
//! dxtutor-grade [--course-dir DIR] < request.json > report.json
//! dxtutor-grade --check [--course ID] [--only PREFIX] [--verbose]   # prova o conteúdo do curso
//! dxtutor-grade --protocol      # o número do protocolo (GRADE_PROTOCOL)
//! dxtutor-grade --version
//! ```
//!
//! Lê um `GradeRequest` (JSON) no stdin e escreve um `GradeReport` (JSON, uma linha) no stdout.
//! Saída 0: o passo foi avaliado (passou ou falhou: o relatório diz qual). Saída 3: houve um
//! relatório de erro. Com `--check`, uma linha JSON por passo (`CheckLine`) e saída 1 se algum falhou. Saída 2: os argumentos estão errados (sem relatório). O que os testes do
//! aluno escrevem vai para dentro do relatório, nunca para o stdout solto.

use std::io::Read;
use std::path::PathBuf;

use tutor_core::grade::{Outcome, GRADE_PROTOCOL};
use tutor_grade::check::{check_dir, CheckFilter};
use tutor_grade::{grade_dir, DEFAULT_COURSE_DIR, GRADER};

const USAGE: &str = "usage: dxtutor-grade [--course-dir DIR] < request.json\n       dxtutor-grade [--course-dir DIR] --check [--course ID] [--only UNIT_PREFIX] [--verbose] [--engine RUNTIME]\n       dxtutor-grade --protocol | --version";

fn main() {
    std::process::exit(run());
}

fn run() -> i32 {
    // ADR-0023: the summary of a grading is read on the screen: the IDE says in which language
    if let Ok(code) = std::env::var(tutor_text::LANG_ENV) {
        tutor_text::set(tutor_text::Lang::from_ui(&code));
    }
    let mut dir = PathBuf::from(DEFAULT_COURSE_DIR);
    let mut check = false;
    let mut engine: Option<String> = None;
    let mut filter = CheckFilter::default();
    let mut args = std::env::args().skip(1);
    while let Some(a) = args.next() {
        match a.as_str() {
            "--protocol" => {
                println!("{GRADE_PROTOCOL}");
                return 0;
            }
            "--version" => {
                println!("{GRADER}");
                return 0;
            }
            "--course-dir" => match args.next() {
                Some(d) => dir = PathBuf::from(d),
                None => {
                    eprintln!("--course-dir needs a folder\n{USAGE}");
                    return 2;
                }
            },
            "--check" => check = true,
            // A IDE oferece o motor da máquina: os pedidos vão no stdout, as respostas no stdin.
            "--engine" => match args.next().filter(|e| !e.is_empty()) {
                Some(e) => engine = Some(e),
                None => {
                    eprintln!("--engine needs the runtime the IDE offers\n{USAGE}");
                    return 2;
                }
            },
            "--verbose" => filter.verbose = true,
            "--course" | "--only" => {
                let Some(v) = args.next() else {
                    eprintln!("{a} needs a value\n{USAGE}");
                    return 2;
                };
                if a == "--course" {
                    filter.course = Some(v);
                } else {
                    filter.only = Some(v);
                }
            }
            "-h" | "--help" => {
                println!("{USAGE}");
                return 0;
            }
            other => {
                eprintln!("unknown argument `{other}`\n{USAGE}");
                return 2;
            }
        }
    }
    if engine.is_some() && !check {
        eprintln!("--engine goes with --check (a request offers the engine with its `engine` field)\n{USAGE}");
        return 2;
    }
    if check {
        if engine.is_some() {
            tutor_eval::engine_proxy::install(Box::new(ask_the_ide));
        }
        return match check_dir(&dir, &filter, &mut std::io::stdout()) {
            Ok(0) => 0,
            Ok(_) => 1,
            Err(e) => {
                eprintln!("{e}");
                3
            }
        };
    }
    if filter.verbose || filter.course.is_some() || filter.only.is_some() {
        eprintln!("--course, --only and --verbose go with --check\n{USAGE}");
        return 2;
    }
    // O pedido é a primeira linha: com o motor oferecido, o stdin fica aberto para as respostas da IDE.
    let mut raw = String::new();
    if let Err(e) = std::io::stdin().read_line(&mut raw) {
        eprintln!("cannot read the request from stdin: {e}");
        return 2;
    }
    if raw.trim().is_empty() {
        // Um pedido em várias linhas (à mão): o resto do stdin.
        if let Err(e) = std::io::stdin().read_to_string(&mut raw) {
            eprintln!("cannot read the request from stdin: {e}");
            return 2;
        }
    }
    if engine_offered(&raw) {
        tutor_eval::engine_proxy::install(Box::new(ask_the_ide));
    }
    let report = grade_dir(&dir, &raw);
    match serde_json::to_string(&report) {
        Ok(json) => println!("{json}"),
        Err(e) => {
            eprintln!("cannot write the report: {e}");
            return 3;
        }
    }
    match report.outcome {
        Outcome::Passed | Outcome::Failed => 0,
        Outcome::Error => 3,
    }
}

/// O pedido traz `engine` (a IDE oferece o motor de contentores).
fn engine_offered(raw: &str) -> bool {
    serde_json::from_str::<serde_json::Value>(raw)
        .ok()
        .and_then(|v| {
            v.get("engine")
                .and_then(|e| e.as_str())
                .map(|e| !e.is_empty())
        })
        .unwrap_or(false)
}

/// Um pedido ao motor: uma linha no stdout, a resposta numa linha do stdin.
fn ask_the_ide(
    call: &tutor_core::grade::EngineCall,
) -> anyhow::Result<tutor_core::grade::EngineReply> {
    use std::io::Write;
    let line = serde_json::to_string(&serde_json::json!({ "engineCall": call }))?;
    {
        let mut out = std::io::stdout().lock();
        writeln!(out, "{line}")?;
        out.flush()?;
    }
    let mut reply = String::new();
    if std::io::stdin().read_line(&mut reply)? == 0 {
        anyhow::bail!(
            "the IDE closed the engine channel before answering call {}",
            call.id
        );
    }
    Ok(serde_json::from_str(&reply)?)
}
