//! O «Correr» de uma lição de contentores num motor A SÉRIO (ADR-0019 K7a): o programa constrói e corre pelo mesmo
//! caminho dos projectos ([`tutor_course_env::practice`]), com o avaliador e a IDE no mesmo processo.
//!
//! Só corre com `DXTUTOR_PRACTICE_RUNTIMES=docker,podman` e nunca puxa nada: a Alpine de `DXTUTOR_LESSON_ALPINE`
//! (`docker.io/library/alpine:<tag>@sha256:…`, por omissão a do curso) tem de estar no motor.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tutor_core::build::CourseCache;
use tutor_course_env::practice::{Practice, LABEL};

const ALPINE: &str =
    "docker.io/library/alpine:3.24.4@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf";

#[test]
fn a_container_lesson_builds_and_runs_on_the_machine_engine() {
    let runtimes = std::env::var("DXTUTOR_PRACTICE_RUNTIMES").unwrap_or_default();
    if runtimes.is_empty() {
        eprintln!("skipped: DXTUTOR_PRACTICE_RUNTIMES is not set");
        return;
    }
    let line = std::env::var("DXTUTOR_LESSON_ALPINE").unwrap_or_else(|_| ALPINE.into());
    let image = tutor_core::image_reference(&line).unwrap();
    let from = image.short();
    let src = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../courses");

    for name in runtimes.split(',').map(str::trim) {
        let mut env: HashMap<String, String> = std::env::vars().collect();
        env.insert(tutor_course_env::RUNTIME_ENV.into(), name.into());
        let rt = tutor_course_env::runtime(&env).unwrap();
        // O curso do motor, para os comandos se escreverem com o nome dele.
        let (_, mut courses) = tutor_plugins::load_dir(&src.join(name)).unwrap();
        let course = courses.remove(0);
        let mut step = course.units[0].steps[0].clone();
        step.build.cache = Some(CourseCache {
            key: course.id.clone(),
            language: course.language.clone(),
            dependencies: vec![line.clone()],
        });
        let play = |code: &str| {
            let practice = Arc::new(Mutex::new(
                Practice::start(&rt, vec![image.clone()], Duration::from_secs(120)).unwrap(),
            ));
            let p = practice.clone();
            tutor_eval::engine_proxy::install(Box::new(move |c| Ok(p.lock().unwrap().answer(c))));
            let code = code.replace("ALPINE", &from).replace("ENGINE", name);
            let t = std::time::Instant::now();
            let out = tutor_eval::run_lesson_program(&course, &step, &code).unwrap();
            eprintln!(
                "[{name}] ok={} in {:.1}s\n{code}--- stdout\n{}--- stderr\n{}\n",
                out.ok,
                t.elapsed().as_secs_f32(),
                out.stdout,
                out.stderr
            );
            out
        };

        let menu = play(
            "FROM ALPINE\nCOPY menu.txt /menu.txt\nCMD [\"cat\", \"/menu.txt\"]\n\n### menu.txt\nrice and fish\n",
        );
        assert_eq!(
            (menu.ok, menu.stdout.as_str()),
            (true, "rice and fish\n"),
            "{}",
            menu.stderr
        );
        // Um ficheiro que falta: a construção falha e diz qual.
        let missing = play("FROM ALPINE\nCOPY menu.txt /menu.txt\n");
        assert!(!missing.ok && missing.stderr.contains("menu.txt"));
        // Um `RUN` que falha.
        let run = play("FROM ALPINE\nRUN cat /no-such-file\n");
        assert!(!run.ok && run.stderr.contains("No such file"));
        // Um contentor em segundo plano, que demora a arrancar, e um cliente na rede dele.
        let web = play(
            "FROM ALPINE\nRUN mkdir /w && echo open > /w/index.html\n\
             CMD [\"sh\", \"-c\", \"sleep 2; echo ready; exec nc -lk -p 8080 -e cat /w/index.html\"]\n\n\
             ### $ ENGINE run -d --name web app\n### $ ENGINE logs web\n\
             ### $ ENGINE run --rm --network container:web app nc 127.0.0.1 8080\n",
        );
        assert!(web.ok, "{}", web.stderr);
        assert_eq!(
            web.stdout,
            format!(
                "$ {name} logs web\nready\n$ {name} run --rm --network container:web app nc 127.0.0.1 8080\nopen\n"
            )
        );
        // Os dados de um volume passam de um contentor para o outro.
        let volume = play(
            "FROM ALPINE\n### $ ENGINE volume create data\n\
             ### $ ENGINE run --rm -v data:/d app sh -c 'echo kept > /d/a'\n\
             ### $ ENGINE run --rm -v data:/d app cat /d/a\n",
        );
        assert!(
            volume.ok && volume.stdout.ends_with("cat /d/a\nkept\n"),
            "{}{}",
            volume.stdout,
            volume.stderr
        );
        // O aluno muda o texto: uma imagem que o curso não prepara e um comando fora da lista não chegam ao motor.
        for code in [
            "FROM debian:13\n",
            "FROM ALPINE\n### $ ENGINE run --privileged app\n",
            "FROM ALPINE\n### $ ENGINE run -v /:/host app\n",
        ] {
            assert!(!play(code).ok, "{code}");
        }

        // A prova de um curso usa o mesmo motor aberto para todos os programas: cada um começa sem os contentores e os
        // volumes do anterior, e na mesma corrida ficam.
        let practice = Arc::new(Mutex::new(
            Practice::start(&rt, vec![image.clone()], Duration::from_secs(120)).unwrap(),
        ));
        tutor_eval::engine_proxy::install(Box::new(move |c| {
            Ok(practice.lock().unwrap().answer(c))
        }));
        let again = |code: &str| {
            let code = code.replace("ALPINE", &from).replace("ENGINE", name);
            tutor_eval::run_lesson_program(&course, &step, &code).unwrap()
        };
        let first = "FROM ALPINE\n### $ ENGINE volume create data\n\
             ### $ ENGINE run -d --name web -v data:/d app sleep 60\n\
             ### $ ENGINE exec web sh -c 'test ! -e /d/a && echo new > /d/a'\n";
        tutor_eval::engine_proxy::new_run();
        assert!(again(first).ok);
        assert!(!again(first).ok, "the same run keeps the name `web`");
        tutor_eval::engine_proxy::new_run();
        let clean = again(first);
        assert!(clean.ok, "{}{}", clean.stdout, clean.stderr);

        // A última corrida ainda está no transporte: larga-se para arrumar, e nada fica no motor.
        tutor_eval::engine_proxy::install(Box::new(|_| unreachable!()));
        for args in [
            ["ps", "-a", "-q", "--filter"],
            ["image", "ls", "-q", "--filter"],
            ["volume", "ls", "-q", "--filter"],
        ] {
            let left = std::process::Command::new(&rt.program)
                .args(args)
                .arg(format!("label={LABEL}"))
                .output()
                .unwrap();
            assert!(
                String::from_utf8_lossy(&left.stdout).trim().is_empty(),
                "{name}: {args:?} left something behind"
            );
        }
    }
}
