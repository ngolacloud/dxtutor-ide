//! Os contentores de prática no motor da máquina (ADR-0008, ensaio). O avaliador corre no devcontainer do curso, SEM
//! motor; cada comando de contentores de um passo chega aqui como um [`EngineCall`] e a IDE decide, sem confiar no
//! pedido:
//!
//! - lê outra vez o comando pela gramática do modelo ([`tutor_core::podcmd::parse`]) e, numa construção, o
//!   Containerfile pela guarda ([`tutor_core::containerfile::guard`]) com as imagens do curso INSTALADO (as do pedido
//!   não contam);
//! - traduz para o Docker ou o Podman com as protecções: `--pull=never` sempre, `--network=none` (ou o espaço de rede
//!   de um contentor da mesma corrida), `--cap-drop=ALL` + as capacidades que a gramática deixa, `no-new-privileges`,
//!   512 MiB sem swap, 128 processos, um CPU; construções sem rede, com 1 GiB, dois CPUs e `nproc` 512;
//! - dá a tudo o nome da corrida (`dx-<id>-web`, `localhost/dxtutor-<id>/app:latest`) e a etiqueta
//!   `io.dxtutor.practice=<id>`, e apaga tudo pela etiqueta no fim ([`Drop`]);
//! - nunca toca no que não criou: as imagens do curso são lidas pelo digest (`nome:tag@sha256:…`) e nunca se
//!   etiquetam, apagam ou puxam; uma imagem em falta é «Prepare course».
//!
//! Diferenças medidas (Docker 29.10, Podman 4.9.3): o Docker não tem `healthcheck run` (a IDE lê o teste do contentor
//! e corre-o por `exec`); o `docker build` (BuildKit) não aceita `--cap-drop` nem limite de processos — os limites vão
//! por `--resource` e `--ulimit`; o Podman só guarda o `HEALTHCHECK` no formato Docker.

use std::collections::{BTreeMap, BTreeSet};
use std::io::Read;
use std::path::PathBuf;
use std::process::Stdio;
use std::time::{Duration, Instant};

use tutor_core::grade::{EngineCall, EngineReply};
use tutor_core::podcmd::{Flavour, Format, Network, Op, PodCommand};
use tutor_core::ImageRef;

use crate::{EnvError, Runtime};

/// A etiqueta de tudo o que uma corrida cria.
pub const LABEL: &str = "io.dxtutor.practice";
/// O tempo limite de cada comando que não é uma construção.
pub const COMMAND_TIMEOUT: Duration = Duration::from_secs(60);
/// As capacidades dos `RUN` de uma construção no Podman (o BuildKit do Docker não as deixa escolher).
const BUILD_CAPS: &str = "CHOWN,DAC_OVERRIDE,FOWNER,FSETID,SETGID,SETUID";
/// Quanto a saída de um comando pode ter (o resto corta-se, e di-lo).
const MAX_OUTPUT: usize = 256 * 1024;

fn normal_tag(t: &str) -> String {
    if t.contains(':') {
        t.to_string()
    } else {
        format!("{t}:latest")
    }
}

/// Os contentores de prática de uma avaliação.
pub struct Practice {
    rt: Runtime,
    images: Vec<ImageRef>,
    id: String,
    /// Onde se escrevem os contextos de construção (apagada no fim).
    scratch: PathBuf,
    build_timeout: Duration,
    built: BTreeSet<String>,
    counter: u32,
    /// A corrida do último pedido ([`EngineCall::run`]).
    run: u32,
}

impl Practice {
    /// Abre uma corrida no motor `rt` (Docker ou Podman) com as imagens do curso. Cada imagem tem de estar no motor com
    /// o digest fixado: nunca se puxa nada durante uma avaliação.
    pub fn start(
        rt: &Runtime,
        images: Vec<ImageRef>,
        build_timeout: Duration,
    ) -> Result<Practice, EnvError> {
        if !matches!(rt.name.as_str(), "docker" | "podman") {
            return Err(EnvError::Runtime(format!(
                "practice containers run on Docker or Podman; {} is not supported yet",
                rt.name
            )));
        }
        let missing: Vec<String> = images
            .iter()
            .filter(|i| !present(rt, i))
            .map(|i| i.line())
            .collect();
        if !missing.is_empty() {
            return Err(EnvError::Grade(format!(
                "{}: the practice images are not in {} (or not the pinned ones): {}. Grading never pulls images: use «Prepare course».",
                tutor_core::grade::codes::COURSE_NOT_PREPARED,
                rt.name,
                missing.join(", ")
            )));
        }
        let id = run_id();
        let scratch = std::env::temp_dir().join(format!("dxtutor-practice-{id}"));
        std::fs::create_dir_all(&scratch)
            .map_err(|e| EnvError::Runtime(format!("{}: {e}", scratch.display())))?;
        Ok(Practice {
            rt: rt.clone(),
            images,
            id,
            scratch,
            build_timeout,
            built: BTreeSet::new(),
            counter: 0,
            run: 0,
        })
    }

    /// Outra corrida: apaga o que esta criou e começa com um id novo.
    fn next_run(&mut self, run: u32) -> Result<(), String> {
        self.clean();
        self.run = run;
        self.id = run_id();
        self.built.clear();
        self.counter = 0;
        self.scratch = std::env::temp_dir().join(format!("dxtutor-practice-{}", self.id));
        std::fs::create_dir_all(&self.scratch)
            .map_err(|e| format!("{}: {e}", self.scratch.display()))
    }

    /// O id da corrida (nos nomes e na etiqueta).
    pub fn id(&self) -> &str {
        &self.id
    }

    /// Responde a um pedido do avaliador. Nunca falha: um pedido mau é uma resposta `refused`.
    pub fn answer(&mut self, call: &EngineCall) -> EngineReply {
        let refused = |why: String| EngineReply {
            id: call.id,
            ok: false,
            stdout: String::new(),
            stderr: String::new(),
            refused: Some(why),
            timed_out: false,
        };
        let cmd = match tutor_core::podcmd::parse(&call.argv) {
            Ok(c) => c,
            Err(why) => return refused(why),
        };
        if !call.files.is_empty() && !matches!(cmd.op, Op::Build { .. }) {
            return refused("only a build sends files".into());
        }
        if call.run != self.run {
            if let Err(why) = self.next_run(call.run) {
                return refused(why);
            }
        }
        let out = match self.run(&cmd, &call.files) {
            Ok(o) => o,
            Err(why) => return refused(why),
        };
        EngineReply {
            id: call.id,
            ok: out.ok,
            stdout: self.tidy(&out.stdout),
            stderr: self.tidy(&out.stderr),
            refused: None,
            timed_out: out.timed_out,
        }
    }

    fn run(
        &mut self,
        cmd: &PodCommand,
        files: &BTreeMap<String, String>,
    ) -> Result<Output, String> {
        if let (Op::Healthcheck { name }, "docker") = (&cmd.op, self.rt.name.as_str()) {
            return Ok(self.docker_healthcheck(name));
        }
        let (args, timeout, built) = self.translate(cmd, files)?;
        let mut out = exec(&self.rt, &args, timeout);
        if let (Some(tag), true) = (built, out.ok) {
            self.built.insert(normal_tag(&tag));
        }
        if matches!(cmd.op, Op::ImageInspect { .. }) && out.ok {
            out.stdout = both_healthchecks(&out.stdout);
        }
        Ok(out)
    }

    fn container(&self, name: &str) -> String {
        format!("dx-{}-{name}", self.id)
    }

    fn image_of_tag(&self, tag: &str) -> String {
        format!("localhost/dxtutor-{}/{}", self.id, normal_tag(tag))
    }

    /// A imagem real de uma referência do passo: uma construída nesta corrida, ou uma do curso, pelo digest.
    fn image(&self, reference: &str) -> Result<String, String> {
        if tutor_core::podcmd::tag_ok(reference) && self.built.contains(&normal_tag(reference)) {
            return Ok(self.image_of_tag(reference));
        }
        if let Some(i) = self.images.iter().find(|i| i.matches(reference)) {
            return Ok(i.line());
        }
        Err(format!(
            "`{reference}` was not built in this step and is not one of the course's images"
        ))
    }

    fn label(&self) -> String {
        format!("{LABEL}={}", self.id)
    }

    /// As saídas sem o id da corrida nem os digests das imagens do curso.
    fn tidy(&self, s: &str) -> String {
        let mut out = s
            .replace(&format!("localhost/dxtutor-{}/", self.id), "")
            .replace(&format!("dx-{}-", self.id), "");
        for i in &self.images {
            out = out.replace(&i.line(), &i.short());
        }
        out
    }

    /// Escreve os ficheiros do contexto numa pasta nova da corrida. Só caminhos relativos simples.
    fn write_context(&mut self, files: &BTreeMap<String, String>) -> Result<PathBuf, String> {
        self.counter += 1;
        let dir = self.scratch.join(format!("b{}", self.counter));
        let total: usize = files.values().map(String::len).sum();
        if total > tutor_eval::engine_proxy::MAX_CONTEXT_BYTES {
            return Err(format!(
                "the build context has {total} bytes; at most {}",
                tutor_eval::engine_proxy::MAX_CONTEXT_BYTES
            ));
        }
        for (rel, text) in files {
            if !tutor_core::safe_project_path(rel) {
                return Err(format!("`{rel}` is not a path a build context can have"));
            }
            let p = dir.join(rel);
            if let Some(parent) = p.parent() {
                std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            std::fs::write(&p, text).map_err(|e| e.to_string())?;
        }
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        Ok(dir)
    }

    /// O comando real: argumentos, tempo limite e a tag a registar se for uma construção.
    fn translate(
        &mut self,
        cmd: &PodCommand,
        files: &BTreeMap<String, String>,
    ) -> Result<(Vec<String>, Duration, Option<String>), String> {
        let s = |x: &str| x.to_string();
        let docker = self.rt.name == "docker";
        Ok(match &cmd.op {
            Op::Build {
                tag,
                file,
                dir,
                format,
                target,
                build_args,
                no_cache,
            } => {
                let work = self.write_context(files)?;
                let ctx = if dir == "." {
                    work.clone()
                } else {
                    work.join(dir)
                };
                if !ctx.starts_with(&work) || !ctx.is_dir() {
                    return Err(format!("there is no folder `{dir}` in the build context"));
                }
                let (file_path, rel) = match file {
                    Some(f) => (work.join(f), f.clone()),
                    None => match ["Containerfile", "Dockerfile"]
                        .iter()
                        .map(|n| ctx.join(n))
                        .find(|p| p.is_file())
                    {
                        Some(p) => {
                            let rel = p.strip_prefix(&work).unwrap_or(&p).display().to_string();
                            (p, rel)
                        }
                        None => {
                            return Err(format!(
                                "there is no Containerfile or Dockerfile in `{dir}`"
                            ))
                        }
                    },
                };
                let text =
                    std::fs::read_to_string(&file_path).map_err(|e| format!("`{rel}`: {e}"))?;
                let instrs =
                    tutor_core::containerfile::parse(&text).map_err(|e| format!("`{rel}` {e}"))?;
                tutor_core::containerfile::guard(&instrs, &self.images)
                    .map_err(|why| format!("`{rel}` {why}"))?;
                // O motor da máquina pode ter outra imagem com o mesmo nome e tag: o build usa a do curso, pelo digest.
                let pinned = self.pin_bases(&text, &instrs);
                let built_file = self
                    .scratch
                    .join(format!("b{}.Containerfile", self.counter));
                std::fs::write(&built_file, pinned).map_err(|e| e.to_string())?;
                let mut a = vec![s("build"), s("--network=none")];
                if docker {
                    // BuildKit: `--pull` só sabe «sempre»; sem ele usa o que há. Sem `--cap-drop` nem limite de processos.
                    a.extend([
                        s("--resource"),
                        s("memory=1024m"),
                        s("--resource"),
                        s("cpu-quota=200000"),
                        s("--ulimit"),
                        s("nproc=512:512"),
                    ]);
                } else {
                    let fmt = match (cmd.flavour, format) {
                        (Flavour::Docker, _) | (_, Some(Format::Docker)) => "docker",
                        _ => "oci",
                    };
                    a.extend([
                        s("--pull=never"),
                        s("--isolation=oci"),
                        s("--force-rm"),
                        s("--layers=true"),
                        format!("--format={fmt}"),
                        s("--memory=1024m"),
                        s("--memory-swap=1024m"),
                        s("--cpu-period=100000"),
                        s("--cpu-quota=200000"),
                        s("--ulimit=nproc=512:512"),
                        s("--cap-drop=ALL"),
                        format!("--cap-add={BUILD_CAPS}"),
                        s("--security-opt=no-new-privileges"),
                    ]);
                }
                a.extend([s("--label"), self.label(), s("-t"), self.image_of_tag(tag)]);
                a.extend([s("-f"), built_file.display().to_string()]);
                // O Containerfile fixado está fora do contexto, por isso o ficheiro de exclusões do contexto vai
                // explícito: o Buildah com `--ignorefile`, o BuildKit ao lado do Containerfile
                // (`<ficheiro>.dockerignore`, que ele procura antes do do contexto; o `.containerignore` ele não lê).
                // O `.containerignore` ganha, como no Podman.
                if let Some(ignore) = [".containerignore", ".dockerignore"]
                    .iter()
                    .map(|n| ctx.join(n))
                    .find(|p| p.is_file())
                {
                    if docker {
                        let beside =
                            PathBuf::from(format!("{}.dockerignore", built_file.display()));
                        std::fs::copy(&ignore, &beside).map_err(|e| e.to_string())?;
                    } else {
                        a.extend([s("--ignorefile"), ignore.display().to_string()]);
                    }
                }
                if let Some(t) = target {
                    a.extend([s("--target"), t.clone()]);
                }
                for (k, v) in build_args {
                    a.extend([s("--build-arg"), format!("{k}={v}")]);
                }
                // O Buildah 1.33 reutiliza da cache um `ENV`/`LABEL` que usa um `ARG` depois de o valor mudar: no
                // Podman, um Containerfile com `ARG` (ou uma construção com `--build-arg`) constrói sem a cache. Sem
                // estado: no `--check` a mesma corrida serve todos os passos, e um `ARG` de um passo não pode tirar a
                // cache aos seguintes.
                let uses_args = !build_args.is_empty() || instrs.iter().any(|i| i.keyword == "ARG");
                if *no_cache || (uses_args && !docker) {
                    a.push(s("--no-cache"));
                }
                a.push(ctx.display().to_string());
                (a, self.build_timeout, Some(tag.clone()))
            }
            Op::Run(r) => {
                self.counter += 1;
                let name = match &r.name {
                    Some(n) => self.container(n),
                    None => self.container(&format!("run{}", self.counter)),
                };
                let image = self.image(&r.image)?;
                let mut a = vec![
                    s("run"),
                    s("--name"),
                    name,
                    s("--pull=never"),
                    s("--memory=512m"),
                    s("--memory-swap=512m"),
                    s("--pids-limit=128"),
                    s("--cpus=1"),
                    s("--cap-drop=ALL"),
                    s("--security-opt=no-new-privileges"),
                    format!("--label={}", self.label()),
                ];
                for c in &r.cap_add {
                    a.push(format!("--cap-add={c}"));
                }
                if r.read_only {
                    a.push(s("--read-only"));
                }
                if !docker {
                    // O temporizador do Podman cria unidades systemd na sessão; o passo corre o teste quando o pede.
                    a.push(s("--health-interval=disable"));
                } else if r.detach {
                    // O Docker não tem `healthcheck run`: o estado (`State.Health`) só o muda o daemon, nas suas
                    // sondas. De segundo a segundo, o estado acompanha o teste que a IDE corre quando o passo o pede.
                    a.push(s("--health-interval=1s"));
                }
                a.push(match &r.network {
                    Network::None => s("--network=none"),
                    Network::Container(c) => format!("--network=container:{}", self.container(c)),
                });
                if r.detach {
                    a.push(s("-d"));
                }
                if r.rm {
                    a.push(s("--rm"));
                }
                for (k, v) in &r.env {
                    a.extend([s("-e"), format!("{k}={v}")]);
                }
                for (vol, path, ro) in &r.volumes {
                    a.extend([
                        s("-v"),
                        format!(
                            "{}:{path}{}",
                            self.container(vol),
                            if *ro { ":ro" } else { "" }
                        ),
                    ]);
                }
                for (img, path) in &r.image_mounts {
                    let i = self.image(img)?;
                    a.extend([s("--mount"), format!("type=image,source={i},target={path}")]);
                }
                for t in &r.tmpfs {
                    a.extend([s("--tmpfs"), format!("{t}:rw,size=64m")]);
                }
                if let Some(u) = &r.user {
                    a.extend([s("--user"), u.clone()]);
                }
                if let Some(w) = &r.workdir {
                    a.extend([s("--workdir"), w.clone()]);
                }
                if let Some(e) = &r.entrypoint {
                    a.push(format!("--entrypoint={e}"));
                }
                a.push(image);
                a.extend(r.args.iter().cloned());
                (a, COMMAND_TIMEOUT, None)
            }
            Op::VolumeCreate { name } => (
                vec![
                    s("volume"),
                    s("create"),
                    s("--label"),
                    self.label(),
                    self.container(name),
                ],
                COMMAND_TIMEOUT,
                None,
            ),
            Op::Exec {
                name,
                user,
                workdir,
                env,
                args,
            } => {
                let mut a = vec![s("exec")];
                if let Some(u) = user {
                    a.extend([s("--user"), u.clone()]);
                }
                if let Some(w) = workdir {
                    a.extend([s("--workdir"), w.clone()]);
                }
                for (k, v) in env {
                    a.extend([s("-e"), format!("{k}={v}")]);
                }
                a.push(self.container(name));
                a.extend(args.iter().cloned());
                (a, COMMAND_TIMEOUT, None)
            }
            Op::Healthcheck { name } => (
                vec![s("healthcheck"), s("run"), self.container(name)],
                COMMAND_TIMEOUT,
                None,
            ),
            Op::ImageInspect { image } => (
                vec![s("image"), s("inspect"), self.image(image)?],
                COMMAND_TIMEOUT,
                None,
            ),
            Op::Inspect { name } => (
                vec![s("container"), s("inspect"), self.container(name)],
                COMMAND_TIMEOUT,
                None,
            ),
            Op::History { image } => (
                vec![s("history"), self.image(image)?],
                COMMAND_TIMEOUT,
                None,
            ),
            Op::Logs { name } => (vec![s("logs"), self.container(name)], COMMAND_TIMEOUT, None),
            Op::Stop { name, timeout } => (
                vec![
                    s("stop"),
                    s("-t"),
                    timeout.to_string(),
                    self.container(name),
                ],
                COMMAND_TIMEOUT,
                None,
            ),
        })
    }

    /// O Containerfile com cada imagem do curso escrita pelo digest (`FROM alpine:3.24.4` →
    /// `FROM docker.io/library/alpine:3.24.4@sha256:…`, o mesmo nos `--from=`). As fases e o resto ficam iguais.
    fn pin_bases(&self, text: &str, instrs: &[tutor_core::containerfile::Instruction]) -> String {
        let lines: BTreeMap<usize, &str> = instrs
            .iter()
            .filter(|i| matches!(i.keyword.as_str(), "FROM" | "COPY" | "RUN"))
            .map(|i| (i.line as usize, i.keyword.as_str()))
            .collect();
        text.split_inclusive('\n')
            .enumerate()
            .map(|(n, line)| {
                let Some(keyword) = lines.get(&(n + 1)) else {
                    return line.to_string();
                };
                // No `FROM`, a primeira palavra depois da instrução; o valor de um `--from=` e o `from=` de um
                // `RUN --mount=`. O texto de um comando nunca muda.
                let pin = |img: &str| {
                    self.images
                        .iter()
                        .find(|i| i.matches(img))
                        .map(|i| i.line())
                };
                let mut words = 0;
                line.split_inclusive(char::is_whitespace)
                    .map(|tok| {
                        let word = tok.trim_end();
                        let space = &tok[word.len()..];
                        if !word.is_empty() {
                            words += 1;
                        }
                        let new = if *keyword == "FROM" && words == 2 {
                            pin(word)
                        } else if let Some(v) = word.strip_prefix("--from=") {
                            pin(v).map(|l| format!("--from={l}"))
                        } else if *keyword == "RUN" && word.starts_with("--mount=") {
                            let parts: Vec<String> = word
                                .split(',')
                                .map(|part| match part.strip_prefix("from=").and_then(pin) {
                                    Some(l) => format!("from={l}"),
                                    None => {
                                        match part.strip_prefix("--mount=from=").and_then(pin) {
                                            Some(l) => format!("--mount=from={l}"),
                                            None => part.to_string(),
                                        }
                                    }
                                })
                                .collect();
                            Some(parts.join(","))
                        } else {
                            None
                        };
                        match new {
                            Some(w) => format!("{w}{space}"),
                            None => tok.to_string(),
                        }
                    })
                    .collect::<String>()
            })
            .collect()
    }

    /// `healthcheck run` no Docker, que não o tem: o teste do contentor (o da imagem, se o `run` não o mudou) por
    /// `exec`, com a resposta do Podman (`healthy`/`unhealthy`).
    fn docker_healthcheck(&self, name: &str) -> Output {
        let c = self.container(name);
        let inspect = exec(
            &self.rt,
            &[
                "inspect".into(),
                "--format".into(),
                "{{json .Config.Healthcheck}}".into(),
                c.clone(),
            ],
            COMMAND_TIMEOUT,
        );
        if !inspect.ok {
            return inspect;
        }
        let test: Vec<String> = serde_json::from_str::<serde_json::Value>(inspect.stdout.trim())
            .ok()
            .and_then(|v| v.get("Test").cloned())
            .and_then(|t| serde_json::from_value(t).ok())
            .unwrap_or_default();
        let argv: Vec<String> = match test.split_first() {
            Some((k, rest)) if k == "CMD" && !rest.is_empty() => rest.to_vec(),
            Some((k, rest)) if k == "CMD-SHELL" && rest.len() == 1 => {
                vec!["/bin/sh".into(), "-c".into(), rest[0].clone()]
            }
            _ => {
                return Output {
                    ok: false,
                    stdout: String::new(),
                    stderr: format!("Error: container {c} has no defined healthcheck\n"),
                    timed_out: false,
                }
            }
        };
        let mut args = vec!["exec".to_string(), c.clone()];
        args.extend(argv);
        let out = exec(&self.rt, &args, COMMAND_TIMEOUT);
        if out.ok {
            // Como o Podman, que grava o resultado: espera que a sonda do daemon o veja (no máximo 15 s).
            let until = Instant::now() + Duration::from_secs(15);
            while Instant::now() < until {
                let st = exec(
                    &self.rt,
                    &[
                        "inspect".into(),
                        "--format".into(),
                        "{{if .State.Health}}{{.State.Health.Status}}{{end}}".into(),
                        c.clone(),
                    ],
                    COMMAND_TIMEOUT,
                );
                if !st.ok || st.stdout.trim() == "healthy" {
                    break;
                }
                std::thread::sleep(Duration::from_millis(250));
            }
        }
        Output {
            ok: out.ok,
            stdout: if out.ok {
                "healthy\n".into()
            } else {
                "unhealthy\n".into()
            },
            stderr: String::new(),
            timed_out: out.timed_out,
        }
    }

    /// Apaga tudo o que a corrida criou: contentores, volumes e imagens com a etiqueta, e as tags da corrida.
    pub fn clean(&self) {
        let label = format!("label={}", self.label());
        let list = |args: &[&str]| -> Vec<String> {
            let a: Vec<String> = args.iter().map(|s| s.to_string()).collect();
            exec(&self.rt, &a, COMMAND_TIMEOUT)
                .stdout
                .split_whitespace()
                .map(String::from)
                .collect()
        };
        let containers = list(&["ps", "-a", "-q", "--filter", &label]);
        if !containers.is_empty() {
            let mut a = vec!["rm".to_string(), "-f".into()];
            a.extend(containers);
            let _ = exec(&self.rt, &a, COMMAND_TIMEOUT);
        }
        let volumes = list(&["volume", "ls", "-q", "--filter", &label]);
        if !volumes.is_empty() {
            let mut a = vec!["volume".to_string(), "rm".into(), "-f".into()];
            a.extend(volumes);
            let _ = exec(&self.rt, &a, COMMAND_TIMEOUT);
        }
        // Primeiro as tags (uma imagem com duas tags não sai pelo id), depois o que sobrar com a etiqueta.
        let tags: Vec<String> = self.built.iter().map(|t| self.image_of_tag(t)).collect();
        if !tags.is_empty() {
            let mut a = vec!["image".to_string(), "rm".into(), "-f".into()];
            a.extend(tags);
            let _ = exec(&self.rt, &a, COMMAND_TIMEOUT);
        }
        let images = list(&["image", "ls", "-q", "--filter", &label]);
        if !images.is_empty() {
            let mut a = vec!["image".to_string(), "rm".into(), "-f".into()];
            a.extend(images);
            let _ = exec(&self.rt, &a, COMMAND_TIMEOUT);
        }
        let _ = std::fs::remove_dir_all(&self.scratch);
    }
}

impl Drop for Practice {
    fn drop(&mut self) {
        self.clean();
    }
}

/// Puxa uma imagem de prática pelo digest (só na preparação, aprovada). Devolve se correu bem e a saída.
pub(crate) fn pull(rt: &Runtime, img: &ImageRef, timeout: Duration) -> (bool, String) {
    let out = exec(rt, &["pull".into(), img.pinned()], timeout);
    let mut text = format!("{}{}", out.stdout, out.stderr);
    if out.timed_out {
        text.push_str(&format!(
            "the pull took longer than {} s and was stopped\n",
            timeout.as_secs()
        ));
    }
    (out.ok && present(rt, img), text)
}

/// O `image inspect` com o health check nos dois sítios: o Docker põe-no em `Config.Healthcheck`, o Podman no topo
/// (`Healthcheck`). Uma verificação escrita para um vale nos dois motores. Uma saída que não é JSON fica igual.
fn both_healthchecks(stdout: &str) -> String {
    let Ok(mut v) = serde_json::from_str::<serde_json::Value>(stdout) else {
        return stdout.to_string();
    };
    let Some(items) = v.as_array_mut() else {
        return stdout.to_string();
    };
    for item in items.iter_mut() {
        let Some(obj) = item.as_object_mut() else {
            continue;
        };
        let top = obj.get("Healthcheck").filter(|h| !h.is_null()).cloned();
        let inner = obj
            .get("Config")
            .and_then(|c| c.get("Healthcheck"))
            .filter(|h| !h.is_null())
            .cloned();
        match (top, inner) {
            (None, Some(h)) => {
                obj.insert("Healthcheck".into(), h);
            }
            (Some(h), None) => {
                if let Some(cfg) = obj.get_mut("Config").and_then(|c| c.as_object_mut()) {
                    cfg.insert("Healthcheck".into(), h);
                }
            }
            _ => {}
        }
    }
    serde_json::to_string_pretty(&v).unwrap_or_else(|_| stdout.to_string())
}

/// A imagem do curso está no motor com o digest fixado?
pub(crate) fn present(rt: &Runtime, img: &ImageRef) -> bool {
    let out = exec(
        rt,
        &[
            "image".into(),
            "inspect".into(),
            "--format".into(),
            "{{range .RepoDigests}}{{.}} {{end}}".into(),
            img.pinned(),
        ],
        COMMAND_TIMEOUT,
    );
    out.ok
        && out
            .stdout
            .split_whitespace()
            .any(|d| d.ends_with(&img.digest))
}

fn run_id() -> String {
    use std::sync::atomic::{AtomicU32, Ordering};
    static N: AtomicU32 = AtomicU32::new(0);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let mut h = sha2::Sha256::new();
    use sha2::Digest;
    h.update(format!(
        "{}-{}-{nanos}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    ));
    let d = h.finalize();
    d.iter().take(5).map(|b| format!("{b:02x}")).collect()
}

/// O resultado de um comando no motor.
#[derive(Debug, Clone, Default)]
struct Output {
    ok: bool,
    stdout: String,
    stderr: String,
    timed_out: bool,
}

/// Corre `args` no motor, no seu grupo de processos, morto passado `timeout`.
fn exec(rt: &Runtime, args: &[String], timeout: Duration) -> Output {
    let mut cmd = rt.command();
    cmd.args(args).stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut cmd, 0);
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            return Output {
                stderr: format!("cannot start {}: {e}", rt.name),
                ..Output::default()
            }
        }
    };
    let pipe = |p: Option<Box<dyn Read + Send>>| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            if let Some(mut p) = p {
                let _ = p.by_ref().take(MAX_OUTPUT as u64).read_to_end(&mut buf);
                // O resto lê-se e deita-se fora: um processo com o pipe cheio não acaba.
                let _ = std::io::copy(&mut p, &mut std::io::sink());
            }
            String::from_utf8_lossy(&buf).into_owned()
        })
    };
    let out = pipe(
        child
            .stdout
            .take()
            .map(|p| Box::new(p) as Box<dyn Read + Send>),
    );
    let err = pipe(
        child
            .stderr
            .take()
            .map(|p| Box::new(p) as Box<dyn Read + Send>),
    );
    let started = Instant::now();
    let (ok, timed_out) = loop {
        match child.try_wait() {
            Ok(Some(st)) => break (st.success(), false),
            Ok(None) if started.elapsed() > timeout => {
                #[cfg(unix)]
                // SAFETY: o grupo que este processo criou para o filho, ainda por recolher.
                unsafe {
                    libc::kill(-(child.id() as libc::pid_t), libc::SIGKILL);
                }
                let _ = child.kill();
                let _ = child.wait();
                break (false, true);
            }
            Ok(None) => std::thread::sleep(Duration::from_millis(20)),
            Err(_) => break (false, false),
        }
    };
    let join = |h: std::thread::JoinHandle<String>| {
        let until = Instant::now() + Duration::from_secs(3);
        while !h.is_finished() && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(20));
        }
        if h.is_finished() {
            h.join().unwrap_or_default()
        } else {
            String::new()
        }
    };
    Output {
        ok,
        stdout: join(out),
        stderr: join(err),
        timed_out,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn practice(images: Vec<ImageRef>) -> Practice {
        Practice {
            rt: Runtime {
                name: "docker".into(),
                program: PathBuf::from("/nonexistent/docker"),
                env: Default::default(),
            },
            images,
            id: "abc".into(),
            scratch: std::env::temp_dir().join("dxtutor-practice-test-none"),
            build_timeout: COMMAND_TIMEOUT,
            built: BTreeSet::new(),
            counter: 0,
            run: 0,
        }
    }

    fn alpine() -> ImageRef {
        tutor_core::build::image_reference(
            "docker.io/library/alpine:3.24.4@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf",
        )
        .unwrap()
    }

    #[test]
    fn the_bases_are_pinned_and_the_stages_stay() {
        let p = practice(vec![alpine()]);
        let text = "FROM alpine:3.24.4 AS base\nRUN echo alpine:3.24.4\nFROM base\nCOPY --from=alpine:3.24.4 /etc/os-release /x\n";
        let instrs = tutor_core::containerfile::parse(text).unwrap();
        let out = p.pin_bases(text, &instrs);
        let line = alpine().line();
        assert_eq!(
            out,
            format!("FROM {line} AS base\nRUN echo alpine:3.24.4\nFROM base\nCOPY --from={line} /etc/os-release /x\n")
        );
    }

    #[test]
    fn a_refused_command_is_a_refused_reply() {
        let mut p = practice(vec![alpine()]);
        let call = EngineCall {
            id: 7,
            argv: vec![
                "docker".into(),
                "run".into(),
                "--privileged".into(),
                "alpine:3.24.4".into(),
            ],
            files: BTreeMap::new(),
            images: vec![],
            namespace: None,
            run: 0,
        };
        let r = p.answer(&call);
        assert_eq!(r.id, 7);
        assert!(r.refused.is_some(), "{r:?}");
        let call = EngineCall {
            id: 8,
            argv: vec![
                "docker".into(),
                "run".into(),
                "--rm".into(),
                "evil:latest".into(),
            ],
            files: BTreeMap::new(),
            images: vec![],
            namespace: None,
            run: 0,
        };
        assert!(p
            .answer(&call)
            .refused
            .unwrap()
            .contains("not one of the course's images"));
    }

    #[test]
    fn the_healthcheck_is_in_both_places_of_an_image_inspect() {
        let hc = serde_json::json!({"Test": ["CMD-SHELL", "true"], "Interval": 30000000000u64});
        let docker = serde_json::json!([{"Config": {"Healthcheck": hc}}]).to_string();
        let podman = serde_json::json!([{"Config": {}, "Healthcheck": hc}]).to_string();
        for raw in [docker, podman] {
            let v: serde_json::Value = serde_json::from_str(&both_healthchecks(&raw)).unwrap();
            assert_eq!(v[0]["Healthcheck"], hc);
            assert_eq!(v[0]["Config"]["Healthcheck"], hc);
        }
        assert_eq!(both_healthchecks("not json"), "not json");
    }

    #[test]
    fn a_run_is_hardened() {
        let mut p = practice(vec![alpine()]);
        let cmd = tutor_core::podcmd::parse(
            &["docker", "run", "--rm", "alpine:3.24.4", "true"].map(String::from),
        )
        .unwrap();
        let (a, _, _) = p.translate(&cmd, &BTreeMap::new()).unwrap();
        for f in [
            "--pull=never",
            "--network=none",
            "--cap-drop=ALL",
            "--security-opt=no-new-privileges",
            "--memory=512m",
            "--pids-limit=128",
            "--label=io.dxtutor.practice=abc",
        ] {
            assert!(a.contains(&f.to_string()), "{f} missing in {a:?}");
        }
        assert!(a.contains(&alpine().line()));
    }
}
