//! Correr um programa de uma lição de Odoo (ADR-0019 K10). O programa lê-se em [`tutor_core::odoolesson`].
//!
//! Instala o módulo num Odoo verdadeiro, no contentor do curso ([`crate::odoo_check`]), e corre o `try.py` na consola
//! dele. Cada versão pedida tem a sua base de dados. O registo do Odoo tem centenas de linhas: a quem lê só chegam o
//! que o programa escreveu, os avisos sobre o módulo e, num erro, as linhas do módulo e a mensagem final.

use std::path::Path;
use std::time::Duration;

use anyhow::{bail, Context, Result};
use tutor_core::odoolesson::{self, Program, MODULE, TRY_FILE};

use crate::container_lesson::{push_lines, write_files};
use crate::odoo_check::{entries, loaded, local_home, problems, test_result, Entry, Local};
use crate::RunOutput;

/// Quanto pode demorar cada arranque do Odoo (medido: 10 s para instalar um módulo que só depende do `base`; os que
/// dependem da contabilidade demoram mais).
const TIMEOUT: Duration = Duration::from_secs(240);

/// O que o Odoo diz a seguir a um erro que já contou.
const REPEATS: &[&str] = &[
    "Couldn't load module",
    "Failed to load registry",
    "Module cantina: ",
    "At least one test failed",
];

/// Corre `code`, um programa de uma lição.
pub(crate) fn run_program(course: &tutor_core::Course, code: &str) -> Result<RunOutput> {
    let prepared = odoolesson::prepared(&course.build.dependencies);
    let program = match odoolesson::parse(code, &prepared) {
        Ok(p) => p,
        Err(why) => return Ok(failed(why)),
    };
    let Some(home) = local_home() else {
        bail!(
            "{}: the programs of this course run in Odoo, inside the course's container: prepare the course and run them from the dxtutor IDE (or `dxt plugin test`)",
            tutor_core::grade::codes::COURSE_NOT_PREPARED
        );
    };
    run(&program, &home)
}

fn failed(stderr: String) -> RunOutput {
    RunOutput {
        ok: false,
        stdout: String::new(),
        stderr,
    }
}

/// Corre o programa em cada versão, pela ordem, e pára na primeira que falha.
fn run(program: &Program, home: &Path) -> Result<RunOutput> {
    let dir = tempfile::Builder::new()
        .prefix("dxtutor-lesson-")
        .tempdir()
        .context("create the lesson's folder")?;
    let base = dir
        .path()
        .canonicalize()
        .context("resolve the lesson's folder")?;
    let addons = base.join("work");
    write_files(&addons.join(MODULE), &program.module)?;
    let script = match &program.script {
        Some(text) => {
            let file = base.join(TRY_FILE);
            std::fs::write(&file, text).context("write the program")?;
            Some(file)
        }
        None => None,
    };
    let local = Local::start(home, &base)?;
    // Com mais de uma versão, cada saída leva a sua por cima.
    let headed = program.series.len() > 1;
    let mut all = RunOutput {
        ok: true,
        stdout: String::new(),
        stderr: String::new(),
    };
    for series in &program.series {
        let out = one(program, &local, series, &addons, script.as_deref())?;
        if headed {
            push_lines(&mut all.stdout, &format!("$ odoo {series}"));
            if !out.stderr.trim().is_empty() {
                push_lines(&mut all.stderr, &format!("$ odoo {series}"));
            }
        }
        push_lines(&mut all.stdout, &out.stdout);
        push_lines(&mut all.stderr, &out.stderr);
        if !out.ok {
            all.ok = false;
            break;
        }
    }
    Ok(all)
}

/// Os argumentos comuns aos dois arranques: uma base de dados por versão.
fn common(series: &str, addons: &Path) -> Vec<String> {
    vec![
        "--db_host=127.0.0.1".into(),
        "--db_port=5432".into(),
        "--db_user=odoo".into(),
        "--db_password=dxt".into(),
        "-d".into(),
        format!("lesson{}", series.replace('.', "_")),
        format!("--addons-path={}", addons.display()),
        "--no-http".into(),
    ]
}

fn install_args(program: &Program, series: &str, addons: &Path) -> Vec<String> {
    let mut a = common(series, addons);
    a.extend(["-i", MODULE, "--stop-after-init", "--log-level=info"].map(String::from));
    if program.has_tests() {
        a.push(format!("--test-tags=/{MODULE}"));
    }
    // Só o 18 carrega os dados de demonstração por omissão (`odoo/tools/config.py`).
    if series == "18.0" {
        a.push("--without-demo=all".into());
    }
    a
}

fn one(
    program: &Program,
    local: &Local,
    series: &str,
    addons: &Path,
    script: Option<&Path>,
) -> Result<RunOutput> {
    let slow = || {
        failed(format!(
            "Odoo {series} was stopped after {} s",
            TIMEOUT.as_secs()
        ))
    };
    let out = local.odoo(
        series,
        &install_args(program, series, addons),
        None,
        TIMEOUT,
    )?;
    if out.timed_out {
        return Ok(slow());
    }
    let code = out.status.and_then(|s| s.code());
    let log = format!("{}{}", out.stdout, out.stderr);
    let mut done = installed(program, series, &log, code, addons);
    let Some(script) = script.filter(|_| done.ok) else {
        return Ok(done);
    };
    let mut args = vec!["shell".to_string()];
    args.extend(common(series, addons));
    args.push("--log-level=warn".into());
    let out = local.odoo(series, &args, Some(script), TIMEOUT)?;
    if out.timed_out {
        return Ok(slow());
    }
    if !program.has_tests() {
        done.stdout.clear();
    }
    push_lines(&mut done.stdout, &out.stdout);
    let source = program.script.as_deref().unwrap_or_default();
    let said = console_errors(&out.stderr, addons, source, &done.stderr);
    push_lines(&mut done.stderr, &said);
    done.ok = out.status.is_some_and(|s| s.success());
    if !done.ok && done.stderr.trim().is_empty() {
        push_lines(&mut done.stderr, &out.stderr);
    }
    Ok(done)
}

/// O que a instalação deu, pelo registo do Odoo.
fn installed(
    program: &Program,
    series: &str,
    log: &str,
    code: Option<i32>,
    addons: &Path,
) -> RunOutput {
    let es = entries(log);
    let probs = problems(&es);
    let is_error = |e: &Entry| e.level != "WARNING";
    let mut stderr = String::new();
    let mut said: Vec<String> = Vec::new();
    for e in &probs {
        if rights_warning(e, program)
            || (e.more.is_empty() && REPEATS.iter().any(|r| e.message.starts_with(r)))
        {
            continue;
        }
        // O mesmo aviso pode vir de cada vez que o modelo se constrói.
        let text = told(e, addons);
        if !said.contains(&text) {
            push_lines(&mut stderr, &text);
            said.push(text);
        }
    }
    let mut ok = loaded(&es, MODULE) && code == Some(0) && !probs.iter().any(|e| is_error(e));
    if !ok && stderr.trim().is_empty() {
        // Parou sem registar um erro: o que ele escreveu é tudo o que há.
        push_lines(&mut stderr, log);
    }
    let mut stdout = String::new();
    if program.has_tests() {
        match test_result(&es) {
            // Quantos correram não se diz: o 20 conta também o que faz à volta de cada teste.
            Some((0, 0, ran)) if ran > 0 => {
                push_lines(&mut stdout, &format!("the tests of `{MODULE}` passed"));
            }
            Some((failures, errors, ran)) if ran > 0 => {
                push_lines(
                    &mut stdout,
                    &format!("{failures} failed, {errors} with an error"),
                );
                ok = false;
            }
            _ if ok => {
                push_lines(&mut stderr, "no test ran");
                ok = false;
            }
            _ => {}
        }
    } else if ok {
        push_lines(
            &mut stdout,
            &format!("Odoo {series} installed the module `{MODULE}`"),
        );
    }
    RunOutput { ok, stdout, stderr }
}

/// O aviso «este modelo não tem regras de acesso». Vem uma vez por cada módulo que o Odoo carrega: só conta o do nosso,
/// e só quando o manifesto é da lição (num manifesto escrito pelo dxtutor não há nada que quem lê possa corrigir).
fn rights_warning(e: &Entry, program: &Program) -> bool {
    let Some((_, rest)) = e.message.split_once("have no access rules in module ") else {
        return false;
    };
    !rest.starts_with(&format!("{MODULE},")) || !program.own_manifest
}

/// Uma entrada do registo, como se conta a quem lê.
fn told(e: &Entry, addons: &Path) -> String {
    let more = e.more.join("\n");
    if let Some(at) = more.rfind("Traceback (most recent call last):") {
        return trace(&more[at..], addons, "");
    }
    let mut text = format!("{}: {}", e.level, e.message);
    // Dentro de uma mensagem de várias linhas pode vir um traceback (os testes): fica só o que é do módulo.
    if !more.is_empty() {
        text.push('\n');
        push_lines(&mut text, &more);
    }
    match text.rfind("Traceback (most recent call last):") {
        Some(at) => trace(&text[at..], addons, ""),
        None => tidy(&text, addons),
    }
}

/// O que a consola escreveu nos erros: os avisos que a instalação não disse já (`before`) e o traceback do programa.
fn console_errors(stderr: &str, addons: &Path, source: &str, before: &str) -> String {
    let (log, last) = match stderr.rfind("Traceback (most recent call last):") {
        Some(at) => (&stderr[..at], Some(&stderr[at..])),
        None => (stderr, None),
    };
    let mut out = String::new();
    let es = entries(log);
    for e in problems(&es) {
        // O PostgreSQL recusou: o erro que o programa recebe já o diz, com menos ruído.
        if e.logger == "odoo.sql_db" {
            continue;
        }
        let text = tidy(&format!("{}: {}", e.level, e.message), addons);
        if !before.contains(&text) && !out.contains(&text) {
            push_lines(&mut out, &text);
        }
    }
    if let Some(t) = last {
        push_lines(&mut out, &trace(t, addons, source));
    }
    out
}

/// Um traceback só com as linhas do módulo e do programa, e a mensagem final. `source` é o texto do programa, que o Python
/// não mostra (a consola lê-o do `stdin`).
fn trace(text: &str, addons: &Path, source: &str) -> String {
    let mut out: Vec<String> = Vec::new();
    let mut lines = text.lines().skip(1).peekable();
    let folder = format!("{}/", addons.display());
    while let Some(line) = lines.peek().copied() {
        if !line.starts_with(' ') {
            break;
        }
        lines.next();
        let Some(frame) = line.trim_start().strip_prefix("File \"") else {
            continue;
        };
        let ours = frame.starts_with(&folder) || frame.starts_with("<string>\"");
        let mut body: Vec<&str> = Vec::new();
        while let Some(l) = lines.peek().copied() {
            if !l.starts_with("    ") {
                break;
            }
            body.push(l);
            lines.next();
        }
        if !ours {
            continue;
        }
        out.push(line.replace("<string>", TRY_FILE));
        if body.is_empty() {
            let n = frame
                .split("line ")
                .nth(1)
                .and_then(|r| r.split(',').next()?.trim().parse::<usize>().ok());
            if let Some(l) = n.and_then(|n| source.lines().nth(n.checked_sub(1)?)) {
                out.push(format!("    {}", l.trim()));
            }
        }
        // Os `^^^^` por baixo de uma expressão inteira não ajudam; num erro de escrita apontam o sítio.
        out.extend(
            body.iter()
                .filter(|l| !l.trim().chars().all(|c| c == '^' || c == '~') || l.trim() == "^")
                .map(|l| l.to_string()),
        );
    }
    out.extend(lines.map(str::to_string));
    tidy(&out.join("\n"), addons)
}

/// Sem o caminho da pasta da corrida nem o bloco de contexto das vistas (um dicionário do Odoo, com números que mudam).
fn tidy(text: &str, addons: &Path) -> String {
    let text = match text.find("View error context:") {
        Some(at) => &text[..at],
        None => text,
    };
    text.replace(&format!("{}/", addons.display()), "")
        .lines()
        .map(str::trim_end)
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    const DIR: &str = "/tmp/run/work";
    const MODEL: &str = "class Dish:\n    pass\n";

    fn program(text: &str) -> Program {
        odoolesson::parse(text, &[]).unwrap()
    }

    fn line(level: &str, logger: &str, message: &str) -> String {
        format!("2026-12-30 08:25:49,951 49 {level} lesson19_0 {logger}: {message}\n")
    }

    fn install(text: &str, log: &str, code: i32) -> RunOutput {
        installed(&program(text), "19.0", log, Some(code), Path::new(DIR))
    }

    fn module_loaded() -> String {
        line(
            "INFO",
            "odoo.modules.loading",
            "Module cantina loaded in 0.04s, 44 queries",
        )
    }

    #[test]
    fn an_installed_module_says_so() {
        let out = install(MODEL, &module_loaded(), 0);
        assert!(out.ok, "{}", out.stderr);
        assert_eq!(out.stdout, "Odoo 19.0 installed the module `cantina`\n");
        assert_eq!(out.stderr, "");
        let out = install(MODEL, "python3: not found\n", 127);
        assert!(!out.ok);
        assert_eq!(out.stderr, "python3: not found\n");
    }

    #[test]
    fn an_error_shows_the_files_of_the_module_and_the_last_message() {
        let log = line("CRITICAL", "odoo.modules.module", "Couldn't load module cantina")
            + &line("ERROR", "odoo.registry", "Failed to load registry")
            + &line("CRITICAL", "odoo.service.server", "Failed to initialize database `x`.")
            + "Traceback (most recent call last):\n  File \"/usr/lib/odoo/server.py\", line 9, in new\n    load(\n    ^^^^^\n  File \"/tmp/run/work/cantina/__init__.py\", line 1, in <module>\n    from . import models\n  File \"/tmp/run/work/cantina/models.py\", line 1\n    class Dish(models.Model)\n                            ^\nSyntaxError: expected ':'\n";
        let out = install(MODEL, &log, 255);
        assert!(!out.ok && out.stdout.is_empty());
        assert_eq!(
            out.stderr,
            "  File \"cantina/__init__.py\", line 1, in <module>\n    from . import models\n  File \"cantina/models.py\", line 1\n    class Dish(models.Model)\n                            ^\nSyntaxError: expected ':'\n"
        );
    }

    #[test]
    fn the_context_of_a_view_error_stays_out() {
        let log = line("CRITICAL", "odoo.service.server", "Failed")
            + "Traceback (most recent call last):\n  File \"/usr/lib/odoo/convert.py\", line 6, in parse\n    raise ParseError(msg) from None\nodoo.tools.convert.ParseError: while parsing /tmp/run/work/cantina/views.xml:2\nField \"cost\" does not exist in model \"cantina.dish\"\n\nView error context:\n{'view': ir.ui.view(183,)}\n";
        assert_eq!(
            install("<odoo/>\n", &log, 255).stderr,
            "odoo.tools.convert.ParseError: while parsing cantina/views.xml:2\nField \"cost\" does not exist in model \"cantina.dish\"\n"
        );
    }

    #[test]
    fn a_warning_is_said_once_and_does_not_fail() {
        let old = line(
            "WARNING",
            "py.warnings",
            "'_sql_constraints' is no longer supported",
        );
        let log = format!("{old}{old}{}", module_loaded());
        let out = install(MODEL, &log, 0);
        assert!(out.ok);
        assert_eq!(
            out.stderr,
            "WARNING: '_sql_constraints' is no longer supported\n"
        );
    }

    #[test]
    fn the_warning_about_rights_counts_only_when_the_manifest_is_of_the_lesson() {
        let about = |m: &str| {
            line(
                "WARNING",
                "odoo.modules.loading",
                &format!("The models ['cantina.dish'] have no access rules in module {m}, consider adding some, like:"),
            ) + "id,name\n"
        };
        let log = module_loaded() + &about("cantina") + &about("web");
        assert_eq!(install(MODEL, &log, 0).stderr, "");
        let out = install("{'name': 'Cantina'}\n", &log, 0);
        assert_eq!(out.stderr.matches("no access rules").count(), 1);
        assert!(out.stderr.contains("like:\nid,name\n"), "{}", out.stderr);
    }

    #[test]
    fn the_tests_of_the_module_decide() {
        let text = "x = 1\n### tests/test_dish.py\nx = 1\n";
        let result = |r: &str| {
            module_loaded()
                + &line(
                    "INFO",
                    "odoo.tests.result",
                    &format!("{r} tests when loading database 'x'"),
                )
        };
        let out = install(text, &result("0 failed, 0 error(s) of 2"), 0);
        assert!(out.ok);
        assert_eq!(out.stdout, "the tests of `cantina` passed\n");
        let out = install(text, &result("1 failed, 0 error(s) of 2"), 1);
        assert!(!out.ok);
        assert_eq!(out.stdout, "1 failed, 0 with an error\n");
        let out = install(text, &module_loaded(), 0);
        assert!(!out.ok);
        assert_eq!(out.stderr, "no test ran\n");
    }

    #[test]
    fn the_console_shows_the_line_of_the_program() {
        let err = line("ERROR", "odoo.sql_db", "bad query: INSERT …")
            + "ERROR: null value\nTraceback (most recent call last):\n  File \"/usr/lib/odoo/shell.py\", line 82, in console\n    exec(sys.stdin.read(), local_vars)\n  File \"<string>\", line 2, in <module>\n  File \"/usr/lib/odoo/models.py\", line 4, in create\n    return method(self)\n           ^^^^^^\npsycopg2.errors.NotNullViolation: null value in column \"name\"\n";
        assert_eq!(
            console_errors(&err, Path::new(DIR), "print(1)\nenv['cantina.dish'].create({})\n", ""),
            "  File \"try.py\", line 2, in <module>\n    env['cantina.dish'].create({})\npsycopg2.errors.NotNullViolation: null value in column \"name\"\n"
        );
    }

    #[test]
    fn the_console_does_not_repeat_the_warnings_of_the_installation() {
        let err = line("WARNING", "py.warnings", "old way");
        let say = |before: &str| console_errors(&err, Path::new(DIR), "", before);
        assert_eq!(say(""), "WARNING: old way\n");
        assert_eq!(say("WARNING: old way\n"), "");
    }

    #[test]
    fn each_version_has_its_database_and_its_flags() {
        let p = program("x = 1\n### tests/test_a.py\nx = 1\n");
        let a = |v: &str| install_args(&p, v, Path::new(DIR)).join(" ");
        assert!(a("18.0").contains("-d lesson18_0") && a("18.0").contains("--without-demo=all"));
        assert!(a("20.0").contains("-d lesson20_0") && !a("20.0").contains("demo"));
        assert!(a("19.0").contains("-i cantina") && a("19.0").contains("--test-tags=/cantina"));
        assert!(!install_args(&program(MODEL), "19.0", Path::new(DIR))
            .iter()
            .any(|x| x.starts_with("--test-tags")));
    }
}
