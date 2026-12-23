//! ADR-0014 P5: the Project of a folder in `.dxtutor/board.json`, to share it with the code or take it to another
//! machine. The shape, the checks and the transaction are `tutor_board::project::portable`'s; here are the file, the
//! person's approval in the audit log, and the copy kept before an import.
//!
//! The file is committed with the code, and anyone who writes to the repository writes it: what goes out has the
//! secrets masked; what comes in is imported only as the exact file the person was shown (`hash`), by a Product Owner
//! or a Tech Lead when the project has people (RF-A06) — it brings Ready, Done and functional approvals.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::AppHandle;
use tutor_board::project::portable::{ImportPreview, BOARD_PATH, MAX_BYTES};
use tutor_board::project::{Project, ProjectError, ProjectStore};

use crate::backlog::content_hash;
use crate::board::{audit_for, audited, invalid, now_ms, open, root_of};
use crate::place::Place;

fn failed(code: &str, message: String) -> ProjectError {
    ProjectError {
        code: code.into(),
        message,
        overridable: false,
    }
}

/// `.dxtutor/board.json` of `root`, with its folder made (`make`) — never through a link out of `root`: a repository
/// may bring `.dxtutor` as one.
fn file_in(root: &Path, make: bool) -> Result<PathBuf, String> {
    let path = root.join(BOARD_PATH);
    let dir = path.parent().unwrap_or(root);
    if make {
        std::fs::create_dir_all(dir).map_err(|e| format!("could not create .dxtutor: {e}"))?;
    }
    if let Ok(real) = std::fs::canonicalize(dir) {
        let base = std::fs::canonicalize(root).map_err(|e| e.to_string())?;
        if !real.starts_with(base) {
            return Err(".dxtutor is a link out of the project".into());
        }
    }
    if std::fs::symlink_metadata(&path).is_ok_and(|m| !m.is_file()) {
        return Err(format!("{BOARD_PATH} is not a regular file"));
    }
    Ok(path)
}

/// Writes `text` whole or not at all, in a new file put in the place of the old one.
fn write_whole(path: &Path, text: &str) -> Result<(), String> {
    let dir = path.parent().ok_or("no folder")?;
    let mut tmp = tempfile::NamedTempFile::new_in(dir).map_err(|e| e.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        // a file of the repository like the others, not the temporary's 0600
        let _ = tmp
            .as_file()
            .set_permissions(std::fs::Permissions::from_mode(0o644));
    }
    tmp.write_all(text.as_bytes())
        .and_then(|_| tmp.as_file().sync_all())
        .map_err(|e| e.to_string())?;
    tmp.persist(path).map(|_| ()).map_err(|e| e.to_string())
}

/// The file's text and version (`None`: there is none).
fn read_file(root: &Path) -> Result<Option<(String, String)>, String> {
    let path = file_in(root, false)?;
    let f = match std::fs::File::open(&path) {
        Ok(f) => f,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("{BOARD_PATH}: {e}")),
    };
    let mut bytes = vec![];
    f.take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("{BOARD_PATH}: {e}"))?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(format!(
            "{BOARD_PATH} has more than {} MB",
            MAX_BYTES / 1024 / 1024
        ));
    }
    let hash = content_hash(&bytes);
    let text = String::from_utf8(bytes).map_err(|_| format!("{BOARD_PATH} is not text"))?;
    Ok(Some((text, hash)))
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Exported {
    pub path: String,
    pub issues: usize,
    /// secrets that were masked in the file
    pub masked: usize,
}

fn export_to(st: &ProjectStore, at: &Place, root: &str) -> Result<Exported, String> {
    let text = st
        .export_board(root)
        .map_err(|e| e.message)?
        .ok_or("this folder has no Project")?;
    let mut v: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
    let masked = at.redactor().mask_json_count(&mut v);
    let text = if masked > 0 {
        serde_json::to_string_pretty(&v).map_err(|e| e.to_string())? + "\n"
    } else {
        text
    };
    // what is written can be read back: a mask that broke a key would only be noticed on the other machine
    st.preview_board(root, &text).map_err(|e| e.message)?;
    let path = file_in(Path::new(root), true)?;
    write_whole(&path, &text).map_err(|e| format!("could not write {BOARD_PATH}: {e}"))?;
    Ok(Exported {
        path: BOARD_PATH.into(),
        issues: v["issues"].as_array().map_or(0, Vec::len),
        masked,
    })
}

#[derive(Serialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct BoardFile {
    pub path: String,
    /// the version of the file the preview is of
    pub hash: String,
    #[serde(flatten)]
    pub preview: ImportPreview,
}

fn preview_of(st: &ProjectStore, root: &str) -> Result<Option<BoardFile>, ProjectError> {
    let Some((text, hash)) = read_file(Path::new(root)).map_err(invalid)? else {
        return Ok(None);
    };
    Ok(Some(BoardFile {
        path: BOARD_PATH.into(),
        hash,
        preview: st.preview_board(root, &text)?,
    }))
}

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Imported {
    pub project: Project,
    /// where the Project that was here is kept, as the same kind of file (`None`: there was none)
    pub backup: Option<String>,
}

/// Imports the file if it is still the one the person saw. `backups`: the app's own folder for the copies.
fn import_from(
    st: &mut ProjectStore,
    root: &str,
    hash: &str,
    backups: &Path,
    now: i64,
) -> Result<Imported, ProjectError> {
    let (text, now_hash) = read_file(Path::new(root))
        .map_err(invalid)?
        .ok_or_else(|| failed("stale", format!("{BOARD_PATH} já não existe")))?;
    if now_hash != hash.trim() {
        return Err(failed(
            "stale",
            format!("{BOARD_PATH} mudou depois de o veres: importa outra vez"),
        ));
    }
    let kept = std::cell::RefCell::new(None);
    let project = st.import_board(root, &text, &|before| {
        let name = Path::new(root)
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_default();
        let path = backups.join(format!("{name}-{now}.json"));
        std::fs::create_dir_all(backups)
            .map_err(|e| e.to_string())
            .and_then(|_| write_whole(&path, before))
            .map_err(|e| format!("não importei: a cópia do Project de agora falhou ({e})"))?;
        *kept.borrow_mut() = Some(path.display().to_string());
        Ok(())
    })?;
    Ok(Imported {
        project,
        backup: kept.into_inner(),
    })
}

/// The Project's folder in the open one (H2), or by itself.
fn place(root: &str, workspace: Option<&str>) -> Result<Place, ProjectError> {
    match workspace.map(str::trim).filter(|w| !w.is_empty()) {
        Some(w) => Place::within(w, root).map_err(invalid),
        None => Ok(Place::workspace(root)),
    }
}

/// Writes the folder's Project to `.dxtutor/board.json`, after the person approved it.
#[tauri::command]
pub async fn project_export(
    app: AppHandle,
    root: String,
    workspace: Option<String>,
) -> Result<Exported, ProjectError> {
    let root = root_of(&root)?;
    let at = place(&root, workspace.as_deref())?;
    let st = open(&app)?;
    audited(
        &audit_for(&app, &root),
        "project",
        "export",
        format!("export the Project to {BOARD_PATH}"),
        BOARD_PATH,
        || export_to(&st, &at, &root),
    )
    .map_err(|e| failed("export", e))
}

/// What importing `.dxtutor/board.json` would change (`null`: there is no file). Writes nothing.
#[tauri::command]
pub async fn project_import_preview(
    app: AppHandle,
    root: String,
) -> Result<Option<BoardFile>, ProjectError> {
    let root = root_of(&root)?;
    preview_of(&open(&app)?, &root)
}

/// Replaces the folder's Project by `.dxtutor/board.json`, after the person approved the version `hash`.
#[tauri::command]
pub async fn project_import(
    app: AppHandle,
    root: String,
    hash: String,
    workspace: Option<String>,
) -> Result<Imported, ProjectError> {
    let root = root_of(&root)?;
    crate::roles::require_on_issue(
        &place(&root, workspace.as_deref())?,
        &["product_owner", "tech_lead"],
        "importar o Project",
    )
    .map_err(|m| failed("role", m))?;
    let backups = crate::local_data_dir(&app)
        .map_err(|e| failed("db", format!("sem directório de dados: {e}")))?
        .join("board-backups");
    let mut st = open(&app)?;
    // `audited` speaks in text; the rule's own error goes back as it is
    let mut rule = None;
    audited(
        &audit_for(&app, &root),
        "project",
        "import",
        format!("replace the Project by {BOARD_PATH} (version {hash})"),
        BOARD_PATH,
        || {
            import_from(&mut st, &root, &hash, &backups, now_ms()).map_err(|e| {
                let m = e.message.clone();
                rule = Some(e);
                m
            })
        },
    )
    .map_err(|m| rule.take().unwrap_or_else(|| failed("import", m)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use tutor_board::project::Op;

    fn with_issue(root: &str, title: &str) -> ProjectStore {
        let mut st = ProjectStore::in_memory().unwrap();
        add(&mut st, root, title);
        st
    }

    fn add(st: &mut ProjectStore, root: &str, title: &str) {
        let op: Op =
            serde_json::from_value(serde_json::json!({"op": "create_issue", "title": title}))
                .unwrap();
        st.apply(root, "ana", 1, op).unwrap();
    }

    #[test]
    fn the_project_goes_out_with_the_secrets_masked_and_comes_into_another_folder() {
        let (a, b) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let backups = tempfile::tempdir().unwrap();
        std::fs::write(a.path().join(".env"), "API_TOKEN=zx81spectrum48k\n").unwrap();
        let root = a.path().display().to_string();
        let st = with_issue(&root, "o login falha com zx81spectrum48k");
        let e = export_to(&st, &Place::workspace(&root), &root).unwrap();
        // the title and the activity that quotes it
        assert!(e.issues == 1 && e.masked >= 1, "{e:?}");
        let text = std::fs::read_to_string(a.path().join(BOARD_PATH)).unwrap();
        assert!(!text.contains("zx81spectrum48k") && text.contains("o login falha com"));
        assert!(!text.contains(&root));

        std::fs::create_dir(b.path().join(".dxtutor")).unwrap();
        std::fs::write(b.path().join(BOARD_PATH), &text).unwrap();
        let there = b.path().display().to_string();
        let mut st = ProjectStore::in_memory().unwrap();
        let p = preview_of(&st, &there).unwrap().unwrap();
        assert_eq!(p.preview.added.len(), 1);
        let i = import_from(&mut st, &there, &p.hash, backups.path(), 7).unwrap();
        assert_eq!((i.project.issues.len(), i.backup), (1, None));
        assert!(preview_of(&st, &there).unwrap().unwrap().preview.same);
    }

    #[test]
    fn only_the_file_the_person_saw_is_imported_and_what_was_here_is_kept() {
        let d = tempfile::tempdir().unwrap();
        let backups = d.path().join("data/board-backups");
        let root = d.path().display().to_string();
        let mut st = with_issue(&root, "partilhada");
        export_to(&st, &Place::workspace(&root), &root).unwrap();
        add(&mut st, &root, "só aqui");
        let seen = preview_of(&st, &root).unwrap().unwrap();
        assert_eq!(seen.preview.removed.len(), 1);
        let path = d.path().join(BOARD_PATH);
        let text = std::fs::read_to_string(&path).unwrap();
        std::fs::write(&path, text.replace("partilhada", "trocada")).unwrap();
        let e = import_from(&mut st, &root, &seen.hash, &backups, 7).unwrap_err();
        assert_eq!(e.code, "stale");
        assert_eq!(st.read(&root).unwrap().unwrap().issues.len(), 2);
        std::fs::write(&path, &text).unwrap();
        let i = import_from(&mut st, &root, &seen.hash, &backups, 7).unwrap();
        assert_eq!(i.project.issues.len(), 1);
        let copy = std::fs::read_to_string(i.backup.unwrap()).unwrap();
        assert!(copy.contains("só aqui"));
    }

    #[cfg(unix)]
    #[test]
    fn a_link_out_of_the_project_is_neither_written_nor_read() {
        let (d, out) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let root = d.path().display().to_string();
        let st = with_issue(&root, "a");
        std::os::unix::fs::symlink(out.path(), d.path().join(".dxtutor")).unwrap();
        assert!(export_to(&st, &Place::workspace(&root), &root).is_err());
        assert_eq!(std::fs::read_dir(out.path()).unwrap().count(), 0);
        std::fs::write(out.path().join("board.json"), "{}").unwrap();
        assert!(preview_of(&st, &root).is_err());
        // the file itself a link
        std::fs::remove_file(d.path().join(".dxtutor")).unwrap();
        std::fs::create_dir(d.path().join(".dxtutor")).unwrap();
        std::os::unix::fs::symlink(out.path().join("board.json"), d.path().join(BOARD_PATH))
            .unwrap();
        assert!(export_to(&st, &Place::workspace(&root), &root).is_err());
        assert_eq!(
            std::fs::read_to_string(out.path().join("board.json")).unwrap(),
            "{}"
        );
    }

    #[test]
    fn a_folder_without_a_project_or_a_file_has_nothing_to_do() {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().display().to_string();
        let st = ProjectStore::in_memory().unwrap();
        assert!(preview_of(&st, &root).unwrap().is_none());
        assert!(export_to(&st, &Place::workspace(&root), &root).is_err());
        assert!(!d.path().join(".dxtutor").exists());
    }
}
