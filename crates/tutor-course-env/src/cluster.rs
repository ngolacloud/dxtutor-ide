//! O cluster de prática dos passos ao vivo (ADR-0008): um cluster Kubernetes do delonix nesta máquina (`delonix
//! cluster create`, modo kind, sem Docker), servido pela IDE. O avaliador corre no devcontainer do curso, SEM cluster;
//! cada `kubectl` de um passo ao vivo chega aqui como um [`EngineCall`] com o namespace da avaliação, e a IDE decide,
//! sem confiar no pedido:
//!
//! - a forma do comando e o namespace ([`tutor_core::livecheck::cluster_call`]: só a arrumação dos namespaces da
//!   avaliação, criados por ela, e a gramática dos `[[live]]`);
//! - num `apply -f`, o manifesto outra vez ([`tutor_core::livecheck::manifest_problems`]) com as imagens do curso
//!   INSTALADO (as do pedido não contam);
//! - o kubeconfig, o contexto e o ambiente são dela: o `~/.kube/config` do utilizador nunca é lido nem escrito.
//!
//! O estado é todo da IDE: [`Host::dir`] tem o `DELONIX_ROOT` (o armazenamento do delonix, só deste cluster), o
//! kubeconfig, a `HOME` do `kubectl` e o registo das imagens carregadas. O cluster nasce na primeira avaliação ao vivo
//! (≈4 min), recomeça se estava parado (1–3 min até a API responder), pára ao fim de [`IDLE`] sem uso ([`Host::stop_if_idle`]) e só sai
//! com «Delete cluster» ([`Host::delete`]). Nunca se puxa nada a avaliar: as imagens (o nó e as dos passos) vêm de
//! «Prepare course» ([`Host::pull`]), puxadas pela tag e conferidas pelo digest (ngolacloud/delonix#1081).

use std::collections::{BTreeSet, HashMap};
use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant, SystemTime};

use tutor_core::grade::{codes, EngineCall, EngineReply};
use tutor_core::livecheck::{self, ClusterCall, LiveCommand};
use tutor_core::ImageRef;

/// O nome do cluster (prefixo dos nós; o contexto é `delonix-<nome>`).
pub const NAME: &str = "dxtutor-practice";
/// A pasta do estado do cluster, em vez de `<dados>/dxtutor/practice-cluster`.
pub const DIR_ENV: &str = "DXTUTOR_PRACTICE_CLUSTER_DIR";
/// A imagem do nó: a do kind v0.33.0 para o Kubernetes v1.36.4, fixada pelo digest que a release publica.
pub const NODE_IMAGE: &str = "docker.io/kindest/node:v1.36.4@sha256:099e049362a1526b2db71494e1947aae99bd16290d7c895f2b7ea312e3cbfaed";
/// Sem uso durante este tempo, o cluster pára (o estado fica: recomeça mais depressa do que nasce).
pub const IDLE: Duration = Duration::from_secs(20 * 60);
/// Criar o cluster (o `kubeadm` dentro do nó; medido: 221–257 s numa máquina carregada).
const CREATE_TIMEOUT: Duration = Duration::from_secs(15 * 60);
/// Recomeçar, parar, carregar uma imagem, ler o estado.
const QUICK: Duration = Duration::from_secs(180);
/// Esperar que o servidor da API responda depois de o cluster recomeçar.
const READY_TIMEOUT: Duration = Duration::from_secs(120);
/// Puxar uma imagem (só na preparação).
const PULL_TIMEOUT: Duration = Duration::from_secs(15 * 60);
/// Quanto a saída de um comando pode ter.
const MAX_OUTPUT: usize = 256 * 1024;

/// O que falta à máquina para os passos ao vivo, em palavras para o humano.
pub const NO_DELONIX: &str = "the live steps run in a practice Kubernetes cluster that dxtutor creates with Delonix on this machine: install Delonix 0.2 or newer (https://ngolacloud.github.io/delonix/) and open the course again";

/// O delonix e o kubectl desta máquina, e a pasta do estado do cluster.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Host {
    pub delonix: PathBuf,
    pub kubectl: PathBuf,
    /// O estado do cluster: `delonix/` (o `DELONIX_ROOT`), `kubeconfig`, `home/`, `loaded`, `used`, `lock`.
    pub dir: PathBuf,
    /// O ambiente com que os programas correm (na IDE, o da shell de login).
    pub env: HashMap<String, String>,
}

/// O estado do cluster.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum State {
    Missing,
    Stopped,
    Up,
}

impl State {
    pub fn as_str(self) -> &'static str {
        match self {
            State::Missing => "missing",
            State::Stopped => "stopped",
            State::Up => "up",
        }
    }
}

/// A pasta omissa do estado do cluster.
pub fn default_dir(env: &HashMap<String, String>) -> Option<PathBuf> {
    if let Some(d) = env
        .get(DIR_ENV)
        .cloned()
        .or_else(|| std::env::var(DIR_ENV).ok())
        .filter(|d| !d.is_empty())
    {
        return Some(PathBuf::from(d));
    }
    let data = env
        .get("XDG_DATA_HOME")
        .filter(|d| !d.is_empty())
        .map(PathBuf::from)
        .or_else(|| {
            env.get("HOME")
                .filter(|h| !h.is_empty())
                .map(|h| Path::new(h).join(".local/share"))
        })?;
    Some(data.join("dxtutor").join("practice-cluster"))
}

fn on_path(name: &str, env: &HashMap<String, String>) -> Option<PathBuf> {
    let path = env.get("PATH").cloned().unwrap_or_default();
    std::env::split_paths(&path)
        .map(|d| d.join(name))
        .find(|c| c.is_file())
}

impl Host {
    /// O delonix e o kubectl da PATH de `env`, com o estado em `dir` (ou [`default_dir`]). `Err` diz o que instalar.
    pub fn detect(env: &HashMap<String, String>, dir: Option<PathBuf>) -> Result<Host, String> {
        let delonix = on_path("delonix", env).ok_or_else(|| NO_DELONIX.to_string())?;
        let kubectl = on_path("kubectl", env).ok_or_else(|| {
            "the live steps talk to the practice cluster with kubectl: install kubectl v1.36 (https://kubernetes.io/docs/tasks/tools/) and open the course again".to_string()
        })?;
        let dir = dir
            .or_else(|| default_dir(env))
            .ok_or_else(|| "no folder for the practice cluster (HOME is not set)".to_string())?;
        Ok(Host {
            delonix,
            kubectl,
            dir,
            env: env.clone(),
        })
    }

    /// O `DELONIX_ROOT` do cluster.
    pub fn root(&self) -> PathBuf {
        self.dir.join("delonix")
    }

    /// O kubeconfig do cluster (só dele; o delonix escreve lá o contexto).
    pub fn kubeconfig(&self) -> PathBuf {
        self.dir.join("kubeconfig")
    }

    /// O contexto do cluster no [`Host::kubeconfig`].
    pub fn context(&self) -> String {
        format!("delonix-{NAME}")
    }

    fn prepare_dirs(&self) -> Result<(), String> {
        for d in [self.dir.clone(), self.root(), self.dir.join("home")] {
            std::fs::create_dir_all(&d).map_err(|e| format!("{}: {e}", d.display()))?;
        }
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&self.dir, std::fs::Permissions::from_mode(0o700));
        }
        Ok(())
    }

    /// O ambiente de cada programa: o da IDE, com o estado do cluster por cima (o `~/.kube/config` nunca é tocado).
    fn command(&self, program: &Path) -> Command {
        let mut c = Command::new(program);
        c.env_clear().envs(&self.env);
        c.env("DELONIX_ROOT", self.root())
            .env("KUBECONFIG", self.kubeconfig());
        c.stdin(Stdio::null());
        c
    }

    fn delonix(&self, args: &[&str], timeout: Duration) -> Output {
        let mut c = self.command(&self.delonix);
        c.args(args);
        exec(c, timeout)
    }

    /// Os comandos que «Prepare course» acrescenta para as imagens do cluster (o diálogo mostra-os).
    pub fn plan(&self, images: &[ImageRef]) -> Vec<String> {
        let node = tutor_core::image_reference(NODE_IMAGE).expect("a pinned node image");
        std::iter::once(&node)
            .chain(images)
            .map(|i| {
                format!(
                    "DELONIX_ROOT={} delonix image pull {}",
                    self.root().display(),
                    i.name()
                )
            })
            .collect()
    }

    /// O nó e as imagens do curso estão todos no armazenamento do cluster?
    pub fn prepared(&self, images: &[ImageRef]) -> bool {
        let node = tutor_core::image_reference(NODE_IMAGE).expect("a pinned node image");
        std::iter::once(&node).chain(images).all(|i| self.has(i))
    }

    fn env_prefix(&self) -> String {
        format!(
            "DELONIX_ROOT={} KUBECONFIG={}",
            self.root().display(),
            self.kubeconfig().display()
        )
    }

    /// O que «Start practice cluster» corre (o diálogo mostra-o; só corre se for este): criar o cluster, ou
    /// recomeçá-lo se está parado, e carregar as imagens do curso.
    pub fn start_command(&self, images: &[ImageRef]) -> String {
        std::iter::once(format!(
            "{} delonix cluster create --name {NAME} --image {NODE_IMAGE}  # or `cluster start {NAME}` when it is stopped",
            self.env_prefix()
        ))
        .chain(images.iter().map(|i| {
            format!(
                "{} delonix cluster load {} --name {NAME}",
                self.env_prefix(),
                i.name()
            )
        }))
        .collect::<Vec<_>>()
        .join(" && ")
    }

    /// O que «Delete cluster» corre.
    pub fn delete_command(&self) -> String {
        format!(
            "{} delonix cluster destroy {NAME} --force",
            self.env_prefix()
        )
    }

    /// Quando o cluster pára se ninguém o usar (s desde a época), a partir do último uso.
    pub fn idle_deadline(&self) -> Option<u64> {
        let used = std::fs::metadata(self.dir.join("used"))
            .and_then(|m| m.modified())
            .ok()?;
        Some(
            (used + IDLE)
                .duration_since(SystemTime::UNIX_EPOCH)
                .ok()?
                .as_secs(),
        )
    }

    /// A imagem está no armazenamento do cluster com o digest fixado?
    pub fn has(&self, img: &ImageRef) -> bool {
        let out = self.delonix(&["image", "inspect", &img.name()], QUICK);
        out.ok && out.stdout.contains(&format!("@{}", img.digest))
    }

    /// Puxa uma imagem pela tag e confere o digest (o delonix 0.2 não carrega uma imagem puxada pelo digest:
    /// ngolacloud/delonix#1081). Devolve se ficou e a saída.
    pub fn pull(&self, img: &ImageRef) -> (bool, String) {
        if let Err(e) = self.prepare_dirs() {
            return (false, e);
        }
        let out = self.delonix(&["image", "pull", &img.name()], PULL_TIMEOUT);
        let mut text = format!("{}{}", out.stdout, out.stderr);
        if out.timed_out {
            text.push_str("the pull took too long and was stopped\n");
        }
        if !out.ok {
            return (false, text);
        }
        if !self.has(img) {
            text.push_str(&format!(
                "{} was pulled, but it is not the pinned {}: refused\n",
                img.name(),
                img.digest
            ));
            return (false, text);
        }
        (true, text)
    }

    /// O estado do cluster (pelo `delonix cluster ls -A`).
    pub fn state(&self) -> Result<State, String> {
        if !self.root().is_dir() {
            return Ok(State::Missing);
        }
        let out = self.delonix(&["cluster", "ls", "-A"], QUICK);
        if !out.ok {
            return Err(format!("delonix cluster ls: {}", out.stderr.trim()));
        }
        Ok(state_of(&out.stdout))
    }

    /// Apaga o cluster (o armazenamento das imagens fica: a preparação não se repete). Espera que uma avaliação acabe.
    pub fn delete(&self) -> Result<String, String> {
        if self.state()? == State::Missing {
            return Ok(String::new());
        }
        self.prepare_dirs()?;
        let lock = File::create(self.dir.join("lock")).map_err(|e| e.to_string())?;
        lock.lock()
            .map_err(|e| format!("lock the practice cluster: {e}"))?;
        let out = self.delonix(&["cluster", "destroy", NAME, "--force"], QUICK);
        let _ = std::fs::remove_file(self.dir.join("loaded"));
        if out.ok {
            Ok(format!("{}{}", out.stdout, out.stderr))
        } else {
            Err(format!("{}{}", out.stdout, out.stderr))
        }
    }

    /// Pára o cluster se não é usado há [`IDLE`] e ninguém o tem (o reaper da IDE). Devolve se parou.
    pub fn stop_if_idle(&self) -> bool {
        let used = std::fs::metadata(self.dir.join("used"))
            .and_then(|m| m.modified())
            .ok();
        let idle = used
            .and_then(|u| SystemTime::now().duration_since(u).ok())
            .is_none_or(|d| d >= IDLE);
        if !idle || self.state() != Ok(State::Up) {
            return false;
        }
        let Ok(lock) = File::create(self.dir.join("lock")) else {
            return false;
        };
        if lock.try_lock().is_err() {
            return false;
        }
        self.delonix(&["cluster", "stop", NAME], QUICK).ok
    }

    fn touch(&self) {
        let _ = std::fs::write(self.dir.join("used"), b"");
    }
}

/// O estado do cluster na tabela do `delonix cluster ls -A` (`NAME MODE STATE …`).
fn state_of(table: &str) -> State {
    for line in table.lines().skip(1) {
        let cols: Vec<&str> = line.split_whitespace().collect();
        if cols.first() == Some(&NAME) {
            return match cols.get(2) {
                Some(&"up") => State::Up,
                _ => State::Stopped,
            };
        }
    }
    State::Missing
}

/// O cluster de prática de uma avaliação: trancado enquanto dura (outra avaliação espera), criado ou recomeçado no
/// primeiro pedido. Os namespaces que a avaliação criou e não apagou saem no fim ([`Drop`]).
pub struct PracticeCluster {
    host: Host,
    images: Vec<ImageRef>,
    ready: bool,
    namespaces: BTreeSet<String>,
    scratch: PathBuf,
    _lock: Option<File>,
}

impl PracticeCluster {
    /// Abre o cluster com as imagens do curso INSTALADO; espera pela tranca (uma avaliação de cada vez).
    pub fn open(host: Host, images: Vec<ImageRef>) -> Result<PracticeCluster, String> {
        host.prepare_dirs()?;
        let lock = File::create(host.dir.join("lock"))
            .map_err(|e| format!("{}: {e}", host.dir.display()))?;
        lock.lock()
            .map_err(|e| format!("lock the practice cluster: {e}"))?;
        let scratch = std::env::temp_dir().join(format!(
            "dxtutor-cluster-{}-{}",
            std::process::id(),
            SystemTime::now()
                .duration_since(SystemTime::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0)
        ));
        std::fs::create_dir_all(&scratch).map_err(|e| format!("{}: {e}", scratch.display()))?;
        Ok(PracticeCluster {
            host,
            images,
            ready: false,
            namespaces: BTreeSet::new(),
            scratch,
            _lock: Some(lock),
        })
    }

    /// Cria ou recomeça o cluster e carrega as imagens («Start practice cluster»).
    pub fn start(&mut self) -> Result<(), String> {
        self.ensure()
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
        let Some((program, args)) = call.argv.split_first() else {
            return refused("an empty command".into());
        };
        if program != "kubectl" {
            return refused(format!("`{program}` is not a practice cluster command"));
        }
        let what = match livecheck::cluster_call(call.namespace.as_deref(), args, &self.namespaces)
        {
            Ok(w) => w,
            Err(why) => return refused(why),
        };
        // Só um `apply -f` leva um ficheiro: o manifesto, que se verifica outra vez aqui.
        let applied = match &what {
            ClusterCall::Step(LiveCommand::Apply { file }) => Some(file.clone()),
            _ => None,
        };
        let sent: Vec<&String> = call.files.keys().collect();
        match &applied {
            Some(file) if sent != [file] => {
                return refused(format!("`apply -f {file}` sends that file and only it"))
            }
            None if !sent.is_empty() => return refused("only an apply sends a file".into()),
            _ => {}
        }
        if let Some(file) = &applied {
            if let Err(why) = self.write_manifest(file, &call.files[file]) {
                return refused(why);
            }
        }
        if let Err(why) = self.ensure() {
            return refused(why);
        }
        let out = self.kubectl(call.namespace.as_deref(), args, &what);
        if out.ok {
            match &what {
                ClusterCall::CreateNamespace(ns) => {
                    self.namespaces.insert(ns.clone());
                }
                ClusterCall::DeleteNamespace(ns) => {
                    self.namespaces.remove(ns);
                }
                _ => {}
            }
        }
        if let Some(file) = &applied {
            let _ = std::fs::remove_file(self.scratch.join(file));
        }
        EngineReply {
            id: call.id,
            ok: out.ok,
            stdout: out.stdout,
            stderr: out.stderr,
            refused: None,
            timed_out: out.timed_out,
        }
    }

    fn write_manifest(&self, file: &str, text: &str) -> Result<(), String> {
        let docs = tutor_eval::tool_runner::yaml_documents(text)
            .map_err(|e| format!("`{file}` is not valid YAML: {}", e.message))?;
        let problems = livecheck::manifest_problems(file, &docs, &self.images);
        if !problems.is_empty() {
            return Err(problems.join("; "));
        }
        // O nome é um caminho do passo (o `parse_live_command` só deixa nomes relativos e sem `..`).
        let path = self.scratch.join(file);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        std::fs::write(&path, text).map_err(|e| e.to_string())
    }

    /// O cluster a correr, com as imagens do curso carregadas. `Err` começa pelo código que o avaliador reconhece.
    fn ensure(&mut self) -> Result<(), String> {
        if self.ready {
            return Ok(());
        }
        let node = tutor_core::image_reference(NODE_IMAGE).expect("a pinned node image");
        let missing: Vec<String> = std::iter::once(&node)
            .chain(&self.images)
            .filter(|i| !self.host.has(i))
            .map(ImageRef::line)
            .collect();
        if !missing.is_empty() {
            return Err(format!(
                "{}: the practice cluster's images are not prepared: {}. Grading never pulls images: use «Prepare course».",
                codes::COURSE_NOT_PREPARED,
                missing.join(", ")
            ));
        }
        let unavailable = |what: &str, out: &Output| {
            format!(
                "{}: {what}: {}",
                codes::LIVE_UNAVAILABLE,
                tail(&format!("{}{}", out.stdout, out.stderr), 30)
            )
        };
        match self
            .host
            .state()
            .map_err(|e| format!("{}: {e}", codes::LIVE_UNAVAILABLE))?
        {
            State::Up => {}
            State::Stopped => {
                let out = self.host.delonix(&["cluster", "start", NAME], QUICK);
                if !out.ok {
                    return Err(unavailable("could not start the practice cluster", &out));
                }
            }
            State::Missing => {
                let _ = std::fs::remove_file(self.host.dir.join("loaded"));
                let out = self.host.delonix(
                    &["cluster", "create", "--name", NAME, "--image", NODE_IMAGE],
                    CREATE_TIMEOUT,
                );
                if !out.ok {
                    return Err(unavailable("could not create the practice cluster", &out));
                }
            }
        }
        // Um cluster que acabou de recomeçar ainda não responde (medido: «Unable to connect to the server: EOF» no
        // primeiro pedido); espera-se pelo `/readyz` do servidor da API.
        self.wait_ready()
            .map_err(|out| unavailable("the practice cluster's API server is not ready", &out))?;
        let loaded_file = self.host.dir.join("loaded");
        let mut loaded: BTreeSet<String> = std::fs::read_to_string(&loaded_file)
            .unwrap_or_default()
            .lines()
            .map(str::to_string)
            .collect();
        for img in &self.images {
            if loaded.contains(&img.line()) {
                continue;
            }
            let out = self
                .host
                .delonix(&["cluster", "load", &img.name(), "--name", NAME], QUICK);
            if !out.ok {
                return Err(unavailable(
                    &format!("could not load {} into the practice cluster", img.name()),
                    &out,
                ));
            }
            loaded.insert(img.line());
            let _ = std::fs::write(
                &loaded_file,
                loaded.iter().map(|l| format!("{l}\n")).collect::<String>(),
            );
        }
        self.ready = true;
        Ok(())
    }

    /// Espera até [`READY_TIMEOUT`] que o servidor da API diga `ok` no `/readyz`.
    fn wait_ready(&self) -> Result<(), Output> {
        let deadline = Instant::now() + READY_TIMEOUT;
        let args = ["get", "--raw", "/readyz"].map(String::from);
        loop {
            let out = self.kubectl(None, &args, &ClusterCall::Cleanup);
            if out.ok && out.stdout.trim() == "ok" {
                return Ok(());
            }
            if Instant::now() >= deadline {
                return Err(out);
            }
            std::thread::sleep(Duration::from_secs(2));
        }
    }

    fn kubectl(&self, namespace: Option<&str>, args: &[String], what: &ClusterCall) -> Output {
        let mut c = self.host.command(&self.host.kubectl);
        // O `kubectl` guarda a cache de descoberta na HOME: a do cluster, nunca a do utilizador.
        c.env("HOME", self.host.dir.join("home"));
        c.arg("--kubeconfig")
            .arg(self.host.kubeconfig())
            .arg("--context")
            .arg(self.host.context());
        if let Some(ns) = namespace {
            c.args(["-n", ns]);
        }
        c.args(args).current_dir(&self.scratch);
        exec(c, Duration::from_secs(what.timeout_secs()))
    }
}

impl Drop for PracticeCluster {
    fn drop(&mut self) {
        if self.ready {
            for ns in std::mem::take(&mut self.namespaces) {
                let args = ["delete", "namespace", &ns, "--wait=false"].map(String::from);
                let _ = self.kubectl(None, &args, &ClusterCall::DeleteNamespace(ns.clone()));
            }
            self.host.touch();
        }
        let _ = std::fs::remove_dir_all(&self.scratch);
    }
}

/// O resultado de um comando.
#[derive(Debug, Clone, Default)]
struct Output {
    ok: bool,
    stdout: String,
    stderr: String,
    timed_out: bool,
}

/// Corre `cmd` no seu grupo de processos, morto passado `timeout`.
fn exec(mut cmd: Command, timeout: Duration) -> Output {
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut cmd, 0);
    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            return Output {
                stderr: format!("cannot start {}: {e}", cmd.get_program().to_string_lossy()),
                ..Output::default()
            }
        }
    };
    let pipe = |p: Option<Box<dyn Read + Send>>| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            if let Some(mut p) = p {
                let _ = p.by_ref().take(MAX_OUTPUT as u64).read_to_end(&mut buf);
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
    let mut stderr = join(err);
    if timed_out {
        stderr.push_str(&format!(
            "\n[dxtutor] stopped after {} s",
            timeout.as_secs()
        ));
    }
    Output {
        ok,
        stdout: join(out),
        stderr,
        timed_out,
    }
}

fn tail(s: &str, lines: usize) -> String {
    let all: Vec<&str> = s.lines().collect();
    all[all.len().saturating_sub(lines)..].join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn host(dir: &Path) -> Host {
        Host {
            delonix: PathBuf::from("/nonexistent/delonix"),
            kubectl: PathBuf::from("/nonexistent/kubectl"),
            dir: dir.to_path_buf(),
            env: HashMap::new(),
        }
    }

    fn nginx() -> ImageRef {
        tutor_core::image_reference("docker.io/library/nginx:1.27.5-alpine@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10").unwrap()
    }

    fn call(id: u32, ns: Option<&str>, argv: &[&str], files: &[(&str, &str)]) -> EngineCall {
        EngineCall {
            id,
            argv: argv.iter().map(|a| a.to_string()).collect(),
            files: files
                .iter()
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect(),
            images: vec![],
            namespace: ns.map(str::to_string),
            run: 0,
        }
    }

    #[test]
    fn the_state_is_read_from_the_cluster_table() {
        let table = "NAME        MODE   STATE   CONTROL-PLANES\nother   kind   up   1\n";
        assert_eq!(state_of(table), State::Missing);
        assert_eq!(
            state_of(&format!("{table}{NAME}   kind   up   1\n")),
            State::Up
        );
        assert_eq!(
            state_of(&format!("{table}{NAME}   kind   stopped   1\n")),
            State::Stopped
        );
    }

    #[test]
    fn calls_are_refused_before_the_cluster_is_touched() {
        let tmp = tempfile::tempdir().unwrap();
        let mut c = PracticeCluster::open(host(tmp.path()), vec![nginx()]).unwrap();
        let ns = "dxt-k8s-p12-a1b2c3";
        // Nada que não seja kubectl, nada fora dos namespaces da avaliação.
        for (n, nsp, argv) in [
            (1, None, &["podman", "ps"][..]),
            (2, None, &["kubectl", "get", "nodes"][..]),
            (3, Some(ns), &["kubectl", "get", "pods", "-o", "json"][..]),
            (
                4,
                None,
                &[
                    "kubectl",
                    "delete",
                    "namespace",
                    "kube-system",
                    "--wait=false",
                ][..],
            ),
        ] {
            let r = c.answer(&call(n, nsp, argv, &[]));
            assert_eq!(r.id, n);
            assert!(r.refused.is_some(), "{argv:?}: {r:?}");
        }
        // O namespace passa a ser da avaliação só quando o cluster o criou; até lá, nada corre nele.
        c.namespaces.insert(ns.to_string());
        let bad = "apiVersion: v1\nkind: Pod\nmetadata: {name: p}\nspec:\n  containers:\n  - {name: c, image: 'evil:latest'}\n";
        let r = c.answer(&call(
            5,
            Some(ns),
            &["kubectl", "apply", "-f", "pod.yaml"],
            &[("pod.yaml", bad)],
        ));
        assert!(
            r.refused.as_deref().unwrap().contains("evil:latest"),
            "{r:?}"
        );
        let r = c.answer(&call(
            6,
            Some(ns),
            &["kubectl", "apply", "-f", "pod.yaml"],
            &[("other.yaml", bad)],
        ));
        assert!(r.refused.is_some(), "{r:?}");
        let r = c.answer(&call(
            7,
            Some(ns),
            &["kubectl", "get", "pods", "-o", "json"],
            &[("x.yaml", "a: 1")],
        ));
        assert!(r.refused.is_some(), "{r:?}");
        // Um manifesto bom passa a verificação e chega ao cluster, que (sem delonix) não está preparado.
        let good = "apiVersion: v1\nkind: Pod\nmetadata: {name: p}\nspec:\n  containers:\n  - {name: c, image: 'nginx:1.27.5-alpine'}\n";
        let r = c.answer(&call(
            8,
            Some(ns),
            &["kubectl", "apply", "-f", "pod.yaml"],
            &[("pod.yaml", good)],
        ));
        assert!(
            r.refused
                .as_deref()
                .unwrap()
                .starts_with(codes::COURSE_NOT_PREPARED),
            "{r:?}"
        );
        c.namespaces.clear();
    }

    #[test]
    fn the_plan_pulls_the_node_and_the_course_images_into_the_clusters_own_store() {
        let h = host(Path::new("/data/pc"));
        let plan = h.plan(&[nginx()]);
        assert_eq!(
            plan,
            [
                "DELONIX_ROOT=/data/pc/delonix delonix image pull docker.io/kindest/node:v1.36.4",
                "DELONIX_ROOT=/data/pc/delonix delonix image pull docker.io/library/nginx:1.27.5-alpine",
            ]
        );
    }

    #[test]
    fn the_state_folder_is_the_ides_own() {
        let env: HashMap<String, String> = [("HOME".to_string(), "/home/u".to_string())].into();
        assert_eq!(
            default_dir(&env),
            Some(PathBuf::from(
                "/home/u/.local/share/dxtutor/practice-cluster"
            ))
        );
        let env: HashMap<String, String> = [(DIR_ENV.to_string(), "/x".to_string())].into();
        assert_eq!(default_dir(&env), Some(PathBuf::from("/x")));
    }
}
