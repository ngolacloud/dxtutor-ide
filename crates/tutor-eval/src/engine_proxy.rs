//! O motor de contentores pedido à IDE (contentores de prática, ADR-0008). Dentro do devcontainer o avaliador não tem
//! motor: cada comando de contentores de um passo (`[[run]]` do `checks.toml`) vai à IDE numa linha
//! [`tutor_core::grade::EngineCall`] e a resposta volta no stdin. Quem liga o transporte é o `dxtutor-grade`, quando o
//! pedido traz `engine`; sem transporte, o passo usa o sandbox Podman de antes. Os `kubectl` dos passos ao vivo vão pelo
//! mesmo caminho ([`ProxyCluster`]): o cluster de prática é o da máquina, servido pela IDE.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use anyhow::{bail, Context, Result};
use tutor_core::grade::{EngineCall, EngineReply};
use tutor_core::podcmd::{Op, PodCommand};

use crate::runner::RunOutput;

/// Envia um pedido e devolve a resposta.
pub type Transport = Box<dyn FnMut(&EngineCall) -> Result<EngineReply> + Send>;

static TRANSPORT: Mutex<Option<Transport>> = Mutex::new(None);

/// O id do próximo pedido (um por avaliação e processo: contentores e cluster partilham-no).
static NEXT: AtomicU32 = AtomicU32::new(0);

/// A corrida dos próximos pedidos ([`EngineCall::run`]).
static RUN: AtomicU32 = AtomicU32::new(0);

/// Começa outra corrida no motor: a prova de um curso chama-a antes de cada programa e de cada avaliação, para cada um
/// começar sem os contentores, os volumes e as imagens do anterior, como quando o aluno carrega em Correr.
pub fn new_run() {
    RUN.fetch_add(1, Ordering::Relaxed);
}

/// Envia `call` (com um id novo) e confere que a resposta é a dele.
fn send(mut call: EngineCall) -> Result<EngineReply> {
    call.id = NEXT.fetch_add(1, Ordering::Relaxed) + 1;
    call.run = RUN.load(Ordering::Relaxed);
    let reply = {
        let mut t = TRANSPORT.lock().unwrap_or_else(|e| e.into_inner());
        let t = t
            .as_mut()
            .context("the IDE offered no container engine for this step")?;
        t(&call)?
    };
    if reply.id != call.id {
        bail!(
            "the IDE answered engine call {} with the reply to {}",
            call.id,
            reply.id
        );
    }
    Ok(reply)
}

/// A saída de uma resposta (`Err(motivo)` = recusado sem correr).
fn output(reply: EngineReply) -> std::result::Result<RunOutput, String> {
    if let Some(why) = reply.refused {
        return Err(why);
    }
    let mut stderr = reply.stderr;
    if reply.timed_out {
        stderr.push_str("\n[dxtutor] the command exceeded its time limit and was stopped");
    }
    Ok(RunOutput {
        ok: reply.ok,
        stdout: reply.stdout,
        stderr,
    })
}

/// O que um contexto de construção pode levar: só ficheiros de texto, até este total.
pub const MAX_CONTEXT_BYTES: usize = 4 * 1024 * 1024;

/// Liga o transporte (o `dxtutor-grade`, quando a IDE oferece o motor).
pub fn install(t: Transport) {
    *TRANSPORT.lock().unwrap_or_else(|e| e.into_inner()) = Some(t);
}

/// A IDE ofereceu o motor.
pub fn installed() -> bool {
    TRANSPORT
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .is_some()
}

/// Os comandos de contentores de uma avaliação, pedidos à IDE.
pub(crate) struct ProxyEngine {
    images: Vec<String>,
}

impl ProxyEngine {
    pub(crate) fn new(images: Vec<String>) -> Self {
        ProxyEngine { images }
    }

    /// Pede `argv` (já lido como `cmd`) à IDE. `Err(motivo)` é um comando que a IDE recusou sem o correr.
    pub(crate) fn exec(
        &mut self,
        argv: &[String],
        cmd: &PodCommand,
        work: &Path,
    ) -> Result<std::result::Result<RunOutput, String>> {
        let files = match &cmd.op {
            Op::Build { dir, file, .. } => {
                let mut files = BTreeMap::new();
                let ctx = if dir == "." {
                    work.to_path_buf()
                } else {
                    work.join(dir)
                };
                collect(work, &ctx, &mut files)?;
                if let Some(f) = file {
                    let text = std::fs::read_to_string(work.join(f))
                        .with_context(|| format!("read `{f}`"))?;
                    files.insert(f.clone(), text);
                }
                let total: usize = files.values().map(String::len).sum();
                if total > MAX_CONTEXT_BYTES {
                    bail!(
                        "the build context of `{}` has {total} bytes; at most {MAX_CONTEXT_BYTES}",
                        argv.join(" ")
                    );
                }
                files
            }
            _ => BTreeMap::new(),
        };
        let call = EngineCall {
            id: 0,
            argv: argv.to_vec(),
            files,
            images: self.images.clone(),
            namespace: None,
            run: 0,
        };
        Ok(output(send(call)?))
    }
}

/// O cluster de prática da máquina, servido pela IDE: cada `kubectl` de um passo ao vivo é um [`EngineCall`] com o
/// namespace da avaliação; a IDE decide-o (`livecheck::cluster_call`) e põe o kubeconfig e o contexto dela.
pub(crate) struct ProxyCluster {
    images: Vec<tutor_core::ImageRef>,
}

impl ProxyCluster {
    pub(crate) fn new(images: Vec<tutor_core::ImageRef>) -> Self {
        ProxyCluster { images }
    }
}

impl crate::tool_runner::LiveCluster for ProxyCluster {
    fn describe(&self) -> String {
        "practice cluster on this machine (delonix), through the IDE".to_string()
    }

    fn images(&self) -> Vec<tutor_core::ImageRef> {
        self.images.clone()
    }

    fn kubectl(
        &self,
        namespace: Option<&str>,
        args: &[String],
        cwd: &Path,
        _timeout: Duration,
    ) -> Result<RunOutput> {
        let call = kubectl_call(&self.images, namespace, args, cwd)?;
        cluster_output(args, send(call)?)
    }
}

/// O pedido de um `kubectl`: um `apply -f` leva o ficheiro, que a IDE escreve numa pasta sua e volta a verificar.
fn kubectl_call(
    images: &[tutor_core::ImageRef],
    namespace: Option<&str>,
    args: &[String],
    cwd: &Path,
) -> Result<EngineCall> {
    let mut files = BTreeMap::new();
    if let [verb, flag, file] = args {
        if verb == "apply" && flag == "-f" {
            let text = std::fs::read_to_string(cwd.join(file))
                .with_context(|| format!("read `{file}`"))?;
            files.insert(file.clone(), text);
        }
    }
    let mut argv = vec!["kubectl".to_string()];
    argv.extend(args.iter().cloned());
    Ok(EngineCall {
        id: 0,
        argv,
        files,
        images: images.iter().map(tutor_core::ImageRef::line).collect(),
        namespace: namespace.map(str::to_string),
        run: 0,
    })
}

/// A saída de um `kubectl` da IDE. O cluster que não há (sem delonix, imagens por preparar) diz-se com o código, para
/// o passo saltar; outra recusa é um erro da avaliação.
fn cluster_output(args: &[String], reply: EngineReply) -> Result<RunOutput> {
    match output(reply) {
        Ok(out) => Ok(out),
        Err(why)
            if why.starts_with(tutor_core::grade::codes::LIVE_UNAVAILABLE)
                || why.starts_with(tutor_core::grade::codes::COURSE_NOT_PREPARED) =>
        {
            bail!("{why}")
        }
        Err(why) => bail!("the IDE refused `kubectl {}`: {why}", args.join(" ")),
    }
}

/// Os ficheiros de texto de `dir` (recursivo), com o caminho relativo a `work`. Um ficheiro que não é texto, ou uma
/// ligação simbólica, recusa a construção: a IDE não reconstrói o que não vê.
fn collect(work: &Path, dir: &Path, out: &mut BTreeMap<String, String>) -> Result<()> {
    for e in std::fs::read_dir(dir).with_context(|| format!("read {}", dir.display()))? {
        let e = e?;
        let p = e.path();
        let ft = e.file_type()?;
        let rel = p.strip_prefix(work).unwrap_or(&p).display().to_string();
        if ft.is_symlink() {
            bail!("`{rel}` is a symbolic link: a build context sent to the IDE has only files");
        } else if ft.is_dir() {
            collect(work, &p, out)?;
        } else {
            let text = std::fs::read_to_string(&p)
                .with_context(|| format!("`{rel}` is not a text file"))?;
            out.insert(rel, text);
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn reply(refused: Option<&str>) -> EngineReply {
        EngineReply {
            id: 1,
            ok: refused.is_none(),
            stdout: "deployment.apps/web created".into(),
            stderr: String::new(),
            refused: refused.map(str::to_string),
            timed_out: false,
        }
    }

    #[test]
    fn a_live_kubectl_goes_to_the_ide_with_its_namespace_and_manifest() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(dir.path().join("deployment.yaml"), "kind: Deployment\n").unwrap();
        let nginx = tutor_core::image_reference(
            "docker.io/library/nginx:1.27.5-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10",
        )
        .unwrap();
        let args: Vec<String> = ["apply", "-f", "deployment.yaml"].map(String::from).into();
        let call = kubectl_call(
            std::slice::from_ref(&nginx),
            Some("dxt-x-a1b2c3"),
            &args,
            dir.path(),
        )
        .unwrap();
        assert_eq!(call.argv, ["kubectl", "apply", "-f", "deployment.yaml"]);
        assert_eq!(call.namespace.as_deref(), Some("dxt-x-a1b2c3"));
        assert_eq!(call.files["deployment.yaml"], "kind: Deployment\n");
        assert_eq!(call.images, [nginx.line()]);
        // A arrumação dos namespaces vai sem namespace e sem ficheiros.
        let args: Vec<String> = ["create", "namespace", "dxt-x-a1b2c3"]
            .map(String::from)
            .into();
        let call = kubectl_call(&[], None, &args, dir.path()).unwrap();
        assert!(call.namespace.is_none() && call.files.is_empty());
    }

    #[test]
    fn a_cluster_the_ide_cannot_offer_keeps_its_code_and_other_refusals_are_errors() {
        let args: Vec<String> = ["get", "pods", "-o", "json"].map(String::from).into();
        assert!(cluster_output(&args, reply(None)).unwrap().ok);
        let e =
            cluster_output(&args, reply(Some("LIVE_UNAVAILABLE: install Delonix"))).unwrap_err();
        assert!(e.to_string().starts_with("LIVE_UNAVAILABLE"), "{e}");
        let e = cluster_output(
            &args,
            reply(Some("namespace `default` was not created by this grading")),
        )
        .unwrap_err();
        assert!(
            e.to_string()
                .starts_with("the IDE refused `kubectl get pods -o json`"),
            "{e}"
        );
    }
}
