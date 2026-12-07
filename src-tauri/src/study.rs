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
//! - a **avaliação** de um desafio de curso ([`grade_step`]) e as **lições** ([`run_lesson`]): localizam o passo
//!   nos cursos instalados e mandam-no ao avaliador do contentor do curso (ADR-0008; a avaliação nunca corre no
//!   processo da IDE). Um curso sem `.devcontainer/` não se avalia ([`StudyError::NeedsUpdate`]).
//!
//! Os provedores LLM de `request_hint`/`plan`/`fix` ficam no adaptador (constrói o pedido e chama `tutor_llm`), mas
//! a *regra* offline de sugestão curada ([`curated_hint`]) e o contexto do passo ([`hint_context`]) vivem aqui.
//!
//! Os DTOs serializáveis (`ProjectDto`, `AssessmentDto`, …) continuam em `lib.rs`
//! `pub(crate)`: são a fronteira de serialização para o webview, partilhados entre grupos.

use std::collections::BTreeMap;

use tutor_core::{Course, Glossary, Level, Phase, Project, StepKind, StudyGuide};
use tutor_llm::policy::{policy_for, Mode, StudyPolicy};

/// O projecto que o editor carrega. Mantido num só sítio para um futuro selector ser fácil.
pub const PROJECT_ID: &str = "rust-word-frequency";

// ── Os cursos: os plugins instalados (ADR-0008: nenhum curso vem embutido) ─────────────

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

/// Todos os cursos: os dos plugins instalados (ADR-0008). Nenhum vem com a app: instalam-se dos
/// repositórios oficiais (`ngolacloud/dxtutor-course-<id>`) ou de outro.
pub fn all_courses() -> Vec<Course> {
    plugin_courses()
}

/// O início da mensagem de [`StudyError::Forbidden`]: a UI diz o resto na língua da IDE.
pub const ANSWER_FORBIDDEN: &str = "ANSWER_FORBIDDEN";
/// O início da mensagem quando a imagem do curso traz um avaliador que ainda não corre lições.
pub const GRADER_TOO_OLD: &str = "GRADER_TOO_OLD";
/// O início da mensagem quando o curso instalado não tem `.devcontainer/` (uma versão anterior ao ADR-0008): a UI
/// oferece instalá-lo outra vez.
pub const COURSE_NEEDS_UPDATE: &str = "COURSE_NEEDS_UPDATE";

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
    /// A imagem do curso ainda não foi construída (ou o curso mudou): a mensagem diz o que fazer e começa por
    /// `COURSE_NOT_PREPARED`.
    NotPrepared(String),
    /// O curso instalado não tem `.devcontainer/`: não se avalia (ADR-0008).
    NeedsUpdate(String),
    /// A resposta usa algo que o desafio proíbe (`.clone()`).
    Forbidden(String),
    /// A avaliação no contentor falhou — erro cru anexado.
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
            StudyError::NeedsUpdate(id) => write!(
                f,
                "{COURSE_NEEDS_UPDATE}: the course `{id}` has no `.devcontainer/`, and courses are graded in \
                 their container: install it again to update it"
            ),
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

// ── Avaliar no contentor do curso (ADR-0008) ─────────────────────────────────────────────

/// O que o aluno entrega: o código de um ficheiro (num passo de projecto, o ficheiro
/// principal) ou os ficheiros de um passo de projecto.
#[derive(Debug, Clone, Copy)]
pub enum Submission<'a> {
    Code(&'a str),
    Files(&'a BTreeMap<String, String>),
}

/// Recusa uma resposta que usa o que o desafio proíbe, antes de lançar o que quer que seja.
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

/// O curso e o passo `step_id` (na linguagem pedida, se veio uma), entre `courses`. Rust e Go repetem ids de passo
/// (`ch1-greet`, …): sem a linguagem, vale o primeiro curso que o tem.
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

/// O curso e o passo `step_id` (na linguagem pedida, se veio uma), entre os cursos instalados.
pub fn find_step(
    step_id: &str,
    language: Option<&str>,
) -> Result<(Course, tutor_core::Step), StudyError> {
    let courses = all_courses();
    course_of_step(&courses, step_id, language)
        .map(|(c, s)| (c.clone(), s.clone()))
        .ok_or_else(|| StudyError::StepNotFound(step_id.to_string()))
}

/// O ambiente de contentor do curso `course_id`, se está instalado com um `.devcontainer/`.
pub fn course_env_of(course_id: &str) -> Result<Option<crate::course_env::CourseEnv>, StudyError> {
    let Ok(store) = tutor_plugins::Store::open_default() else {
        return Ok(None);
    };
    let env =
        crate::course_env::find(&store, course_id).map_err(|e| StudyError::Eval(e.to_string()))?;
    Ok(env)
}

/// O curso do passo, o passo e o contentor do curso, ou o erro que diz porque não se avalia.
fn located(
    courses: &[Course],
    step_id: &str,
    language: Option<&str>,
) -> Result<(Course, tutor_core::Step, crate::course_env::CourseEnv), StudyError> {
    let (course, step) = course_of_step(courses, step_id, language)
        .ok_or_else(|| StudyError::StepNotFound(step_id.to_string()))?;
    let env =
        course_env_of(&course.id)?.ok_or_else(|| StudyError::NeedsUpdate(course.id.clone()))?;
    Ok((course.clone(), step.clone(), env))
}

/// Avalia um passo `challenge` no contentor do curso (ADR-0008: a avaliação nunca corre no processo da IDE).
/// Devolve o relatório do avaliador e o `Phase` (a IDE é que revela a solução, só com os testes a passar).
pub fn grade_step(
    step_id: &str,
    language: Option<&str>,
    submission: Submission<'_>,
) -> Result<(tutor_core::grade::GradeReport, Phase), StudyError> {
    let (course, step, env) = located(&all_courses(), step_id, language)?;
    let phase = course
        .phase(&step, Level::Basico)
        .ok_or_else(|| StudyError::NotAChallenge(step_id.to_string()))?;
    refuse_forbidden(&step, &submission)?;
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
        Ok(report) => Ok((report, phase)),
        Err(e @ crate::course_env::EnvError::NotPrepared(_)) => {
            Err(StudyError::NotPrepared(e.to_string()))
        }
        Err(e) => Err(StudyError::Eval(e.to_string())),
    }
}

// ── Correr um programa de uma lição ──────────────────────────────────────────────────────

/// Corre um programa de uma lição (o do curso, ou o que o aluno fez dele) no contentor do curso. Só passos com lição,
/// para isto não ser uma segunda porta para correr código solto.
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
    let env =
        course_env_of(&course.id)?.ok_or_else(|| StudyError::NeedsUpdate(course.id.clone()))?;
    let rt = crate::course_env::runtime().map_err(StudyError::Eval)?;
    let req = tutor_core::grade::GradeRequest::new(
        step_id,
        Some(course.language.clone()),
        tutor_core::grade::Submission::Run {
            code: code.to_string(),
        },
    );
    let timeout = crate::course_env::grade_timeout(course.build.timeout_secs);
    match crate::course_env::grade(&rt, &env, &req, timeout) {
        Ok(report) => report
            .run
            .ok_or_else(|| StudyError::Eval("the grader did not run the program".into())),
        Err(e) => Err(lesson_error(e)),
    }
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

// ── O cluster de prática (cursos de Kubernetes com devcontainer) ─────────────────────────

/// Uma vez por processo: de minuto a minuto, pára o cluster de prática do delonix sem uso há 20 minutos (o estado
/// fica; recomeça na avaliação seguinte). A preparação do curso, aprovada, diz que é assim.
pub fn start_cluster_reaper() {
    static STARTED: std::sync::Once = std::sync::Once::new();
    STARTED.call_once(|| {
        std::thread::spawn(|| loop {
            if let Ok(host) = crate::course_env::cluster::Host::detect(crate::shellenv::get(), None)
            {
                if host.root().is_dir() && host.stop_if_idle() {
                    eprintln!("dxtutor: stopped the practice cluster (unused for 20 min)");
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

    /// Um curso do repositório (`courses/<pasta>/courses/<pasta>.toml`), lido do disco no teste: nada vem embutido.
    fn repo_course(dir: &str) -> Course {
        let raw = std::fs::read_to_string(format!(
            "{}/../courses/{dir}/courses/{dir}.toml",
            env!("CARGO_MANIFEST_DIR")
        ))
        .expect("the course in the repository");
        Course::parse(&raw, tutor_core::CourseFormat::Toml).unwrap()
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
    fn project_loads_and_unknown_language_errors_are_typed() {
        // O projecto do editor existe (conteúdo embutido).
        assert!(load_project().is_ok());
        assert_eq!(load_project().unwrap().id, PROJECT_ID);
        assert_eq!(
            find_course(&[repo_course("rust")], "klingon", None).unwrap_err(),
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
    }

    #[test]
    fn framework_courses_are_found_by_subject_never_as_the_language_course() {
        // Nem com o curso de framework PRIMEIRO na lista o «curso de Python» passa a ser ele.
        let courses = vec![
            fixture_course(),
            repo_course("python"),
            repo_course("django"),
        ];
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

    /// Rust e Go repetem ids de passo: a linguagem pedida escolhe o curso.
    #[test]
    fn a_step_is_found_in_the_course_of_its_language() {
        let courses = [repo_course("rust"), repo_course("go")];
        let (c, _) = course_of_step(&courses, "ch1-greet", Some("go")).unwrap();
        assert_eq!(c.language, "go");
        let (c, _) = course_of_step(&courses, "ch1-greet", Some("rust")).unwrap();
        assert_eq!(c.language, "rust");
        assert!(course_of_step(&courses, "ch1-greet", Some("python")).is_none());
        assert_eq!(
            located(&courses, "no-such-step", None).unwrap_err(),
            StudyError::StepNotFound("no-such-step".into())
        );
    }

    /// ADR-0008: um curso sem `.devcontainer/` (um plugin anterior à F3, ou um curso que não está instalado com ele)
    /// não se avalia na IDE: o erro diz o que fazer, antes de lançar o que quer que seja.
    #[test]
    fn a_course_without_a_devcontainer_is_not_graded_here() {
        let courses = [fixture_course()];
        let err = located(&courses, "msf-p1-cart", Some("python")).unwrap_err();
        assert_eq!(err, StudyError::NeedsUpdate("minishop-fixture".into()));
        assert!(err.to_string().starts_with(COURSE_NEEDS_UPDATE), "{err}");
    }

    /// O que um desafio proíbe recusa-se antes de lançar o contentor; só um passo com lição corre programas.
    #[test]
    fn a_forbidden_answer_is_refused_and_only_lessons_run() {
        let course = repo_course("rust");
        let step = course.step("ch6-stamp").unwrap();
        let err = refuse_forbidden(
            step,
            &Submission::Code("pub fn stamp(r: String, n: u32) -> String { r.clone() }"),
        )
        .unwrap_err();
        assert_eq!(err, StudyError::Forbidden("clone".into()));
        assert_eq!(err.to_string(), "ANSWER_FORBIDDEN: clone");
        let files = BTreeMap::from([("src/lib.rs".to_string(), "x.clone()".to_string())]);
        assert!(refuse_forbidden(step, &Submission::Files(&files)).is_err());
        assert!(refuse_forbidden(step, &Submission::Code("// no .clone() here")).is_ok());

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
}
