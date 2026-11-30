//! O motor de contentores pedido à IDE (contentores de prática, ADR-0008). Dentro do devcontainer o avaliador não tem
//! motor: cada comando de contentores de um passo (`[[run]]` do `checks.toml`) vai à IDE numa linha
//! [`tutor_core::grade::EngineCall`] e a resposta volta no stdin. Quem liga o transporte é o `dxtutor-grade`, quando o
//! pedido traz `engine`; sem transporte, o passo usa o sandbox Podman de antes.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Mutex;

use anyhow::{bail, Context, Result};
use tutor_core::grade::{EngineCall, EngineReply};
use tutor_core::podcmd::{Op, PodCommand};

use crate::runner::RunOutput;

/// Envia um pedido e devolve a resposta.
pub type Transport = Box<dyn FnMut(&EngineCall) -> Result<EngineReply> + Send>;

static TRANSPORT: Mutex<Option<Transport>> = Mutex::new(None);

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
    next: u32,
}

impl ProxyEngine {
    pub(crate) fn new(images: Vec<String>) -> Self {
        ProxyEngine { images, next: 0 }
    }

    /// Pede `argv` (já lido como `cmd`) à IDE. `Err(motivo)` é um comando que a IDE recusou sem o correr.
    pub(crate) fn exec(
        &mut self,
        argv: &[String],
        cmd: &PodCommand,
        work: &Path,
    ) -> Result<std::result::Result<RunOutput, String>> {
        self.next += 1;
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
            id: self.next,
            argv: argv.to_vec(),
            files,
            images: self.images.clone(),
        };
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
        if let Some(why) = reply.refused {
            return Ok(Err(why));
        }
        let mut stderr = reply.stderr;
        if reply.timed_out {
            stderr.push_str("\n[dxtutor] the command exceeded its time limit and was stopped");
        }
        Ok(Ok(RunOutput {
            ok: reply.ok,
            stdout: reply.stdout,
            stderr,
        }))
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
