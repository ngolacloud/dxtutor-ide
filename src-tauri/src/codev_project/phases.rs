//! ADR-0024 N4: where a project born from a request is (`tutor_board::project::phase`, pure), read from the folder and
//! the board; and the person's answers during those phases, kept in the brief with the secrets masked.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tutor_board::project::phase::{phase, Facts, Phase};
use tutor_board::project::{reverse, spec, ProjectStore};
use tutor_text::Lang;

/// The most of the brief a phase's conversation starts with, in bytes: more than an issue's, because what the person
/// answered is what the phase works from.
const PHASE_MAX: usize = 16 * 1024;
/// The most answers and the longest text one call keeps (a form carries 12 questions).
const MAX_ANSWERS: usize = 24;
const MAX_TEXT: usize = 8 * 1024;

/// What the card shows.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Standing {
    pub phase: Phase,
    pub requirements: usize,
    pub errors: usize,
    pub gaps: usize,
    /// The issues of the draft, or of the Project once it exists.
    pub issues: usize,
    /// ADR-0024 N5: the Project exists and its start is not over.
    pub start: Option<super::kickoff::Start>,
}

/// A question of a phase and what the person answered.
#[derive(Debug, Clone, Deserialize)]
pub struct Answer {
    pub question: String,
    pub answer: String,
}

/// What `root` and the board at `db` say. A project with no brief is not read any further.
fn facts(root: &Path, db: &Path) -> Result<Facts, String> {
    if !root.join(tutor_brief::FILE).is_file() {
        return Ok(Facts::default());
    }
    let issues = ProjectStore::open(db)?
        .read(&root.display().to_string())
        .map_err(|e| e.message)?
        .map_or(0, |p| p.issues.len());
    Ok(Facts {
        issues,
        ..written(root)
    })
}

/// What the folder of a project with a brief says.
pub(super) fn written(root: &Path) -> Facts {
    let of_spec = Facts::of_spec(&spec::load(root));
    Facts {
        brief: true,
        drafted: crate::backlog::read_draft(root)
            .ok()
            .map(|(d, _)| d.issues.len()),
        // only a project with no requirement needs to know it
        code: of_spec.requirements == 0
            && tutor_agent::issue_prompt::project_files(root, 20_000)
                .iter()
                .any(|p| reverse::is_production(p)),
        ..of_spec
    }
}

/// The phase of the project in `root`, or `None` when there is none to propose.
pub fn standing(root: &Path, db: &Path) -> Result<Option<Standing>, String> {
    let f = facts(root, db)?;
    let start = if f.issues > 0 {
        super::kickoff::At {
            root: root.to_path_buf(),
            db: db.to_path_buf(),
            ibase: PathBuf::new(),
        }
        .view()?
    } else {
        None
    };
    Ok(phase(&f).map(|phase| Standing {
        phase,
        start,
        requirements: f.requirements,
        errors: f.errors,
        gaps: f.gaps,
        issues: if f.issues > 0 {
            f.issues
        } else {
            f.drafted.unwrap_or(0)
        },
    }))
}

/// Keeps what the person answered in the brief, when the project is in one of its phases. How many were kept.
pub fn keep_answers(
    root: &Path,
    db: &Path,
    answers: &[Answer],
    date: &str,
) -> Result<usize, String> {
    static ONE: Mutex<()> = Mutex::new(());
    let said: Vec<&Answer> = answers
        .iter()
        .filter(|a| !a.question.trim().is_empty() && !a.answer.trim().is_empty())
        .take(MAX_ANSWERS)
        .collect();
    if said.is_empty() || !facts(root, db)?.collects_answers() {
        return Ok(0);
    }
    let mut secrets = tutor_protect::redact::current();
    secrets.add_env_of(root);
    let kept: Vec<(String, String)> = said
        .iter()
        .map(|a| {
            // masked before it is cut: half a secret is not recognised
            let text = |s: &str| tutor_brief::head(&secrets.mask(s), MAX_TEXT).to_string();
            (text(&a.question), text(&a.answer))
        })
        .collect();
    let _one = ONE.lock().unwrap_or_else(|e| e.into_inner());
    let to = root.join(tutor_brief::FILE);
    let failed = |e: std::io::Error| format!("{}: {e}", to.display());
    let now = std::fs::read_to_string(&to).map_err(failed)?;
    std::fs::write(&to, tutor_brief::answered(&now, &kept, date)).map_err(failed)?;
    Ok(kept.len())
}

/// What a phase's command carries of the brief, after its instructions: a conversation of its own knows what was said
/// in the one before. Empty for another command, without a brief, and for a `/spec` nobody answered anything in yet
/// (its request is the command's own text).
pub fn note(command: &str, folder: &Path, lang: Lang) -> String {
    use tutor_agent::extensions::{BACKLOG_COMMAND, PROJECT_COMMAND, SPEC_COMMAND};
    if ![SPEC_COMMAND, BACKLOG_COMMAND, PROJECT_COMMAND].contains(&command) {
        return String::new();
    }
    let Ok(brief) = std::fs::read_to_string(folder.join(tutor_brief::FILE)) else {
        return String::new();
    };
    if command == SPEC_COMMAND && !tutor_brief::has_answers(&brief) {
        return String::new();
    }
    match tutor_brief::block_within(&brief, lang, PHASE_MAX) {
        b if b.is_empty() => b,
        b => format!("\n\n{b}\n"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn put(root: &Path, file: &str, text: &str) {
        let to = root.join(file);
        std::fs::create_dir_all(to.parent().unwrap()).unwrap();
        std::fs::write(to, text).unwrap();
    }
    const RF: &str = "Prioridade: Must\nEstado: proposto\nCritérios:\n- Dado um artigo, Quando o registo, Então aparece na lista\n";

    #[test]
    fn the_phase_follows_the_files_and_survives_a_restart() {
        let d = tempfile::tempdir().unwrap();
        let (root, db) = (d.path().join("loja"), d.path().join("board.db"));
        std::fs::create_dir_all(&root).unwrap();
        // each reading opens the board again, as another run of the app does
        let at = || standing(&root, &db).unwrap().map(|s| s.phase);
        assert_eq!(at(), None);
        put(&root, tutor_brief::FILE, &tutor_brief::new("uma loja"));
        assert_eq!(at(), Some(Phase::Spec));
        put(
            &root,
            "docs/spec/README.md",
            "# Loja\n\n## Contexto\n\n- Mercado: Angola\n",
        );
        put(
            &root,
            "docs/spec/requirements.md",
            &format!("# Requisitos\n\n## RF-1 — Registar\n\n{RF}\n## RF-2 — Listar\n\n{RF}"),
        );
        let s = standing(&root, &db).unwrap().unwrap();
        assert_eq!(
            (s.phase, s.requirements, s.errors),
            (Phase::Backlog, 2, 0),
            "{s:?}"
        );
        put(&root, ".dxtutor/backlog.json", "{}");
        assert_eq!(
            at(),
            Some(Phase::Backlog),
            "a broken draft is not a backlog"
        );
        let st = ProjectStore::open(&db).unwrap();
        let key = root.display().to_string();
        st.load(&key, 1).unwrap();
        assert_eq!(
            at(),
            Some(Phase::Backlog),
            "a Project with no issue is not one yet"
        );
        drop(st);
    }

    #[test]
    fn the_answers_go_to_the_brief_masked_and_the_next_phase_knows_them() {
        let d = tempfile::tempdir().unwrap();
        let (root, db) = (d.path().join("loja"), d.path().join("board.db"));
        put(&root, tutor_brief::FILE, &tutor_brief::new("uma loja"));
        put(&root, ".env", "API_TOKEN=s3cr3t-v4lue-123456\n");
        let say = |question: &str, answer: &str| Answer {
            question: question.into(),
            answer: answer.into(),
        };
        assert_eq!(
            note("spec", &root, Lang::En),
            "",
            "nothing was answered yet"
        );
        let n = keep_answers(
            &root,
            &db,
            &[
                say("Que moeda?", "Kwanza, com o token s3cr3t-v4lue-123456"),
                say("Quem vende?", "  "),
            ],
            "2027-01-02",
        );
        assert_eq!(n, Ok(1));
        let brief = std::fs::read_to_string(root.join(tutor_brief::FILE)).unwrap();
        assert!(
            brief.contains("- 2027-01-02 · Que moeda?\n  > Kwanza"),
            "{brief}"
        );
        assert!(
            !brief.contains("s3cr3t") && !brief.contains("Quem vende"),
            "{brief}"
        );
        for command in ["spec", "backlog", "project"] {
            assert!(
                note(command, &root, Lang::En).contains("> Kwanza"),
                "{command}"
            );
        }
        assert_eq!(note("debug", &root, Lang::En), "");
        // a small program: its questions are about the work, not about these phases
        put(
            &root,
            "docs/spec/requirements.md",
            &format!("## RF-1 — Registar\n\n{RF}"),
        );
        assert_eq!(
            keep_answers(&root, &db, &[say("a", "b")], "2027-01-02"),
            Ok(0)
        );
        // and a folder that was not born from a request keeps none
        let other = d.path().join("outra");
        std::fs::create_dir_all(&other).unwrap();
        assert_eq!(
            keep_answers(&other, &db, &[say("a", "b")], "2027-01-02"),
            Ok(0)
        );
        assert!(!other.join(tutor_brief::FILE).exists());
    }
}
