//! Correr um programa de uma lição de Kubernetes (ADR-0019 K8a). O programa lê-se em [`tutor_core::kubelesson`].
//!
//! Sem comandos do cluster, os manifestos passam pelo leitor do dxtutor ([`tutor_core::manifest`]) e juntam-se com
//! `kubectl kustomize`, que só lê ficheiros: a caixa dele é a das verificações (ambiente limpo, `KUBECONFIG` vazio).
//! Com eles, cada `kubectl` vai ao cluster de prática que a IDE serve, num namespace novo que se apaga no fim.

use std::path::{Path, PathBuf};
use std::time::Duration;

use anyhow::{bail, Context, Result};
use serde_json::Value;
use tutor_core::kubelesson::{self, Action, Program};
use tutor_core::livecheck::{self, LiveCommand};
use tutor_core::manifest::{self, Doc, Findings};
use tutor_core::toolcheck::Tool;
use tutor_core::{ImageRef, Step};

use crate::container_lesson::{push_lines, write_files};
use crate::tool_runner::{
    find_tool, kustomize_guard, live, load_docs, yaml_documents, LiveCluster, ToolSandbox,
};
use crate::RunOutput;

/// Corre `code`, um programa da lição de `step`.
pub(crate) fn run_program(step: &Step, code: &str) -> Result<RunOutput> {
    let program = match kubelesson::parse(code) {
        Ok(p) => p,
        Err(why) => return Ok(failed(String::new(), why)),
    };
    if !program.is_live() {
        return run(&program, &step.id, None);
    }
    if !crate::engine_proxy::installed() {
        bail!(
            "{}: this program of step `{}` runs in the practice cluster, which the IDE serves: run it from the dxtutor IDE (or `dxt plugin test`)",
            tutor_core::grade::codes::LIVE_UNAVAILABLE,
            step.id
        );
    }
    let images: Vec<ImageRef> = step
        .build
        .cache
        .iter()
        .flat_map(|c| &c.dependencies)
        .filter_map(|l| tutor_core::image_reference(l).ok())
        .collect();
    let cluster = crate::engine_proxy::ProxyCluster::new(images);
    run(&program, &step.id, Some(&cluster))
}

fn failed(stdout: String, stderr: String) -> RunOutput {
    RunOutput {
        ok: false,
        stdout,
        stderr,
    }
}

fn run(program: &Program, step: &str, cluster: Option<&dyn LiveCluster>) -> Result<RunOutput> {
    if program.plain {
        if let Err(why) = read_files(program) {
            return Ok(failed(String::new(), why));
        }
    }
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
    let box_ = ToolSandbox::create(&base.join("sandbox"))?;
    let kustomize = |dir: &str| build(&box_, dir, &work);
    match cluster {
        None => play(program, &kustomize, None),
        Some(c) => Ok(live::in_namespace(c, step, &work, |ns| {
            play(program, &kustomize, Some((c, ns, &work)))
        })?
        .1),
    }
}

/// O cluster, o namespace do programa e a pasta dos ficheiros.
type Live<'a> = (&'a dyn LiveCluster, &'a str, &'a Path);

/// Corre os comandos por ordem e pára no primeiro que falha. Uma espera que acaba mal só pára o programa se for o último
/// comando: ver uma versão má a não ficar pronta é parte da lição.
fn play(
    program: &Program,
    kustomize: &dyn Fn(&str) -> Result<RunOutput>,
    live: Option<Live>,
) -> Result<RunOutput> {
    // Com mais de um comando, cada saída leva o seu por cima, como num terminal.
    let headed = program.commands.len() > 1;
    let (mut stdout, mut stderr) = (String::new(), String::new());
    for (n, c) in program.commands.iter().enumerate() {
        let out = match (&c.action, live) {
            (Action::Kustomize { dir }, _) => kustomize(dir)?,
            (Action::Live(cmd), Some(l)) => on_cluster(program, cmd, l)?,
            (Action::Live(_), None) => bail!("`{}` needs the practice cluster", c.shown),
        };
        if headed {
            stdout.push_str(&format!("$ {}\n", c.shown));
        }
        push_lines(&mut stdout, &out.stdout);
        let last = n + 1 == program.commands.len();
        if !out.ok && c.may_fail() && !last {
            // Junto do comando a que pertence: o programa continua.
            push_lines(&mut stdout, &out.stderr);
            continue;
        }
        push_lines(&mut stderr, &out.stderr);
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

fn on_cluster(program: &Program, cmd: &LiveCommand, (c, ns, work): Live) -> Result<RunOutput> {
    if let LiveCommand::Apply { file } = cmd {
        let problems = match load_docs(file, &program.files[file]) {
            Err(e) => vec![e],
            Ok(docs) => livecheck::manifest_problems(file, &docs, &c.images()),
        };
        if !problems.is_empty() {
            let why = format!("not applied: {}", problems.join("\n"));
            return Ok(failed(String::new(), why));
        }
    }
    let limit = cmd
        .wait_secs()
        .map_or(live::QUICK, |w| Duration::from_secs(w + 30));
    let mut out = c.kubectl(Some(ns), &cmd.args(), work, limit)?;
    if matches!(cmd, LiveCommand::RolloutStatus { .. }) {
        // Fica a última linha: as do caminho mudam com a pressa da máquina, e a lição mostra uma saída certa.
        out.stdout = out.stdout.lines().last().unwrap_or("").to_string();
    }
    Ok(out)
}

/// Lê os manifestos do programa, cada um com o nome do seu ficheiro.
fn read_files(program: &Program) -> std::result::Result<(), String> {
    let mut docs: Vec<(&str, Value)> = Vec::new();
    for (file, text) in program.manifests() {
        for d in load_docs(file, &manifest::as_kubectl_reads(text))? {
            docs.push((file, d));
        }
    }
    if docs.is_empty() {
        return Err("the program has no manifest".into());
    }
    let docs: Vec<Doc> = docs
        .iter()
        .map(|(file, value)| Doc { file, value })
        .collect();
    said(manifest::read(&docs))
}

fn said(f: Findings) -> std::result::Result<(), String> {
    if f.is_empty() {
        Ok(())
    } else {
        Err(f.text())
    }
}

/// `kubectl kustomize <dir>`: o que se enviaria ao cluster, lido depois pelo leitor do dxtutor.
fn build(sandbox: &ToolSandbox, dir: &str, work: &Path) -> Result<RunOutput> {
    if let Err(why) = kustomize_guard(work) {
        return Ok(failed(String::new(), why));
    }
    let kubectl: PathBuf =
        find_tool(Tool::Kubectl).with_context(|| Tool::Kubectl.install_hint().to_string())?;
    let mut out = sandbox.run(&kubectl, &["kustomize".into(), dir.into()], work)?;
    if !out.ok {
        // O caminho da pasta de trabalho não diz nada a quem lê.
        out.stderr = out.stderr.replace(&format!("{}/", work.display()), "");
        out.stderr = out.stderr.replace(&work.display().to_string(), ".");
        return Ok(out);
    }
    let docs = match yaml_documents(&out.stdout) {
        Ok(d) => d,
        Err(e) => return Ok(failed(out.stdout, e.message)),
    };
    let read: Vec<Doc> = docs
        .iter()
        .map(|value| Doc {
            file: "the build",
            value,
        })
        .collect();
    if let Err(why) = said(manifest::read(&read)) {
        return Ok(failed(out.stdout, why));
    }
    let names: Vec<String> = docs.iter().map(manifest::label).collect();
    push_lines(
        &mut out.stdout,
        &format!(
            "\ndxtutor read {}, without a cluster, and found nothing wrong.",
            names.join(", ")
        ),
    );
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    const POD: &str = "apiVersion: v1\nkind: Pod\nmetadata:\n  name: menu\n  labels:\n    app: menu\nspec:\n  containers:\n    - name: menu\n      image: nginx:1.27.5-alpine\n";

    fn offline(code: &str) -> RunOutput {
        run(&kubelesson::parse(code).unwrap(), "s", None).unwrap()
    }

    #[test]
    fn a_wrong_manifest_is_explained_without_kubectl() {
        let out = offline(&POD.replace("image:", "imgae:"));
        assert!(!out.ok && out.stdout.is_empty());
        assert!(
            out.stderr.starts_with(
                "app.yaml, Pod/menu: unknown field `spec.containers[0].imgae` (did you mean `image`?)"
            ),
            "{}",
            out.stderr
        );
        assert!(offline("a: [\n")
            .stderr
            .contains("`app.yaml` is not valid YAML"));
    }

    #[test]
    fn the_build_is_shown_and_read_when_kubectl_is_installed() {
        if find_tool(Tool::Kubectl).is_none() {
            return;
        }
        let out = offline(POD);
        assert!(out.ok, "{}", out.stderr);
        assert!(out.stdout.contains("image: nginx:1.27.5-alpine"));
        assert!(out
            .stdout
            .ends_with("\ndxtutor read Pod/menu, without a cluster, and found nothing wrong.\n"));

        let overlay = |image: &str| {
            format!(
                "### base/pod.yaml\n{POD}### base/kustomization.yaml\nresources:\n  - pod.yaml\n\
                 ### prod/kustomization.yaml\nnamePrefix: prod-\nresources:\n  - ../base\nimages:\n  - name: {image}\n    newTag: 1.28.0-alpine\n\
                 ### $ kubectl kustomize base\n### $ kubectl kustomize prod\n"
            )
        };
        let out = offline(&overlay("nginx"));
        assert!(out.ok, "{}", out.stderr);
        assert!(out.stdout.starts_with("$ kubectl kustomize base\n"));
        assert!(
            out.stdout.contains("name: prod-menu") && out.stdout.contains("nginx:1.28.0-alpine")
        );

        let out = offline(&overlay("nginx").replace("  - pod.yaml", "  - web.yaml"));
        assert!(
            !out.ok && out.stderr.contains("`web.yaml` is not a file"),
            "{}",
            out.stderr
        );
        let out = offline(&overlay("nginx").replace("namePrefix: prod-", "namePrefx: prod-"));
        assert!(
            !out.ok && !out.stderr.contains("dxtutor-lesson"),
            "{}",
            out.stderr
        );
    }

    /// Um cluster de papel: guarda os pedidos e responde com o que `reply` diz.
    struct Paper<'a> {
        calls: Mutex<Vec<String>>,
        reply: &'a (dyn Fn(&str) -> RunOutput + Sync),
    }

    impl LiveCluster for Paper<'_> {
        fn describe(&self) -> String {
            "paper".into()
        }
        fn images(&self) -> Vec<ImageRef> {
            vec![tutor_core::image_reference(
                "docker.io/library/nginx:1.27.5-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10",
            )
            .unwrap()]
        }
        fn kubectl(
            &self,
            namespace: Option<&str>,
            args: &[String],
            cwd: &Path,
            _timeout: Duration,
        ) -> Result<RunOutput> {
            assert!(cwd.join("app.yaml").is_file());
            let call = args.join(" ");
            let out = (self.reply)(&call);
            if namespace.is_some() {
                self.calls.lock().unwrap().push(call);
            } else {
                self.calls
                    .lock()
                    .unwrap()
                    .push(format!("cluster: {}", args[0]));
            }
            Ok(out)
        }
    }

    fn live(code: &str, reply: &(dyn Fn(&str) -> RunOutput + Sync)) -> (RunOutput, Vec<String>) {
        let c = Paper {
            calls: Mutex::new(Vec::new()),
            reply,
        };
        let out = run(&kubelesson::parse(code).unwrap(), "k8s-c12", Some(&c)).unwrap();
        (out, c.calls.into_inner().unwrap())
    }

    fn answers(call: &str) -> RunOutput {
        if call.starts_with("rollout status") {
            return failed(
                "Waiting for 1\nWaiting\n".into(),
                "error: timed out\n".into(),
            );
        }
        RunOutput {
            ok: true,
            stdout: if call.starts_with("get pods") {
                "NAME  READY\n"
            } else {
                ""
            }
            .into(),
            stderr: String::new(),
        }
    }

    #[test]
    fn a_live_program_runs_in_a_namespace_of_its_own() {
        let (out, calls) = live(
            &format!("{POD}### $ kubectl apply -f app.yaml\n### $ kubectl rollout status deploy/menu --timeout=5s\n### $ kubectl get pods\n"),
            &answers,
        );
        assert!(out.ok, "{}", out.stderr);
        assert_eq!(
            out.stdout,
            "$ kubectl apply -f app.yaml\n$ kubectl rollout status deploy/menu --timeout=5s\nWaiting\nerror: timed out\n$ kubectl get pods\nNAME  READY\n"
        );
        assert_eq!(
            calls,
            [
                "cluster: delete",
                "cluster: create",
                "cluster: label",
                "get serviceaccount default -o name",
                "apply -f app.yaml",
                "rollout status deployments/menu --timeout=5s",
                "get pods",
                "cluster: delete"
            ]
        );
    }

    #[test]
    fn a_wait_that_ends_badly_at_the_end_is_a_failure() {
        let (out, _) = live(
            &format!("{POD}### $ kubectl rollout status deploy/menu\n"),
            &answers,
        );
        assert!(!out.ok && out.stderr.contains("timed out"));
    }

    #[test]
    fn what_the_practice_cluster_does_not_take_is_not_sent() {
        let (out, calls) = live(
            &format!(
                "{}### $ kubectl apply -f app.yaml\n### $ kubectl get pods\n",
                POD.replace("nginx:1.27.5-alpine", "nginx")
            ),
            &answers,
        );
        assert!(
            !out.ok && out.stderr.contains("not applied: "),
            "{}",
            out.stderr
        );
        assert!(!calls.iter().any(|c| c.starts_with("apply")));
        assert_eq!(calls.last().unwrap(), "cluster: delete");
    }

    #[test]
    fn without_the_ide_a_live_program_says_where_to_run_it() {
        let step: Step = serde_json::from_value(
            serde_json::json!({"id": "k8s-c12", "kind": "concept", "title": "t"}),
        )
        .unwrap();
        let e = run_program(&step, &format!("{POD}### $ kubectl get pods\n")).unwrap_err();
        assert!(e.to_string().starts_with("LIVE_UNAVAILABLE"));
    }

    /// Tudo o que o curso oficial dá como certo passa no leitor: um campo que falte no esquema aparece aqui.
    #[test]
    fn the_right_manifests_of_the_official_course_have_nothing_wrong() {
        let raw = std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../courses/kubernetes/courses/kubernetes.toml"
        ))
        .unwrap();
        let course: tutor_core::Course = toml::from_str(&raw).unwrap();
        let mut read = 0;
        for step in course.units.iter().flat_map(|u| &u.steps) {
            let mut files: Vec<(String, String)> = Vec::new();
            // O exercício do remendo do Kustomize escreve só parte de um objecto.
            if !step.target.trim().is_empty() && step.id != "k8s-d11-patch" {
                files.push(("target.yaml".into(), step.target.clone()));
            }
            if let Some(p) = &step.project {
                files.extend(p.solution.clone());
            }
            // O `kustomization.yaml` pode vir dado, só de leitura, no ponto de partida.
            let given = step.project.iter().flat_map(|p| p.starter.keys());
            let kustomized = (files.iter().map(|(f, _)| f).chain(given))
                .any(|f| f.ends_with("kustomization.yaml"));
            for (file, text) in files {
                // Um remendo do Kustomize é só parte de um objecto.
                if kustomized && !file.starts_with("base/") {
                    continue;
                }
                let docs = yaml_documents(&manifest::as_kubectl_reads(&text)).unwrap();
                for d in &docs {
                    if d.get("metadata").is_none()
                        || d.get("kind").is_some_and(|k| k == "Kustomization")
                    {
                        continue;
                    }
                    let f = manifest::read(&[Doc {
                        file: &file,
                        value: d,
                    }]);
                    assert!(f.is_empty(), "{} {file}: {}", step.id, f.text());
                    read += 1;
                }
            }
        }
        assert!(read > 40, "{read}");
    }
}
