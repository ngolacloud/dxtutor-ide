//! Os contentores de prática num motor A SÉRIO (ensaio do ADR-0008): o avaliador corre no devcontainer do curso de
//! Docker, sem motor, e pede cada comando à IDE, que o corre no Docker ou no Podman da máquina.
//!
//! Só corre com `DXTUTOR_PRACTICE_RUNTIMES=docker,podman` e `DXTUTOR_TEST_GRADER=<dxtutor-grade estático (musl)>`, e
//! precisa da imagem `alpine:3.24.4` fixada no motor (`docker pull docker.io/library/alpine@sha256:f59abe…`). Tudo o
//! que cria tem a etiqueta da corrida e sai no fim; a imagem do curso de teste também.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::time::Duration;

use tutor_core::grade::{GradeRequest, Outcome, Submission};

const ALPINE: &str =
    "docker.io/library/alpine:3.24.4@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf";

fn runtimes() -> Vec<String> {
    std::env::var("DXTUTOR_PRACTICE_RUNTIMES")
        .unwrap_or_default()
        .split(',')
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

/// O curso de Docker do repositório com um devcontainer mínimo: a Alpine fixada e o avaliador da máquina.
fn course(dir: &Path, grader: &Path) {
    let src = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../courses/docker");
    std::fs::create_dir_all(dir.join("courses")).unwrap();
    std::fs::create_dir_all(dir.join(".devcontainer")).unwrap();
    std::fs::copy(
        src.join("dxtutor-plugin.json"),
        dir.join("dxtutor-plugin.json"),
    )
    .unwrap();
    std::fs::copy(
        src.join("courses/docker.toml"),
        dir.join("courses/docker.toml"),
    )
    .unwrap();
    std::fs::copy(grader, dir.join(".devcontainer/dxtutor-grade")).unwrap();
    std::fs::write(
        dir.join(".devcontainer/devcontainer.json"),
        r#"{"build": {"dockerfile": "Containerfile", "context": "."}}"#,
    )
    .unwrap();
    std::fs::write(
        dir.join(".devcontainer/Containerfile"),
        format!("FROM {ALPINE}\nCOPY dxtutor-grade /usr/local/bin/dxtutor-grade\nUSER 1000:1000\n"),
    )
    .unwrap();
}

fn files(pairs: &[(&str, &str)]) -> Submission {
    Submission::Files {
        files: pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect::<BTreeMap<_, _>>(),
    }
}

#[test]
fn a_docker_course_step_is_graded_on_the_machine_engine() {
    let rts = runtimes();
    let Some(grader) = std::env::var_os("DXTUTOR_TEST_GRADER").map(PathBuf::from) else {
        eprintln!("skipped: DXTUTOR_TEST_GRADER is not set");
        return;
    };
    if rts.is_empty() {
        eprintln!("skipped: DXTUTOR_PRACTICE_RUNTIMES is not set");
        return;
    }
    let images = vec![tutor_core::build::image_reference(ALPINE).unwrap()];
    for name in rts {
        let tmp = tempfile::tempdir().unwrap();
        course(tmp.path(), &grader);
        let mut env: HashMap<String, String> = std::env::vars().collect();
        env.insert(tutor_course_env::RUNTIME_ENV.into(), name.clone());
        let rt = tutor_course_env::runtime(&env).unwrap();
        let mut ce = tutor_course_env::of_dir(tmp.path(), "docker-basics").unwrap();
        // O curso declara três imagens; a prova usa só a Alpine (já no motor) e não puxa nada: a imagem do curso
        // constrói-se sem as de prática, que voltam depois.
        assert_eq!(
            ce.practice.len(),
            3,
            "the Docker course's [build] dependencies"
        );
        let practice: Vec<_> = ce
            .practice
            .iter()
            .filter(|i| i.repository == "library/alpine")
            .cloned()
            .collect();
        assert_eq!(practice, images);
        ce.practice.clear();
        let t0 = std::time::Instant::now();
        let built = tutor_course_env::build(
            &rt,
            &ce,
            &tutor_course_env::plan(&rt, &ce),
            tutor_course_env::BUILD_TIMEOUT,
        )
        .unwrap();
        assert!(built.ok, "{name}: build failed:\n{}", built.output);
        eprintln!(
            "[{name}] course image built in {:.1}s",
            t0.elapsed().as_secs_f32()
        );
        ce.practice = practice;
        assert!(tutor_course_env::plan(&rt, &ce)
            .ends_with(&format!("{name} pull {}", images[0].pinned())));

        let solution = "FROM alpine:3.24.4\nLABEL org.opencontainers.image.description=\"A banner\"\nCOPY banner.txt /usr/share/banner.txt\nCMD [\"cat\", \"/usr/share/banner.txt\"]\n";
        let cases = [
            (
                "solution",
                files(&[("Dockerfile", solution)]),
                Outcome::Passed,
            ),
            (
                "shell form",
                files(&[(
                    "Dockerfile",
                    &solution.replace(
                        "CMD [\"cat\", \"/usr/share/banner.txt\"]",
                        "CMD cat /usr/share/banner.txt",
                    ),
                )]),
                Outcome::Failed,
            ),
            (
                "another image",
                files(&[(
                    "Dockerfile",
                    &solution.replace("alpine:3.24.4", "debian:13"),
                )]),
                Outcome::Failed,
            ),
        ];
        let mut failures = Vec::new();
        for (what, sub, want) in cases {
            let req = GradeRequest::new("dk-p1-banner", Some("dockerfile".into()), sub);
            let t = std::time::Instant::now();
            // `grade` vai pelo motor sozinho: o curso tem imagens de prática.
            let r = tutor_course_env::grade(&rt, &ce, &req, Duration::from_secs(300));
            match r {
                Ok(rep) => {
                    eprintln!(
                        "[{name}] {what}: {:?} in {:.1}s\n{}",
                        rep.outcome,
                        t.elapsed().as_secs_f32(),
                        rep.correctness
                            .as_ref()
                            .map(|c| c.raw.as_str())
                            .unwrap_or("")
                    );
                    if rep.outcome != want {
                        failures.push(format!("{name} {what}: {:?}, wanted {want:?}", rep.outcome));
                    }
                }
                Err(e) => failures.push(format!("{name} {what}: {e}")),
            }
        }
        // O `dxt plugin test` (o `--check` do avaliador): a solução passa e o início falha, com o motor da IDE.
        let opts = tutor_course_env::CheckOptions {
            only: Some("dk-u1-".into()),
            verbose: false,
            grader: None,
            idle: Duration::from_secs(300),
        };
        let mut lines = Vec::new();
        match tutor_course_env::check(&rt, &ce, &opts, &mut |l| lines.push(format!("{l:?}"))) {
            Ok(0) => eprintln!("[{name}] --check: {}", lines.join("\n")),
            Ok(n) => failures.push(format!("{name} --check: {n} failed\n{}", lines.join("\n"))),
            Err(e) => failures.push(format!("{name} --check: {e}")),
        }
        // Nada da corrida fica no motor.
        let left = std::process::Command::new(&rt.program)
            .args(["ps", "-a", "-q", "--filter", "label=io.dxtutor.practice"])
            .output()
            .unwrap();
        let left_images = std::process::Command::new(&rt.program)
            .args(["image", "ls", "-q", "--filter", "label=io.dxtutor.practice"])
            .output()
            .unwrap();
        let _ = std::process::Command::new(&rt.program)
            .args(["image", "rm", "-f", &ce.tag])
            .output();
        assert!(
            String::from_utf8_lossy(&left.stdout).trim().is_empty(),
            "{name}: containers left behind"
        );
        assert!(
            String::from_utf8_lossy(&left_images.stdout)
                .trim()
                .is_empty(),
            "{name}: images left behind"
        );
        assert!(failures.is_empty(), "{failures:#?}");
    }
}
