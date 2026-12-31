//! `tutor-core` — modelo de domínio e conteúdo curado do dxtutor.

pub mod build;
pub mod containerfile;
pub mod content;
pub mod course;
pub mod curriculum;
pub mod delonixlesson;
pub mod glossary;
pub mod grade;
pub mod kubelesson;
pub mod lesson;
pub mod livecheck;
pub mod manifest;
pub mod model;
pub mod odoolesson;
pub mod odootest;
pub mod podcmd;
pub mod podlesson;
pub mod project;
pub mod study;
pub mod support;
pub mod toolcheck;

pub use build::{
    image_reference, normalize_image, pip_requirement, BuildEnv, CacheKind, CourseBuild,
    CourseCache, ImageRef, NormalizedImage, PipRequirement,
};
pub use content::{builtin_projects, find_phase, load_project};
pub use course::{Course, CourseCategory, CourseFormat, Step, StepKind, Unit};
// `curriculum::Unit` keeps its own name (course::Unit already occupies `Unit`).
pub use curriculum::{Competency, Curriculum, EvidenceKind, Program};
pub use glossary::{builtin_glossaries, load_glossary, Glossary, GlossaryEntry};
pub use model::{Gabarito, Level, Phase, Probe, Project};
pub use project::{safe_project_path, ProjectFiles};
pub use study::{load_study_guide, StudyGuide};
