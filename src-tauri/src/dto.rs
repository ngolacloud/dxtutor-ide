//! The serializable DTOs the webview receives for courses, study and missions (camelCase to match the
//! TypeScript frontend), with their mappers: the serialization boundary shared by `commands::study`,
//! `commands::missions` and `commands::tests` (ADR-0012). Moved from `lib.rs` unchanged.

use serde::Serialize;
use tutor_core::{Level, Phase, StepKind};
use tutor_eval::{ExecutionTrace, MemSample, Pipeline, Telemetry};

// ── Serializable DTOs (camelCase to match the TypeScript frontend) ───────────

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PhaseDto {
    id: String,
    title: String,
    level: String,
    instructions: String,
    starter: String,
    entry: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ProjectDto {
    project_id: String,
    project_title: String,
    language: String,
    summary: String,
    phases: Vec<PhaseDto>,
}

#[derive(Serialize)]
struct CorrectnessDto {
    passed: bool,
    summary: String,
    raw: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ComplexityDto {
    big_o: String,
    r_squared: f64,
    exponent: f64,
    confidence: String,
    ranking: Vec<(String, f64)>,
}

#[derive(Serialize)]
struct GabaritoDto {
    solution: String,
    time: String,
    space: String,
    justification: String,
    /// The justification in Angolan Portuguese. Absent when the course has none.
    #[serde(skip_serializing_if = "String::is_empty")]
    justification_pt: String,
    /// Project step: the reference solution files (path → content). Absent for a
    /// single-file challenge, so its payload is unchanged.
    #[serde(skip_serializing_if = "std::collections::BTreeMap::is_empty")]
    files: std::collections::BTreeMap<String, String>,
}

#[derive(Serialize)]
pub(crate) struct AssessmentDto {
    correctness: CorrectnessDto,
    complexity: Option<ComplexityDto>,
    expected: Option<String>,
    /// The curated reference solution — **only present after the hidden tests pass**.
    /// On a failed attempt this is `None`, so no application path can leak the answer
    /// (P0 honesty contract). See [`reveal_gabarito`].
    gabarito: Option<GabaritoDto>,
}

#[derive(Serialize)]
pub(crate) struct HintDto {
    pub(crate) text: String,
    pub(crate) provider: String,
    pub(crate) level: u8,
}

#[derive(Serialize)]
pub(crate) struct PlanDto {
    pub(crate) steps: Vec<String>,
}

// ── Guided-learning DTOs (camelCase) ─────────────────────────────────────────

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StepDto {
    /// "concept" | "drill" | "challenge".
    kind: String,
    id: String,
    title: String,
    points: u32,
    /// Pedagogical briefing shown BEFORE the exercise: how the computation solves
    /// this problem (markdown). Populated for every step kind.
    intro: String,
    /// Increasing difficulty marker (0 = none). Presentation only.
    difficulty: u8,
    /// concept: markdown body.
    body: String,
    /// drill: what/why (markdown).
    prompt: String,
    /// drill: the exact complete Rust program to retype.
    target: String,
    /// drill: shown after the program runs.
    explanation: String,
    /// drill: one explanation per line of `target`, aligned by index
    /// (`lineComments[i]` explains line `i` of `target.split('\n')`). Empty when
    /// the step carries no per-line comments.
    line_comments: Vec<String>,
    /// "shown" (basic units: the placeholder/target appears at once) or
    /// "on_demand" (advanced units: hidden until the student clicks Show
    /// placeholder). Defaults to "shown".
    placeholder_policy: String,
    /// Package-manager commands to SHOW the student to install this exercise's
    /// external packages (e.g. `["go get github.com/google/uuid"]`). Empty when the
    /// exercise needs only the standard library. Display/teaching only.
    install_commands: Vec<String>,
    /// Command to SHOW the student to run this exercise on the CLI (e.g.
    /// `"go run ."` or `"go test ./..."`). Empty when not applicable. Display only.
    run_command: String,
    /// Extra Cargo `[dependencies]` lines this step needs (Rust). Unlike
    /// `install_commands` (display only), these are actually sent to `run_drill`
    /// and written into the scaffolded crate so it compiles. Empty for std-only.
    dependencies: Vec<String>,
    /// challenge: markdown instructions.
    instructions: String,
    /// challenge: the function name to implement.
    entry: String,
    /// challenge: starter code.
    starter: String,
    /// concept: the interactive lesson, in both languages of the IDE (the UI shows the active one). Absent for a
    /// step without one, like the four below: their payload is unchanged.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    lesson: Vec<tutor_core::lesson::Block>,
    /// The step's texts in Angolan Portuguese (the fields that have one).
    #[serde(skip_serializing_if = "is_default")]
    pt: tutor_core::lesson::StepPt,
    /// challenge: write, fix or complete.
    #[serde(skip_serializing_if = "is_default")]
    task: tutor_core::lesson::Task,
    /// challenge: hints, shown one at a time.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    hints: Vec<tutor_core::lesson::Text>,
    /// challenge: what the answer may not use.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    forbid: Vec<String>,
    /// Project step (several files): the starter files, the file to open first and the
    /// read-only ones. The hidden test files and the solution files are NOT here (honesty).
    /// Absent for every other step, so their payload is unchanged.
    #[serde(skip_serializing_if = "Option::is_none")]
    project: Option<StepProjectDto>,
}

fn is_default<T: Default + PartialEq>(v: &T) -> bool {
    *v == T::default()
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StepProjectDto {
    main: String,
    files: std::collections::BTreeMap<String, String>,
    readonly: Vec<String>,
    /// The step is checked live in the course's practice cluster (Learn P3b); absent otherwise.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    live: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UnitDto {
    id: String,
    title: String,
    intro: String,
    /// The topic's reading text (markdown): the unit's concepts and how the language
    /// expresses them. Empty for content that does not carry one yet.
    concepts: String,
    /// Increasing difficulty marker (0 = none). Presentation only.
    difficulty: u8,
    /// Pedagogical level: "basic" | "intermediate" | "advanced". Lets the
    /// frontend organize and filter the track by level.
    level: String,
    /// The unit's texts in Angolan Portuguese. Absent when the course has none.
    #[serde(skip_serializing_if = "is_default")]
    pt: tutor_core::lesson::UnitPt,
    steps: Vec<StepDto>,
}

// ── Scaffolding DTOs (glossary + study guide) ────────────────────────────────

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GlossaryEntryDto {
    keyword: String,
    summary: String,
    when_to_use: String,
    example: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GlossaryDto {
    entries: Vec<GlossaryEntryDto>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct StudyGuideDto {
    title: String,
    /// Markdown body re-explaining the unit's concepts calmly.
    body: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CourseDto {
    id: String,
    /// The language the steps are written and graded in.
    language: String,
    /// "language" | "framework" | "tool".
    category: &'static str,
    /// The framework/tool taught (empty for a language course).
    subject: String,
    title: String,
    level: String,
    summary: String,
    /// Reading text that introduces the language (markdown). May be empty.
    overview: String,
    /// The presentation in Angolan Portuguese. Absent when the course has none.
    #[serde(skip_serializing_if = "is_default")]
    pt: tutor_core::lesson::CoursePt,
    /// The course compiles against dependencies prepared once (`[build] prepare`): grade only
    /// after `course_prepare` (`course_prepare_status` says whether it is ready).
    prepare: bool,
    units: Vec<UnitDto>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct CourseSummaryDto {
    id: String,
    language: String,
    /// "language" | "framework" | "tool".
    category: &'static str,
    /// The framework/tool taught (empty for a language course).
    subject: String,
    title: String,
    level: String,
    summary: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RunDto {
    pub(crate) ok: bool,
    pub(crate) stdout: String,
    pub(crate) stderr: String,
}

// ── Honest observability DTOs (measured run + compiler pipeline) ──────────────

/// One point of the memory time-series sampled DURING the measured run: elapsed
/// time (ms) and resident set size (KB), read from `/proc/<pid>/statm`. Serialized
/// as `tMs`/`rssKb`. Nothing fabricated — it's what the kernel reported.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SampleDto {
    t_ms: f64,
    rss_kb: u64,
}

/// Real, kernel-measured telemetry of the student's binary (nothing fabricated):
/// wall clock, user/sys CPU, peak RSS, I/O blocks (all from `wait4`/`rusage`), plus
/// a memory time-series (`samples`) sampled live from `/proc` during the run.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct TelemetryDto {
    wall_ms: f64,
    cpu_user_ms: f64,
    cpu_sys_ms: f64,
    peak_rss_kb: u64,
    io_read_blocks: u64,
    io_write_blocks: u64,
    exit_code: i32,
    /// Memory time-series sampled during execution (empty if unavailable).
    samples: Vec<SampleDto>,
}

/// A run plus its telemetry. `run` has the same shape as `run_drill`'s output.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MeasuredRunDto {
    pub(crate) run: RunDto,
    pub(crate) telemetry: TelemetryDto,
}

/// The compiler's intermediate representations for the student's code, produced
/// by the real toolchain. Anything the toolchain cannot emit stays empty, with
/// the honest reason in `notes`.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PipelineDto {
    mir: String,
    llvm_ir: String,
    asm: String,
    binary_bytes: u64,
    disasm: String,
    notes: String,
}

// ── Step-through execution trace DTOs (camelCase) ─────────────────────────────

/// One observed variable in a trace step: name, truncated `repr()`, and its
/// Python `type(...).__name__`. Read from the student's real frame — nothing
/// fabricated.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct VarDto {
    name: String,
    value: String,
    ty: String,
    /// the heap object it leads to
    at: Option<String>,
}

/// One step of the execution trace: the line about to run (or the call/return),
/// the function, the stack depth, the locals, and the accumulated stdout length.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TraceStepDto {
    line: u32,
    /// "line" | "call" | "return".
    event: String,
    func: String,
    depth: u32,
    locals: Vec<VarDto>,
    stdout_len: u32,
    /// The thread it ran in (0 = the main one) and when, since the program started.
    thread: u32,
    t_us: u64,
    /// The heap objects its variables lead to; `null`: those of the previous step of the same thread.
    heap: Option<Vec<tutor_eval::tracer::HeapObject>>,
}

/// A full step-through trace of a program's REAL execution (Python-Tutor style).
/// `supported = false` for languages without tracing here, with an honest reason
/// in `notes`.
#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ExecutionTraceDto {
    supported: bool,
    notes: String,
    steps: Vec<TraceStepDto>,
    stdout: String,
    /// One lane per thread: the lines it was on and for how long.
    threads: Vec<tutor_eval::timeline::Lane>,
}

// ── Conversions ───────────────────────────────────────────────────────────────

fn level_str(level: Level) -> &'static str {
    match level {
        Level::Basico => "basico",
        Level::Intermedio => "intermedio",
        Level::Avancado => "avancado",
    }
}

/// `serde_json` turns non-finite floats (`NaN`, `±∞`) into JSON `null`, which then
/// crashes `.toFixed()` in the webview. Some complexity classes (e.g. exponential
/// at these sizes) legitimately fit to a non-finite R², so sanitize before sending.
fn finite(x: f64) -> f64 {
    if x.is_finite() {
        x
    } else {
        0.0
    }
}

fn phase_dto(p: &Phase) -> PhaseDto {
    PhaseDto {
        id: p.id.clone(),
        title: p.title.clone(),
        level: level_str(p.level).to_string(),
        instructions: p.instructions.clone(),
        starter: p.starter.clone(),
        entry: p.entry.clone(),
    }
}

/// Map the loaded project to the DTO the sidebar renders (`list_phases`). Shared with
/// `commands::study`, which produces the `Project` via `study::load_project`.
pub(crate) fn project_dto(project: &tutor_core::Project) -> ProjectDto {
    ProjectDto {
        project_id: project.id.clone(),
        project_title: project.title.clone(),
        language: project.language.clone(),
        summary: project.summary.clone(),
        phases: project.phases.iter().map(phase_dto).collect(),
    }
}

fn step_kind_str(kind: StepKind) -> &'static str {
    match kind {
        StepKind::Concept => "concept",
        StepKind::Drill => "drill",
        StepKind::Challenge => "challenge",
    }
}

fn step_dto(s: &tutor_core::Step) -> StepDto {
    // Note: the hidden `tests` and `gabarito` are deliberately NOT exposed — the
    // honesty principle keeps the source of truth out of the webview.
    StepDto {
        kind: step_kind_str(s.kind).to_string(),
        id: s.id.clone(),
        title: s.title.clone(),
        points: s.points,
        intro: s.intro.clone(),
        difficulty: s.difficulty,
        body: s.body.clone(),
        prompt: s.prompt.clone(),
        target: s.target.clone(),
        explanation: s.explanation.clone(),
        line_comments: s.line_comments.clone(),
        placeholder_policy: s.placeholder_policy.clone(),
        install_commands: s.install_commands.clone(),
        run_command: s.run_command.clone(),
        dependencies: s.dependencies.clone(),
        instructions: s.instructions.clone(),
        entry: s.entry.clone(),
        starter: s.starter.clone(),
        lesson: s.lesson.clone(),
        pt: s.pt.clone(),
        task: s.task,
        hints: s.hints.clone(),
        forbid: s.forbid.clone(),
        project: s.project.as_ref().map(|p| StepProjectDto {
            main: p.main.clone(),
            files: p.starter.clone(),
            readonly: p.readonly.clone(),
            live: tutor_core::livecheck::step_is_live(p),
        }),
    }
}

pub(crate) fn course_dto(c: &tutor_core::Course) -> CourseDto {
    CourseDto {
        id: c.id.clone(),
        language: c.language.clone(),
        category: c.category.as_str(),
        subject: c.subject.clone(),
        title: c.title.clone(),
        level: c.level.clone(),
        summary: c.summary.clone(),
        overview: c.overview.clone(),
        pt: c.pt.clone(),
        prepare: c.build.prepare,
        units: c
            .units
            .iter()
            .map(|u| UnitDto {
                id: u.id.clone(),
                title: u.title.clone(),
                intro: u.intro.clone(),
                concepts: u.concepts.clone(),
                difficulty: u.difficulty,
                level: u.level.clone(),
                pt: u.pt.clone(),
                steps: u.steps.iter().map(step_dto).collect(),
            })
            .collect(),
    }
}

/// Map a course to its summary row for the language picker (`list_courses`). Consumes the
/// `Course` like the original command did.
pub(crate) fn course_summary_dto(c: tutor_core::Course) -> CourseSummaryDto {
    CourseSummaryDto {
        id: c.id,
        language: c.language,
        category: c.category.as_str(),
        subject: c.subject,
        title: c.title,
        level: c.level,
        summary: c.summary,
    }
}

/// Map a loaded glossary to its DTO (`get_glossary`).
pub(crate) fn glossary_dto(glossary: tutor_core::Glossary) -> GlossaryDto {
    GlossaryDto {
        entries: glossary
            .entries
            .into_iter()
            .map(|e| GlossaryEntryDto {
                keyword: e.keyword,
                summary: e.summary,
                when_to_use: e.when_to_use,
                example: e.example,
            })
            .collect(),
    }
}

/// Map a remediation study guide to its DTO (`get_study_guide`).
pub(crate) fn study_guide_dto(guide: tutor_core::StudyGuide) -> StudyGuideDto {
    StudyGuideDto {
        title: guide.title,
        body: guide.body,
    }
}

/// Reveal the curated gabarito **only when the submission passed the hidden tests**.
///
/// This is the single decision that gates the reference solution: a failed attempt
/// gets `None`, so the DTO that reaches the webview never carries the answer (nor its
/// revealing justification). Pure and deterministic, so the harness can prove the
/// contract at the real serialization boundary without building a `Phase`.
fn reveal_gabarito(passed: bool, g: &tutor_core::Gabarito) -> Option<GabaritoDto> {
    if !passed {
        return None;
    }
    Some(GabaritoDto {
        solution: g.solution.clone(),
        time: g.time.clone(),
        space: g.space.clone(),
        justification: g.justification.clone(),
        justification_pt: g.justification_pt.clone(),
        files: std::collections::BTreeMap::new(),
    })
}

/// The assessment DTO from the report of the grader that ran in the course's container (ADR-0008), plus the phase
/// that was graded (the gabarito travels with the phase). Honesty contract: no solution in the payload unless the
/// report says the tests passed; a project step's solution is its files, behind the same gate.
pub(crate) fn report_dto(r: &tutor_core::grade::GradeReport, phase: &Phase) -> AssessmentDto {
    let passed = r.outcome == tutor_core::grade::Outcome::Passed
        && r.correctness.as_ref().is_some_and(|c| c.passed);
    let correctness = r
        .correctness
        .clone()
        .unwrap_or(tutor_core::grade::Correctness {
            passed: false,
            summary: String::new(),
            raw: String::new(),
        });
    AssessmentDto {
        correctness: CorrectnessDto {
            passed,
            summary: correctness.summary,
            raw: correctness.raw,
        },
        complexity: r.complexity.as_ref().map(|c| ComplexityDto {
            big_o: c.big_o.clone(),
            r_squared: finite(c.r_squared),
            exponent: finite(c.exponent),
            confidence: c.confidence.clone(),
            ranking: c
                .ranking
                .iter()
                .map(|(b, r2)| (b.clone(), finite(*r2)))
                .collect(),
        }),
        expected: r.expected.clone(),
        gabarito: reveal_gabarito(passed, &phase.gabarito).map(|mut g| {
            if let Some(p) = &phase.project {
                g.files = p.solution.clone();
            }
            g
        }),
    }
}

fn sample_dto(s: &MemSample) -> SampleDto {
    SampleDto {
        t_ms: finite(s.t_ms),
        rss_kb: s.rss_kb,
    }
}

pub(crate) fn telemetry_dto(t: &Telemetry) -> TelemetryDto {
    TelemetryDto {
        wall_ms: finite(t.wall_ms),
        cpu_user_ms: finite(t.cpu_user_ms),
        cpu_sys_ms: finite(t.cpu_sys_ms),
        peak_rss_kb: t.peak_rss_kb,
        io_read_blocks: t.io_read_blocks,
        io_write_blocks: t.io_write_blocks,
        exit_code: t.exit_code,
        samples: t.samples.iter().map(sample_dto).collect(),
    }
}

pub(crate) fn pipeline_dto(p: Pipeline) -> PipelineDto {
    PipelineDto {
        mir: p.mir,
        llvm_ir: p.llvm_ir,
        asm: p.asm,
        binary_bytes: p.binary_bytes,
        disasm: p.disasm,
        notes: p.notes,
    }
}

pub(crate) fn execution_trace_dto(t: ExecutionTrace) -> ExecutionTraceDto {
    ExecutionTraceDto {
        supported: t.supported,
        notes: t.notes,
        steps: t
            .steps
            .into_iter()
            .map(|s| TraceStepDto {
                line: s.line,
                event: s.event,
                func: s.func,
                depth: s.depth,
                locals: s
                    .locals
                    .into_iter()
                    .map(|v| VarDto {
                        name: v.name,
                        value: v.value,
                        ty: v.ty,
                        at: v.at,
                    })
                    .collect(),
                stdout_len: s.stdout_len,
                thread: s.mark.thread,
                t_us: s.mark.t_us,
                heap: s.heap,
            })
            .collect(),
        stdout: t.stdout,
        threads: t.threads,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_gabarito() -> tutor_core::Gabarito {
        tutor_core::Gabarito {
            justification_pt: String::new(),
            solution: "fn answer() -> u32 { 42 }".into(),
            time: "O(1)".into(),
            space: "O(1)".into(),
            justification: "constant work".into(),
        }
    }

    /// The course the Learning Track's tests in the UI read (`ui-app/tests/fixtures/learn/rust-course.json`) is
    /// exactly what `get_course` sends for two units of the Rust course of the repository: no course is embedded in the
    /// UI (ADR-0008), so the fixture comes from the backend's own DTO. `DXTUTOR_WRITE_UI_FIXTURE=1` rewrites it.
    #[test]
    fn the_ui_learn_fixture_is_the_backends_course_dto() {
        let root = concat!(env!("CARGO_MANIFEST_DIR"), "/..");
        let raw =
            std::fs::read_to_string(format!("{root}/courses/rust/courses/rust.toml")).unwrap();
        let mut course = tutor_core::Course::parse(&raw, tutor_core::CourseFormat::Toml).unwrap();
        course
            .units
            .retain(|u| ["u1-hello", "u6-ownership"].contains(&u.id.as_str()));
        assert_eq!(course.units.len(), 2, "the units the UI's tests use");
        let json = serde_json::to_string_pretty(&course_dto(&course)).unwrap() + "\n";
        let path = format!("{root}/ui-app/tests/fixtures/learn/rust-course.json");
        if std::env::var_os("DXTUTOR_WRITE_UI_FIXTURE").is_some() {
            std::fs::create_dir_all(std::path::Path::new(&path).parent().unwrap()).unwrap();
            std::fs::write(&path, &json).unwrap();
        }
        let have = std::fs::read_to_string(&path).unwrap_or_default();
        assert!(
            have == json,
            "{path} is not the backend's DTO of the Rust course: run DXTUTOR_WRITE_UI_FIXTURE=1 cargo test -p \
             dxtutor-ide --lib the_ui_learn_fixture"
        );
    }

    /// ADR-0008: a solução só sai da IDE quando o relatório do contentor diz que os testes passaram.
    #[test]
    fn a_container_report_reveals_the_solution_only_when_the_tests_passed() {
        use tutor_core::grade::{Correctness, GradeError, GradeReport, Outcome};
        // The course of the repository, read from disk in the test (no course is embedded in the app).
        let raw = std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../courses/python/courses/python.toml"
        ))
        .expect("the python course");
        let course = tutor_core::Course::parse(&raw, tutor_core::CourseFormat::Toml).unwrap();
        let step = course
            .units
            .iter()
            .flat_map(|u| &u.steps)
            .find(|s| s.gabarito.is_some() && s.project.is_none())
            .expect("a challenge");
        let mut phase = course.phase(step, tutor_core::Level::Basico).unwrap();
        let report = |outcome, passed| {
            let mut r = GradeReport::failure(
                "s",
                GradeError::new(tutor_core::grade::codes::EVAL, "x"),
                "g",
            );
            r.error = None;
            r.outcome = outcome;
            r.correctness = Some(Correctness {
                passed,
                summary: "s".into(),
                raw: "r".into(),
            });
            r
        };
        let shown = |r: &GradeReport, p: &Phase| report_dto(r, p).gabarito;
        assert!(shown(&report(Outcome::Failed, false), &phase).is_none());
        assert!(shown(&report(Outcome::Failed, true), &phase).is_none());
        assert!(shown(&report(Outcome::Passed, false), &phase).is_none());
        assert!(shown(&report(Outcome::Error, true), &phase).is_none());
        let mut none = report(Outcome::Passed, true);
        none.correctness = None;
        assert!(shown(&none, &phase).is_none());

        let g = shown(&report(Outcome::Passed, true), &phase).expect("revealed");
        assert_eq!(g.solution, phase.gabarito.solution);
        assert!(g.files.is_empty());
        let mut project = tutor_core::ProjectFiles::default();
        project.solution.insert("main.py".into(), "SECRET".into());
        phase.project = Some(project);
        assert!(shown(&report(Outcome::Failed, false), &phase).is_none());
        let g = shown(&report(Outcome::Passed, true), &phase).unwrap();
        assert_eq!(g.files["main.py"], "SECRET");
    }

    // Os testes de `parse_compose_ps` (NDJSON/array/vazio) migraram para o caso de uso
    // `crate::sandbox` (Etapa 3) — ver `src-tauri/src/sandbox.rs` e o teste integrado
    // `src-tauri/tests/sandbox_group.rs`.

    /// P0-1 regression: a FAILED attempt must never carry the reference solution.
    /// Serialize the DTO (the exact payload the webview receives) and assert the
    /// gabarito field is `null` and the solution text appears nowhere in the JSON.
    #[test]
    fn failed_attempt_hides_gabarito() {
        let g = sample_gabarito();
        assert!(reveal_gabarito(false, &g).is_none());

        let dto = AssessmentDto {
            correctness: CorrectnessDto {
                passed: false,
                summary: "1 test failed".into(),
                raw: "assertion failed".into(),
            },
            complexity: None,
            expected: None,
            gabarito: reveal_gabarito(false, &g),
        };
        let json = serde_json::to_string(&dto).expect("serialize");
        assert!(
            json.contains("\"gabarito\":null"),
            "gabarito must be null: {json}"
        );
        assert!(
            !json.contains("fn answer") && !json.contains("constant work"),
            "failed payload leaked the solution/justification: {json}"
        );
    }

    /// A PASSED attempt unlocks the gabarito (the reward is real on success).
    #[test]
    fn passed_attempt_reveals_gabarito() {
        let g = sample_gabarito();
        let revealed = reveal_gabarito(true, &g).expect("passed → Some");
        assert_eq!(revealed.solution, "fn answer() -> u32 { 42 }");

        let dto = AssessmentDto {
            correctness: CorrectnessDto {
                passed: true,
                summary: "ok".into(),
                raw: String::new(),
            },
            complexity: None,
            expected: None,
            gabarito: reveal_gabarito(true, &g),
        };
        let json = serde_json::to_string(&dto).expect("serialize");
        assert!(
            json.contains("fn answer"),
            "passed payload should include the solution: {json}"
        );
        assert!(
            !json.contains("\"files\""),
            "single-file payload unchanged: {json}"
        );
    }

    /// A project step: the step DTO carries the starter files but never the hidden tests or
    /// the solution files; the assessment reveals the solution files only after a pass.
    #[test]
    fn project_step_hides_tests_and_reveals_solution_files_only_on_pass() {
        let raw = std::fs::read_to_string(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../crates/tutor-plugins/tests/fixtures/framework-project/courses/minishop.toml"
        ))
        .expect("fixture");
        let course = tutor_core::Course::parse(&raw, tutor_core::CourseFormat::Toml).unwrap();
        let dto = serde_json::to_string(&course_dto(&course)).unwrap();
        assert!(
            dto.contains(r#""category":"framework""#) && dto.contains(r#""subject":"minishop""#)
        );
        assert!(dto.contains(r#""main":"shop/cart.py""#), "{dto}");
        assert!(dto.contains("shop/config.py") && dto.contains("readonly"));
        assert!(!dto.contains("test_shop.py"), "hidden test files leaked");
        assert!(
            !dto.contains("sum(quantity * price"),
            "solution files leaked"
        );
        assert!(
            !dto.contains("\"project\":null"),
            "other steps keep their payload"
        );

        let step = course.step("msf-p1-cart").unwrap();
        let phase = step.as_phase("python", tutor_core::Level::Basico).unwrap();
        let outcome = |passed: bool| {
            use tutor_core::grade::{Correctness, GradeError, GradeReport, Outcome};
            let mut r = GradeReport::failure(
                "msf-p1-cart",
                GradeError::new(tutor_core::grade::codes::EVAL, "x"),
                "g",
            );
            r.error = None;
            r.outcome = if passed {
                Outcome::Passed
            } else {
                Outcome::Failed
            };
            r.correctness = Some(Correctness {
                passed,
                summary: String::new(),
                raw: String::new(),
            });
            r
        };
        let failed = serde_json::to_string(&report_dto(&outcome(false), &phase)).unwrap();
        assert!(failed.contains("\"gabarito\":null") && !failed.contains("sum(quantity"));
        let passed = serde_json::to_string(&report_dto(&outcome(true), &phase)).unwrap();
        assert!(
            passed.contains("sum(quantity * price") && passed.contains("shop/prices.py"),
            "{passed}"
        );
        assert!(
            passed.contains("applies VAT once"),
            "the explanation travels as the justification"
        );
    }
}
