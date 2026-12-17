//! Where a new Co-Dev session works and what it is told (ADR-0012 B2): the workspace project and the folder whose
//! Project it uses, a project command the integrity scan holds back, the `/reverse` plan, and the system prompt.
//! Moved from `codev_agent.rs` unchanged.

use super::*;

/// The system prompt of a new session; with live hunks, the core block also carries
/// [`REVIEW_EDITS_NOTE`]. It is saved with the session, so a resume keeps it byte for byte.
/// H2: the project a new session works in — a folder inside the workspace, or `None` for the whole of it.
pub(super) fn session_project(base: &Path, p: Option<&str>) -> Result<Option<String>, String> {
    let p = project_path(p)?;
    if let Some(p) = p.as_deref().filter(|p| !base.join(p).is_dir()) {
        return Err(format!("o projecto «{p}» não existe no workspace"));
    }
    Ok(p)
}

/// A project's path relative to the workspace (`None`: the workspace itself); never outside it.
fn project_path(p: Option<&str>) -> Result<Option<String>, String> {
    let Some(p) = p
        .map(|p| p.trim().trim_start_matches("./").trim_end_matches('/'))
        .filter(|p| !p.is_empty() && *p != ".")
    else {
        return Ok(None);
    };
    if p.starts_with('/') || p.contains('\\') || p.split('/').any(|s| s == ".." || s.is_empty()) {
        return Err(format!("o projecto «{p}» não é uma pasta do workspace"));
    }
    Ok(Some(p.to_string()))
}

/// The name of a project command `q` calls (`/name …`) that the integrity scan holds back (S1).
pub(super) fn withheld_command(root: &Path, q: &str) -> Option<String> {
    let rest = q.trim_start().strip_prefix('/')?;
    let name = rest.split(char::is_whitespace).next()?;
    let file = root
        .join(extensions::COMMANDS_DIR)
        .join(format!("{name}.md"));
    (!name.is_empty()
        && !name.contains(['/', '\\', '.'])
        && file.is_file()
        && tutor_agent::integrity::command_withheld(
            root,
            name,
            tutor_agent::trust::default_store().as_deref(),
        ))
    .then(|| name.to_string())
}

/// H2: the folder whose Project (board, issues) work in `project` belongs to: that project's folder of
/// the workspace `root`, or `root` itself without one.
/// E3: the plan of `/reverse` for `dir`, from its files and its specification as they are now
/// (`tutor_board::project::reverse::plan`, pure): units, phases already done, and the estimate before anything runs.
/// Computed again on each `/reverse`, so a stopped run resumes from the documents it wrote.
pub fn reverse_plan_note(dir: &Path) -> String {
    use tutor_board::project::{reverse, spec};
    static PRICED: std::sync::Once = std::sync::Once::new();
    PRICED.call_once(|| {
        reverse::set_prices(
            tutor_agent::cost::PRICES
                .iter()
                .map(|(m, input, output, _)| (m.to_string(), *input, *output))
                .collect(),
        )
    });
    let files: Vec<(String, u64)> = tutor_agent::issue_prompt::project_files(dir, 20_000)
        .into_iter()
        .map(|p| {
            let size = std::fs::metadata(dir.join(&p))
                .map(|m| m.len())
                .unwrap_or(0);
            (p, size)
        })
        .collect();
    let plan = reverse::plan(&files, &spec::load(dir), &|p| dir.join(p).exists());
    format!(
        "\n\n## Plano do anfitrião (calculado agora a partir da pasta)\n\n```json\n{}\n```\n",
        serde_json::to_string_pretty(&plan).unwrap_or_default()
    )
}

pub fn board_root(root: &Path, project: Option<&str>) -> Result<PathBuf, String> {
    Ok(match project_path(project)? {
        Some(p) => root.join(p),
        None => root.to_path_buf(),
    })
}

/// [`board_root`] of a project that exists: a name that is no folder would get a Project of its own.
pub fn board_folder(root: &Path, project: Option<&str>) -> Result<PathBuf, String> {
    board_root(root, session_project(root, project)?.as_deref())
}

/// [`board_root`] of an open session.
pub fn session_board(id: &str) -> Option<PathBuf> {
    get(id).ok().map(|s| s.board_root.clone())
}

/// A path for `sh`: single-quoted.
pub(super) fn shell_quote(s: &str) -> String {
    format!("'{}'", s.replace('\'', "'\\''"))
}

/// The system prompt of a new session in a workspace: the core and the root's instructions, then (H2) the
/// project's own instruction files and the workspace's projects (only when there are several), with the
/// cache breakpoint on the last block.
pub(super) fn session_system_for(
    root: &Path,
    review_edits: bool,
    lang: ReplyLang,
    ws: &tutor_agent::workspace::Workspace,
    project: Option<&str>,
) -> Vec<(String, bool)> {
    let mut v = session_system(root, review_edits, lang);
    if let Some(p) = project {
        if let Some(text) = tutor_agent::context::project_instructions(&root.join(p)) {
            v.push((format!("Instructions of the project `{p}`:\n{text}"), false));
        }
    }
    if let Some(block) = tutor_agent::workspace::prompt_block(ws, Some(project.unwrap_or("."))) {
        v.push((block, false));
    }
    let n = v.len();
    for (i, b) in v.iter_mut().enumerate() {
        b.1 = i + 1 == n;
    }
    v
}

pub(super) fn session_system(
    root: &Path,
    review_edits: bool,
    lang: ReplyLang,
) -> Vec<(String, bool)> {
    let mut v: Vec<(String, bool)> = tutor_agent::context::system_prompt_in(root, lang)
        .into_iter()
        .map(|b| (b.text, b.cache))
        .collect();
    if review_edits {
        if let Some((core, _)) = v.first_mut() {
            core.push_str("\n\n");
            core.push_str(REVIEW_EDITS_NOTE);
        }
    }
    v
}
