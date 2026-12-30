//! Os cursos de ferramentas (Learn P2b): os plugins oficiais de Kubernetes e do Delonix validam-se
//! sem erros, e a validação recusa um `checks.toml` que corra um comando fora da lista permitida,
//! que nomeie um ficheiro que o passo não tem, ou um desafio de um só ficheiro num curso `yaml`.

use std::path::{Path, PathBuf};

use tutor_plugins::{validate_dir, Taken};

const HOST: &str = "0.7.0";

fn course_dir(id: &str) -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join(format!("../../courses/{id}"))
}

fn report(dir: &Path) -> tutor_plugins::Report {
    validate_dir(dir, HOST, &Taken::default())
}

#[test]
fn the_official_tool_courses_are_valid() {
    for (id, language, steps) in [
        ("kubernetes", "yaml", 72),
        ("delonix", "yaml", 36),
        ("podman", "dockerfile", 40),
        ("docker", "dockerfile", 40),
    ] {
        let r = report(&course_dir(id));
        assert!(r.errors.is_empty(), "{id}: {:#?}", r.errors);
        assert!(r.warnings.is_empty(), "{id}: {:#?}", r.warnings);
        let c = &r.courses[0];
        assert_eq!(c.language, language);
        assert_eq!(c.category, tutor_core::CourseCategory::Tool);
        assert_eq!(c.subject, id);
        let n: usize = c.units.iter().map(|u| u.steps.len()).sum();
        assert_eq!(n, steps, "{id}");
    }
}

/// Uma cópia do curso de Kubernetes com `edit` aplicado ao TOML.
fn mutated(edit: impl Fn(&str) -> String) -> tempfile::TempDir {
    let src = course_dir("kubernetes");
    let dir = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(dir.path().join("courses")).unwrap();
    std::fs::copy(
        src.join("dxtutor-plugin.json"),
        dir.path().join("dxtutor-plugin.json"),
    )
    .unwrap();
    let toml = std::fs::read_to_string(src.join("courses/kubernetes.toml")).unwrap();
    std::fs::write(dir.path().join("courses/kubernetes.toml"), edit(&toml)).unwrap();
    dir
}

#[test]
fn a_command_outside_the_allow_list_is_a_validation_error() {
    let d = mutated(|t| {
        t.replacen(
            r#"cmd = ["kubectl", "kustomize", "overlays/prod"]"#,
            r#"cmd = ["kubectl", "apply", "--dry-run=client", "-f", "overlays/prod"]"#,
            1,
        )
    });
    let e = report(d.path()).errors.join("\n");
    assert!(
        e.contains("step `k8s-u10-x2-two-places`") && e.contains("is not allowed in a check"),
        "{e}"
    );
}

#[test]
fn a_check_on_a_file_the_step_does_not_have_is_an_error() {
    let d = mutated(|t| t.replacen(r#"file = "pod.yaml""#, r#"file = "pods.yml""#, 1));
    let e = report(d.path()).errors.join("\n");
    assert!(
        e.contains("step `k8s-u1-x2-first-pod`")
            && e.contains("`pods.yml` is not a file of the step"),
        "{e}"
    );
}

#[test]
fn a_single_file_challenge_in_a_yaml_course_is_an_error() {
    let single = r#"
[[unit.step]]
kind = "challenge"
id = "k8s-x-single"
title = "Single file"
points = 5
instructions = "Write it."
entry = "pod.yaml"
starter = "kind: Pod\n"
tests = "[[check]]\n"

[unit.step.gabarito]
solution = "kind: Pod\n"
time = ""
space = ""
justification = ""
"#;
    let d = mutated(|t| format!("{t}{single}"));
    let e = report(d.path()).errors.join("\n");
    assert!(
        e.contains("step `k8s-x-single`: a course graded by checks (`yaml`) uses project steps"),
        "{e}"
    );
}

/// Os programas das lições de Kubernetes lêem-se na validação (ADR-0019 K8a): um comando que não corre ali, ou um
/// `apply` de um ficheiro que o programa não tem, é um erro.
#[test]
fn a_kubernetes_lesson_program_that_cannot_run_is_a_validation_error() {
    let src = course_dir("kubernetes");
    let toml = std::fs::read_to_string(src.join("courses/kubernetes.toml")).unwrap();
    let errors = |code: &str| {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("courses")).unwrap();
        std::fs::copy(
            src.join("dxtutor-plugin.json"),
            dir.path().join("dxtutor-plugin.json"),
        )
        .unwrap();
        let lesson = format!(
            "\n[[unit]]\nid = \"k8s-lesson\"\nlevel = \"advanced\"\ntitle = \"L\"\nintro = \"I\"\n\n\
             [[unit.step]]\nkind = \"concept\"\nid = \"k8s-lesson-c\"\ntitle = \"L\"\npoints = 5\n\n\
             [[unit.step.lesson]]\nkind = \"run\"\nid = \"r\"\noutput = \"hi\"\ncode = '''\n{code}'''\n"
        );
        std::fs::write(
            dir.path().join("courses/kubernetes.toml"),
            format!("{toml}{lesson}"),
        )
        .unwrap();
        report(dir.path()).errors.join("\n")
    };
    let good = "apiVersion: v1\nkind: Pod\nmetadata:\n  name: menu\n";
    assert_eq!(errors(good), "");
    assert_eq!(
        errors(&format!(
            "{good}### $ kubectl apply -f app.yaml\n### $ kubectl get pods\n"
        )),
        ""
    );
    for (rest, why) in [
        ("### $ kubectl delete pod menu\n", "does not run here"),
        (
            "### $ kubectl apply -f web.yaml\n",
            "`web.yaml` is not a file of this program",
        ),
    ] {
        let e = errors(&format!("{good}{rest}"));
        assert!(
            e.contains("step `k8s-lesson-c`") && e.contains("block `r`: line 5") && e.contains(why),
            "{rest}: {e}"
        );
    }
}

/// Os programas das lições de contentores lêem-se na validação (ADR-0019 K7a): um comando fora da gramática, uma imagem
/// que o curso não prepara ou um ficheiro mal escrito são erros; o programa de um bloco `fail` pode falhar de propósito.
#[test]
fn a_container_lesson_program_that_cannot_run_is_a_validation_error() {
    let src = course_dir("docker");
    let toml = std::fs::read_to_string(src.join("courses/docker.toml")).unwrap();
    let errors = |code: &str, extra: &str| {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("courses")).unwrap();
        std::fs::copy(
            src.join("dxtutor-plugin.json"),
            dir.path().join("dxtutor-plugin.json"),
        )
        .unwrap();
        let lesson = format!(
            "\n[[unit]]\nid = \"dk-lesson\"\nlevel = \"basic\"\ntitle = \"L\"\nintro = \"I\"\n\n\
             [[unit.step]]\nkind = \"concept\"\nid = \"dk-lesson-c\"\ntitle = \"L\"\npoints = 5\n\n\
             [[unit.step.lesson]]\nkind = \"run\"\nid = \"r\"\noutput = \"hi\"\ncode = '''\n{code}'''\n{extra}"
        );
        std::fs::write(
            dir.path().join("courses/docker.toml"),
            format!("{toml}{lesson}"),
        )
        .unwrap();
        report(dir.path()).errors.join("\n")
    };
    let good = "FROM alpine:3.24.4\nCMD [\"echo\", \"hi\"]\n";
    assert_eq!(errors(good, ""), "");
    let failing =
        "\n[[unit.step.lesson]]\nkind = \"fail\"\nid = \"f\"\nerror = \"push\"\nnote = \"N\"\ncode = '''\n\
                   FROM alpine:3.24.4\n### $ docker push app\n'''\n";
    assert_eq!(errors(good, failing), "");
    for (code, why) in [
        (format!("{good}### $ docker push app\n"), "block `r`: line"),
        (
            format!("{good}### $ podman run app\n"),
            "starts with `docker`",
        ),
        (
            format!("{good}### $ docker run --rm nginx:1\n"),
            "neither built",
        ),
        (format!("{good}### ../x\nhi\n"), "is not a file name"),
    ] {
        let e = errors(&code, "");
        assert!(
            e.contains("step `dk-lesson-c`") && e.contains(why),
            "{code}: {e}"
        );
    }
}

/// Os programas das lições do Delonix lêem-se na validação (ADR-0019 K9d): só os dois comandos que não tocam no motor.
#[test]
fn a_delonix_lesson_program_that_cannot_run_is_a_validation_error() {
    let src = course_dir("delonix");
    let toml = std::fs::read_to_string(src.join("courses/delonix.toml")).unwrap();
    let errors = |command: &str| {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("courses")).unwrap();
        std::fs::copy(
            src.join("dxtutor-plugin.json"),
            dir.path().join("dxtutor-plugin.json"),
        )
        .unwrap();
        let lesson = format!(
            "\n[[unit]]\nid = \"dlx-lesson\"\nlevel = \"advanced\"\ntitle = \"L\"\nintro = \"I\"\n\n\
             [[unit.step]]\nkind = \"concept\"\nid = \"dlx-lesson-c\"\ntitle = \"L\"\npoints = 5\n\n\
             [[unit.step.lesson]]\nkind = \"run\"\nid = \"r\"\noutput = \"hi\"\ncode = '''\nkind: Pod\n### $ {command}\n'''\n"
        );
        std::fs::write(
            dir.path().join("courses/delonix.toml"),
            format!("{toml}{lesson}"),
        )
        .unwrap();
        report(dir.path()).errors.join("\n")
    };
    assert_eq!(errors("delonix manifest render -f app.yaml"), "");
    for (command, why) in [
        ("delonix apply -f app.yaml", "does not run here"),
        (
            "delonix manifest render -f web.yaml",
            "`web.yaml` is not a file of this program",
        ),
    ] {
        let e = errors(command);
        assert!(
            e.contains("step `dlx-lesson-c`: block `r`: line 2") && e.contains(why),
            "{command}: {e}"
        );
    }
}

/// Os programas das lições de Odoo lêem-se na validação (ADR-0019 K10): só `odoo <versão>`, das que o curso prepara.
#[test]
fn an_odoo_lesson_program_that_cannot_run_is_a_validation_error() {
    let src = course_dir("odoo");
    let toml = std::fs::read_to_string(src.join("courses/odoo.toml")).unwrap();
    // Basta o cabeçalho: o curso inteiro tem 35 mil linhas.
    let head = &toml[..toml.find("[[unit]]").unwrap()];
    let errors = |command: &str| {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("courses")).unwrap();
        std::fs::copy(
            src.join("dxtutor-plugin.json"),
            dir.path().join("dxtutor-plugin.json"),
        )
        .unwrap();
        let lesson = format!(
            "[[unit]]\nid = \"od-lesson\"\nlevel = \"basic\"\ntitle = \"L\"\nintro = \"I\"\n\n\
             [[unit.step]]\nkind = \"concept\"\nid = \"od-lesson-c\"\ntitle = \"L\"\npoints = 5\n\n\
             [[unit.step.lesson]]\nkind = \"run\"\nid = \"r\"\noutput = \"hi\"\ncode = '''\nx = 1\n### $ {command}\n'''\n"
        );
        std::fs::write(
            dir.path().join("courses/odoo.toml"),
            format!("{head}{lesson}"),
        )
        .unwrap();
        report(dir.path()).errors.join("\n")
    };
    let clean = errors("odoo 20.0");
    assert!(!clean.contains("block `r`"), "{clean}");
    for (command, why) in [
        ("odoo shell", "does not run here"),
        (
            "odoo 17.0",
            "the course has no Odoo 17.0 (it has 18.0, 19.0, 20.0)",
        ),
    ] {
        let e = errors(command);
        assert!(
            e.contains("step `od-lesson-c`: block `r`: line 2") && e.contains(why),
            "{command}: {e}"
        );
    }
}
