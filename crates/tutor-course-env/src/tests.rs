//! O ambiente do curso com um runtime FALSO: um script que regista os argumentos de cada chamada e responde como o
//! podman e o avaliador responderiam. O avaliador verdadeiro prova-se no seu crate (`tutor-grade`) e numa imagem a
//! sério no CI (`grader-image.yml`); aqui prova-se o lado da IDE — o plano, o build aprovado, as opções do `run`, o
//! pedido no stdin e a leitura do relatório.

use super::*;
use tutor_core::grade::{Outcome, Submission};

const PINNED: &str = "docker.io/library/python:3.12-slim-bookworm@sha256:44cf1793efa7c7a476bb0f2cff81443f4a072c90c1cb127e2924933daa3e8c64";
const GRADER: &str = "ghcr.io/ngolacloud/dxtutor-grade:0.7.0@sha256:0000000000000000000000000000000000000000000000000000000000000000";

/// O runtime falso. `image inspect` vê o ficheiro `built`; `build` cria-o; `run` lê o pedido e responde com um
/// relatório: passa se o código diz PASS, o passo `boom` responde lixo, o `slow` demora, o `oops` é um erro.
const FAKE: &str = r#"#!/usr/bin/env python3
import json, os, sys, time
here = os.path.dirname(os.path.abspath(__file__))
args = sys.argv[1:]
with open(os.path.join(here, "calls"), "a") as f:
    f.write(json.dumps(args) + "\n")
if args[:2] == ["image", "inspect"]:
    sys.exit(0 if os.path.exists(os.path.join(here, "built")) else 1)
if args[:1] == ["build"]:
    open(os.path.join(here, "built"), "w").close()
    print("STEP 1/2: FROM ...\nbuilt")
    sys.exit(0)
if args[:1] == ["rm"]:
    sys.exit(0)
if args[:1] == ["run"] and "--check" in args:
    mode = os.path.join(here, "check-mode")
    mode = open(mode).read() if os.path.exists(mode) else "ok"
    print(json.dumps({"line": "course", "protocol": 2 if mode == "protocol" else 1,
                      "course": "python-basics", "about": "graded as python"}), flush=True)
    for step, verdict in [("a", "passed"), ("b", "failed" if mode == "fails" else "passed")]:
        print(json.dumps({"line": "step", "course": "python-basics", "unit": "u1", "step": step,
                          "kind": "drill", "verdict": verdict, "note": "", "secs": 0.1}), flush=True)
    if mode == "hangs":
        time.sleep(30)
    if mode == "oom":
        sys.exit(137)
    if mode == "old":
        sys.stderr.write("unknown argument `--check`"); sys.exit(2)
    if mode != "dies":
        print(json.dumps({"line": "done", "passed": 2, "failed": int(mode == "fails"), "skipped": 0,
                          "grader": "fake"}), flush=True)
    sys.exit(int(mode == "fails"))
if args[:1] == ["run"]:
    req = json.loads(sys.stdin.read())
    step = req["step"]
    if step == "boom":
        print("not json"); sys.exit(3)
    if step == "slow":
        time.sleep(30)
    if step == "oom":
        sys.exit(137)
    if step == "oops":
        print(json.dumps({"protocol": 1, "step": step, "outcome": "error",
                          "error": {"code": "STEP_NOT_FOUND", "message": "no step"}, "grader": "fake"}))
        sys.exit(3)
    if step == "other":
        step = "not-the-one"
    ok = "PASS" in req["submission"].get("code", "")
    print(json.dumps({"protocol": 1, "step": step, "course": "python-basics",
                      "outcome": "passed" if ok else "failed",
                      "correctness": {"passed": ok, "summary": "1 test", "raw": "" if ok else "AssertionError"},
                      "grader": "fake"}))
    sys.exit(0)
sys.exit(9)
"#;

struct Fixture {
    _tmp: tempfile::TempDir,
    rt: Runtime,
    bin: PathBuf,
    store: tutor_plugins::Store,
}

impl Fixture {
    fn calls(&self) -> Vec<Vec<String>> {
        std::fs::read_to_string(self.bin.join("calls"))
            .unwrap_or_default()
            .lines()
            .map(|l| serde_json::from_str(l).unwrap())
            .collect()
    }
}

/// O curso de Python do repositório com um `.devcontainer/`, instalado numa loja temporária.
fn fixture(containerfile: &str) -> Fixture {
    let tmp = tempfile::tempdir().unwrap();
    let src = tmp.path().join("src");
    let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../courses/python");
    copy(&repo, &src);
    std::fs::create_dir_all(src.join(".devcontainer")).unwrap();
    std::fs::write(
        src.join(".devcontainer/devcontainer.json"),
        "{\n  // the course's grading image\n  \"name\": \"python\",\n  \"build\": { \"dockerfile\": \"Containerfile\", \"context\": \"..\" }\n}\n",
    )
    .unwrap();
    std::fs::write(src.join(".devcontainer/Containerfile"), containerfile).unwrap();
    let store = tutor_plugins::Store::at(tmp.path().join("store"));
    store
        .install(&tutor_plugins::Source::LocalDir(src), "0.7.0")
        .unwrap();
    let bin = tmp.path().join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let program = bin.join("podman");
    tutor_testkit::write_exec(&program, FAKE);
    Fixture {
        rt: Runtime {
            name: "podman".into(),
            program,
            env: std::env::vars().collect(),
        },
        bin,
        store,
        _tmp: tmp,
    }
}

fn copy(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).unwrap();
    for e in std::fs::read_dir(from).unwrap() {
        let e = e.unwrap();
        let p = e.path();
        if p.is_dir() {
            copy(&p, &to.join(e.file_name()));
        } else {
            std::fs::copy(&p, to.join(e.file_name())).unwrap();
        }
    }
}

fn good() -> String {
    format!("FROM {GRADER} AS grader\nFROM {PINNED}\nCOPY --from=grader /dxtutor-grade /usr/local/bin/dxtutor-grade\nUSER 1000:1000\n")
}

fn ask(step: &str, code: &str) -> GradeRequest {
    GradeRequest::new(
        step,
        Some("python".into()),
        Submission::Code { code: code.into() },
    )
}

#[test]
fn an_installed_course_with_a_devcontainer_is_found_with_its_pinned_bases() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().expect("found");
    assert!(
        env.tag
            .starts_with("localhost/dxtutor-course-python-basics:"),
        "{}",
        env.tag
    );
    assert_eq!(env.bases, vec![GRADER.to_string(), PINNED.to_string()]);
    assert!(env.plugin_dir.join("dxtutor-plugin.json").is_file());
    assert!(env.dockerfile.ends_with(".devcontainer/Containerfile"));
    assert!(find(&f.store, "no-such-course").unwrap().is_none());
    // The same folder gives the same tag; a changed course is another image.
    assert_eq!(
        of_dir(&env.plugin_dir, "python-basics").unwrap().tag,
        env.tag
    );
    std::fs::write(env.plugin_dir.join("README.md"), "changed").unwrap();
    assert_ne!(
        of_dir(&env.plugin_dir, "python-basics").unwrap().tag,
        env.tag
    );
}

#[test]
fn a_devcontainer_that_does_not_keep_the_contract_is_refused_with_why() {
    let f = fixture("FROM docker.io/library/python:3.12-slim\nCOPY --from=ghcr.io/ngolacloud/dxtutor-grade:0.7.0 /dxtutor-grade /usr/local/bin/\n");
    let e = find(&f.store, "python-basics").unwrap_err().to_string();
    assert!(
        e.contains("pinned by digest") && e.contains("python:3.12-slim"),
        "{e}"
    );
    assert!(
        e.contains("dxtutor-grade:0.7.0"),
        "an unpinned COPY --from is named too: {e}"
    );
    let dir = f.store.root().join("python");
    let file = dir.join(".devcontainer/Containerfile");
    for base in ["${BASE}", "python@sha256:$DIGEST"] {
        std::fs::write(&file, format!("ARG BASE=python\nFROM {base}\n")).unwrap();
        let e = of_dir(&dir, "python-basics").unwrap_err().to_string();
        assert!(e.contains("pinned by digest") && e.contains(base), "{e}");
    }
    std::fs::write(
        &file,
        format!("FROM {PINNED}\nCOPY --from={GRADER} /a /b\n"),
    )
    .unwrap();
    let e = of_dir(&dir, "python-basics").unwrap_err().to_string();
    assert!(
        e.contains(&format!("FROM {GRADER} AS grader")),
        "every runtime must build it: {e}"
    );

    let dir = f.store.root().join("python");
    std::fs::write(
        dir.join(".devcontainer/devcontainer.json"),
        r#"{"build": {"dockerfile": "../../../etc/passwd"}}"#,
    )
    .unwrap();
    let e = of_dir(&dir, "python-basics").unwrap_err().to_string();
    assert!(
        e.contains("outside the course") || e.contains("build.dockerfile"),
        "{e}"
    );
    std::fs::write(
        dir.join(".devcontainer/devcontainer.json"),
        r#"{"image": "x"}"#,
    )
    .unwrap();
    let e = of_dir(&dir, "python-basics").unwrap_err().to_string();
    assert!(e.contains("`build`"), "{e}");
}

#[test]
fn the_bases_are_the_external_images_only() {
    let file = "FROM --platform=linux/amd64 rust:1@sha256:a AS build\nRUN x\nFROM build AS test\nCOPY --from=build /a /b\nCOPY --from=0 /c /d\nFROM debian@sha256:b\nCOPY --from=ghcr.io/x/y:1@sha256:c /g /h\nFROM ${BASE}\nFROM scratch\n";
    assert_eq!(
        bases_of(file),
        vec![
            "rust:1@sha256:a",
            "debian@sha256:b",
            "${BASE}",
            "ghcr.io/x/y:1@sha256:c"
        ]
    );
}

#[test]
fn preparing_runs_only_the_approved_plan() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().unwrap();
    let plan = plan(&f.rt, &env);
    assert!(
        plan.starts_with(&format!("podman build -t {} -f ", env.tag)),
        "{plan}"
    );
    assert!(!image_ready(&f.rt, &env));
    assert_eq!(
        build(&f.rt, &env, "podman build something-else", BUILD_TIMEOUT).unwrap_err(),
        EnvError::StalePlan
    );
    assert!(
        f.calls().iter().all(|c| c[0] != "build"),
        "a stale plan runs nothing"
    );
    let built = build(&f.rt, &env, &plan, BUILD_TIMEOUT).unwrap();
    assert!(built.ok && built.output.contains("built"), "{built:?}");
    assert!(image_ready(&f.rt, &env));
    let calls = f.calls();
    let b = calls.iter().find(|c| c[0] == "build").unwrap();
    assert_eq!(b, &build_args(&env));
}

#[test]
fn grading_before_preparing_says_course_not_prepared() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().unwrap();
    let e = grade(&f.rt, &env, &ask("s1", "PASS"), DEFAULT_TIMEOUT).unwrap_err();
    assert!(matches!(e, EnvError::NotPrepared(_)));
    assert!(e.to_string().starts_with(NOT_PREPARED), "{e}");
    assert!(f.calls().iter().all(|c| c[0] != "run"));
}

#[test]
fn grading_runs_the_image_without_network_or_the_learners_folder() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().unwrap();
    build(&f.rt, &env, &plan(&f.rt, &env), BUILD_TIMEOUT).unwrap();

    let r = grade(&f.rt, &env, &ask("s1", "print('PASS')"), DEFAULT_TIMEOUT).unwrap();
    assert_eq!(r.outcome, Outcome::Passed);
    let r = grade(&f.rt, &env, &ask("s1", "nope"), DEFAULT_TIMEOUT).unwrap();
    assert_eq!(r.outcome, Outcome::Failed);
    assert_eq!(r.correctness.unwrap().raw, "AssertionError");

    let calls = f.calls();
    let run = calls.iter().find(|c| c[0] == "run").unwrap();
    let has = |pair: &[&str]| run.windows(pair.len()).any(|w| w == pair);
    assert!(
        has(&["--network", "none"]) && has(&["--read-only"]) && has(&["--cap-drop=ALL"]),
        "{run:?}"
    );
    assert!(
        has(&["--security-opt", "no-new-privileges"]) && has(&["--rm", "-i"]),
        "{run:?}"
    );
    let mounts: Vec<&String> = run
        .iter()
        .zip(run.iter().skip(1))
        .filter(|(a, _)| *a == "-v")
        .map(|(_, m)| m)
        .collect();
    assert_eq!(
        mounts,
        vec![&format!("{}:{COURSE_MOUNT}:ro", env.plugin_dir.display())],
        "only the course, read-only"
    );
    assert!(
        has(&["--pull=never"]) && has(&["--user", "1000:1000"]) && has(&["--memory-swap", "1024m"]),
        "never downloads, never root, no swap: {run:?}"
    );
    assert!(has(&["--security-opt", "label=disable"]), "{run:?}");
    assert_eq!(
        &run[run.len() - 2..],
        &[env.tag.clone(), "dxtutor-grade".to_string()]
    );
}

fn options() -> CheckOptions {
    CheckOptions {
        only: Some("u1".into()),
        verbose: false,
        grader: None,
        idle: Duration::from_secs(20),
    }
}

#[test]
fn testing_a_course_runs_its_grader_with_the_options_of_a_grading() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().unwrap();
    let e = check(&f.rt, &env, &options(), &mut |_| {}).unwrap_err();
    assert!(matches!(e, EnvError::NotPrepared(_)), "{e}");
    build(&f.rt, &env, &plan(&f.rt, &env), BUILD_TIMEOUT).unwrap();

    let mut steps = Vec::new();
    let failed = check(&f.rt, &env, &options(), &mut |l| {
        if let CheckLine::Step(s) = l {
            steps.push(s.step.clone());
        }
    })
    .unwrap();
    assert_eq!((failed, steps), (0, vec!["a".to_string(), "b".into()]));

    // The same `run` as a grading, plus the test's own arguments after the program.
    let call = f.calls().into_iter().rfind(|c| c[0] == "run").unwrap();
    let name = call[call.iter().position(|a| a == "--name").unwrap() + 1].clone();
    let mut expected = run_args(&f.rt, &env, &name);
    expected.extend(["--check", "--course", "python-basics", "--only", "u1"].map(String::from));
    assert_eq!(call, expected);

    // Another grader is mounted read-only over the image's.
    let opts = CheckOptions {
        grader: Some("/tmp/my-grader".into()),
        ..options()
    };
    check(&f.rt, &env, &opts, &mut |_| {}).unwrap();
    let call = f.calls().into_iter().rfind(|c| c[0] == "run").unwrap();
    assert!(
        call.contains(&"/tmp/my-grader:/usr/local/bin/dxtutor-grade:ro".to_string()),
        "{call:?}"
    );
}

#[test]
fn a_test_that_does_not_end_is_never_green() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().unwrap();
    build(&f.rt, &env, &plan(&f.rt, &env), BUILD_TIMEOUT).unwrap();
    let run = |mode: &str, idle: u64| {
        std::fs::write(f.bin.join("check-mode"), mode).unwrap();
        let opts = CheckOptions {
            idle: Duration::from_secs(idle),
            ..options()
        };
        check(&f.rt, &env, &opts, &mut |_| {})
    };
    assert_eq!(run("fails", 20), Ok(1));
    for (mode, why) in [
        ("dies", "before the test ended"),
        ("old", "older than 0.8.0"),
        ("oom", "memory"),
        // A grader that speaks another protocol: its final line does not count.
        ("protocol", "before the test ended"),
    ] {
        let e = run(mode, 20).unwrap_err().to_string();
        assert!(e.contains(why), "{mode}: {e}");
    }
    let started = Instant::now();
    let e = run("hangs", 1).unwrap_err().to_string();
    assert!(e.contains("longer than 1 s"), "{e}");
    assert!(started.elapsed() < Duration::from_secs(20));
    assert!(
        f.calls().iter().any(|c| c[0] == "rm"),
        "the container is removed"
    );
}

#[test]
fn a_bad_or_foreign_answer_is_never_a_grade() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().unwrap();
    build(&f.rt, &env, &plan(&f.rt, &env), BUILD_TIMEOUT).unwrap();
    let e = grade(&f.rt, &env, &ask("oops", ""), DEFAULT_TIMEOUT)
        .unwrap_err()
        .to_string();
    assert!(
        e.starts_with("STEP_NOT_FOUND: "),
        "the grader's code comes first: {e}"
    );
    let e = grade(&f.rt, &env, &ask("boom", ""), DEFAULT_TIMEOUT)
        .unwrap_err()
        .to_string();
    assert!(e.contains("no report") && e.contains("not json"), "{e}");
    let e = grade(&f.rt, &env, &ask("other", "PASS"), DEFAULT_TIMEOUT)
        .unwrap_err()
        .to_string();
    assert!(e.contains("not-the-one"), "a report for another step: {e}");
}

#[test]
fn a_grading_past_its_time_is_stopped_and_its_container_removed() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().unwrap();
    build(&f.rt, &env, &plan(&f.rt, &env), BUILD_TIMEOUT).unwrap();
    let started = Instant::now();
    let e = grade(&f.rt, &env, &ask("slow", ""), Duration::from_secs(1))
        .unwrap_err()
        .to_string();
    assert!(e.contains("longer than 1 s"), "{e}");
    assert!(started.elapsed() < Duration::from_secs(20));
    let calls = f.calls();
    let name = {
        let run = calls.iter().find(|c| c[0] == "run").unwrap();
        run[run.iter().position(|a| a == "--name").unwrap() + 1].clone()
    };
    assert!(
        calls
            .iter()
            .any(|c| c == &vec!["rm".to_string(), "-f".into(), name.clone()]),
        "{calls:?}"
    );
}

#[test]
fn a_base_image_reads_as_name_tag_and_short_digest() {
    let p = image_package(PINNED);
    assert_eq!(
        (p.name.as_str(), p.version.as_str()),
        ("docker.io/library/python", "3.12-slim-bookworm")
    );
    assert_eq!(p.source, "sha256:44cf1793efa7");
    assert!(p.pinned);
    let p = image_package("localhost:5000/img@sha256:abc");
    assert_eq!(
        (p.name.as_str(), p.version.as_str()),
        ("localhost:5000/img", "")
    );
}

/// Com um runtime VERDADEIRO e um curso com `.devcontainer/`: «Prepare course» (o build do plano aprovado) e a avaliação
/// do primeiro desafio de um ficheiro — a solução passa, o início falha — com as opções do `run` da IDE. Usa o
/// armazenamento de imagens do utilizador, por isso só corre a pedido:
/// `DXTUTOR_REAL_COURSE_ENV=<pasta do curso> cargo test -p dxtutor-ide --lib course_env -- --ignored`.
#[test]
#[ignore = "needs a container runtime and DXTUTOR_REAL_COURSE_ENV=<course dir>"]
fn a_real_runtime_prepares_and_grades_a_course() {
    use tutor_core::grade::GradeRequest;
    use tutor_core::StepKind;
    let Some(dir) = std::env::var_os("DXTUTOR_REAL_COURSE_ENV") else {
        eprintln!("skipped: DXTUTOR_REAL_COURSE_ENV is not set");
        return;
    };
    let dir = PathBuf::from(dir);
    let (_, courses) = tutor_plugins::load_dir(&dir).expect("the course loads");
    let course = &courses[0];
    let rt = runtime(&std::env::vars().collect())
        .expect("a container runtime (DXTUTOR_COURSE_RUNTIME chooses one)");
    let env = of_dir(&dir, &course.id).expect("the devcontainer is accepted");
    eprintln!("runtime {} · image {}", rt.name, env.tag);

    let plan = plan(&rt, &env);
    assert!(matches!(
        build(&rt, &env, "podman build stale", BUILD_TIMEOUT),
        Err(EnvError::StalePlan)
    ));
    let built = build(&rt, &env, &plan, BUILD_TIMEOUT).expect("the build runs");
    assert!(built.ok, "the build failed:\n{}", built.output);
    assert!(image_ready(&rt, &env));

    let step = course
        .units
        .iter()
        .flat_map(|u| &u.steps)
        .find(|s| s.kind == StepKind::Challenge && s.project.is_none() && s.gabarito.is_some())
        .expect("a one-file challenge");
    let ask = |code: &str| {
        GradeRequest::new(
            step.id.clone(),
            Some(course.language.clone()),
            Submission::Code { code: code.into() },
        )
    };
    let timeout = Duration::from_secs(180);
    let solution = &step.gabarito.as_ref().unwrap().solution;
    let r = grade(&rt, &env, &ask(solution), timeout).expect("the solution is graded");
    assert_eq!(r.outcome, Outcome::Passed, "{r:?}");
    assert_eq!(r.course.as_deref(), Some(course.id.as_str()));
    let r = grade(&rt, &env, &ask(&step.starter), timeout).expect("the starter is graded");
    assert_eq!(r.outcome, Outcome::Failed, "{r:?}");
    eprintln!(
        "{} · solution passed, starter failed ({})",
        step.id, r.grader
    );
}

#[test]
fn the_runtime_can_be_chosen_by_name_or_path_and_never_falls_back_silently() {
    let dir = tempfile::tempdir().unwrap();
    for name in RUNTIMES {
        std::fs::write(dir.path().join(name), "").unwrap();
    }
    std::fs::write(dir.path().join("nerdctl"), "").unwrap();
    let path = dir.path().display().to_string();

    let rt = Runtime::chosen("delonix", &path).unwrap();
    assert_eq!(
        (rt.name.as_str(), rt.program.clone()),
        ("delonix", dir.path().join("delonix"))
    );
    let abs = dir.path().join("docker");
    let rt = Runtime::chosen(abs.to_str().unwrap(), "").unwrap();
    assert_eq!((rt.name.as_str(), rt.program), ("docker", abs));

    let e = Runtime::chosen("nerdctl", &path).unwrap_err();
    assert!(e.contains("not a runtime dxtutor knows"), "{e}");
    let e = Runtime::chosen(dir.path().join("nerdctl").to_str().unwrap(), "").unwrap_err();
    assert!(e.contains("must be one of podman, docker, delonix"), "{e}");
    let e = Runtime::chosen("/nowhere/podman", "").unwrap_err();
    assert!(e.contains("no such program"), "{e}");
    let e = Runtime::chosen("docker", "/nowhere").unwrap_err();
    assert!(e.contains("not on the PATH"), "{e}");
    assert_eq!(Runtime::on_path("delonix", &path).unwrap().name, "delonix");
}

#[test]
fn the_runtime_choice_is_explicit_and_never_falls_back() {
    let tmp = tempfile::tempdir().unwrap();
    for name in ["docker", "delonix", "nerdctl"] {
        std::fs::write(tmp.path().join(name), "").unwrap();
    }
    let path = tmp.path().to_str().unwrap();
    let rt = Runtime::chosen("delonix", path).unwrap();
    assert_eq!(
        (rt.name.as_str(), rt.program),
        ("delonix", tmp.path().join("delonix"))
    );
    let abs = tmp.path().join("docker");
    let rt = Runtime::chosen(abs.to_str().unwrap(), "").unwrap();
    assert_eq!((rt.name.as_str(), &rt.program), ("docker", &abs));

    let no = |choice: &str| Runtime::chosen(choice, path).unwrap_err();
    assert!(no("podman").contains("not on the PATH"));
    assert!(no("nerdctl").contains("not a runtime dxtutor knows"));
    let other = tmp.path().join("nerdctl");
    assert!(no(other.to_str().unwrap()).contains("must be one of"));
    assert!(no("/nowhere/podman").contains("no such program"));
}

/// O daemon lento: o contentor só aparece depois de o cliente morrer, quando o primeiro `rm` já respondeu «não existe».
#[test]
fn a_container_created_after_the_timeout_is_still_removed() {
    let tmp = tempfile::tempdir().unwrap();
    let program = tmp.path().join("docker");
    let there = tmp.path().join("there");
    tutor_testkit::write_exec(
        &program,
        "#!/bin/sh\nd=$(dirname \"$0\")\ncase \"$1\" in\n  image) exit 0 ;;\n  run) (sleep 3; touch \"$d/there\") >/dev/null 2>&1 & exec sleep 30 ;;\n  rm) rm -f \"$d/there\" ;;\nesac\n",
    );
    let rt = Runtime {
        name: "docker".into(),
        program,
        env: std::env::vars().collect(),
    };
    let env = CourseEnv {
        course_id: "c".into(),
        plugin_dir: tmp.path().to_path_buf(),
        dockerfile: tmp.path().join("Containerfile"),
        context: tmp.path().to_path_buf(),
        tag: "localhost/c:1".into(),
        bases: vec![],
        memory_mb: MEMORY_MB,
        odoo: false,
        practice: Vec::new(),
        practice_build: PRACTICE_BUILD_TIMEOUT,
        practice_runtimes: PRACTICE_RUNTIMES.to_vec(),
        cluster: vec![],
    };
    let req = GradeRequest::new("s", None, Submission::Code { code: "".into() });
    let e = grade(&rt, &env, &req, Duration::from_secs(1)).unwrap_err();
    assert!(e.to_string().contains("longer than 1 s"), "{e}");
    let until = Instant::now() + Duration::from_secs(25);
    let mut seen = false;
    while Instant::now() < until {
        seen |= there.exists();
        if seen && !there.exists() {
            return;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    panic!("seen={seen}, still there={}", there.exists());
}

#[test]
fn the_tmpfs_is_executable_on_every_runtime() {
    let one = MEMORY_MB;
    assert_eq!(tmpfs("podman", one), "/tmp:rw,exec,nosuid,size=1g");
    assert_eq!(tmpfs("docker", one), tmpfs("podman", one));
    assert_eq!(tmpfs("delonix", one), "/tmp:size=1g");
    assert_eq!(tmpfs("delonix", 4096), "/tmp:size=2048m");
}

#[test]
fn a_grading_killed_for_memory_says_so() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().unwrap();
    build(&f.rt, &env, &plan(&f.rt, &env), BUILD_TIMEOUT).unwrap();
    let e = grade(&f.rt, &env, &ask("oom", ""), DEFAULT_TIMEOUT)
        .unwrap_err()
        .to_string();
    assert!(e.contains("more than the 1024 MB of memory"), "{e}");
}

#[test]
fn every_image_a_containerfile_pulls_is_seen_or_the_course_is_refused() {
    let bases = |file: &str| bases_of(file);
    assert_eq!(bases("FROM \\\n  evil:1\n"), vec!["evil:1"]);
    assert_eq!(bases("# note \\\nFROM evil:1\n"), vec!["evil:1"]);
    assert_eq!(bases("\u{feff}from evil:1\n"), vec!["evil:1"]);
    assert_eq!(
        bases("FROM a@sha256:1\nCOPY --chown=1:1 \\\n  # why\n\n  --from=evil:1 /a /b\n"),
        vec!["a@sha256:1", "evil:1"]
    );
    assert_eq!(
        bases("FROM a@sha256:1 AS s\nRUN --mount=type=bind,from=evil:1,target=/x ls\nRUN --mount=type=bind,from=s,target=/x ls\n"),
        vec!["a@sha256:1", "evil:1"]
    );
    assert_eq!(
        bases("FROM a@sha256:1\nCOPY --from=7 /a /b\n"),
        vec!["a@sha256:1", "7"]
    );

    let f = fixture(&good());
    let dir = f.store.root().join("python");
    for bad in [
        "# syntax=evil/frontend:1\nFROM {P}\n",
        "#  Escape = `\nFROM {P}\n",
        "FROM {P}\nONBUILD COPY --from=evil /a /b\n",
        "FROM {P}\nRUN <<EOF\nFROM x\nEOF\n",
        "FROM {P}\nRUN cat <<-'E' > /x\nE\n",
        "FROM {P}\nRUN echo \\\u{a0}\nFROM evil\n",
        "FROM {P}\nRUN echo \\\r\r\nFROM evil\n",
        "FROM {P}\nRUN echo \\\n\nFROM evil@sha256:1\n",
        "FROM {P}\nRUN --mount=type=bind,from=evil:1,target=/x ls\n",
        "FROM {P}\nRUN --mount=type=bind,FROM=evil:1,target=/x ls\n",
        "FROM {P}\nRUN --network=none --mount=type=bind,From=evil:1 ls\n",
        "FROM {P}\nRUN --mount=type=bind,\"from=evil:1\",target=/x ls\n",
        "FROM {P}\nRUN --mount=\"type=bind, from=evil:1\" ls\n",
        "FROM {P}\nRUN --mo\\unt=type=bind,from=evil:1 ls\n",
        "FROM {P}\nCOPY --fr'om'=evil:1 /a /b\n",
        "FROM {P}\nCOPY --fr\\\nom=evil:1 /a /b\n",
        "FROM {P}\nFR\\\nOM evil:1\n",
        "FROM {P}\nRUN true\\\n\nFROM evil:1\n",
        "FROM {P}\nRUN x \\\\\nFROM evil:1\n",
    ] {
        std::fs::write(
            dir.join(".devcontainer/Containerfile"),
            bad.replace("{P}", PINNED),
        )
        .unwrap();
        assert!(
            matches!(of_dir(&dir, "python-basics"), Err(EnvError::Config(_))),
            "{bad:?}"
        );
    }
    // What real course images use stays allowed.
    std::fs::write(
        dir.join(".devcontainer/Containerfile"),
        format!("# the Python course\r\nFROM {GRADER} AS grader\r\nFROM {PINNED}\r\nRUN --mount=type=cache,target=/c echo \"a'b\" && apt-get update \\\r\n  # tools\r\n  && echo $((1 << 2)) \\\r\n  && rm -rf /x\r\nCOPY --from=0 /dxtutor-grade /usr/local/bin/\r\n"),
    )
    .unwrap();
    of_dir(&dir, "python-basics").unwrap();
}

#[test]
fn a_build_that_hangs_is_stopped_with_its_children() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().unwrap();
    let alive = f.bin.join("alive");
    tutor_testkit::write_exec(
        &f.rt.program,
        &format!(
            "#!/bin/sh\n[ \"$1\" = warm ] && exit 0\necho pulling\n(sleep 6; touch '{}') &\nsleep 60\n",
            alive.display()
        ),
    );
    // macOS can take seconds to start a program it has not seen; that is not part of the 2 s below
    assert!(std::process::Command::new(&f.rt.program)
        .arg("warm")
        .status()
        .unwrap()
        .success());
    let started = Instant::now();
    let b = build(&f.rt, &env, &plan(&f.rt, &env), Duration::from_secs(2)).unwrap();
    assert!(started.elapsed() < Duration::from_secs(30));
    assert!(!b.ok);
    assert!(
        b.output.contains("pulling") && b.output.contains("longer than 2 s"),
        "{}",
        b.output
    );
    std::thread::sleep(Duration::from_secs(6));
    assert!(!alive.exists(), "a child of the build outlived it");
}

#[test]
fn a_helper_that_keeps_the_output_open_does_not_hold_the_build() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().unwrap();
    tutor_testkit::write_exec(&f.rt.program, "#!/bin/sh\necho done\nsleep 40 &\nexit 0\n");
    let started = Instant::now();
    let b = build(&f.rt, &env, &plan(&f.rt, &env), BUILD_TIMEOUT).unwrap();
    assert!(b.ok && b.output.contains("done"), "{}", b.output);
    assert!(started.elapsed() < Duration::from_secs(30));
}

#[test]
fn delonix_gets_only_the_options_it_knows() {
    let f = fixture(&good());
    let env = find(&f.store, "python-basics").unwrap().unwrap();
    let rt = Runtime {
        name: "delonix".into(),
        program: PathBuf::from("/usr/bin/delonix"),
        env: HashMap::new(),
    };
    let run = run_args(&rt, &env, "n");
    assert!(!run.iter().any(|a| a == "label=disable"), "{run:?}");
    // Provadas com o delonix 0.2.0 (o teste com um runtime a sério).
    for option in ["--pull=never", "--user", "1000:1000", "--memory-swap"] {
        assert!(run.iter().any(|a| a == option), "{option}: {run:?}");
    }
}

/// A memória vem do `hostRequirements.memory`, entre o normal e o máximo; um valor que não é um tamanho é um erro.
#[test]
fn a_course_asks_for_its_memory_within_the_limits() {
    let of =
        |m: serde_json::Value| memory_of(&serde_json::json!({"hostRequirements": {"memory": m}}));
    assert_eq!(memory_of(&serde_json::json!({})).unwrap(), MEMORY_MB);
    assert_eq!(of("4gb".into()).unwrap(), 4096);
    assert_eq!(of("2048MB".into()).unwrap(), 2048);
    assert_eq!(of("128mb".into()).unwrap(), MEMORY_MB);
    for bad in ["5gb", "4096tb", "much", "99999999gb", "-1gb"] {
        assert!(of(bad.into()).is_err(), "{bad}");
    }
    assert!(of(4.into()).is_err());
}

/// Os addons Enterprise do aluno só se montam num curso de Odoo, só de leitura, e só uma pasta que existe.
#[test]
fn the_learners_enterprise_addons_are_mounted_read_only_in_an_odoo_course() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = tmp.path().display().to_string();
    let rt = Runtime {
        name: "podman".into(),
        program: "podman".into(),
        env: [
            ("DXTUTOR_ODOO_ENTERPRISE_18", dir.clone()),
            ("DXTUTOR_ODOO_ENTERPRISE_19", format!("{dir}/missing")),
            ("DXTUTOR_ODOO_ENTERPRISE_20", "relative".into()),
        ]
        .map(|(k, v)| (k.to_string(), v))
        .into(),
    };
    let mut env = CourseEnv {
        course_id: "odoo-basics".into(),
        plugin_dir: tmp.path().to_path_buf(),
        dockerfile: tmp.path().join("Containerfile"),
        context: tmp.path().to_path_buf(),
        tag: "localhost/c:1".into(),
        bases: vec![],
        memory_mb: 4096,
        odoo: true,
        practice: Vec::new(),
        practice_build: PRACTICE_BUILD_TIMEOUT,
        practice_runtimes: PRACTICE_RUNTIMES.to_vec(),
        cluster: vec![],
    };
    let args = run_args(&rt, &env, "n").join(" ");
    assert!(
        args.contains(&format!(
            "-v {dir}:/mnt/odoo-enterprise/18.0:ro -e DXTUTOR_ODOO_ENTERPRISE_18=/mnt/odoo-enterprise/18.0"
        )),
        "{args}"
    );
    assert_eq!(args.matches("odoo-enterprise").count(), 2, "{args}");
    assert!(
        args.contains("--memory 4096m --memory-swap 4096m"),
        "{args}"
    );
    env.odoo = false;
    // ADR-0023: the grader is told the interface's language (nothing when it is English, its default)
    assert!(!args.contains("DXTUTOR_LANG"), "{args}");
    let pt = tutor_text::with(tutor_text::Lang::PtAo, || {
        run_args(&rt, &env, "n").join(" ")
    });
    assert!(pt.contains("-e DXTUTOR_LANG=ptAO"), "{pt}");
    assert!(!run_args(&rt, &env, "n")
        .join(" ")
        .contains("odoo-enterprise"));
}

/// Um avaliador anterior à IDE não percebe o pedido e responde sem passo: o erro é o dele, não «respondeu outro passo».
#[test]
fn an_older_grader_that_does_not_know_the_request_says_so() {
    let tmp = tempfile::tempdir().unwrap();
    let program = tmp.path().join("docker");
    let report = GradeReport::failure(
        String::new(),
        tutor_core::grade::GradeError::new("BAD_REQUEST", "unknown variant `run`"),
        "dxtutor-grade 0.8.2",
    );
    let report = serde_json::to_string(&report).unwrap().replace('\'', "");
    tutor_testkit::write_exec(
        &program,
        &format!("#!/bin/sh\ncase \"$1\" in\n  image) exit 0 ;;\n  run) cat >/dev/null; printf '%s' '{report}' ;;\nesac\n"),
    );
    let rt = Runtime {
        name: "docker".into(),
        program,
        env: std::env::vars().collect(),
    };
    let env = CourseEnv {
        course_id: "c".into(),
        plugin_dir: tmp.path().to_path_buf(),
        dockerfile: tmp.path().join("Containerfile"),
        context: tmp.path().to_path_buf(),
        tag: "localhost/c:1".into(),
        bases: vec![],
        memory_mb: MEMORY_MB,
        odoo: false,
        practice: Vec::new(),
        practice_build: PRACTICE_BUILD_TIMEOUT,
        practice_runtimes: PRACTICE_RUNTIMES.to_vec(),
        cluster: vec![],
    };
    let req = GradeRequest::new("s", None, Submission::Run { code: "".into() });
    let e = grade(&rt, &env, &req, DEFAULT_TIMEOUT).unwrap_err();
    assert_eq!(
        e,
        EnvError::Grade("BAD_REQUEST: unknown variant `run`".into())
    );
}

/// O curso de Podman ensina o que só o Podman faz (o OCI deita fora o `HEALTHCHECK`): as suas verificações escrevem
/// `podman …` e os contentores de prática só correm no Podman; o de Docker corre nos dois. Um motor que não serve é
/// recusado com o motivo, antes de construir ou avaliar.
#[test]
fn the_podman_course_practises_only_on_podman() {
    let courses = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../courses");
    let (images, _, podman, cluster) =
        practice_of(&courses.join("podman"), "podman-basics").unwrap();
    assert_eq!(images.len(), 3);
    assert_eq!(podman, ["podman"]);
    assert!(cluster.is_empty());
    let (_, _, docker, _) = practice_of(&courses.join("docker"), "docker-basics").unwrap();
    assert_eq!(docker, PRACTICE_RUNTIMES);
    // As imagens do curso de Kubernetes vão para o cluster de prática, não para o motor.
    let (practice, _, _, cluster) =
        practice_of(&courses.join("kubernetes"), "kubernetes-basics").unwrap();
    assert!(practice.is_empty());
    assert_eq!(cluster.len(), 3);

    let rt = |name: &str| Runtime {
        name: name.into(),
        program: PathBuf::from(format!("/usr/bin/{name}")),
        env: HashMap::new(),
    };
    let mut env = CourseEnv {
        course_id: "podman-basics".into(),
        plugin_dir: courses.join("podman"),
        dockerfile: courses.join("podman/.devcontainer/Containerfile"),
        context: courses.join("podman/.devcontainer"),
        tag: "localhost/c:1".into(),
        bases: vec![],
        memory_mb: MEMORY_MB,
        odoo: false,
        practice: images,
        practice_build: PRACTICE_BUILD_TIMEOUT,
        practice_runtimes: podman,
        cluster: vec![],
    };
    assert_eq!(practice_unsupported(&rt("podman"), &env), None);
    let why = practice_unsupported(&rt("docker"), &env).unwrap();
    assert!(
        why.contains("graded on Podman") && why.contains(RUNTIME_ENV),
        "{why}"
    );
    assert!(practice_unsupported(&rt("delonix"), &env).is_some());
    env.practice_runtimes = docker;
    assert_eq!(practice_unsupported(&rt("docker"), &env), None);
    assert!(practice_unsupported(&rt("delonix"), &env)
        .unwrap()
        .contains("Docker or Podman"));
}
