//! Correr um programa de uma lição do Delonix (ADR-0019 K9d). O programa lê-se em [`tutor_core::delonixlesson`].
//!
//! Só correm `delonix manifest render` e `delonix compose config`, que lêem ficheiros e nunca tocam no motor, com a
//! caixa e as guardas das verificações ([`crate::tool_runner`]).

use std::path::Path;

use anyhow::{Context, Result};
use tutor_core::delonixlesson::{self, Program};
use tutor_core::toolcheck::{Tool, ToolCommand};

use crate::container_lesson::{push_lines, write_files};
use crate::tool_runner::{find_tool, guard, ToolSandbox};
use crate::RunOutput;

/// Corre `code`, um programa de uma lição.
pub(crate) fn run_program(code: &str) -> Result<RunOutput> {
    match delonixlesson::parse(code) {
        Ok(p) => run(&p, &|| {
            find_tool(Tool::Delonix).with_context(|| Tool::Delonix.install_hint().to_string())
        }),
        Err(why) => Ok(failed(why)),
    }
}

fn failed(stderr: String) -> RunOutput {
    RunOutput {
        ok: false,
        stdout: String::new(),
        stderr,
    }
}

/// Corre os comandos por ordem e pára no primeiro que falha.
fn run(program: &Program, delonix: &dyn Fn() -> Result<std::path::PathBuf>) -> Result<RunOutput> {
    let bin = delonix()?;
    let dir = tempfile::Builder::new()
        .prefix("dxtutor-lesson-")
        .tempdir()
        .context("create the lesson's folder")?;
    let base = dir
        .path()
        .canonicalize()
        .context("resolve the lesson's folder")?;
    let work = base.join("work");
    std::fs::create_dir_all(&work).context("create the work folder")?;
    write_files(&work, &program.files)?;
    let sandbox = ToolSandbox::create(&base.join("sandbox"))?;

    // Com mais de um comando, cada saída leva o seu por cima, como num terminal.
    let headed = program.commands.len() > 1;
    let (mut stdout, mut stderr) = (String::new(), String::new());
    for cmd in &program.commands {
        let out = one(cmd, &work, |args| sandbox.run(&bin, args, &work))?;
        if headed {
            stdout.push_str(&format!("$ {}\n", cmd.display()));
        }
        push_lines(&mut stdout, &out.stdout);
        push_lines(&mut stderr, &out.stderr);
        if !out.ok {
            if out.stderr.trim().is_empty() {
                push_lines(&mut stderr, &format!("`{}` failed", cmd.display()));
            }
            return Ok(RunOutput {
                ok: false,
                stdout,
                stderr,
            });
        }
    }
    Ok(RunOutput {
        ok: true,
        stdout,
        stderr,
    })
}

fn one(
    cmd: &ToolCommand,
    work: &Path,
    exec: impl Fn(&[String]) -> Result<RunOutput>,
) -> Result<RunOutput> {
    if let Err(why) = guard(cmd, work) {
        return Ok(failed(why));
    }
    let mut out = exec(&cmd.args())?;
    // O caminho da pasta de trabalho muda em cada corrida e não diz nada a quem lê: `./data` em vez de `/tmp/…/data`.
    let here = work.display().to_string();
    // O Delonix junta a pasta ao caminho como está escrito: `/tmp/…/./data`.
    for text in [&mut out.stdout, &mut out.stderr] {
        *text = text
            .replace(&format!("{here}/./"), "./")
            .replace(&here, ".");
    }
    Ok(out)
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    const POD: &str = "apiVersion: compute.delonix.io/v1beta1\nkind: Pod\n";
    const COMPOSE: &str = "services:\n  web:\n    image: nginx:1.27\n    ports: [\"8080:80\"]\n";

    /// Corre `code` com um `delonix` de papel: um guião de shell.
    fn play(code: &str, script: &str) -> RunOutput {
        let dir = tempfile::tempdir().unwrap();
        let bin = dir.path().join("delonix");
        std::fs::write(&bin, format!("#!/bin/sh\n{script}\n")).unwrap();
        std::fs::set_permissions(&bin, std::fs::Permissions::from_mode(0o755)).unwrap();
        run(&delonixlesson::parse(code).unwrap(), &|| Ok(bin.clone())).unwrap()
    }

    #[test]
    fn the_output_is_what_delonix_says_without_the_folder_of_the_run() {
        let out = play(
            POD,
            "echo \"$*\"; for d in data ./src; do echo \"$(pwd -P)/$d\"; done",
        );
        assert!(out.ok, "{}", out.stderr);
        assert_eq!(out.stdout, "manifest render -f app.yaml\n./data\n./src\n");
    }

    #[test]
    fn several_commands_are_headed_and_the_first_failure_ends_the_program() {
        let code = format!("{POD}### b.yaml\nkind: Pod\n### c.yaml\nkind: Pod\n");
        let out = play(
            &code,
            "[ \"$4\" = b.yaml ] && { echo \"$(pwd -P)/b.yaml: bad\" >&2; exit 1; }; echo \"$4\"",
        );
        assert!(!out.ok);
        assert_eq!(
            out.stdout,
            "$ delonix manifest render -f app.yaml\napp.yaml\n$ delonix manifest render -f b.yaml\n"
        );
        assert_eq!(out.stderr, "./b.yaml: bad\n");
        let out = play(POD, "exit 3");
        assert_eq!(out.stderr, "`delonix manifest render -f app.yaml` failed\n");
    }

    #[test]
    fn a_compose_goes_through_the_guard_of_the_checks() {
        let out = play(COMPOSE, "echo \"$*\"");
        assert_eq!(out.stdout, "compose config -f compose.yaml -p app\n");
        let out = play(&COMPOSE.replace("8080:80", "80"), "echo ran");
        assert!(!out.ok && out.stdout.is_empty());
        assert!(out.stderr.contains("does not say the host port"));
    }

    #[test]
    fn a_program_that_cannot_be_read_runs_nothing() {
        let out = run_program(&format!("{POD}### $ delonix apply -f app.yaml\n")).unwrap();
        assert!(!out.ok && out.stderr.contains("does not run here"));
    }

    #[test]
    fn without_delonix_it_says_what_to_install() {
        let e = run(&delonixlesson::parse(POD).unwrap(), &|| {
            anyhow::bail!("{}", Tool::Delonix.install_hint())
        })
        .unwrap_err();
        assert!(e.to_string().contains("delonix is not installed"));
    }
}
