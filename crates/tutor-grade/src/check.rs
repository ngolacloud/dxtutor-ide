//! A prova do conteúdo de um curso (`dxt plugin test`): cada drill tem de correr, cada desafio tem de passar com a
//! solução e falhar com o início (senão os testes ocultos não provam nada). Corre no contentor do curso
//! (`dxtutor-grade --check`, uma linha JSON por passo) e, até à F4, também na máquina (o `dxt`).

use std::io::Write;
use std::path::Path;
use std::time::Instant;

use tutor_core::grade::{codes, CheckLine, CheckVerdict, CheckedStep, GradeError, GRADE_PROTOCOL};
use tutor_core::{Course, Step, StepKind};

use crate::GRADER;

/// O que provar.
#[derive(Debug, Clone, Default)]
pub struct CheckFilter {
    /// Só este curso da pasta.
    pub course: Option<String>,
    /// Só as unidades cujo id começa assim.
    pub only: Option<String>,
    /// Junta os relatórios da solução e do início.
    pub verbose: bool,
}

/// Prova os cursos da pasta `dir` e escreve as linhas em `out`. Devolve quantos passos falharam.
pub fn check_dir(
    dir: &Path,
    filter: &CheckFilter,
    out: &mut dyn Write,
) -> Result<usize, GradeError> {
    // Já estamos no contentor do curso: o motor do `tutor_eval` é a própria máquina.
    tutor_eval::set_engine(tutor_eval::SandboxEngine::Host);
    let courses =
        crate::load_courses(dir).map_err(|e| GradeError::new(codes::COURSE_INVALID, e))?;
    let chosen: Vec<&Course> = courses
        .iter()
        .filter(|c| filter.course.as_ref().is_none_or(|id| &c.id == id))
        .collect();
    if chosen.is_empty() {
        return Err(GradeError::new(
            codes::COURSE_INVALID,
            "no such course in this folder",
        ));
    }
    let (mut passed, mut failed, mut skipped) = (0, 0, 0);
    for course in chosen {
        write_line(
            out,
            &CheckLine::Course {
                protocol: GRADE_PROTOCOL,
                course: course.id.clone(),
                about: about(course),
            },
        )?;
        for unit in &course.units {
            if filter
                .only
                .as_ref()
                .is_some_and(|p| !unit.id.starts_with(p.as_str()))
            {
                continue;
            }
            for step in &unit.steps {
                let t0 = Instant::now();
                let checked = check_step(course, step);
                let (verdict, note) = match checked.verdict {
                    Ok(note) => (CheckVerdict::Passed, note),
                    Err(why) => match cannot_run_here(&why) {
                        Some(why) => (CheckVerdict::Skipped, why),
                        None => (CheckVerdict::Failed, why),
                    },
                };
                match verdict {
                    CheckVerdict::Passed => passed += 1,
                    CheckVerdict::Failed => failed += 1,
                    CheckVerdict::Skipped => skipped += 1,
                }
                write_line(
                    out,
                    &CheckLine::Step(CheckedStep {
                        course: course.id.clone(),
                        unit: unit.id.clone(),
                        step: step.id.clone(),
                        kind: kind_name(step.kind).into(),
                        verdict,
                        note,
                        detail: if filter.verbose {
                            checked.detail
                        } else {
                            String::new()
                        },
                        secs: t0.elapsed().as_secs_f64(),
                    }),
                )?;
            }
        }
    }
    write_line(
        out,
        &CheckLine::Done {
            passed,
            failed,
            skipped,
            grader: GRADER.into(),
        },
    )?;
    Ok(failed)
}

fn write_line(out: &mut dyn Write, line: &CheckLine) -> Result<(), GradeError> {
    let json =
        serde_json::to_string(line).map_err(|e| GradeError::new(codes::EVAL, e.to_string()))?;
    writeln!(out, "{json}")
        .and_then(|()| out.flush())
        .map_err(|e| GradeError::new(codes::EVAL, e.to_string()))
}

/// Um passo que não pode correr aqui, por uma razão que não é do curso: a cópia do Odoo Enterprise é do aluno, e os
/// passos ao vivo precisam do cluster de prática que a IDE cria (no CI não há IDE nem Delonix).
fn cannot_run_here(why: &str) -> Option<String> {
    [
        tutor_core::odootest::ENTERPRISE_MISSING,
        tutor_core::grade::codes::LIVE_UNAVAILABLE,
    ]
    .iter()
    .filter_map(|code| why.find(code))
    .min()
    .map(|at| why[at..].to_string())
}

/// Como se avalia o curso e com que versão das ferramentas.
fn about(course: &Course) -> String {
    let tools = if tutor_core::toolcheck::graded_by_checks(&course.language) {
        let tools = tutor_core::toolcheck::course_tools(course);
        tutor_eval::tool_runner::tool_versions(&tools)
            .into_iter()
            .map(|(tool, v)| match v {
                // Os contentores de prática correm no motor da máquina, pela IDE.
                _ if tool == tutor_core::toolcheck::Tool::Podman
                    && tutor_eval::engine_proxy::installed() =>
                {
                    "the machine's container engine, through the IDE".to_string()
                }
                Ok(v) => format!("{} ({v})", tool.binary()),
                Err(why) => format!("{} (missing: {why})", tool.binary()),
            })
            .collect::<Vec<_>>()
            .join(" and ")
    } else {
        tutor_eval::toolchain_version(&course.language).unwrap_or_default()
    };
    let with = if tools.is_empty() {
        String::new()
    } else {
        format!(" with {tools}")
    };
    format!("graded as {}{with}", course.language)
}

fn indent_report(s: &str) -> String {
    s.lines()
        .map(|l| format!("      {l}"))
        .collect::<Vec<_>>()
        .join("\n")
}

pub fn kind_name(k: StepKind) -> &'static str {
    match k {
        StepKind::Concept => "concept",
        StepKind::Drill => "drill",
        StepKind::Challenge => "challenge",
    }
}

/// Primeiras linhas de uma saída, para o relatório não afogar o terminal.
fn head(s: &str) -> String {
    let lines: Vec<&str> = s.lines().filter(|l| !l.trim().is_empty()).take(6).collect();
    lines.join(" | ")
}

/// O que a prova de um passo deu.
pub struct Checked {
    /// Uma nota quando passou, o porquê quando não.
    pub verdict: Result<String, String>,
    /// Os relatórios da solução e do início de um passo de projecto.
    pub detail: String,
}

/// Prova um passo com o avaliador real, com os ficheiros de apoio do curso (`[support]`): um drill tem de correr; um
/// desafio tem de passar com a solução e falhar com o início.
pub fn check_step(course: &Course, step: &Step) -> Checked {
    let mut detail = String::new();
    let verdict = verdict(course, step, &mut detail);
    Checked { verdict, detail }
}

/// Prova os blocos de código de uma lição: o que se diz que corre corre com essa saída, e o que se diz que falha falha
/// com esse erro (e, corrigido, corre).
fn lesson_verdict(course: &Course, step: &Step) -> Result<String, String> {
    use tutor_core::lesson::Block;
    let run = |code: &str| {
        tutor_eval::engine_proxy::new_run();
        tutor_eval::run_lesson_program(course, step, code)
            .map_err(|e| format!("could not run: {e}"))
    };
    let mut ran = 0;
    for b in &step.lesson {
        let at = |why: String| format!("block `{}`: {why}", b.id());
        let works = |code: &str, output: Option<&str>| -> Result<(), String> {
            let out = run(code).map_err(&at)?;
            let said = head(&format!("{}{}", out.stdout, out.stderr));
            if !out.ok {
                return Err(at(format!("the program failed: {said}")));
            }
            match output {
                Some(want) if want.trim_end() != out.stdout.trim_end() => Err(at(format!(
                    "the program wrote {:?}, not {:?}",
                    out.stdout.trim_end(),
                    want.trim_end()
                ))),
                _ => Ok(()),
            }
        };
        match b {
            Block::Run { code, output, .. } => works(code, Some(output))?,
            Block::Trace { code, .. } => works(code, None)?,
            Block::Fail {
                code, error, fixed, ..
            } => {
                let out = run(code).map_err(&at)?;
                if out.ok {
                    return Err(at("the program that should fail runs".into()));
                }
                let said = format!("{}{}", out.stdout, out.stderr);
                if !said.contains(error.as_str()) {
                    return Err(at(format!("no `{error}` in the error: {}", head(&said))));
                }
                if !fixed.is_empty() {
                    works(fixed, None)?;
                }
            }
            _ => continue,
        }
        ran += 1;
    }
    Ok(if ran == 0 {
        String::new()
    } else {
        format!("({ran} programs)")
    })
}

fn verdict(course: &Course, step: &Step, detail: &mut String) -> Result<String, String> {
    let language = course.language.as_str();
    if (step.kind != StepKind::Concept || !step.lesson.is_empty())
        && !tutor_eval::language_supported(language)
    {
        return Err(format!(
            "no evaluator for `{language}` (add a descriptor, see docs/plugins/README.md)"
        ));
    }
    match step.kind {
        StepKind::Concept => lesson_verdict(course, step),
        StepKind::Drill => {
            let out = tutor_eval::run_course_program(
                language,
                &step.target,
                &step.dependencies,
                &course.support_files,
                &step.build,
            )
            .map_err(|e| format!("could not run: {e}"))?;
            if out.ok {
                Ok(String::new())
            } else {
                Err(format!(
                    "target program failed: {}",
                    head(&format!("{}{}", out.stdout, out.stderr))
                ))
            }
        }
        StepKind::Challenge if step.project.is_some() => {
            // Passo de projecto: a árvore da solução (gabarito por cima do starter) tem de
            // passar e a árvore inicial tem de falhar, com o mesmo avaliador do `submit_step`.
            let phase = course
                .phase(step, tutor_core::Level::Basico)
                .ok_or("project step did not build a phase")?;
            let project = step.project.as_ref().expect("guarded");
            let t0 = std::time::Instant::now();
            tutor_eval::engine_proxy::new_run();
            let good = tutor_eval::assess_project(&phase, &project.solution)
                .map_err(|e| format!("evaluator error: {e}"))?;
            if !good.correctness.passed {
                *detail = format!(
                    "    ── solution ──\n{}",
                    indent_report(&good.correctness.raw)
                );
                return Err(format!(
                    "reference solution files fail the tests: {}",
                    head(&good.correctness.raw)
                ));
            }
            tutor_eval::engine_proxy::new_run();
            let starter = tutor_eval::assess_project(&phase, &Default::default())
                .map_err(|e| format!("evaluator error: {e}"))?;
            *detail = format!(
                "    ── solution ──\n{}\n    ── starter ──\n{}",
                indent_report(&good.correctness.raw),
                indent_report(&starter.correctness.raw)
            );
            if starter.correctness.passed {
                return Err("the starter files already pass the tests (they prove nothing)".into());
            }
            Ok(format!(
                "({} files, {:.1} s)",
                project.starter.len(),
                t0.elapsed().as_secs_f64()
            ))
        }
        StepKind::Challenge => {
            let phase = course
                .phase(step, tutor_core::Level::Basico)
                .ok_or("challenge without gabarito")?;
            if let Some(f) = tutor_core::lesson::forbidden(&phase.gabarito.solution, &step.forbid) {
                return Err(format!(
                    "the reference solution uses `{f}`, which the step forbids"
                ));
            }
            let good = tutor_eval::assess(&phase, &phase.gabarito.solution)
                .map_err(|e| format!("evaluator error: {e}"))?;
            if !good.correctness.passed {
                return Err(format!(
                    "reference solution fails the tests: {}",
                    head(&good.correctness.raw)
                ));
            }
            let starter = tutor_eval::assess(&phase, &phase.starter)
                .map_err(|e| format!("evaluator error: {e}"))?;
            if starter.correctness.passed {
                return Err("the starter already passes the tests (they prove nothing)".into());
            }
            Ok(String::new())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::cannot_run_here;

    #[test]
    fn a_step_that_needs_what_is_not_here_is_skipped_not_failed() {
        assert_eq!(
            cannot_run_here("evaluator error: LIVE_UNAVAILABLE: install Delonix").as_deref(),
            Some("LIVE_UNAVAILABLE: install Delonix")
        );
        assert!(cannot_run_here(&format!(
            "x {}: set it",
            tutor_core::odootest::ENTERPRISE_MISSING
        ))
        .is_some());
        assert_eq!(cannot_run_here("expected 3 replicas, found 2"), None);
        assert_eq!(cannot_run_here("COURSE_NOT_PREPARED: prepare it"), None);
    }
}
