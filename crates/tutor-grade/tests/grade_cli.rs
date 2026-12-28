//! O binário `dxtutor-grade` de ponta a ponta: um pedido no stdin, um relatório no stdout, contra
//! um curso oficial do repositório. Precisa do `python3` (o avaliador corre as ferramentas da
//! máquina onde está, que no uso real é o devcontainer do curso); sem ele, salta com o motivo.

use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use tutor_core::grade::{codes, GradeReport, GradeRequest, Outcome, Submission, GRADE_PROTOCOL};
use tutor_core::StepKind;

fn course_dir(id: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../courses")
        .join(id)
}

/// O binário. O cargo diz onde está em `CARGO_BIN_EXE_dxtutor-grade`, mas um `RUSTC_WRAPPER` em
/// `sh` larga as variáveis com hífen; nesse caso está ao lado do teste (`target/<perfil>/`).
fn bin() -> PathBuf {
    option_env!("CARGO_BIN_EXE_dxtutor-grade")
        .map(PathBuf::from)
        .unwrap_or_else(|| {
            let exe = std::env::current_exe().unwrap();
            exe.parent()
                .unwrap()
                .parent()
                .unwrap()
                .join("dxtutor-grade")
        })
}

fn run(args: &[&str], stdin: &str) -> (i32, String) {
    let mut child = Command::new(bin())
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(stdin.as_bytes())
        .unwrap();
    let out = child.wait_with_output().unwrap();
    (
        out.status.code().unwrap_or(-1),
        String::from_utf8(out.stdout).unwrap(),
    )
}

#[test]
fn protocol_and_version_are_one_line_each() {
    let (code, out) = run(&["--protocol"], "");
    assert_eq!(code, 0);
    assert_eq!(out.trim(), GRADE_PROTOCOL.to_string());
    let (code, out) = run(&["--version"], "");
    assert_eq!(code, 0);
    assert!(out.starts_with("dxtutor-grade "), "{out}");
    let (code, out) = run(&["--nope"], "");
    assert_eq!(
        (code, out.as_str()),
        (2, ""),
        "bad arguments give no report"
    );
}

#[test]
fn an_error_report_exits_3_and_still_parses() {
    let dir = course_dir("python");
    let (code, out) = run(&["--course-dir", dir.to_str().unwrap()], "{");
    assert_eq!(code, 3);
    let r = GradeReport::parse(&out).unwrap();
    assert_eq!(r.error.unwrap().code, codes::BAD_REQUEST);
}

#[test]
fn the_python_course_passes_its_solution_and_fails_its_starter() {
    if Command::new("python3").arg("--version").output().is_err() {
        eprintln!("skipped: python3 is not on PATH (the course's devcontainer has it)");
        return;
    }
    let dir = course_dir("python");
    let (_, courses) = tutor_plugins::load_dir(&dir).unwrap();
    let step = courses[0]
        .units
        .iter()
        .flat_map(|u| &u.steps)
        .find(|s| s.kind == StepKind::Challenge && s.project.is_none() && s.gabarito.is_some())
        .expect("the python course has a one-file challenge");
    let ask = |code: &str| {
        serde_json::to_string(&GradeRequest::new(
            step.id.clone(),
            Some("python".into()),
            Submission::Code { code: code.into() },
        ))
        .unwrap()
    };
    let dir = dir.to_str().unwrap();

    let solution = &step.gabarito.as_ref().unwrap().solution;
    let (code, out) = run(&["--course-dir", dir], &ask(solution));
    let r = GradeReport::parse(&out).unwrap();
    assert_eq!((code, r.outcome), (0, Outcome::Passed), "{out}");
    assert_eq!(r.course.as_deref(), Some(courses[0].id.as_str()));
    assert!(
        !out.contains(solution.trim()),
        "the report never carries the solution"
    );

    let (code, out) = run(&["--course-dir", dir], &ask(&step.starter));
    let r = GradeReport::parse(&out).unwrap();
    assert_eq!((code, r.outcome), (0, Outcome::Failed), "{out}");
    assert!(
        !r.correctness.unwrap().raw.is_empty(),
        "the failure says what failed"
    );
}

/// `--check`: uma linha por passo, o curso à frente e o fim no fim; e um desafio cuja solução não passa é uma falha.
#[test]
fn checking_a_course_proves_every_step_line_by_line() {
    use tutor_core::grade::{CheckLine, CheckVerdict};
    if Command::new("python3").arg("--version").output().is_err() {
        eprintln!("skipped: python3 is not installed");
        return;
    }
    let lines = |dir: &Path, args: &[&str]| -> (i32, Vec<CheckLine>) {
        let mut all = vec!["--course-dir", dir.to_str().unwrap(), "--check"];
        all.extend(args);
        let (code, out) = run(&all, "");
        (
            code,
            out.lines().map(|l| CheckLine::parse(l).unwrap()).collect(),
        )
    };
    let repo = course_dir("python");
    let first = tutor_plugins::load_dir(&repo).unwrap().1[0].units[0]
        .id
        .clone();
    let (code, got) = lines(&repo, &["--course", "python-basics", "--only", &first]);
    assert_eq!(code, 0, "{got:?}");
    assert!(
        matches!(&got[0], CheckLine::Course { course, about, .. }
            if course == "python-basics" && about.starts_with("graded as python with Python 3")),
        "{:?}",
        got[0]
    );
    let Some(CheckLine::Done {
        passed, failed: 0, ..
    }) = got.last()
    else {
        panic!("{got:?}")
    };
    assert_eq!(*passed, got.len() - 2);

    let tmp = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(tmp.path().join("courses")).unwrap();
    for f in ["dxtutor-plugin.json", "courses/python.toml"] {
        let text = std::fs::read_to_string(repo.join(f)).unwrap();
        // The hidden test of the first challenge now asks for another greeting.
        let text = text.replacen(
            r#"assertEqual(greet("World"), "Hello, World!")"#,
            r#"assertEqual(greet("World"), "Another greeting")"#,
            1,
        );
        std::fs::write(tmp.path().join(f), text).unwrap();
    }
    let (code, got) = lines(tmp.path(), &["--only", &first]);
    assert_eq!(code, 1, "{got:?}");
    assert!(
        got.iter().any(|l| matches!(l, CheckLine::Step(s)
        if s.verdict == CheckVerdict::Failed && s.note.contains("Another greeting"))),
        "{got:?}"
    );

    let (code, _) = run(&["--only", "u1"], "");
    assert_eq!(code, 2, "--only goes with --check");
}

/// Um programa de uma lição corre (não se avalia): o que escreveu, ou o erro que deu; e a prova do curso apanha uma
/// lição que diz o que o programa não faz.
#[test]
fn a_lesson_program_runs_and_a_wrong_lesson_fails_the_check() {
    if Command::new("python3").arg("--version").output().is_err() {
        eprintln!("skipped: python3 is not installed");
        return;
    }
    let repo = course_dir("python");
    let course = tutor_plugins::load_dir(&repo).unwrap().1.remove(0);
    let step = &course.units[0].steps[0];
    let ask = |dir: &Path, code: &str| {
        let req = serde_json::to_string(&GradeRequest::new(
            step.id.clone(),
            Some("python".into()),
            Submission::Run { code: code.into() },
        ))
        .unwrap();
        GradeReport::parse(&run(&["--course-dir", dir.to_str().unwrap()], &req).1).unwrap()
    };
    let r = ask(&repo, "print('ola')");
    let ran = r.run.expect("it ran");
    assert_eq!(
        (r.outcome, ran.ok, ran.stdout.trim()),
        (Outcome::Passed, true, "ola")
    );
    let r = ask(&repo, "print(x)");
    let ran = r.run.expect("it ran");
    assert_eq!((r.outcome, ran.ok), (Outcome::Failed, false));
    assert!(ran.stderr.contains("NameError"), "{ran:?}");

    let lesson = |output: &str, error: &str| {
        let tmp = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(tmp.path().join("courses")).unwrap();
        for f in ["dxtutor-plugin.json", "courses/python.toml"] {
            let text = std::fs::read_to_string(repo.join(f)).unwrap();
            // The blocks go at the end of the first step: just before the second.
            let at = text
                .match_indices("\n[[unit.step]]")
                .nth(1)
                .map_or(text.len(), |(i, _)| i);
            let blocks = format!(
                "\n[[unit.step.lesson]]\nkind = \"run\"\nid = \"r\"\ncode = \"print(2)\"\noutput = \"{output}\"\n\
                 [[unit.step.lesson]]\nkind = \"fail\"\nid = \"f\"\ncode = \"print(x)\"\nerror = \"{error}\"\n\
                 note = \"x\"\nfixed = \"print(1)\"\n"
            );
            let text = format!("{}{blocks}{}", &text[..at], &text[at..]);
            let text = if f.ends_with(".json") {
                std::fs::read_to_string(repo.join(f)).unwrap()
            } else {
                text
            };
            std::fs::write(tmp.path().join(f), text).unwrap();
        }
        let only = course.units[0].id.clone();
        run(
            &[
                "--course-dir",
                tmp.path().to_str().unwrap(),
                "--check",
                "--only",
                &only,
            ],
            "",
        )
    };
    // The first step may already be a lesson: its own programs run too, then the two added here.
    let own = step
        .lesson
        .iter()
        .filter(|b| {
            matches!(
                b,
                tutor_core::lesson::Block::Run { .. }
                    | tutor_core::lesson::Block::Trace { .. }
                    | tutor_core::lesson::Block::Fail { .. }
            )
        })
        .count();
    let (code, out) = lesson("2", "NameError");
    assert_eq!(code, 0, "{out}");
    assert!(out.contains(&format!("({} programs)", own + 2)), "{out}");
    let (code, out) = lesson("3", "NameError");
    assert_eq!(code, 1);
    assert!(out.contains("block `r`"), "{out}");
    let (code, out) = lesson("2", "TypeError");
    assert_eq!(code, 1);
    assert!(out.contains("block `f`: no `TypeError`"), "{out}");
}

/// O «Correr» de uma lição de contentores (ADR-0019 K7a): sem a IDE não corre nem finge; com ela, o avaliador pede a
/// construção (com os ficheiros) e a corrida, e responde com a saída do contentor. Um exercício antigo só se lê.
#[test]
fn a_container_lesson_builds_and_runs_through_the_ide() {
    use std::io::{BufRead, BufReader};
    use tutor_core::grade::{EngineLine, EngineReply};
    let src = course_dir("docker");
    let dir = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(dir.path().join("courses")).unwrap();
    std::fs::copy(
        src.join("dxtutor-plugin.json"),
        dir.path().join("dxtutor-plugin.json"),
    )
    .unwrap();
    let toml = std::fs::read_to_string(src.join("courses/docker.toml")).unwrap();
    let code = "FROM alpine:3.24.4\nCOPY menu.txt /menu.txt\nCMD [\"cat\", \"/menu.txt\"]\n### menu.txt\nrice\n";
    let lesson = format!(
        "\n[[unit]]\nid = \"dk-lesson\"\nlevel = \"basic\"\ntitle = \"L\"\nintro = \"I\"\n\n\
         [[unit.step]]\nkind = \"concept\"\nid = \"dk-lesson-c\"\ntitle = \"L\"\npoints = 5\n\n\
         [[unit.step.lesson]]\nkind = \"run\"\nid = \"r\"\noutput = \"rice\"\ncode = '''\n{code}'''\n"
    );
    std::fs::write(
        dir.path().join("courses/docker.toml"),
        format!("{toml}{lesson}"),
    )
    .unwrap();
    let path = dir.path().to_str().unwrap();
    let ask = |step: &str, code: &str| {
        GradeRequest::new(
            step,
            Some("dockerfile".into()),
            Submission::Run { code: code.into() },
        )
    };

    let mut req = ask("dk-lesson-c", code);
    let (exit, out) = run(
        &["--course-dir", path],
        &serde_json::to_string(&req).unwrap(),
    );
    let r = GradeReport::parse(&out).unwrap();
    assert_eq!(exit, 3);
    assert_eq!(r.error.unwrap().code, codes::LIVE_UNAVAILABLE);

    req.engine = Some("docker".into());
    let mut child = Command::new(bin())
        .args(["--course-dir", path])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .unwrap();
    let mut stdin = child.stdin.take().unwrap();
    writeln!(stdin, "{}", serde_json::to_string(&req).unwrap()).unwrap();
    let mut asked = Vec::new();
    let mut report = String::new();
    for line in BufReader::new(child.stdout.take().unwrap()).lines() {
        let line = line.unwrap();
        let Ok(EngineLine::Call { engine_call }) = serde_json::from_str::<EngineLine>(&line) else {
            report = line;
            continue;
        };
        let build = engine_call.argv[1] == "build";
        if build {
            assert_eq!(engine_call.files["menu.txt"], "rice\n");
            assert!(engine_call.files["Dockerfile"].starts_with("FROM alpine:3.24.4\n"));
        }
        let reply = EngineReply {
            id: engine_call.id,
            ok: true,
            stdout: if build { "sha256:1" } else { "rice\n" }.into(),
            stderr: String::new(),
            refused: None,
            timed_out: false,
        };
        writeln!(stdin, "{}", serde_json::to_string(&reply).unwrap()).unwrap();
        asked.push(engine_call.argv.join(" "));
    }
    child.wait().unwrap();
    assert_eq!(asked, ["docker build -t app .", "docker run --rm app"]);
    let ran = GradeReport::parse(&report).unwrap().run.unwrap();
    assert_eq!((ran.ok, ran.stdout.as_str()), (true, "rice\n"));

    // Os exercícios que ainda não são lições continuam a ler-se, sem motor.
    let (_, courses) = tutor_plugins::load_dir(dir.path()).unwrap();
    let drill = courses[0]
        .units
        .iter()
        .flat_map(|u| &u.steps)
        .find(|s| s.kind == StepKind::Drill)
        .unwrap();
    let (exit, _) = run(
        &["--course-dir", path],
        &serde_json::to_string(&ask(&drill.id, &drill.target)).unwrap(),
    );
    assert_eq!(exit, 0);
}
