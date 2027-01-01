//! O ambiente de contentor de um curso (ADR-0008), para a IDE e para o `dxt`.
//!
//! Um curso instalado cujo repositório traz `.devcontainer/devcontainer.json` avalia-se no SEU contentor e não no
//! processo da IDE:
//!  - **preparar** é construir a imagem do devcontainer (`<runtime> build`), a única ida à rede, com o comando exacto
//!    aprovado no diálogo partilhado ([`plan`] / [`build`]);
//!  - **avaliar** é correr o `dxtutor-grade` dessa imagem com o pedido no stdin ([`grade`]): sem rede, raiz só de
//!    leitura, `/tmp` em memória, sem capacidades, com limites, o curso montado só de leitura em `/dxtutor/course`
//!    e nada da pasta do aluno (os ficheiros vão dentro do pedido);
//!  - **provar** o conteúdo (`dxt plugin test`) é correr lá o `dxtutor-grade --check` ([`check`]), com as mesmas opções.
//!
//! Um curso sem `.devcontainer/` já não se avalia na IDE (F4a): pede para ser instalado outra vez.

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tutor_core::grade::{CheckLine, GradeReport, GradeRequest};
/// Uma imagem que a preparação descarrega, para o diálogo de aprovação (nome, tag e o início do digest).
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Package {
    pub name: String,
    pub version: String,
    /// De onde vem: o digest (`sha256:44cf1793efa7`).
    pub source: String,
    /// A imagem está fixada pelo digest.
    pub pinned: bool,
}

/// Onde o avaliador vê o curso, no contentor (o `tutor_grade::DEFAULT_COURSE_DIR`).
pub const COURSE_MOUNT: &str = "/dxtutor/course";
/// O tempo limite de uma avaliação quando o curso não diz outro (inclui arrancar o contentor).
pub const DEFAULT_TIMEOUT: Duration = Duration::from_secs(300);
/// O prefixo com que se recusa avaliar um curso por preparar (a UI oferece «Prepare course»).
pub const NOT_PREPARED: &str = "COURSE_NOT_PREPARED";

/// Os limites do contentor de uma avaliação.
const MEMORY_MB: u32 = 1024;
/// Até onde um curso a pode pedir (`hostRequirements.memory` do `devcontainer.json`): o de Odoo corre um PostgreSQL e um Odoo.
const MAX_MEMORY_MB: u32 = 4096;
const PIDS: &str = "512";
const CPUS: &str = "2";
/// O utilizador da avaliação, qualquer que seja o `USER` da imagem: nunca root.
const USER: &str = "1000:1000";
/// O `/tmp` em memória, executável (os cursos que compilam correm o binário lá): o do podman e do docker é `noexec` se não
/// se pedir `exec`; o do delonix é sempre executável, `nosuid` e `nodev`, e o 0.2.0 recusa essas opções (`EINVAL`).
fn tmpfs(runtime: &str, memory_mb: u32) -> String {
    // O que está no `/tmp` conta na memória: um curso com mais memória usa até metade dela.
    let size = match memory_mb {
        MEMORY_MB => "1g".to_string(),
        mb => format!("{}m", mb / 2),
    };
    match runtime {
        "delonix" => format!("/tmp:size={size}"),
        _ => format!("/tmp:rw,exec,nosuid,size={size}"),
    }
}

/// A memória de uma avaliação, do `hostRequirements.memory` (`"4gb"`, `"2048mb"`): nunca menos do que [`MEMORY_MB`] nem mais
/// do que [`MAX_MEMORY_MB`].
fn memory_of(devcontainer: &serde_json::Value) -> Result<u32, EnvError> {
    let Some(v) = devcontainer.pointer("/hostRequirements/memory") else {
        return Ok(MEMORY_MB);
    };
    let bad = || {
        EnvError::Config(format!(
            "`hostRequirements.memory` is not a size such as \"4gb\" or \"2048mb\": {v}"
        ))
    };
    let text = v.as_str().ok_or_else(bad)?.trim().to_ascii_lowercase();
    let (n, unit) = match (text.strip_suffix("gb"), text.strip_suffix("mb")) {
        (Some(n), _) => (n, 1024),
        (_, Some(n)) => (n, 1),
        _ => return Err(bad()),
    };
    let mb = n
        .trim()
        .parse::<u32>()
        .ok()
        .and_then(|n| n.checked_mul(unit))
        .ok_or_else(bad)?;
    if mb > MAX_MEMORY_MB {
        return Err(EnvError::Config(format!(
            "`hostRequirements.memory` asks for {mb} MB: a grading gets at most {MAX_MEMORY_MB} MB"
        )));
    }
    Ok(mb.max(MEMORY_MB))
}

/// As séries do Odoo de que o aluno pode ter os addons Enterprise (`tutor_core::odootest::enterprise_env`).
const ODOO_SERIES: [&str; 3] = ["18.0", "19.0", "20.0"];

/// Os argumentos que montam, só de leitura, os addons Enterprise do aluno num curso de módulos Odoo (nunca vão na imagem
/// nem no repositório), e dizem ao avaliador onde estão.
fn enterprise_args(rt: &Runtime, env: &CourseEnv) -> Vec<String> {
    let mut args = Vec::new();
    if !env.odoo {
        return args;
    }
    for series in ODOO_SERIES {
        let var = tutor_core::odootest::enterprise_env(series);
        let Some(dir) = rt.env.get(&var).map(Path::new) else {
            continue;
        };
        let text = dir.to_string_lossy();
        // Um `:` ou uma vírgula mudariam o sentido do `-v`.
        if !dir.is_absolute() || !dir.is_dir() || text.contains([':', ',']) {
            continue;
        }
        let at = format!("/mnt/odoo-enterprise/{series}");
        args.extend([
            "-v".into(),
            format!("{text}:{at}:ro"),
            "-e".into(),
            format!("{var}={at}"),
        ]);
    }
    args
}

/// Os runtimes que a IDE sabe conduzir, pela ordem em que os procura. Os três aceitam o mesmo `build`, `image inspect`,
/// `run` (as opções de [`run_args`]) e `rm -f`.
pub const RUNTIMES: [&str; 3] = ["podman", "docker", "delonix"];

/// A variável que escolhe o runtime: um nome de [`RUNTIMES`] (procurado na PATH) ou o caminho absoluto do programa
/// (o nome é o do ficheiro). Sem ela, o primeiro de [`RUNTIMES`] que existir.
pub const RUNTIME_ENV: &str = "DXTUTOR_COURSE_RUNTIME";

/// Um runtime de contentores: o programa e o nome (um de [`RUNTIMES`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Runtime {
    pub name: String,
    pub program: PathBuf,
    /// O ambiente com que o programa corre (na IDE, o da shell de login).
    pub env: HashMap<String, String>,
}

impl Runtime {
    /// O runtime escolhido em [`RUNTIME_ENV`], ou o primeiro de [`RUNTIMES`] na PATH, os dois de `env`. Uma escolha que não existe ou que a IDE não conhece é `Err` com o porquê: nunca se cai
    /// noutro runtime em silêncio.
    pub fn detect(env: &HashMap<String, String>) -> Result<Option<Runtime>, String> {
        let path = env.get("PATH").cloned().unwrap_or_default();
        let choice = env
            .get(RUNTIME_ENV)
            .map(|c| c.trim())
            .filter(|c| !c.is_empty());
        let found = match choice {
            Some(c) => Some(Self::chosen(c, &path)?),
            None => RUNTIMES.iter().find_map(|name| Self::on_path(name, &path)),
        };
        Ok(found.map(|rt| Runtime {
            env: env.clone(),
            ..rt
        }))
    }

    fn chosen(choice: &str, path: &str) -> Result<Runtime, String> {
        let p = Path::new(choice);
        if p.is_absolute() {
            let name = p.file_name().and_then(|n| n.to_str()).unwrap_or_default();
            let name = name
                .strip_suffix(std::env::consts::EXE_SUFFIX)
                .unwrap_or(name);
            if !RUNTIMES.contains(&name) {
                return Err(format!(
                    "{RUNTIME_ENV}={choice}: the program must be one of {}",
                    RUNTIMES.join(", ")
                ));
            }
            if !p.is_file() {
                return Err(format!("{RUNTIME_ENV}={choice}: no such program"));
            }
            return Ok(Runtime {
                name: name.to_string(),
                program: p.to_path_buf(),
                env: HashMap::new(),
            });
        }
        if !RUNTIMES.contains(&choice) {
            return Err(format!(
                "{RUNTIME_ENV}={choice}: not a runtime dxtutor knows ({})",
                RUNTIMES.join(", ")
            ));
        }
        Self::on_path(choice, path)
            .ok_or_else(|| format!("{RUNTIME_ENV}={choice}: {choice} is not on the PATH"))
    }

    fn on_path(name: &str, path: &str) -> Option<Runtime> {
        std::env::split_paths(path)
            .map(|d| d.join(format!("{name}{}", std::env::consts::EXE_SUFFIX)))
            .find(|c| c.is_file())
            .map(|program| Runtime {
                name: name.to_string(),
                program,
                env: HashMap::new(),
            })
    }

    fn command(&self) -> Command {
        let mut c = Command::new(&self.program);
        c.env_clear().envs(&self.env);
        c.stdin(Stdio::null());
        c
    }
}

/// O que falta à máquina para avaliar no contentor, em palavras para o humano.
pub const NO_RUNTIME: &str = "no container runtime found: install Podman (recommended), Docker or Delonix — this course is graded in its own container";

/// O runtime com que se prepara e avalia, ou o que falta à máquina, em palavras para o humano.
pub fn runtime(env: &HashMap<String, String>) -> Result<Runtime, String> {
    Runtime::detect(env)?.ok_or_else(|| NO_RUNTIME.to_string())
}

/// O ambiente de um curso instalado com `.devcontainer/`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CourseEnv {
    pub course_id: String,
    /// A pasta do plugin instalado (montada só de leitura no contentor).
    pub plugin_dir: PathBuf,
    /// O `Containerfile`/`Dockerfile` e o contexto do build (do `devcontainer.json`).
    pub dockerfile: PathBuf,
    pub context: PathBuf,
    /// A etiqueta local da imagem: o id do curso e o hash do contexto (um curso mudado é outra imagem).
    pub tag: String,
    /// As imagens base (`FROM`), para o diálogo de aprovação.
    pub bases: Vec<String>,
    /// A memória de uma avaliação, em MB.
    pub memory_mb: u32,
    /// Um curso de módulos Odoo: os addons Enterprise do aluno, se os tem, montam-se só de leitura.
    pub odoo: bool,
    /// As imagens dos contentores de prática (cursos de Docker e de Podman: o `[build] dependencies`), que correm no
    /// motor da máquina pela IDE ([`practice`]). Vazio nos outros cursos.
    pub practice: Vec<tutor_core::ImageRef>,
    /// O tempo limite de cada construção de prática (o `[build] timeout_secs` do curso).
    pub practice_build: Duration,
    /// Os motores que servem os contentores de prática: um curso cujas verificações escrevem `podman …` ensina o que
    /// só o Podman faz (o formato OCI deita fora o `HEALTHCHECK`; o BuildKit guarda-o sempre) e só corre no Podman; um
    /// que escreve `docker …` corre nos dois ([`PRACTICE_RUNTIMES`]).
    pub practice_runtimes: Vec<&'static str>,
    /// As imagens dos passos ao vivo (o curso de Kubernetes: o `[build] dependencies`), carregadas no cluster de
    /// prática que a IDE serve com o delonix desta máquina ([`cluster`]). Vazio nos outros cursos.
    pub cluster: Vec<tutor_core::ImageRef>,
}

/// Erros do ambiente do curso, com a mensagem que a UI mostra.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum EnvError {
    NoRuntime,
    /// O `devcontainer.json` não serve (o sítio e o porquê).
    Config(String),
    /// A imagem ainda não foi construída.
    NotPrepared(String),
    /// O comando aprovado não é o plano de agora.
    StalePlan,
    /// O runtime falhou (a saída anexada).
    Runtime(String),
    /// O avaliador respondeu com um erro (o código e a mensagem dele).
    Grade(String),
}

impl std::fmt::Display for EnvError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            EnvError::NoRuntime => f.write_str(NO_RUNTIME),
            EnvError::Config(m) => write!(f, "the course's devcontainer: {m}"),
            EnvError::NotPrepared(id) => write!(
                f,
                "{NOT_PREPARED}: the container image of course `{id}` is not built yet — «Prepare course» builds it once"
            ),
            EnvError::StalePlan => f.write_str(
                "the approved command is not this course's current preparation; ask again",
            ),
            EnvError::Runtime(m) | EnvError::Grade(m) => f.write_str(m),
        }
    }
}

/// O ambiente do curso `course_id`, se algum plugin instalado em `store` o traz com um `.devcontainer/`.
pub fn find(store: &tutor_plugins::Store, course_id: &str) -> Result<Option<CourseEnv>, EnvError> {
    for item in store.list() {
        if item.manifest.is_none() {
            continue;
        }
        let dir = store.root().join(&item.entry.id);
        if !dir.join(".devcontainer").is_dir() {
            continue;
        }
        let Ok((_, courses)) = tutor_plugins::load_dir(&dir) else {
            continue;
        };
        if courses.iter().any(|c| c.id == course_id) {
            return of_dir(&dir, course_id).map(Some);
        }
    }
    Ok(None)
}

/// O ambiente descrito pelo `.devcontainer/devcontainer.json` da pasta `dir`.
pub fn of_dir(dir: &Path, course_id: &str) -> Result<CourseEnv, EnvError> {
    let cfg_dir = dir.join(".devcontainer");
    let raw = std::fs::read_to_string(cfg_dir.join("devcontainer.json"))
        .map_err(|e| EnvError::Config(format!("devcontainer.json: {e}")))?;
    let v: serde_json::Value = serde_json::from_str(&tutor_eval::langreg::strip_jsonc(&raw))
        .map_err(|e| EnvError::Config(format!("devcontainer.json: {e}")))?;
    let build = v.get("build").ok_or_else(|| {
        EnvError::Config(
            "needs a `build` with a `dockerfile` (the grader comes in by a named stage)".into(),
        )
    })?;
    let dockerfile = build
        .get("dockerfile")
        .and_then(|d| d.as_str())
        .ok_or_else(|| EnvError::Config("`build.dockerfile` is missing".into()))?;
    let context = build.get("context").and_then(|c| c.as_str()).unwrap_or(".");
    let dockerfile = inside(dir, &cfg_dir.join(dockerfile), "build.dockerfile")?;
    let context = inside(dir, &cfg_dir.join(context), "build.context")?;
    let containerfile = std::fs::read_to_string(&dockerfile)
        .map_err(|e| EnvError::Config(format!("{}: {e}", dockerfile.display())))?;
    if let Some(what) = unreadable(&containerfile) {
        return Err(EnvError::Config(format!(
            "{what} is not allowed in a course's Containerfile: the list of images you approve could not be trusted"
        )));
    }
    let bases = bases_of(&containerfile);
    let unpinned: Vec<&String> = bases
        .iter()
        .filter(|b| !b.contains("@sha256:") || b.contains('$'))
        .collect();
    if !unpinned.is_empty() {
        return Err(EnvError::Config(format!(
            "every base image must be pinned by digest (`image:tag@sha256:…`); not pinned: {}",
            unpinned
                .iter()
                .map(|s| s.as_str())
                .collect::<Vec<_>>()
                .join(", ")
        )));
    }
    if let Some(image) = copied_images(&containerfile).first() {
        return Err(EnvError::Config(format!(
            "`--from={image}` (COPY) or `from={image}` (RUN --mount) takes files from an image, which not every runtime can do (Delonix only knows stages): \
             write `FROM {image} AS grader` first, then use `grader`"
        )));
    }
    let (practice, practice_build, practice_runtimes, cluster) = practice_of(dir, course_id)?;
    let tag = format!(
        "localhost/dxtutor-course-{}:{}",
        sanitize(course_id),
        &context_hash(&context, &dockerfile)?[..16]
    );
    Ok(CourseEnv {
        course_id: course_id.to_string(),
        plugin_dir: dir.to_path_buf(),
        dockerfile,
        context,
        tag,
        bases,
        memory_mb: memory_of(&v)?,
        odoo: is_odoo(dir),
        practice,
        practice_build,
        practice_runtimes,
        cluster,
    })
}

/// O tempo omisso de cada construção de prática.
pub const PRACTICE_BUILD_TIMEOUT: Duration = Duration::from_secs(300);

/// O que [`practice_of`] lê: as imagens de prática, o tempo de cada construção, os motores e as imagens do cluster.
type PracticeOf = (
    Vec<tutor_core::ImageRef>,
    Duration,
    Vec<&'static str>,
    Vec<tutor_core::ImageRef>,
);

/// As imagens de prática do curso `course_id` da pasta `dir`, o tempo de cada construção, os motores que as servem e
/// as imagens do cluster de prática. Um curso que não se lê não tem nenhumas (o avaliador di-lo ao avaliar).
fn practice_of(dir: &Path, course_id: &str) -> Result<PracticeOf, EnvError> {
    let none = || {
        Ok((
            Vec::new(),
            PRACTICE_BUILD_TIMEOUT,
            PRACTICE_RUNTIMES.to_vec(),
            Vec::new(),
        ))
    };
    let Ok((_, courses)) = tutor_plugins::load_dir(dir) else {
        return none();
    };
    let Some(course) = courses.iter().find(|c| c.id == course_id) else {
        return none();
    };
    let build = match course.build.timeout_secs {
        0 => PRACTICE_BUILD_TIMEOUT,
        s => Duration::from_secs(s),
    };
    // O curso de Odoo também declara imagens, mas corre os seus contentores dentro do devcontainer.
    let kind = tutor_core::CacheKind::of(&course.language);
    if !matches!(
        kind,
        Some(tutor_core::CacheKind::Images | tutor_core::CacheKind::Cluster)
    ) || tutor_core::toolcheck::odoo_language(&course.language)
    {
        return Ok((Vec::new(), build, PRACTICE_RUNTIMES.to_vec(), Vec::new()));
    }
    let images = course
        .build
        .dependencies
        .iter()
        .map(|d| {
            tutor_core::build::expand(d, &course.build.vars)
                .and_then(|d| tutor_core::image_reference(&d))
        })
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| EnvError::Config(format!("[build] dependencies: {e}")))?;
    if kind == Some(tutor_core::CacheKind::Cluster) {
        return Ok((Vec::new(), build, PRACTICE_RUNTIMES.to_vec(), images));
    }
    Ok((images, build, practice_runtimes_of(course), Vec::new()))
}

/// `["podman"]` se alguma verificação do curso escreve `podman …`, senão [`PRACTICE_RUNTIMES`].
fn practice_runtimes_of(course: &tutor_core::Course) -> Vec<&'static str> {
    let podman = course
        .units
        .iter()
        .flat_map(|u| &u.steps)
        .filter_map(|s| s.project.as_ref()?.tests.get("checks.toml"))
        .filter_map(|t| tutor_core::toolcheck::Checks::parse(t).ok())
        .any(|c| {
            c.runs
                .iter()
                .any(|r| r.cmd.first().is_some_and(|p| p == "podman"))
        });
    if podman {
        vec!["podman"]
    } else {
        PRACTICE_RUNTIMES.to_vec()
    }
}

/// O manifesto do plugin em `dir` é o de um curso de módulos Odoo?
fn is_odoo(dir: &Path) -> bool {
    std::fs::read_to_string(dir.join(tutor_plugins::MANIFEST_FILE))
        .ok()
        .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
        .and_then(|m| {
            m.pointer("/language/id")
                .and_then(|l| l.as_str())
                .map(tutor_core::toolcheck::odoo_language)
        })
        .unwrap_or(false)
}

/// Um caminho do `devcontainer.json`, resolvido e dentro da pasta do plugin.
fn inside(root: &Path, p: &Path, what: &str) -> Result<PathBuf, EnvError> {
    let root = root
        .canonicalize()
        .map_err(|e| EnvError::Config(format!("{}: {e}", root.display())))?;
    let p = p
        .canonicalize()
        .map_err(|e| EnvError::Config(format!("{what}: {e}")))?;
    if !p.starts_with(&root) {
        return Err(EnvError::Config(format!(
            "{what} points outside the course"
        )));
    }
    Ok(p)
}

/// As imagens dos `FROM` (sem as fases internas: `FROM build AS x` quando `build` é uma fase anterior) e dos
/// `COPY --from=<imagem>`. Uma imagem com uma variável fica na lista: não se sabe qual é, logo não está fixada.
pub fn bases_of(containerfile: &str) -> Vec<String> {
    let (mut images, copied) = images_of(containerfile);
    for c in copied {
        if !images.contains(&c) {
            images.push(c);
        }
    }
    images
}

/// As imagens externas de um `COPY --from=<imagem>` (nem todos os runtimes as conhecem).
fn copied_images(containerfile: &str) -> Vec<String> {
    images_of(containerfile).1
}

/// As imagens externas dos `FROM` e as dos `COPY --from` / `RUN --mount=…,from=`.
fn images_of(containerfile: &str) -> (Vec<String>, Vec<String>) {
    let mut stages: Vec<String> = Vec::new();
    let mut count = 0usize;
    let (mut from, mut copied): (Vec<String>, Vec<String>) = (Vec::new(), Vec::new());
    for line in instructions(containerfile) {
        let words: Vec<&str> = line.split_whitespace().collect();
        let Some(first) = words.first() else { continue };
        let internal = |name: &str| stages.iter().any(|s| s.eq_ignore_ascii_case(name));
        if first.eq_ignore_ascii_case("FROM") {
            if let Some(image) = words.iter().skip(1).find(|w| !w.starts_with("--")) {
                let builtin = *image == "scratch"; // vazio, do builder: não há digest
                if !builtin && !internal(image) && !from.contains(&image.to_string()) {
                    from.push(image.to_string());
                }
            }
            if let Some(i) = words.iter().position(|w| w.eq_ignore_ascii_case("AS")) {
                if let Some(name) = words.get(i + 1) {
                    stages.push(name.to_string());
                }
            }
            count += 1;
            continue;
        }
        let sources = words[1..].iter().flat_map(|w| {
            let copy = w.strip_prefix("--from=").into_iter();
            let mount = w.strip_prefix("--mount=").into_iter().flat_map(|m| {
                m.split(',')
                    .filter_map(|kv| kv.split_once('='))
                    .filter(|(key, _)| key.trim().eq_ignore_ascii_case("from"))
                    .map(|(_, image)| image)
            });
            copy.chain(mount)
        });
        for src in sources {
            let known = internal(src) || src.parse::<usize>().is_ok_and(|n| n < count);
            if !known && !copied.contains(&src.to_string()) {
                copied.push(src.to_string());
            }
        }
    }
    (from, copied)
}

/// As instruções de um Containerfile, uma por linha: sem comentários nem linhas vazias (que também não interrompem uma
/// continuação), com as linhas acabadas em `\` juntas e sem o BOM.
fn instructions(containerfile: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let text = containerfile
        .strip_prefix('\u{feff}')
        .unwrap_or(containerfile);
    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        match line.strip_suffix('\\') {
            Some(part) => {
                current.push_str(part);
                current.push(' ');
            }
            None => {
                current.push_str(line);
                out.push(std::mem::take(&mut current));
            }
        }
    }
    if !current.trim().is_empty() {
        out.push(current);
    }
    out
}

/// O que um Containerfile não pode ter, porque a IDE deixaria de saber com certeza que imagens ele puxa — e a lista que
/// o humano aprova deixaria de ser verdadeira.
fn unreadable(containerfile: &str) -> Option<String> {
    let text = containerfile
        .strip_prefix('\u{feff}')
        .unwrap_or(containerfile);
    // Cada builder trata à sua maneira um espaço que não é ASCII ou um `\r` solto no fim de uma continuação.
    let odd = |c: char| (c.is_whitespace() || c.is_control()) && !matches!(c, ' ' | '\t' | '\n');
    if text.replace("\r\n", "\n").contains(odd) {
        return Some("a whitespace or control character other than space, tab and newline".into());
    }
    let mut continued = false;
    for line in text.lines().map(str::trim) {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let first = line.split_whitespace().next().unwrap_or_default();
        if continued && first.eq_ignore_ascii_case("FROM") {
            return Some("a continued line that starts with `FROM`".into());
        }
        let part = line.strip_suffix('\\');
        // Um builder junta as linhas tal como estão: `FR\` + `OM x` é um `FROM`. Com um espaço antes do `\`, nenhuma
        // palavra se parte, e juntar com ou sem espaço dá as mesmas palavras.
        if part.is_some_and(|p| !p.is_empty() && !p.ends_with([' ', '\t'])) {
            return Some("a `\\` continuation without a space before it".into());
        }
        continued = part.is_some();
    }
    for line in text.lines() {
        // Uma directiva vale em qualquer linha: ser mais estrito do que o builder não deixa passar nada.
        let Some(comment) = line.trim().strip_prefix('#') else {
            continue;
        };
        if let Some((key, _)) = comment.split_once('=') {
            let key = key.trim().to_ascii_lowercase();
            if matches!(key.as_str(), "syntax" | "escape") {
                return Some(format!("the `# {key}=` directive"));
            }
        }
    }
    for line in instructions(containerfile) {
        let first = line.split_whitespace().next().unwrap_or_default();
        if first.eq_ignore_ascii_case("ONBUILD") {
            return Some("`ONBUILD`".into());
        }
        // O builder tira aspas e `\` das opções (`--mount="from=x"`, `--mo\unt=…`): só se lêem as que não os têm.
        let quoted = line
            .split_whitespace()
            .skip(1)
            .take_while(|w| w.starts_with("--"))
            .any(|w| w.contains(['"', '\'', '\\']));
        if quoted {
            return Some("a quote or a backslash in an instruction's `--` options".into());
        }
        let heredoc = line.match_indices("<<").any(|(i, _)| {
            let rest = line[i + 2..].trim_start_matches('-');
            rest.starts_with(|c: char| c.is_alphabetic() || matches!(c, '_' | '"' | '\''))
        });
        if heredoc {
            return Some("a heredoc (`<<`)".into());
        }
    }
    None
}

/// Uma imagem base como linha da lista do diálogo de aprovação: `docker.io/library/python` · `3.12-slim` ·
/// `sha256:44cf1793efa7` (sempre fixada: o [`of_dir`] recusa as outras).
pub fn image_package(image: &str) -> Package {
    let (name_tag, digest) = image.split_once('@').unwrap_or((image, ""));
    let slash = name_tag.rfind('/').map(|i| i + 1).unwrap_or(0);
    let (name, version) = match name_tag[slash..].rfind(':') {
        Some(i) => (&name_tag[..slash + i], &name_tag[slash + i + 1..]),
        None => (name_tag, ""),
    };
    let short = digest.get(..19).unwrap_or(digest);
    Package {
        name: name.to_string(),
        version: version.to_string(),
        source: short.to_string(),
        pinned: !digest.is_empty(),
    }
}

/// Um id de curso como parte de um nome de imagem.
fn sanitize(id: &str) -> String {
    id.chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect()
}

/// O hash do contexto do build (caminhos e conteúdos, por ordem; sem `.git`) e do ficheiro do build.
fn context_hash(context: &Path, dockerfile: &Path) -> Result<String, EnvError> {
    use sha2::{Digest, Sha256};
    fn walk(dir: &Path, base: &Path, out: &mut Vec<(String, PathBuf)>) -> std::io::Result<()> {
        for e in std::fs::read_dir(dir)? {
            let e = e?;
            let name = e.file_name();
            if name == ".git" {
                continue;
            }
            let ty = e.file_type()?;
            if ty.is_dir() {
                walk(&e.path(), base, out)?;
            } else if ty.is_file() {
                let rel = e
                    .path()
                    .strip_prefix(base)
                    .unwrap_or(&e.path())
                    .display()
                    .to_string();
                out.push((rel, e.path()));
            }
        }
        Ok(())
    }
    let mut files = Vec::new();
    walk(context, context, &mut files)
        .map_err(|e| EnvError::Config(format!("{}: {e}", context.display())))?;
    files.push(("\0dockerfile".into(), dockerfile.to_path_buf()));
    files.sort();
    let mut h = Sha256::new();
    for (rel, path) in files {
        let bytes = std::fs::read(&path).map_err(|e| EnvError::Config(format!("{rel}: {e}")))?;
        h.update(rel.as_bytes());
        h.update([0]);
        h.update((bytes.len() as u64).to_le_bytes());
        h.update(&bytes);
    }
    Ok(h.finalize().iter().map(|b| format!("{b:02x}")).collect())
}

/// Os argumentos do build da imagem do curso.
pub fn build_args(env: &CourseEnv) -> Vec<String> {
    vec![
        "build".into(),
        "-t".into(),
        env.tag.clone(),
        "-f".into(),
        env.dockerfile.display().to_string(),
        env.context.display().to_string(),
    ]
}

/// O comando exacto que «Prepare course» corre (o diálogo mostra-o; o build só corre se for este).
pub fn plan(rt: &Runtime, env: &CourseEnv) -> String {
    let build = std::iter::once(rt.name.clone())
        .chain(build_args(env).iter().map(|a| quote(a)))
        .collect::<Vec<_>>()
        .join(" ");
    // As imagens de prática puxam-se pelo digest para o motor da máquina (a avaliação nunca puxa); as do cluster de
    // prática, e o nó, para o armazenamento do delonix do cluster — só com o delonix instalado (sem ele, os passos ao
    // vivo dizem o que instalar e os outros avaliam-se na mesma).
    let cluster = cluster_host(rt, env)
        .map(|h| h.plan(&env.cluster))
        .unwrap_or_default();
    std::iter::once(build)
        .chain(
            env.practice
                .iter()
                .map(|i| format!("{} pull {}", rt.name, quote(&i.pinned()))),
        )
        .chain(cluster)
        .collect::<Vec<_>>()
        .join(" && ")
}

/// As imagens do cluster de prática estão preparadas (ou o curso não tem cluster, ou a máquina não tem o delonix: os
/// passos ao vivo dizem-no ao avaliar e os outros não precisam delas).
pub fn cluster_ready(rt: &Runtime, env: &CourseEnv) -> bool {
    cluster_host(rt, env).is_none_or(|h| h.prepared(&env.cluster))
}

/// As imagens que a preparação puxa para o cluster de prática (o nó primeiro), para o diálogo de aprovação.
pub fn cluster_images(rt: &Runtime, env: &CourseEnv) -> Vec<tutor_core::ImageRef> {
    match cluster_host(rt, env) {
        Some(_) => std::iter::once(
            tutor_core::image_reference(cluster::NODE_IMAGE).expect("a pinned node image"),
        )
        .chain(env.cluster.iter().cloned())
        .collect(),
        None => Vec::new(),
    }
}

/// O delonix e o kubectl do cluster de prática, num curso com passos ao vivo (`None`: o curso não os tem, ou a máquina
/// não tem o que eles pedem — os passos ao vivo dizem-no ao avaliar).
fn cluster_host(rt: &Runtime, env: &CourseEnv) -> Option<cluster::Host> {
    if env.cluster.is_empty() {
        return None;
    }
    cluster::Host::detect(&rt.env, None).ok()
}

/// Os motores onde correm os contentores de prática (o delonix espera por ngolacloud/delonix#1082–#1084).
pub const PRACTICE_RUNTIMES: [&str; 2] = ["docker", "podman"];

/// Porque é que este runtime não serve um curso com contentores de prática, se não serve.
pub fn practice_unsupported(rt: &Runtime, env: &CourseEnv) -> Option<String> {
    if env.practice.is_empty() || env.practice_runtimes.contains(&rt.name.as_str()) {
        return None;
    }
    Some(if env.practice_runtimes == ["podman"] {
        format!(
            "this course is graded on Podman (it teaches what only Podman does), not {}: install Podman 4.4 or newer (https://podman.io/docs/installation), or choose it with {RUNTIME_ENV}",
            rt.name
        )
    } else {
        format!(
            "this course's practice containers run on Docker or Podman, not {} yet: choose one with {RUNTIME_ENV}",
            rt.name
        )
    })
}

fn quote(s: &str) -> String {
    if !s.is_empty()
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_./:@=+,".contains(c))
    {
        s.to_string()
    } else {
        format!("'{}'", s.replace('\'', r"'\''"))
    }
}

/// A imagem do curso já está construída?
pub fn image_ready(rt: &Runtime, env: &CourseEnv) -> bool {
    rt.command()
        .args(["image", "inspect", &env.tag])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
        && env.practice.iter().all(|i| practice::present(rt, i))
}

/// O resultado de um build.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Built {
    pub ok: bool,
    pub output: String,
}

/// O tempo limite de construir a imagem de um curso (descarrega as bases e instala as ferramentas).
pub const BUILD_TIMEOUT: Duration = Duration::from_secs(30 * 60);

/// Constrói a imagem do curso, só se `approved` for o plano de agora. Passado o `timeout`, o build e os seus filhos são
/// mortos e o resultado é uma falha que o diz.
pub fn build(
    rt: &Runtime,
    env: &CourseEnv,
    approved: &str,
    timeout: Duration,
) -> Result<Built, EnvError> {
    if approved != plan(rt, env) {
        return Err(EnvError::StalePlan);
    }
    if let Some(why) = practice_unsupported(rt, env) {
        return Err(EnvError::Runtime(why));
    }
    let started = Instant::now();
    let built = build_image(rt, env, timeout)?;
    if !built.ok {
        return Ok(built);
    }
    let mut output = built.output;
    for img in &env.practice {
        let left = timeout.saturating_sub(started.elapsed());
        let pulled = practice::pull(rt, img, left);
        output.push_str(&format!(
            "\n$ {} pull {}\n{pulled_out}",
            rt.name,
            img.pinned(),
            pulled_out = pulled.1
        ));
        if !pulled.0 {
            return Ok(Built { ok: false, output });
        }
    }
    match cluster_host(rt, env) {
        Some(host) => {
            let node =
                tutor_core::image_reference(cluster::NODE_IMAGE).expect("a pinned node image");
            for img in std::iter::once(&node).chain(&env.cluster) {
                let (ok, out) = host.pull(img);
                output.push_str(&format!("\n$ delonix image pull {}\n{out}", img.name()));
                if !ok {
                    return Ok(Built { ok: false, output });
                }
            }
        }
        None if !env.cluster.is_empty() => {
            let why = cluster::Host::detect(&rt.env, None)
                .err()
                .unwrap_or_default();
            output.push_str(&format!("\nThe live steps cannot run yet: {why}\n"));
        }
        None => {}
    }
    Ok(Built { ok: true, output })
}

/// O build da imagem do curso, morto passado o `timeout`.
fn build_image(rt: &Runtime, env: &CourseEnv, timeout: Duration) -> Result<Built, EnvError> {
    let mut cmd = rt.command();
    cmd.args(build_args(env))
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut cmd, 0);
    let mut child = cmd
        .spawn()
        .map_err(|e| EnvError::Runtime(format!("cannot start {}: {e}", rt.name)))?;
    // A saída vai para um sítio partilhado: no tempo limite mostra-se a que houver, sem esperar por quem tem o pipe.
    let output = Arc::new(Mutex::new(Vec::<u8>::new()));
    let readers: Vec<_> = [
        child
            .stdout
            .take()
            .map(|p| Box::new(p) as Box<dyn Read + Send>),
        child
            .stderr
            .take()
            .map(|p| Box::new(p) as Box<dyn Read + Send>),
    ]
    .into_iter()
    .flatten()
    .map(|mut pipe| {
        let output = output.clone();
        std::thread::spawn(move || {
            let mut buf = [0u8; 8192];
            while let Ok(n) = pipe.read(&mut buf) {
                if n == 0 {
                    break;
                }
                output
                    .lock()
                    .unwrap_or_else(|e| e.into_inner())
                    .extend_from_slice(&buf[..n]);
            }
        })
    })
    .collect();
    let text =
        || String::from_utf8_lossy(&output.lock().unwrap_or_else(|e| e.into_inner())).into_owned();
    let started = Instant::now();
    loop {
        if let Some(status) = child
            .try_wait()
            .map_err(|e| EnvError::Runtime(e.to_string()))?
        {
            // A saída que falta ler; um descendente que fique com o pipe não prende a preparação.
            let until = Instant::now() + Duration::from_secs(3);
            while readers.iter().any(|r| !r.is_finished()) && Instant::now() < until {
                std::thread::sleep(Duration::from_millis(20));
            }
            return Ok(Built {
                ok: status.success(),
                output: text(),
            });
        }
        if started.elapsed() > timeout {
            #[cfg(unix)]
            // SAFETY: `kill` com o grupo que este processo criou para o filho, ainda por recolher.
            unsafe {
                libc::kill(-(child.id() as libc::pid_t), libc::SIGKILL);
            }
            let _ = child.kill();
            let _ = child.wait();
            return Ok(Built {
                ok: false,
                output: format!(
                    "{}\nthe build took longer than {} s and was stopped",
                    text(),
                    timeout.as_secs()
                ),
            });
        }
        std::thread::sleep(Duration::from_millis(50));
    }
}

/// Os argumentos do `run` de uma avaliação (sem o programa).
pub fn run_args(rt: &Runtime, env: &CourseEnv, name: &str) -> Vec<String> {
    container_args(rt, env, name, None, &[])
}

/// O `run` de uma avaliação ou de uma prova, com as mesmas opções: `grader` troca o avaliador da imagem por um ficheiro
/// da máquina (só a prova o usa), `extra` são os argumentos do avaliador.
fn container_args(
    rt: &Runtime,
    env: &CourseEnv,
    name: &str,
    grader: Option<&Path>,
    extra: &[String],
) -> Vec<String> {
    let mut args: Vec<String> = vec![
        "run".into(),
        "--pull=never".into(),
        "--rm".into(),
        "-i".into(),
        "--name".into(),
        name.into(),
        "--label".into(),
        "io.dxtutor.grade=1".into(),
        "--network".into(),
        "none".into(),
        "--read-only".into(),
        "--tmpfs".into(),
        tmpfs(&rt.name, env.memory_mb),
        "--user".into(),
        USER.into(),
        "--cap-drop=ALL".into(),
        "--security-opt".into(),
        "no-new-privileges".into(),
        "--memory".into(),
        format!("{}m", env.memory_mb),
        "--memory-swap".into(),
        format!("{}m", env.memory_mb),
        "--pids-limit".into(),
        PIDS.into(),
        "--cpus".into(),
        CPUS.into(),
        "-v".into(),
        format!("{}:{COURSE_MOUNT}:ro", env.plugin_dir.display()),
    ];
    // A língua da interface (o avaliador fala inglês sem isto; um avaliador antigo ignora-a). ADR-0023
    if tutor_text::current() == tutor_text::Lang::PtAo {
        args.extend([
            "-e".into(),
            format!("{}={}", tutor_text::LANG_ENV, tutor_text::current().code()),
        ]);
    }
    // Com o SELinux (Fedora, RHEL) o contentor não lê uma pasta do HOME; `:z` mudaria as etiquetas dela no anfitrião.
    if rt.name != "delonix" {
        args.extend(["--security-opt".into(), "label=disable".into()]);
    }
    args.extend(enterprise_args(rt, env));
    if let Some(grader) = grader {
        args.extend([
            "-v".into(),
            format!("{}:{GRADER_PATH}:ro", grader.display()),
        ]);
    }
    args.extend([env.tag.clone(), "dxtutor-grade".into()]);
    args.extend(extra.iter().cloned());
    args
}

/// Onde a imagem de um curso traz o avaliador.
const GRADER_PATH: &str = "/usr/local/bin/dxtutor-grade";

/// O tempo limite de uma avaliação de um curso com este `[build] timeout_secs` (0: não diz).
pub fn grade_timeout(course_secs: u64) -> Duration {
    match course_secs {
        0 => DEFAULT_TIMEOUT,
        s => Duration::from_secs(s + 60),
    }
}

/// O que provar num curso ([`check`]).
#[derive(Debug, Clone)]
pub struct CheckOptions {
    /// Só as unidades cujo id começa assim.
    pub only: Option<String>,
    pub verbose: bool,
    /// Um `dxtutor-grade` da máquina no lugar do da imagem (para quem o desenvolve).
    pub grader: Option<PathBuf>,
    /// Quanto tempo um passo pode demorar (a solução e o início) antes de a prova ser parada.
    pub idle: Duration,
}

/// Prova o conteúdo do curso no seu contentor (`dxtutor-grade --check`), com as opções de uma avaliação: cada linha vai
/// para `on` assim que chega. Devolve quantos passos falharam; sem a linha final, a prova não vale e é um erro.
pub fn check(
    rt: &Runtime,
    env: &CourseEnv,
    opts: &CheckOptions,
    on: &mut dyn FnMut(&CheckLine),
) -> Result<usize, EnvError> {
    if !image_ready(rt, env) {
        return Err(EnvError::NotPrepared(env.course_id.clone()));
    }
    let name = unique_name();
    let mut extra: Vec<String> = vec!["--check".into(), "--course".into(), env.course_id.clone()];
    if let Some(only) = &opts.only {
        extra.extend(["--only".into(), only.clone()]);
    }
    if opts.verbose {
        extra.push("--verbose".into());
    }
    // Um curso com contentores ou um cluster de prática: o avaliador pede-os à IDE, que os corre nesta máquina.
    let mut practice = Engine::start(rt, env)?;
    if let Some(e) = &practice {
        extra.extend(["--engine".into(), e.name.clone()]);
    }
    let mut child = rt
        .command()
        .args(container_args(
            rt,
            env,
            &name,
            opts.grader.as_deref(),
            &extra,
        ))
        .stdin(if practice.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| EnvError::Runtime(format!("cannot start {}: {e}", rt.name)))?;
    let mut stdin = child.stdin.take();
    let stdout = child.stdout.take().expect("piped stdout");
    let mut stderr = child.stderr.take().expect("piped stderr");
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if tx.send(line).is_err() {
                break;
            }
        }
    });
    let err_reader = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stderr.read_to_string(&mut s);
        s
    });
    let (mut started, mut done) = (false, None);
    let mut noise = String::new();
    loop {
        match rx.recv_timeout(opts.idle) {
            Ok(raw) if done.is_some() => noise = format!("{noise}{raw}\n"),
            Ok(raw) if practice.is_some() && raw.starts_with("{\"engineCall\"") => {
                let reply = match serde_json::from_str::<tutor_core::grade::EngineLine>(&raw) {
                    Ok(tutor_core::grade::EngineLine::Call { engine_call }) => {
                        practice.as_mut().map(|p| p.answer(&engine_call))
                    }
                    _ => None,
                };
                let sent = reply
                    .and_then(|r| serde_json::to_string(&r).ok())
                    .zip(stdin.as_mut())
                    .is_some_and(|(r, i)| {
                        i.write_all(format!("{r}\n").as_bytes())
                            .and_then(|_| i.flush())
                            .is_ok()
                    });
                if !sent {
                    // Sem resposta, o avaliador ficaria à espera: fecha-se o stdin e ele acaba com um erro.
                    stdin = None;
                }
            }
            Ok(raw) => match CheckLine::parse(&raw) {
                Ok(line) => {
                    match &line {
                        CheckLine::Course { .. } => started = true,
                        CheckLine::Done { failed, .. } if started => done = Some(*failed),
                        _ => {}
                    }
                    on(&line);
                }
                Err(_) => noise = format!("{noise}{raw}\n"),
            },
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                let _ = child.kill();
                let _ = child.wait();
                discard(rt, &name);
                return Err(EnvError::Runtime(format!(
                    "a step took longer than {} s and the test was stopped",
                    opts.idle.as_secs()
                )));
            }
        }
    }
    drop(stdin);
    let status = child.wait().map_err(|e| EnvError::Runtime(e.to_string()))?;
    let err = err_reader.join().unwrap_or_default();
    drop(practice.take());
    done.ok_or_else(|| {
        EnvError::Runtime(match status.code() {
            Some(137) => format!(
                "the test was killed: a program probably used more than the {} MB of memory it is allowed",
                env.memory_mb
            ),
            code => format!(
                "{} run exited with {} before the test ended (an image with a dxtutor-grade older than 0.8.0 cannot test):\n{}",
                rt.name,
                code.map(|c| c.to_string())
                    .unwrap_or_else(|| "a signal".into()),
                tail(&format!("{noise}{err}"), 40)
            ),
        })
    })
}

/// Avalia `req` no contentor do curso. A imagem tem de estar construída ([`EnvError::NotPrepared`]); um relatório de
/// erro do avaliador é [`EnvError::Grade`] com o código dele à frente (o `COURSE_NOT_PREPARED` incluído, para a UI
/// oferecer a preparação).
pub fn grade(
    rt: &Runtime,
    env: &CourseEnv,
    req: &GradeRequest,
    timeout: Duration,
) -> Result<GradeReport, EnvError> {
    if !env.practice.is_empty() || !env.cluster.is_empty() {
        return grade_with_engine(rt, env, req, timeout);
    }
    if !image_ready(rt, env) {
        return Err(EnvError::NotPrepared(env.course_id.clone()));
    }
    let name = unique_name();
    let body = serde_json::to_string(req).map_err(|e| EnvError::Runtime(e.to_string()))?;
    let mut child = rt
        .command()
        .args(run_args(rt, env, &name))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| EnvError::Runtime(format!("cannot start {}: {e}", rt.name)))?;
    // O pedido vai numa thread: um avaliador que não lê o stdin não pode prender a IDE.
    let mut stdin = child.stdin.take().expect("piped stdin");
    let writer = std::thread::spawn(move || {
        let _ = stdin.write_all(body.as_bytes());
    });
    let mut stdout = child.stdout.take().expect("piped stdout");
    let mut stderr = child.stderr.take().expect("piped stderr");
    let out_reader = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stdout.read_to_string(&mut s);
        s
    });
    let err_reader = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stderr.read_to_string(&mut s);
        s
    });
    let started = Instant::now();
    let status = loop {
        if let Some(st) = child
            .try_wait()
            .map_err(|e| EnvError::Runtime(e.to_string()))?
        {
            break st;
        }
        if started.elapsed() > timeout {
            // Primeiro o cliente, depois o contentor: com o cliente vivo, um daemon que ainda está a criá-lo respondia
            // «não existe» ao `rm` e deixava-o para trás. Os leitores não se esperam: um descendente pode ter o pipe.
            let _ = child.kill();
            let _ = child.wait();
            discard(rt, &name);
            return Err(EnvError::Runtime(format!(
                "the grading took longer than {} s and was stopped",
                timeout.as_secs()
            )));
        }
        std::thread::sleep(Duration::from_millis(50));
    };
    let _ = writer.join();
    let out = out_reader.join().unwrap_or_default();
    let err = err_reader.join().unwrap_or_default();
    report_of(rt, env, req, &out, &err, status.code())
}

/// O relatório final de um avaliador, com as regras que a IDE confere (o passo, o erro do pedido, a memória).
fn report_of(
    rt: &Runtime,
    env: &CourseEnv,
    req: &GradeRequest,
    out: &str,
    err: &str,
    code: Option<i32>,
) -> Result<GradeReport, EnvError> {
    let report = match GradeReport::parse(out) {
        Ok(r) => r,
        // O grupo inteiro morre quando a memória se esgota (no delonix sempre: `memory.oom.group`), avaliador incluído.
        Err(_) if code == Some(137) => {
            return Err(EnvError::Runtime(format!(
                "the grading was killed: the program probably used more than the {} MB of memory it is allowed", env.memory_mb
            )))
        }
        Err(e) => {
            return Err(EnvError::Runtime(format!(
                "{} run exited with {} and no report ({e}):\n{}",
                rt.name,
                code.map(|c| c.to_string())
                    .unwrap_or_else(|| "a signal".into()),
                tail(&format!("{out}{err}"), 40)
            )))
        }
    };
    // Um avaliador que não percebe o pedido (mais antigo do que a IDE) não chega a ler que passo é.
    if let Some(e) = report
        .error
        .as_ref()
        .filter(|e| e.code == tutor_core::grade::codes::BAD_REQUEST)
    {
        return Err(EnvError::Grade(e.to_string()));
    }
    if report.step != req.step {
        return Err(EnvError::Runtime(format!(
            "the grader answered for step `{}`, not `{}`",
            report.step, req.step
        )));
    }
    match &report.error {
        Some(e) => Err(EnvError::Grade(format!("{}: {}", e.code, e.message))),
        None => Ok(report),
    }
}

/// Quem responde aos pedidos do avaliador: os contentores de prática ([`practice`]) e o cluster de prática
/// ([`cluster`], aberto — e trancado — só no primeiro `kubectl`: um passo sem cluster não espera por outro que o tenha).
struct Engine {
    /// O que o pedido diz ao avaliador (`engine`): o motor dos contentores, ou `delonix` num curso só com o cluster.
    name: String,
    practice: Option<practice::Practice>,
    cluster: Option<cluster::PracticeCluster>,
    cluster_images: Vec<tutor_core::ImageRef>,
    host_env: HashMap<String, String>,
}

impl Engine {
    /// `None` num curso sem contentores nem cluster de prática.
    fn start(rt: &Runtime, env: &CourseEnv) -> Result<Option<Engine>, EnvError> {
        if env.practice.is_empty() && env.cluster.is_empty() {
            return Ok(None);
        }
        let practice = if env.practice.is_empty() {
            None
        } else {
            if let Some(why) = practice_unsupported(rt, env) {
                return Err(EnvError::Runtime(why));
            }
            Some(practice::Practice::start(
                rt,
                env.practice.clone(),
                env.practice_build,
            )?)
        };
        Ok(Some(Engine {
            name: if practice.is_some() {
                rt.name.clone()
            } else {
                "delonix".into()
            },
            practice,
            cluster: None,
            cluster_images: env.cluster.clone(),
            host_env: rt.env.clone(),
        }))
    }

    fn answer(&mut self, call: &tutor_core::grade::EngineCall) -> tutor_core::grade::EngineReply {
        let refused = |why: String| tutor_core::grade::EngineReply {
            id: call.id,
            ok: false,
            stdout: String::new(),
            stderr: String::new(),
            refused: Some(why),
            timed_out: false,
        };
        if call.argv.first().is_some_and(|p| p == "kubectl") {
            if self.cluster_images.is_empty() {
                return refused("this course has no practice cluster".into());
            }
            if self.cluster.is_none() {
                let opened = cluster::Host::detect(&self.host_env, None)
                    .and_then(|h| cluster::PracticeCluster::open(h, self.cluster_images.clone()));
                match opened {
                    Ok(c) => self.cluster = Some(c),
                    Err(why) => {
                        return refused(format!(
                            "{}: {why}",
                            tutor_core::grade::codes::LIVE_UNAVAILABLE
                        ))
                    }
                }
            }
            return self.cluster.as_mut().expect("opened").answer(call);
        }
        match &mut self.practice {
            Some(p) => p.answer(call),
            None => refused("this course has no practice containers".into()),
        }
    }
}

/// Avalia `req` como [`grade`], com os contentores de prática no motor da máquina ([`practice`]): o pedido diz ao
/// avaliador que a IDE oferece o motor (`engine`), o stdin fica aberto, e cada linha `engineCall` que ele escreve é
/// decidida e corrida por [`practice::Practice`] e respondida numa linha, com as imagens do curso INSTALADO
/// ([`CourseEnv::practice`]). Tudo o que a corrida criou sai no fim. [`grade`] vem aqui num curso com imagens de prática.
pub fn grade_with_engine(
    rt: &Runtime,
    env: &CourseEnv,
    req: &GradeRequest,
    timeout: Duration,
) -> Result<GradeReport, EnvError> {
    if !image_ready(rt, env) {
        return Err(EnvError::NotPrepared(env.course_id.clone()));
    }
    let Some(mut practice) = Engine::start(rt, env)? else {
        return grade(rt, env, req, timeout);
    };
    let mut req = req.clone();
    req.engine = Some(practice.name.clone());
    let name = unique_name();
    let body = serde_json::to_string(&req).map_err(|e| EnvError::Runtime(e.to_string()))?;
    let mut child = rt
        .command()
        .args(run_args(rt, env, &name))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| EnvError::Runtime(format!("cannot start {}: {e}", rt.name)))?;
    let mut stdin = child.stdin.take();
    if let Some(i) = stdin.as_mut() {
        let _ = i
            .write_all(format!("{body}\n").as_bytes())
            .and_then(|_| i.flush());
    }
    let stdout = child.stdout.take().expect("piped stdout");
    let mut stderr = child.stderr.take().expect("piped stderr");
    let (tx, rx) = std::sync::mpsc::channel::<String>();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if tx.send(line).is_err() {
                break;
            }
        }
    });
    let err_reader = std::thread::spawn(move || {
        let mut s = String::new();
        let _ = stderr.read_to_string(&mut s);
        s
    });
    let started = Instant::now();
    let mut out = String::new();
    loop {
        let left = timeout.saturating_sub(started.elapsed());
        match rx.recv_timeout(left) {
            Ok(line) => match serde_json::from_str::<tutor_core::grade::EngineLine>(&line) {
                Ok(tutor_core::grade::EngineLine::Call { engine_call }) => {
                    let reply = practice.answer(&engine_call);
                    let raw = serde_json::to_string(&reply)
                        .map_err(|e| EnvError::Runtime(e.to_string()))?;
                    if let Some(i) = stdin.as_mut() {
                        if i.write_all(format!("{raw}\n").as_bytes())
                            .and_then(|_| i.flush())
                            .is_err()
                        {
                            stdin = None;
                        }
                    }
                }
                _ => {
                    out.push_str(&line);
                    out.push('\n');
                }
            },
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                let _ = child.kill();
                let _ = child.wait();
                discard(rt, &name);
                return Err(EnvError::Runtime(format!(
                    "the grading took longer than {} s and was stopped",
                    timeout.as_secs()
                )));
            }
        }
    }
    drop(stdin);
    let status = child.wait().map_err(|e| EnvError::Runtime(e.to_string()))?;
    let err = err_reader.join().unwrap_or_default();
    drop(practice);
    // O relatório é a última linha JSON que não é um pedido (o avaliador não escreve outra coisa no stdout).
    let last = out
        .lines()
        .rev()
        .find(|l| l.trim_start().starts_with('{'))
        .unwrap_or("")
        .to_string();
    let noise = out.clone();
    report_of(
        rt,
        env,
        &req,
        &last,
        &format!("{noise}{err}"),
        status.code(),
    )
}

/// Quando se volta a tentar remover o contentor de uma avaliação parada, em segundos depois da primeira tentativa.
#[cfg(not(test))]
const DISCARD_RETRIES: [u64; 6] = [2, 5, 15, 30, 60, 120];
#[cfg(test)]
const DISCARD_RETRIES: [u64; 3] = [3, 3, 5];

/// Remove o contentor de uma avaliação parada: já, e outra vez mais tarde. Um daemon lento (medido: o Docker com o
/// disco ocupado) acaba de criar o contentor DEPOIS de o cliente morrer; fica `created`, e nem o `--rm` nem a primeira
/// tentativa o apanham. Só o `rm -f <nome>`, que os três runtimes têm.
fn discard(rt: &Runtime, name: &str) {
    let remove = |rt: &Runtime, name: &str| {
        let _ = rt
            .command()
            .args(["rm", "-f", name])
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status();
    };
    remove(rt, name);
    let (rt, name) = (rt.clone(), name.to_string());
    std::thread::spawn(move || {
        for secs in DISCARD_RETRIES {
            std::thread::sleep(Duration::from_secs(secs));
            remove(&rt, &name);
        }
    });
}

fn unique_name() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static N: AtomicU64 = AtomicU64::new(0);
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.subsec_nanos())
        .unwrap_or(0);
    format!(
        "dxtutor-grade-{}-{}-{nanos}",
        std::process::id(),
        N.fetch_add(1, Ordering::Relaxed)
    )
}

fn tail(s: &str, lines: usize) -> String {
    let v: Vec<&str> = s.lines().collect();
    v[v.len().saturating_sub(lines)..].join("\n")
}

pub mod cluster;
pub mod practice;

#[cfg(all(test, unix))]
mod tests;
