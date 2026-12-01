//! Caso de uso «estudo» — **independente de Tauri** (Etapa 3, 13º grupo).
//!
//! O núcleo do «cérebro» dxtutor (currículo + avaliação) vivia em `lib.rs` dentro dos
//! `#[tauri::command]`. As *regras* que não pertencem a nenhum mecanismo externo mudam-se
//! para cá como funções puras/testáveis, deixando os adaptadores (`commands::study`) só
//! com a fronteira IPC (serde + `spawn_blocking` + mapeamento erro→`String`):
//!
//! - a **classificação pedagógica** de um passo guiado ([`course_step`], [`step_language`],
//!   [`step_is_autonomous`]) e a **política de estudo** que daí decorre ([`study_policy`]);
//!   estas servem também o grupo `assistant` (`crate::study::step_language` /
//!   `step_is_autonomous`), por isso vivem aqui, não no adaptador;
//! - o **carregamento** do projecto/curso/glossário/guia com o seu erro de contrato
//!   ([`StudyError`]) — o que antes eram `ok_or_else(|| format!(...))` dispersos;
//! - a **avaliação honesta** de uma submissão ([`grade_phase`] para a fase do projecto,
//!   [`grade_step`] para um desafio de curso): localizam o alvo, constroem o `Phase` e
//!   reusam `tutor_eval::assess` (a fonte de verdade); devolvem o `Assessment` + o `Phase`
//!   avaliado (o gabarito viaja com a fase) para o adaptador mapear no DTO.
//!
//! O mecanismo de avaliação/conteúdo já era Tauri-free (`tutor_core`, `tutor_eval`,
//! `tutor_llm`); esta fatia é a fachada que o adaptador IPC e o crate de teste atravessam
//! sem ver tipos Tauri. Os provedores LLM de `request_hint`/`plan`/`fix` ficam no adaptador
//! (constrói o pedido e chama `tutor_llm`), mas a *regra* offline de sugestão curada
//! ([`curated_hint`]) e o contexto do passo ([`hint_context`]) vivem aqui.
//!
//! Os DTOs serializáveis (`ProjectDto`, `AssessmentDto`, …) continuam em `lib.rs`
//! `pub(crate)`: são a fronteira de serialização para o webview, partilhados entre grupos.

use std::collections::BTreeMap;

use tutor_core::{Course, Glossary, Level, Phase, Project, StepKind, StudyGuide};
use tutor_eval::Assessment;
use tutor_llm::policy::{policy_for, Mode, StudyPolicy};

/// O projecto que o editor carrega. Mantido num só sítio para um futuro selector ser fácil.
pub const PROJECT_ID: &str = "rust-word-frequency";

// ── Fonte única de cursos: embutidos + plugins instalados ────────────────────────────

/// Os cursos embutidos no binário, lidos uma só vez (antes cada consulta re-parseava o TOML).
fn builtin() -> &'static [Course] {
    static BUILTIN: std::sync::OnceLock<Vec<Course>> = std::sync::OnceLock::new();
    BUILTIN.get_or_init(tutor_core::builtin_courses)
}

/// Os cursos dos plugins instalados, em cache até o registo (`installed.json`) mudar — uma
/// instalação pelo `dxt` com a app aberta também é vista.
fn plugin_courses() -> Vec<Course> {
    type Cache = Option<(
        std::path::PathBuf,
        Option<std::time::SystemTime>,
        Vec<Course>,
    )>;
    static CACHE: std::sync::Mutex<Cache> = std::sync::Mutex::new(None);
    let Ok(store) = tutor_plugins::Store::open_default() else {
        return Vec::new();
    };
    let stamp = store.fingerprint();
    let mut cache = CACHE.lock().unwrap_or_else(|p| p.into_inner());
    if let Some((root, s, courses)) = cache.as_ref() {
        if root == store.root() && *s == stamp {
            return courses.clone();
        }
    }
    let courses: Vec<Course> = store.courses().into_iter().map(|(_, c)| c).collect();
    *cache = Some((store.root().to_path_buf(), stamp, courses.clone()));
    courses
}

/// Todos os cursos: os embutidos primeiro, depois os dos plugins. A instalação recusa ids de
/// curso/passo repetidos, por isso um plugin nunca faz sombra a um curso embutido.
///
/// Um curso de plugin com o MESMO id de um embutido substitui-o: é assim que um plugin oficial
/// (`ngolacloud/dxtutor-course-rust`) entrega conteúdo mais recente do que o que veio com a app.
pub fn all_courses() -> Vec<Course> {
    let plugins = plugin_courses();
    let mut all: Vec<Course> = builtin()
        .iter()
        .filter(|b| !plugins.iter().any(|p| p.id == b.id))
        .cloned()
        .collect();
    all.extend(plugins);
    all
}

/// Os cursos embutidos (a instalação de plugins precisa deles para detectar ids repetidos).
pub fn builtin_courses() -> &'static [Course] {
    builtin()
}

/// O início da mensagem de [`StudyError::Forbidden`]: a UI diz o resto na língua da IDE.
pub const ANSWER_FORBIDDEN: &str = "ANSWER_FORBIDDEN";
/// O início da mensagem quando a imagem do curso traz um avaliador que ainda não corre lições.
pub const GRADER_TOO_OLD: &str = "GRADER_TOO_OLD";

/// Erro tipado da fatia de estudo. As variantes com mensagem de contrato passam pelo
/// [`Display`], que reproduz EXACTAMENTE as mensagens que `lib.rs` emitia (o adaptador
/// mapeia-as para `String` na fronteira IPC, sem as reescrever).
///
/// [`Display`]: std::fmt::Display
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StudyError {
    /// `load_project` não encontrou o projecto com este id.
    ProjectNotFound(String),
    /// A fase pedida não existe no projecto.
    PhaseNotFound(String),
    /// Nenhum passo de curso tem este id.
    StepNotFound(String),
    /// O passo existe mas não é um desafio (`challenge`) — não dá para avaliar.
    NotAChallenge(String),
    /// Não há curso para esta linguagem.
    NoCourse(String),
    /// Não há curso para este framework/ferramenta (`subject`).
    NoSubjectCourse(String),
    /// O passo não tem uma lição com programas para correr.
    NotALesson(String),
    /// Foram entregues ficheiros para um passo que não é de projecto.
    NotAProject(String),
    /// Não há glossário para esta linguagem.
    NoGlossary(String),
    /// Não há guia de estudo para esta linguagem/unidade.
    NoStudyGuide { language: String, unit: String },
    /// O curso avalia-se offline contra uma cache que ainda não foi preparada (ou cujas
    /// dependências mudaram): a mensagem diz o que fazer e começa por `COURSE_NOT_PREPARED`.
    NotPrepared(String),
    /// Não há curso com este id.
    NoCourseId(String),
    /// O curso não tem nada a preparar (sem `[build] prepare`).
    NothingToPrepare(String),
    /// A resposta usa algo que o desafio proíbe (`.clone()`).
    Forbidden(String),
    /// A avaliação (`tutor_eval::assess`) falhou — erro cru anexado.
    Eval(String),
}

impl std::fmt::Display for StudyError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            StudyError::ProjectNotFound(id) => write!(f, "project `{id}` not found"),
            StudyError::PhaseNotFound(id) => write!(f, "phase `{id}` not found"),
            StudyError::StepNotFound(id) => write!(f, "step `{id}` not found"),
            StudyError::NotAChallenge(id) => write!(f, "step `{id}` is not a challenge"),
            StudyError::NoCourse(lang) => write!(f, "no course for language `{lang}`"),
            StudyError::NoSubjectCourse(s) => write!(f, "no course for `{s}`"),
            StudyError::NotALesson(id) => write!(f, "step `{id}` has no lesson"),
            StudyError::NotAProject(id) => write!(f, "step `{id}` is not a project step"),
            StudyError::NoGlossary(lang) => write!(f, "no glossary for language `{lang}`"),
            StudyError::NoStudyGuide { language, unit } => {
                write!(f, "no study guide for language `{language}` unit `{unit}`")
            }
            StudyError::NotPrepared(m) => f.write_str(m),
            StudyError::NoCourseId(id) => write!(f, "no course with id `{id}`"),
            StudyError::NothingToPrepare(id) => {
                write!(
                    f,
                    "course `{id}` has nothing to prepare (no `[build] prepare`)"
                )
            }
            StudyError::Forbidden(what) => write!(f, "{ANSWER_FORBIDDEN}: {what}"),
            StudyError::Eval(e) => write!(f, "evaluation failed: {e}"),
        }
    }
}

impl std::error::Error for StudyError {}

// ── Classificação pedagógica + política de estudo (regras puras, partilhadas) ────────

/// Encontra um passo de curso guiado por id em todos os cursos embutidos; devolve a
/// linguagem do curso ao lado do passo. O frontend endereça hints/diagnósticos por id de
/// passo (passado como `phaseId`/`stepId`).
pub fn course_step(step_id: &str) -> Option<(String, tutor_core::Step)> {
    for course in all_courses() {
        if let Some(step) = course.step(step_id) {
            return Some((course.language.clone(), step.clone()));
        }
    }
    None
}

/// Linguagem do curso do passo (por omissão `"rust"` quando o id é desconhecido).
pub fn step_language(step_id: &str) -> String {
    course_step(step_id)
        .map(|(lang, _)| lang)
        .unwrap_or_else(|| "rust".to_string())
}

/// É `step_id` um exercício de aplicação autónoma (um desafio que o aluno tem de
/// implementar), por oposição a um drill de transcrição ou conceito? Ids desconhecidos
/// tratam-se como autónomos (falha fechada para o contrato mais estrito).
pub fn step_is_autonomous(step_id: Option<&str>) -> bool {
    match step_id {
        Some(id) => course_step(id)
            .map(|(_, s)| matches!(s.kind, StepKind::Challenge))
            .unwrap_or(true),
        None => true,
    }
}

/// A política de estudo activa para o modo + passo dados. O frontend usa-a para esconder
/// superfícies de solução/escrita enquanto um exercício está aberto (defesa em profundidade);
/// o backend aplica a mesma política independentemente do que a UI mostra.
pub fn study_policy(mode: &str, step_id: Option<&str>) -> StudyPolicy {
    policy_for(Mode::parse(mode), step_is_autonomous(step_id))
}

// ── Carregamento de conteúdo (erro de contrato tipado) ───────────────────────────────

/// Carrega o projecto que o editor abre, ou [`StudyError::ProjectNotFound`].
pub fn load_project() -> Result<Project, StudyError> {
    tutor_core::load_project(PROJECT_ID)
        .ok_or_else(|| StudyError::ProjectNotFound(PROJECT_ID.to_string()))
}

/// Carrega uma fase (owned) do projecto por id, ou um erro legível.
pub fn load_phase(phase_id: &str) -> Result<Phase, StudyError> {
    load_project()?
        .phase(phase_id)
        .cloned()
        .ok_or_else(|| StudyError::PhaseNotFound(phase_id.to_string()))
}

/// Carrega o curso guiado de uma linguagem (ex. `"rust"`), ou [`StudyError::NoCourse`].
/// Só cursos de LINGUAGEM: um curso de Django também se avalia em `python`, mas não é «o
/// curso de Python».
pub fn course(language: &str) -> Result<Course, StudyError> {
    find_course(&all_courses(), language, None)
}

/// [`course`] ou, com `subject`, o curso do framework/ferramenta com esse id
/// ([`StudyError::NoSubjectCourse`] quando não há).
pub fn course_for(language: &str, subject: Option<&str>) -> Result<Course, StudyError> {
    find_course(&all_courses(), language, subject)
}

fn find_course(
    courses: &[Course],
    language: &str,
    subject: Option<&str>,
) -> Result<Course, StudyError> {
    match subject.map(str::trim).filter(|s| !s.is_empty()) {
        Some(sub) => courses
            .iter()
            .find(|c| c.category.has_subject() && c.subject.eq_ignore_ascii_case(sub))
            .cloned()
            .ok_or_else(|| StudyError::NoSubjectCourse(sub.to_string())),
        None => courses
            .iter()
            .find(|c| !c.category.has_subject() && c.language.eq_ignore_ascii_case(language.trim()))
            .cloned()
            .ok_or_else(|| StudyError::NoCourse(language.to_string())),
    }
}

/// Todos os cursos embutidos (um por currículo/linguagem), para o onboarding construir o
/// selector de linguagens dinamicamente.
pub fn courses() -> Vec<Course> {
    all_courses()
}

/// Carrega o glossário curado de uma linguagem, ou [`StudyError::NoGlossary`].
pub fn glossary(language: &str) -> Result<Glossary, StudyError> {
    tutor_core::load_glossary(language).ok_or_else(|| StudyError::NoGlossary(language.to_string()))
}

/// Carrega o guia de estudo (remediação) de uma unidade numa linguagem, ou
/// [`StudyError::NoStudyGuide`].
pub fn study_guide(language: &str, unit_id: &str) -> Result<StudyGuide, StudyError> {
    tutor_core::load_study_guide(language, unit_id).ok_or_else(|| StudyError::NoStudyGuide {
        language: language.to_string(),
        unit: unit_id.to_string(),
    })
}

// ── Avaliação honesta (reusa `tutor_eval::assess`, a fonte de verdade) ───────────────

/// Avalia o código do aluno para uma fase do projecto: corre os testes ocultos (fonte de
/// verdade) e, em sucesso, mede complexidade. Devolve o `Assessment` + o `Phase` avaliado
/// (o gabarito viaja com a fase) para o adaptador revelar o gabarito só em sucesso.
pub fn grade_phase(phase_id: &str, code: &str) -> Result<(Assessment, Phase), StudyError> {
    let phase = load_phase(phase_id)?;
    let assessment =
        tutor_eval::assess(&phase, code).map_err(|e| StudyError::Eval(e.to_string()))?;
    Ok((assessment, phase))
}

/// Avalia um passo `challenge`: localiza-o em todas as unidades dos cursos, constrói um
/// `Phase` a partir dele e reusa o avaliador honesto (`tutor_eval::assess`).
pub fn grade_step(step_id: &str, code: &str) -> Result<(Assessment, Phase), StudyError> {
    grade_step_in(step_id, None, code)
}

/// [`grade_step`] restrito aos cursos de uma linguagem. Rust e Go repetem ids de passo
/// (`ch1-greet`, `ch3-sign`, …): sem a linguagem, um desafio Go com um desses ids era
/// avaliado contra o passo Rust (o primeiro curso encontrado).
pub fn grade_step_in(
    step_id: &str,
    language: Option<&str>,
    code: &str,
) -> Result<(Assessment, Phase), StudyError> {
    grade_in(&all_courses(), step_id, language, Submission::Code(code))
}

/// Avalia um passo de PROJECTO com os ficheiros editáveis que o aluno entrega (caminho →
/// conteúdo). Os que faltam ficam como no starter; um ficheiro só de leitura ou desconhecido
/// é recusado (ver `tutor_core::ProjectFiles::learner_tree`). Um passo de um só ficheiro dá
/// [`StudyError::NotAProject`].
pub fn grade_step_files(
    step_id: &str,
    language: Option<&str>,
    files: &BTreeMap<String, String>,
) -> Result<(Assessment, Phase), StudyError> {
    grade_in(&all_courses(), step_id, language, Submission::Files(files))
}

/// O que o aluno entrega: o código de um ficheiro (num passo de projecto, o ficheiro
/// principal) ou os ficheiros de um passo de projecto.
#[derive(Debug, Clone, Copy)]
pub enum Submission<'a> {
    Code(&'a str),
    Files(&'a BTreeMap<String, String>),
}

/// Recusa uma resposta que usa o que o desafio proíbe, antes de compilar o que quer que seja.
fn refuse_forbidden(
    step: &tutor_core::Step,
    submission: &Submission<'_>,
) -> Result<(), StudyError> {
    let used = |code: &str| {
        tutor_core::lesson::forbidden(code, &step.forbid)
            .map(|f| StudyError::Forbidden(f.to_string()))
    };
    let found = match submission {
        Submission::Code(code) => used(code),
        Submission::Files(files) => files.values().find_map(|c| used(c)),
    };
    found.map_or(Ok(()), Err)
}

/// A regra da avaliação sobre uma lista de cursos dada (testável sem o registo de plugins).
pub fn grade_in(
    courses: &[Course],
    step_id: &str,
    language: Option<&str>,
    submission: Submission<'_>,
) -> Result<(Assessment, Phase), StudyError> {
    let wanted = language.map(|l| l.trim().to_ascii_lowercase());
    for course in courses {
        if wanted
            .as_deref()
            .is_some_and(|l| !course.language.eq_ignore_ascii_case(l))
        {
            continue;
        }
        if let Some(step) = course.step(step_id) {
            // O `Phase` do curso: o passo com os ficheiros de apoio do curso (`[support]`).
            let phase = course
                .phase(step, Level::Basico)
                .ok_or_else(|| StudyError::NotAChallenge(step_id.to_string()))?;
            refuse_forbidden(step, &submission)?;
            // Sem avaliador para a linguagem, o `tutor_eval` cairia no Rust e compilaria o
            // desafio como Rust: melhor um erro honesto e claro.
            if !tutor_eval::language_supported(&course.language) {
                return Err(StudyError::Eval(format!(
                    "grading for {} is not available yet",
                    course.language
                )));
            }
            // Um curso preparado uma vez avalia-se offline contra a sua cache: sem ela, a recusa
            // diz o que fazer (preparar o curso), antes de compilar o que quer que seja.
            if let Some(cache) = &phase.build.cache {
                // Num curso de cluster só os passos ao vivo usam a cache (os outros são offline).
                if tutor_core::livecheck::phase_needs_cache(&phase) {
                    prepared_or_refuse(cache)?;
                }
            }
            let assessment = match submission {
                Submission::Code(code) => tutor_eval::assess(&phase, code),
                Submission::Files(files) => {
                    if phase.project.is_none() {
                        return Err(StudyError::NotAProject(step_id.to_string()));
                    }
                    tutor_eval::assess_project(&phase, files)
                }
            }
            .map_err(|e| StudyError::Eval(e.to_string()))?;
            return Ok((assessment, phase));
        }
    }
    Err(StudyError::StepNotFound(step_id.to_string()))
}

// ── Avaliar no contentor do curso (ADR-0008, F2) ──────────────────────────────────────────

/// O curso e o passo `step_id` (na linguagem pedida, se veio uma), entre `courses`.
fn course_of_step<'a>(
    courses: &'a [Course],
    step_id: &str,
    language: Option<&str>,
) -> Option<(&'a Course, &'a tutor_core::Step)> {
    courses.iter().find_map(|c| {
        if language.is_some_and(|l| !c.language.eq_ignore_ascii_case(l.trim())) {
            return None;
        }
        c.step(step_id).map(|s| (c, s))
    })
}

/// O ambiente de contentor do curso `course_id`, se está instalado com um `.devcontainer/`.
pub fn course_env_of(course_id: &str) -> Result<Option<crate::course_env::CourseEnv>, StudyError> {
    let Ok(store) = tutor_plugins::Store::open_default() else {
        return Ok(None);
    };
    let env =
        crate::course_env::find(&store, course_id).map_err(|e| StudyError::Eval(e.to_string()))?;
    if env.is_some() && declares_cache(&all_courses(), course_id) {
        return Err(StudyError::Eval(format!(
            "the course {course_id} has a .devcontainer and also `[build] prepare` of images or a practice \
             cluster, which its container cannot use"
        )));
    }
    Ok(env)
}

/// O curso pede uma preparação que a imagem dele não pode trazer (imagens, cluster)? No contentor dele não há nenhuma:
/// avaliar daria sempre `COURSE_NOT_PREPARED` e o «Prepare course» diria que está pronto.
fn declares_cache(courses: &[tutor_core::Course], course_id: &str) -> bool {
    courses.iter().any(|c| {
        c.id == course_id && c.build.prepare && !tutor_core::build::deps_fit_in_image(&c.language)
    })
}

/// Avalia o passo no contentor do curso quando o curso o tem (`None`: o curso não tem `.devcontainer/` e segue
/// o caminho antigo, [`grade_in`]). Devolve o relatório do avaliador e o `Phase` (a IDE é que revela a solução).
pub fn grade_in_container(
    step_id: &str,
    language: Option<&str>,
    submission: Submission<'_>,
) -> Result<Option<(tutor_core::grade::GradeReport, Phase)>, StudyError> {
    let courses = all_courses();
    let Some((course, step)) = course_of_step(&courses, step_id, language) else {
        return Ok(None);
    };
    let Some(env) = course_env_of(&course.id)? else {
        return Ok(None);
    };
    let phase = course
        .phase(step, Level::Basico)
        .ok_or_else(|| StudyError::NotAChallenge(step_id.to_string()))?;
    refuse_forbidden(step, &submission)?;
    let rt = crate::course_env::runtime().map_err(StudyError::Eval)?;
    let submission = match submission {
        Submission::Code(code) => tutor_core::grade::Submission::Code {
            code: code.to_string(),
        },
        Submission::Files(files) => tutor_core::grade::Submission::Files {
            files: files.clone(),
        },
    };
    let req =
        tutor_core::grade::GradeRequest::new(step_id, Some(course.language.clone()), submission);
    let timeout = crate::course_env::grade_timeout(course.build.timeout_secs);
    match crate::course_env::grade(&rt, &env, &req, timeout) {
        Ok(report) => Ok(Some((report, phase))),
        Err(e @ crate::course_env::EnvError::NotPrepared(_)) => {
            Err(StudyError::NotPrepared(e.to_string()))
        }
        Err(e) => Err(StudyError::Eval(e.to_string())),
    }
}

// ── Correr um programa de uma lição ──────────────────────────────────────────────────────

/// Corre um programa de uma lição (o do curso, ou o que o aluno fez dele): no contentor do curso quando ele o tem,
/// senão como um drill. Só passos com lição, para isto não ser uma segunda porta para correr código solto.
pub fn run_lesson(
    step_id: &str,
    language: Option<&str>,
    code: &str,
) -> Result<tutor_core::grade::Ran, StudyError> {
    let courses = all_courses();
    let (course, step) = course_of_step(&courses, step_id, language)
        .ok_or_else(|| StudyError::StepNotFound(step_id.to_string()))?;
    if step.lesson.is_empty() {
        return Err(StudyError::NotALesson(step_id.to_string()));
    }
    if let Some(env) = course_env_of(&course.id)? {
        let rt = crate::course_env::runtime().map_err(StudyError::Eval)?;
        let req = tutor_core::grade::GradeRequest::new(
            step_id,
            Some(course.language.clone()),
            tutor_core::grade::Submission::Run {
                code: code.to_string(),
            },
        );
        let timeout = crate::course_env::grade_timeout(course.build.timeout_secs);
        return match crate::course_env::grade(&rt, &env, &req, timeout) {
            Ok(report) => report
                .run
                .ok_or_else(|| StudyError::Eval("the grader did not run the program".into())),
            Err(e) => Err(lesson_error(e)),
        };
    }
    if !tutor_eval::language_supported(&course.language) {
        return Err(StudyError::Eval(format!(
            "running {} is not available yet",
            course.language
        )));
    }
    let out = tutor_eval::run_course_program(
        &course.language,
        code,
        &step.dependencies,
        &course.support_files,
        &step.build,
    )
    .map_err(|e| StudyError::Eval(e.to_string()))?;
    Ok(tutor_core::grade::Ran {
        ok: out.ok,
        stdout: out.stdout,
        stderr: out.stderr,
    })
}

fn lesson_error(e: crate::course_env::EnvError) -> StudyError {
    use crate::course_env::EnvError;
    match e {
        EnvError::NotPrepared(_) => StudyError::NotPrepared(e.to_string()),
        // Só o que um avaliador anterior ao 0.9.0 diz; outro pedido recusado mostra-se como veio.
        EnvError::Grade(m)
            if m.starts_with(tutor_core::grade::codes::BAD_REQUEST)
                && m.contains("unknown variant `run`") =>
        {
            StudyError::Eval(format!("{GRADER_TOO_OLD}: {m}"))
        }
        e => StudyError::Eval(e.to_string()),
    }
}

// ── Preparar um curso (Learn P1): a única porta para a rede, aprovada pelo humano ────────

/// Recusa com [`StudyError::NotPrepared`] um curso cuja cache não está pronta.
fn prepared_or_refuse(cache: &tutor_core::CourseCache) -> Result<(), StudyError> {
    use tutor_eval::course_cache::{not_prepared_message, root, status, Status};
    let root =
        root().ok_or_else(|| StudyError::NotPrepared(not_prepared_message(&cache.key, false)))?;
    match status(&root, cache).map_err(|e| StudyError::Eval(e.to_string()))? {
        Status::Ready(_) => Ok(()),
        Status::Missing => Err(StudyError::NotPrepared(not_prepared_message(
            &cache.key, false,
        ))),
        Status::Stale(_) => Err(StudyError::NotPrepared(not_prepared_message(
            &cache.key, true,
        ))),
    }
}

/// A cache de um curso (pelo seu id) que se prepara uma vez, ou `None` quando o curso não tem
/// nada a preparar.
pub fn course_cache_of(
    courses: &[Course],
    course_id: &str,
) -> Result<Option<tutor_core::CourseCache>, StudyError> {
    let course = courses
        .iter()
        .find(|c| c.id == course_id)
        .ok_or_else(|| StudyError::NoCourseId(course_id.to_string()))?;
    Ok(course
        .units
        .iter()
        .flat_map(|u| &u.steps)
        .find_map(|s| s.build.cache.clone()))
}

/// O estado da preparação de um curso, com o comando exacto a aprovar.
#[derive(Debug, Clone, PartialEq)]
pub struct PrepareStatus {
    /// O curso precisa de uma preparação (tem `[build] prepare`).
    pub needed: bool,
    /// `not-needed`, `missing`, `stale` ou `ready`.
    pub state: &'static str,
    /// O plano (comandos e pastas) quando há algo a preparar.
    pub plan: Option<tutor_eval::course_cache::Plan>,
    pub marker: Option<tutor_eval::course_cache::Marker>,
    /// O tempo limite (s) de cada compilação deste curso.
    pub timeout_secs: u64,
}

/// O estado da preparação do curso `course_id` em `root` (a raiz das caches).
pub fn prepare_status_in(
    courses: &[Course],
    course_id: &str,
    root: &std::path::Path,
) -> Result<PrepareStatus, StudyError> {
    use tutor_eval::course_cache::{plan, status, Status};
    let timeout_secs = courses
        .iter()
        .find(|c| c.id == course_id)
        .map(|c| c.build.timeout_secs)
        .unwrap_or(0);
    let Some(cache) = course_cache_of(courses, course_id)? else {
        return Ok(PrepareStatus {
            needed: false,
            state: "not-needed",
            plan: None,
            marker: None,
            timeout_secs,
        });
    };
    fn eval(e: impl std::fmt::Display) -> StudyError {
        StudyError::Eval(e.to_string())
    }
    let (state, marker) = match status(root, &cache).map_err(eval)? {
        Status::Ready(m) => ("ready", Some(m)),
        Status::Stale(m) => ("stale", Some(m)),
        Status::Missing => ("missing", None),
    };
    Ok(PrepareStatus {
        needed: true,
        state,
        plan: Some(plan(root, &cache).map_err(eval)?),
        marker,
        timeout_secs,
    })
}

/// O plano de preparação do curso `course_id` que o humano aprovou: recusa quando o comando
/// aprovado não é o plano de agora (o curso mudou entre o diálogo e o clique).
pub fn approved_plan_in(
    courses: &[Course],
    course_id: &str,
    root: &std::path::Path,
    approved_command: &str,
) -> Result<tutor_eval::course_cache::Plan, StudyError> {
    let st = prepare_status_in(courses, course_id, root)?;
    let plan = st
        .plan
        .ok_or_else(|| StudyError::NothingToPrepare(course_id.to_string()))?;
    if plan.command != approved_command {
        return Err(StudyError::Eval(
            "the approved command is not this course's current preparation; ask again".into(),
        ));
    }
    Ok(plan)
}

// ── O cluster de prática (Learn P3b) ─────────────────────────────────────────────────────

/// `true` quando o curso tem passos que se verificam ao vivo no cluster de prática.
pub fn course_is_live(course: &Course) -> bool {
    course
        .units
        .iter()
        .flat_map(|u| &u.steps)
        .filter_map(|s| s.project.as_ref())
        .any(tutor_core::livecheck::step_is_live)
}

/// O cluster de prática do curso `course_id` (`None` num curso sem passos ao vivo) e se a sua
/// cache está pronta.
pub fn cluster_of(
    courses: &[Course],
    course_id: &str,
    root: &std::path::Path,
) -> Result<Option<(tutor_eval::kindbox::Sandbox, bool)>, StudyError> {
    let course = courses
        .iter()
        .find(|c| c.id == course_id)
        .ok_or_else(|| StudyError::NoCourseId(course_id.to_string()))?;
    if !course_is_live(course) {
        return Ok(None);
    }
    let Some(cache) = course_cache_of(courses, course_id)? else {
        return Ok(None);
    };
    fn err(e: impl std::fmt::Display) -> StudyError {
        StudyError::Eval(e.to_string())
    }
    let sb = tutor_eval::course_cache::layout(root, &cache.key)
        .map_err(err)?
        .sandbox();
    let ready = tutor_eval::course_cache::status(root, &cache)
        .map_err(err)?
        .is_ready();
    Ok(Some((sb, ready)))
}

/// Uma vez por processo: de minuto a minuto, apaga os clusters de prática parados há 20 minutos e
/// os que uma execução anterior deixou (só os `dxtutor-*` das caixas do dxtutor). A preparação do
/// curso, aprovada, diz que é assim.
pub fn start_cluster_reaper() {
    static STARTED: std::sync::Once = std::sync::Once::new();
    STARTED.call_once(|| {
        std::thread::spawn(|| loop {
            if let Some(root) = tutor_eval::course_cache::root() {
                let idle = std::time::Duration::from_secs(tutor_eval::kindbox::IDLE_SECS);
                for gone in tutor_eval::kindbox::cleanup(&root, idle) {
                    eprintln!(
                        "dxtutor: deleted the practice cluster {} of course {} (idle or left behind)",
                        gone.cluster, gone.course
                    );
                }
            }
            std::thread::sleep(std::time::Duration::from_secs(60));
        });
    });
}

// ── Sugestão (a regra offline curada; o provedor LLM fica no adaptador) ──────────────

/// Sugestão curada e offline-safe quando a fase embarca uma (ex. o cenário «contar
/// caracteres»): devolve `(texto, nível ajustado a 1..3)`. Determinística e sem modelo — o
/// caminho essencial funciona sem provedor. `None` → o adaptador cai para o provedor.
pub fn curated_hint(phase_id: &str, level: u8) -> Option<(String, u8)> {
    let phase = tutor_core::find_phase(phase_id)?;
    phase
        .hint(level)
        .map(|hint| (hint.to_string(), level.clamp(1, 3)))
}

/// Contexto `(instructions, entry)` de um passo guiado, para alimentar o pedido ao
/// provedor quando não há sugestão curada. Vazio quando o id é desconhecido.
pub fn hint_context(phase_id: &str) -> (String, String) {
    match course_step(phase_id) {
        Some((_, step)) => (step.instructions.clone(), step.entry.clone()),
        None => (String::new(), String::new()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_course_with_a_prepared_cache_is_recognised() {
        let courses = tutor_core::builtin_courses();
        assert!(declares_cache(&courses, "kubernetes-basics"));
        // As imagens de prática puxam-se para o motor da máquina (ADR-0008).
        assert!(!declares_cache(&courses, "podman-basics"));
        assert!(!declares_cache(&courses, "docker-basics"));
        // O cargo e o pip cabem na imagem do curso.
        assert!(!declares_cache(&courses, "seiva-basics"));
        assert!(!declares_cache(&courses, "django-basics"));
        assert!(!declares_cache(&courses, "python-basics"));
        assert!(!declares_cache(&courses, "no-such-course"));
    }

    #[test]
    fn project_loads_and_unknown_language_errors_are_typed() {
        // O projecto do editor existe (conteúdo embutido).
        assert!(load_project().is_ok());
        assert_eq!(load_project().unwrap().id, PROJECT_ID);

        // Cursos: pelo menos o de Rust existe; linguagem inexistente → erro de contrato.
        assert!(course("rust").is_ok());
        assert_eq!(
            course("klingon").unwrap_err(),
            StudyError::NoCourse("klingon".to_string())
        );
        assert_eq!(
            glossary("klingon").unwrap_err().to_string(),
            "no glossary for language `klingon`"
        );
        assert_eq!(
            study_guide("klingon", "u1").unwrap_err().to_string(),
            "no study guide for language `klingon` unit `u1`"
        );
        assert!(!courses().is_empty());
    }

    #[test]
    fn grading_an_unknown_target_is_a_typed_error_without_compiling() {
        // Alvos inexistentes falham ANTES de qualquer compilação (rápido e determinístico).
        assert_eq!(
            grade_step("no-such-step", "fn main() {}").unwrap_err(),
            StudyError::StepNotFound("no-such-step".to_string())
        );
        assert_eq!(
            grade_phase("no-such-phase", "fn main() {}").unwrap_err(),
            StudyError::PhaseNotFound("no-such-phase".to_string())
        );
    }

    fn fixture_course() -> Course {
        let raw = std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../crates/tutor-plugins/tests/fixtures/framework-project/courses/minishop.toml"
        ))
        .expect("fixture");
        Course::parse(&raw, tutor_core::CourseFormat::Toml).unwrap()
    }

    #[test]
    fn framework_courses_are_found_by_subject_never_as_the_language_course() {
        let mut courses = vec![fixture_course()];
        // Nem com o curso de framework PRIMEIRO na lista o «curso de Python» passa a ser ele.
        courses.extend(tutor_core::builtin_courses());
        assert_eq!(
            find_course(&courses, "python", None).unwrap().id,
            "python-basics"
        );
        assert_eq!(
            find_course(&courses, "python", Some("minishop"))
                .unwrap()
                .id,
            "minishop-fixture"
        );
        assert_eq!(
            find_course(&courses, "python", Some("django")).unwrap().id,
            "django-basics"
        );
        assert_eq!(
            find_course(&courses, "python", Some("flask"))
                .unwrap_err()
                .to_string(),
            "no course for `flask`"
        );
    }

    #[test]
    fn project_steps_grade_files_and_refuse_files_for_single_file_steps() {
        // grading runs on the host here: hold the engine so a parallel test can't switch it
        let _engine = crate::sandbox::EngineGuard::take();
        crate::sandbox::set_engine("host").unwrap();
        let courses = vec![fixture_course()];
        let files = |pairs: &[(&str, &str)]| -> BTreeMap<String, String> {
            pairs
                .iter()
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .collect()
        };
        // Ficheiros para um passo que não é de projecto: erro tipado, sem correr nada.
        let mut single = fixture_course();
        single.units[0].steps[2].project = None;
        single.units[0].steps[2].gabarito = Some(tutor_core::Gabarito {
            justification_pt: String::new(),
            solution: String::new(),
            time: String::new(),
            space: String::new(),
            justification: String::new(),
        });
        assert_eq!(
            grade_in(
                &[single],
                "msf-p1-cart",
                Some("python"),
                Submission::Files(&files(&[]))
            )
            .unwrap_err(),
            StudyError::NotAProject("msf-p1-cart".into())
        );
        // Um ficheiro só de leitura é recusado antes de avaliar.
        let err = grade_in(
            &courses,
            "msf-p1-cart",
            Some("python"),
            Submission::Files(&files(&[("shop/config.py", "VAT = 0\n")])),
        )
        .unwrap_err();
        assert!(err.to_string().contains("read-only"), "{err}");
        // A linguagem que filtra é a do runtime (python), não o subject.
        assert_eq!(
            grade_in(
                &courses,
                "msf-p1-cart",
                Some("minishop"),
                Submission::Files(&files(&[]))
            )
            .unwrap_err(),
            StudyError::StepNotFound("msf-p1-cart".into())
        );
        if !tutor_eval::find_plugin("python").is_some_and(|p| p.host_available()) {
            return;
        }
        let project = courses[0]
            .step("msf-p1-cart")
            .unwrap()
            .project
            .clone()
            .unwrap();
        let (good, phase) = grade_in(
            &courses,
            "msf-p1-cart",
            Some("python"),
            Submission::Files(&project.solution),
        )
        .unwrap();
        assert!(good.correctness.passed, "{}", good.correctness.raw);
        assert!(phase.project.is_some());
        let (bad, _) = grade_in(
            &courses,
            "msf-p1-cart",
            Some("python"),
            Submission::Files(&files(&[])),
        )
        .unwrap();
        assert!(!bad.correctness.passed);
        // A forma antiga (`code`) num passo de projecto: é o ficheiro principal.
        let (main_only, _) = grade_in(
            &courses,
            "msf-p1-cart",
            Some("python"),
            Submission::Code(&project.solution["shop/cart.py"]),
        )
        .unwrap();
        assert!(!main_only.correctness.passed, "prices.py is still the stub");
    }

    /// O que um desafio proíbe recusa-se antes de compilar; só um passo com lição corre programas.
    #[test]
    fn a_forbidden_answer_is_refused_and_only_lessons_run() {
        let courses = [tutor_core::load_course("rust-beginner").unwrap()];
        let err = grade_in(
            &courses,
            "ch6-stamp",
            Some("rust"),
            Submission::Code("pub fn stamp(r: String, n: u32) -> String { r.clone() }"),
        )
        .unwrap_err();
        assert_eq!(err, StudyError::Forbidden("clone".into()));
        assert_eq!(err.to_string(), "ANSWER_FORBIDDEN: clone");
        let files = BTreeMap::from([("src/lib.rs".to_string(), "x.clone()".to_string())]);
        let step = courses[0].step("ch6-stamp").unwrap();
        assert!(refuse_forbidden(step, &Submission::Files(&files)).is_err());
        assert!(refuse_forbidden(step, &Submission::Code("// no .clone() here")).is_ok());

        assert_eq!(
            run_lesson("ch6-stamp", Some("rust"), "fn main() {}").unwrap_err(),
            StudyError::NotALesson("ch6-stamp".into())
        );
        assert_eq!(
            run_lesson("no-such-step", None, "").unwrap_err(),
            StudyError::StepNotFound("no-such-step".into())
        );
        let old = lesson_error(crate::course_env::EnvError::Grade(
            "BAD_REQUEST: invalid request: unknown variant `run`".into(),
        ));
        assert!(old.to_string().contains(GRADER_TOO_OLD), "{old}");
        let other = lesson_error(crate::course_env::EnvError::Grade(
            "BAD_REQUEST: the report is not JSON".into(),
        ));
        assert!(!other.to_string().contains(GRADER_TOO_OLD), "{other}");
    }

    #[test]
    fn step_classification_and_policy_follow_the_contract() {
        // Id desconhecido → autónomo (falha fechada) e linguagem por omissão "rust".
        assert!(step_is_autonomous(Some("no-such-step")));
        assert!(step_is_autonomous(None));
        assert_eq!(step_language("no-such-step"), "rust");

        // A política de um passo autónomo esconde mais do que a de um não-autónomo; o
        // modo inválido cai no default de `Mode::parse`. (Comparamos a serialização para
        // não depender dos campos internos de `StudyPolicy`.)
        let autonomous = serde_json::to_value(study_policy("tutor", Some("no-such-step"))).unwrap();
        let free = serde_json::to_value(study_policy("livre", None)).unwrap();
        assert!(autonomous.is_object() && free.is_object());
    }

    /// O curso Django embutido prepara-se com uma cache pip (Learn P2a): o estado diz o que
    /// falta, o plano é o venv + `pip install --require-hashes` dos pacotes fixados, a lista dos
    /// pacotes vai para o diálogo, e só o comando aprovado (o plano actual) corre.
    #[test]
    fn the_builtin_django_course_prepares_a_pip_cache() {
        if tutor_eval::course_cache::host_python().is_none() {
            return;
        }
        let courses = tutor_core::builtin_courses();
        let django = find_course(&courses, "python", Some("django")).unwrap();
        assert_eq!(django.id, "django-basics");
        assert_eq!(
            find_course(&courses, "python", None).unwrap().id,
            "python-basics"
        );
        let tmp = tempfile::tempdir().unwrap();
        let st = prepare_status_in(&courses, "django-basics", tmp.path()).unwrap();
        assert!(st.needed);
        assert_eq!(st.state, "missing");
        assert_eq!(st.timeout_secs, 120);
        let plan = st.plan.expect("a plan");
        assert_eq!(plan.kind, tutor_core::CacheKind::Pip);
        let names: Vec<String> = plan
            .packages
            .iter()
            .map(|p| format!("{} {} {}", p.name, p.version, p.source))
            .collect();
        assert_eq!(
            names,
            [
                "Django 5.2.19 PyPI",
                "asgiref 3.12.1 PyPI",
                "sqlparse 0.6.1 PyPI"
            ]
        );
        assert!(plan
            .command
            .contains("--require-hashes --only-binary=:all:"));
        assert!(plan.command.contains("--index-url https://pypi.org/simple"));
        assert!(plan.layout.dir.starts_with(tmp.path()));
        // Only the command the human saw (the current plan) is accepted.
        assert!(approved_plan_in(&courses, "django-basics", tmp.path(), &plan.command).is_ok());
        let e = approved_plan_in(&courses, "django-basics", tmp.path(), "pip install evil")
            .unwrap_err();
        assert!(
            e.to_string()
                .contains("not this course's current preparation"),
            "{e}"
        );
        // A course without a [build] has nothing to prepare.
        let none = prepare_status_in(&courses, "python-basics", tmp.path()).unwrap();
        assert_eq!((none.needed, none.state), (false, "not-needed"));
    }

    /// O curso Dxjs embutido avalia-se com os seus ficheiros de apoio: sem eles,
    /// `import … from "@dxjs/core"` falhava e a solução nunca passava. Corre o Node real
    /// (saltado onde não há Node ou fora do motor `Host`).
    #[test]
    fn the_builtin_dxjs_course_grades_with_its_support_files() {
        let Some(ts) = tutor_eval::find_plugin("typescript") else {
            return;
        };
        if !ts.host_available() || tutor_eval::current_engine() != tutor_eval::SandboxEngine::Host {
            return;
        }
        let courses = tutor_core::builtin_courses();
        let dxjs = find_course(&courses, "typescript", Some("dxjs")).unwrap();
        assert_eq!(dxjs.id, "dxjs-basics");
        // O «curso de TypeScript» continua a ser o de linguagem.
        assert_eq!(
            find_course(&courses, "typescript", None).unwrap().id,
            "typescript-basics"
        );

        let step = dxjs.step("dxjs-u01-x1-counter").unwrap();
        let solution = step.gabarito.as_ref().unwrap().solution.clone();
        let (good, phase) = grade_in(
            &courses,
            "dxjs-u01-x1-counter",
            Some("typescript"),
            Submission::Code(&solution),
        )
        .unwrap();
        assert!(good.correctness.passed, "{}", good.correctness.raw);
        assert_eq!(phase.support.len(), dxjs.support.len());
        let (bad, _) = grade_in(
            &courses,
            "dxjs-u01-x1-counter",
            Some("typescript"),
            Submission::Code(&step.starter),
        )
        .unwrap();
        assert!(!bad.correctness.passed);

        // Um passo de projecto com os ficheiros editáveis entregues.
        let project = dxjs
            .step("dxjs-u07-p1-todo-store")
            .unwrap()
            .project
            .clone()
            .unwrap();
        let (ok, _) = grade_in(
            &courses,
            "dxjs-u07-p1-todo-store",
            Some("typescript"),
            Submission::Files(&project.solution),
        )
        .unwrap();
        assert!(ok.correctness.passed, "{}", ok.correctness.raw);
    }

    /// Os cursos de ferramentas (Learn P2b) avaliam-se pelo `submit_step` normal: a linguagem é
    /// `yaml`, os ids não chocam entre os dois cursos, e um passo só estrutural passa com a solução
    /// e falha com os ficheiros iniciais sem precisar de nenhuma ferramenta. Um curso de
    /// ferramenta nunca é «o curso» de uma linguagem.
    #[test]
    fn the_tool_courses_grade_through_submit_step() {
        let courses = tutor_core::builtin_courses();
        assert_eq!(
            find_course(&courses, "yaml", Some("kubernetes"))
                .unwrap()
                .id,
            "kubernetes-basics"
        );
        assert_eq!(
            find_course(&courses, "yaml", Some("delonix")).unwrap().id,
            "delonix-basics"
        );
        assert!(matches!(
            find_course(&courses, "yaml", None),
            Err(StudyError::NoCourse(_))
        ));
        let k8s = find_course(&courses, "yaml", Some("kubernetes")).unwrap();
        let project = k8s
            .step("k8s-p3-deployment")
            .unwrap()
            .project
            .clone()
            .unwrap();
        let (ok, _) = grade_in(
            &courses,
            "k8s-p3-deployment",
            Some("yaml"),
            Submission::Files(&project.solution),
        )
        .unwrap();
        assert!(ok.correctness.passed, "{}", ok.correctness.raw);
        let (bad, _) = grade_in(
            &courses,
            "k8s-p3-deployment",
            Some("yaml"),
            Submission::Files(&Default::default()),
        )
        .unwrap();
        assert!(!bad.correctness.passed);
        assert!(bad
            .correctness
            .raw
            .contains("✗ deployment.yaml › spec.replicas"));
        // Um só ficheiro (o `code` antigo) é o ficheiro principal do passo de projecto.
        let main = project.solution[&project.main].clone();
        let (ok, _) = grade_in(
            &courses,
            "k8s-p3-deployment",
            Some("yaml"),
            Submission::Code(&main),
        )
        .unwrap();
        assert!(ok.correctness.passed, "{}", ok.correctness.raw);
    }
}
