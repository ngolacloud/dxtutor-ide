//! Correr um programa de uma lição de contentores (ADR-0019 K7a): constrói a imagem e corre o contentor no motor da
//! máquina, comando a comando, pela IDE ([`crate::engine_proxy`]). O programa lê-se em [`tutor_core::podlesson`]; o que
//! pode correr, com que imagens e com que limites, decide-o a IDE.

use std::collections::BTreeMap;
use std::path::Path;
use std::time::Duration;

use anyhow::{bail, Context, Result};
use tutor_core::podcmd::{Flavour, Network, Op, PodCommand};
use tutor_core::podlesson;
use tutor_core::{Course, ImageRef, Step};

use crate::RunOutput;

/// Quantas vezes, e com que intervalo, se repete um comando que depende de um contentor que ainda pode estar a arrancar.
const RETRIES: u32 = 5;
const RETRY_WAIT: Duration = Duration::from_secs(1);

/// Quem corre um comando: `Err(motivo)` é um que a IDE recusou sem o correr.
type Exec<'a> = &'a mut dyn FnMut(
    &[String],
    &PodCommand,
    &Path,
) -> Result<std::result::Result<RunOutput, String>>;

/// Corre um programa de uma lição de `step`: num curso de contentores, constrói e corre; no de Kubernetes, junta os
/// manifestos ou aplica-os no cluster de prática ([`crate::kube_lesson`]); no do Delonix, mostra o
/// que ele lê ([`crate::delonix_lesson`]); no de Odoo, instala o módulo ([`crate::odoo_lesson`]); nos outros, como um exercício.
pub fn run_lesson_program(course: &Course, step: &Step, code: &str) -> Result<RunOutput> {
    if tutor_core::kubelesson::applies(course) {
        return crate::kube_lesson::run_program(step, code);
    }
    if tutor_core::delonixlesson::applies(course) {
        return crate::delonix_lesson::run_program(code);
    }
    if tutor_core::odoolesson::applies(course) {
        return crate::odoo_lesson::run_program(course, code);
    }
    if !tutor_core::toolcheck::containerfile_language(&course.language) {
        return crate::run_course_program(
            &course.language,
            code,
            &step.dependencies,
            &course.support_files,
            &step.build,
        );
    }
    if !crate::engine_proxy::installed() {
        bail!(
            "{}: the programs of step `{}` build and run containers on your machine's container engine, which the IDE serves: run them from the dxtutor IDE (or `dxt plugin test`)",
            tutor_core::grade::codes::LIVE_UNAVAILABLE,
            step.id
        );
    }
    let lines = step
        .build
        .cache
        .as_ref()
        .map(|c| c.dependencies.clone())
        .unwrap_or_default();
    let mut engine = crate::engine_proxy::ProxyEngine::new(lines.clone());
    run(
        code,
        Flavour::of_course(course),
        &lines,
        &mut |argv, cmd, work| engine.exec(argv, cmd, work),
        RETRY_WAIT,
    )
}

fn run(
    code: &str,
    flavour: Flavour,
    images: &[String],
    exec: Exec,
    wait: Duration,
) -> Result<RunOutput> {
    let images: Vec<ImageRef> = images
        .iter()
        .filter_map(|l| tutor_core::image_reference(l).ok())
        .collect();
    let failed = |stdout: String, stderr: String| RunOutput {
        ok: false,
        stdout,
        stderr,
    };
    let program = match podlesson::parse(code, flavour, &|r| images.iter().any(|i| i.matches(r))) {
        Ok(p) => p,
        Err(why) => return Ok(failed(String::new(), why)),
    };
    let dir = tempfile::Builder::new()
        .prefix("dxtutor-lesson-")
        .tempdir()
        .context("create the lesson's folder")?;
    write_files(dir.path(), &program.files)?;

    // Com mais de uma saída à vista, cada uma leva o seu comando por cima, como num terminal.
    let headed = program.commands.iter().filter(|c| !c.is_quiet()).count() > 1;
    let (mut stdout, mut stderr) = (String::new(), String::new());
    for c in &program.commands {
        let mut tries = 0;
        let answer = loop {
            let answer = exec(&c.argv, &c.cmd, dir.path())?;
            match &answer {
                Ok(o) if tries < RETRIES && not_ready(&c.cmd, o) => {
                    tries += 1;
                    std::thread::sleep(wait);
                }
                _ => break answer,
            }
        };
        let out = match answer {
            Ok(o) => o,
            Err(why) => failed(String::new(), format!("`{}` was not run: {why}", c.shown)),
        };
        if out.ok && c.is_quiet() {
            continue;
        }
        if headed {
            stdout.push_str(&format!("$ {}\n", c.shown));
        }
        push_lines(&mut stdout, &out.stdout);
        if matches!(c.cmd.op, Op::Build { .. }) {
            push_lines(&mut stderr, &build_error(&out.stderr, flavour.main_file()));
        } else {
            push_lines(&mut stderr, &out.stderr);
        }
        if !out.ok {
            if out.stderr.trim().is_empty() {
                push_lines(&mut stderr, &format!("`{}` failed", c.shown));
            }
            return Ok(failed(stdout, stderr));
        }
    }
    Ok(RunOutput {
        ok: true,
        stdout,
        stderr,
    })
}

/// Um comando que fala com um contentor já lançado pode chegar antes de ele estar pronto: um `exec`, um teste de saúde
/// ou um cliente na rede dele que falha, e um `logs` ainda vazio, repetem-se. Um `run` com nome não: o nome já existe.
fn not_ready(cmd: &PodCommand, out: &RunOutput) -> bool {
    match &cmd.op {
        Op::Exec { .. } | Op::Healthcheck { .. } => !out.ok,
        Op::Run(r) => !out.ok && r.name.is_none() && matches!(r.network, Network::Container(_)),
        Op::Logs { .. } => out.ok && out.stdout.is_empty() && out.stderr.is_empty(),
        _ => false,
    }
}

/// O erro de uma construção sem o que o BuildKit conta antes dele: fica o passo que falhou, a linha do ficheiro (com o
/// nome que o aluno lhe conhece, e não o da cópia da IDE) e a mensagem. Uma saída sem essa forma fica inteira.
fn build_error(text: &str, file: &str) -> String {
    let lines: Vec<&str> = text.lines().collect();
    let Some(from) = lines.iter().position(|l| *l == "------") else {
        return text.to_string();
    };
    let kept: Vec<String> = lines[from..]
        .iter()
        .filter(|l| l.is_empty() || !l.trim_matches('-').is_empty())
        .filter(|l| !l.starts_with("View build details:"))
        .map(|l| match l.split_once(".Containerfile:") {
            Some((b, rest)) if b.starts_with('b') && b[1..].chars().all(|c| c.is_ascii_digit()) => {
                format!("{file}:{rest}")
            }
            _ => l.to_string(),
        })
        .collect();
    kept.join("\n").trim_end().to_string()
}

pub(crate) fn push_lines(to: &mut String, text: &str) {
    to.push_str(text);
    if !text.is_empty() && !text.ends_with('\n') {
        to.push('\n');
    }
}

pub(crate) fn write_files(root: &Path, files: &BTreeMap<String, String>) -> Result<()> {
    for (rel, text) in files {
        let path = root.join(rel);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).with_context(|| format!("create `{rel}`"))?;
        }
        std::fs::write(&path, text).with_context(|| format!("write `{rel}`"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const ALPINE: &str = "docker.io/library/alpine:3.24.4@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf";

    /// Corre `code` com um motor de papel: devolve o resultado e os comandos pedidos.
    fn play(
        code: &str,
        mut reply: impl FnMut(usize, &[String]) -> std::result::Result<RunOutput, String>,
    ) -> (RunOutput, Vec<String>) {
        let mut calls: Vec<String> = Vec::new();
        let out = run(
            code,
            Flavour::Docker,
            &[ALPINE.to_string()],
            &mut |argv, _, work| {
                assert!(work.join("Dockerfile").is_file());
                calls.push(argv.join(" "));
                Ok(reply(calls.len(), argv))
            },
            Duration::ZERO,
        )
        .unwrap();
        (out, calls)
    }

    fn said(ok: bool, stdout: &str, stderr: &str) -> std::result::Result<RunOutput, String> {
        Ok(RunOutput {
            ok,
            stdout: stdout.into(),
            stderr: stderr.into(),
        })
    }

    #[test]
    fn the_image_is_built_and_the_container_run() {
        let (out, calls) = play("FROM alpine:3.24.4\nCMD [\"echo\", \"hi\"]\n", |n, _| {
            if n == 1 {
                said(true, "sha256:abc", "#1 building")
            } else {
                said(true, "hi\n", "")
            }
        });
        assert_eq!(calls, ["docker build -t app .", "docker run --rm app"]);
        // O que a construção escreve não é a saída da lição.
        assert_eq!(
            (out.ok, out.stdout.as_str(), out.stderr.as_str()),
            (true, "hi\n", "")
        );
    }

    #[test]
    fn the_first_failure_stops_the_program_and_shows_its_error() {
        let (out, calls) = play("FROM alpine:3.24.4\nRUN false\n", |_, _| {
            said(false, "", "exit code: 1")
        });
        assert_eq!(calls.len(), 1);
        assert_eq!((out.ok, out.stderr.as_str()), (false, "exit code: 1\n"));
        let (out, _) = play("FROM alpine:3.24.4\n", |n, _| said(n == 1, "", ""));
        assert_eq!(out.stderr, "`docker run --rm app` failed\n");
        let (out, calls) = play("FROM debian:13\n", |_, _| {
            Err("line 1: `debian:13` is not prepared".into())
        });
        assert_eq!(calls.len(), 1);
        assert!(!out.ok && out.stderr.contains("was not run: line 1"));
    }

    #[test]
    fn a_build_error_keeps_what_the_learner_needs() {
        let kit = "#0 building with \"x\"\n\n#5 ERROR: process\n------\n > [2/2] RUN false:\n------\n\
                   b1.Containerfile:2\n--------------------\n   1 |     FROM a\n   2 | >>> RUN false\n\
                   --------------------\nERROR: exit code: 1\n\nView build details: docker-desktop://x\n";
        assert_eq!(
            build_error(kit, "Dockerfile"),
            " > [2/2] RUN false:\nDockerfile:2\n   1 |     FROM a\n   2 | >>> RUN false\nERROR: exit code: 1"
        );
        let podman = "STEP 2/2: RUN false\nError: building at STEP \"RUN false\": exit status 1\n";
        assert_eq!(build_error(podman, "Containerfile"), podman);
    }

    #[test]
    fn a_program_that_cannot_be_read_runs_nothing() {
        let (out, calls) = play(
            "FROM alpine:3.24.4\n### $ docker push app\n",
            |_, _| unreachable!(),
        );
        assert!(calls.is_empty());
        assert!(!out.ok && out.stderr.starts_with("line 2:"));
    }

    #[test]
    fn several_outputs_carry_their_command_and_a_starting_container_is_waited_for() {
        let code = "FROM alpine:3.24.4\n### $ docker run -d --name web app\n\
                    ### $ docker logs web\n### $ docker exec web ls\n### $ docker stop web\n";
        let (out, calls) = play(code, |n, argv| match argv[1].as_str() {
            "logs" if n < 5 => said(true, "", ""),
            "logs" => said(true, "ready\n", ""),
            "exec" => said(true, "bin", ""),
            _ => said(true, "0123abc\n", ""),
        });
        assert_eq!(
            out.stdout,
            "$ docker logs web\nready\n$ docker exec web ls\nbin\n"
        );
        assert_eq!(calls.iter().filter(|c| c.contains("logs")).count(), 3);
        // Não se espera para sempre.
        let (out, calls) = play(code, |_, argv| said(argv[1] != "exec", "", "no"));
        assert!(!out.ok);
        assert_eq!(calls.iter().filter(|c| c.contains("exec")).count(), 6);
    }
}
