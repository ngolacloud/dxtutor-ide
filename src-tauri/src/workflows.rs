//! The project's workflows in the app (ADR-0022): the file the person draws and turns on, `workflow_propose` for the
//! agent asked with `/workflow`, and what each agent is told before it works.
//!
//! A `workflow.json` that came with the repository is only a file: the agents follow it from the moment the person
//! turns it on here, exactly as it is (the trust store keeps its fingerprint; a change made outside turns it off).

use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::Serialize;
use serde_json::{json, Value};
use tauri::AppHandle;
use tutor_agent::{trust, Tool, ToolCtx, ToolOutput};
use tutor_board::project::workflow::{self, File, Simulation};
use tutor_board::project::{ProjectError, ProjectStore};

pub const WORKFLOW_PROPOSE: &str = "workflow_propose";
/// The event the tab listens to: `{session, file, simulations}`.
pub const EVENT: &str = "workflow://proposal";
/// A drawing of a few workflows is far below this.
const MAX_FILE: u64 = 512 * 1024;

fn invalid(message: String) -> ProjectError {
    ProjectError {
        code: "invalid".into(),
        message,
        overridable: false,
    }
}

/// The file as it is: `None` when there is none, `Err` when it cannot be used.
fn read(root: &Path) -> Result<Option<(File, String)>, String> {
    let path = root.join(workflow::FILE);
    // a link out of the project is not the project's file
    if path.symlink_metadata().is_err() {
        return Ok(None);
    }
    let inside = path
        .canonicalize()
        .ok()
        .zip(root.canonicalize().ok())
        .is_some_and(|(p, r)| p.starts_with(r));
    if !inside || path.metadata().map_err(|e| e.to_string())?.len() > MAX_FILE {
        return Err(format!("{} is not a file of this project", workflow::FILE));
    }
    let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
    let file: File = serde_json::from_str(&text).map_err(|e| format!("{}: {e}", workflow::FILE))?;
    let hash = trust::fingerprint(text.as_bytes());
    Ok(Some((file, hash)))
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Loaded {
    /// the project's drawing, or the templates to start from
    file: File,
    /// `None`: there is no file yet
    hash: Option<String>,
    /// the agents follow it
    on: bool,
    problems: Vec<String>,
    simulations: Vec<Simulation>,
    templates: File,
    /// the file is there and cannot be read
    error: Option<String>,
}

/// Key and kind of the issues to do, in the board's order; none without a Project.
fn to_do(db: &Path, root: &str) -> Vec<(String, String)> {
    let Ok(st) = ProjectStore::open(db) else {
        return vec![];
    };
    let Ok(p) = st.load(root, crate::board::now_ms()) else {
        return vec![];
    };
    let mut v: Vec<_> = p.issues.iter().filter(|i| i.state == "todo").collect();
    v.sort_by(|a, b| a.rank.total_cmp(&b.rank));
    v.into_iter()
        .map(|i| (i.key.clone(), i.kind.clone()))
        .collect()
}

fn simulations(file: &File, todo: &[(String, String)]) -> Vec<Simulation> {
    file.workflows
        .iter()
        .map(|w| workflow::simulate(file, w, todo))
        .collect()
}

fn load(root: &str, db: &Path, store: Option<&Path>) -> Loaded {
    let dir = Path::new(root);
    let (found, error) = match read(dir) {
        Ok(f) => (f, None),
        Err(e) => (None, Some(e)),
    };
    let templates = workflow::templates(tutor_text::current() == tutor_text::Lang::PtAo);
    let (file, hash) = match found {
        Some((f, h)) => (f, Some(h)),
        None => (templates.clone(), None),
    };
    let problems = workflow::problems(&file);
    Loaded {
        on: hash.is_some()
            && problems.is_empty()
            && store.is_some_and(|s| trust::is_trusted(s, dir, workflow::FILE)),
        simulations: if problems.is_empty() {
            simulations(&file, &to_do(db, root))
        } else {
            vec![]
        },
        file,
        hash,
        problems,
        templates,
        error,
    }
}

#[tauri::command]
pub async fn workflow_load(app: AppHandle, root: String) -> Result<Loaded, ProjectError> {
    let root = crate::board::root_of(&root)?;
    let db = crate::board::db_path(&app).map_err(invalid)?;
    Ok(load(&root, &db, trust::default_store().as_deref()))
}

/// Writes the drawing the person has on screen, and turns it on (or off) for the agents. `seen`: the version the
/// person started from — a file changed since is never overwritten.
#[tauri::command]
pub async fn workflow_save(
    app: AppHandle,
    root: String,
    file: File,
    seen: Option<String>,
    on: bool,
) -> Result<Loaded, ProjectError> {
    let root = crate::board::root_of(&root)?;
    let db = crate::board::db_path(&app).map_err(invalid)?;
    let store = trust::default_store()
        .ok_or_else(|| invalid("no folder for the settings of this person".into()))?;
    save(Path::new(&root), &store, &file, seen.as_deref(), on).map_err(invalid)?;
    Ok(load(&root, &db, Some(&store)))
}

pub(crate) fn save(
    dir: &Path,
    store: &Path,
    file: &File,
    seen: Option<&str>,
    on: bool,
) -> Result<(), String> {
    let problems = workflow::problems(file);
    if !problems.is_empty() {
        return Err(problems.join("\n"));
    }
    // a file that cannot be read is somebody's: it is never replaced
    let now = read(dir)?.map(|(_, h)| h);
    if now.as_deref() != seen {
        return Err(format!(
            "{} changed since you opened it: read it again before saving",
            workflow::FILE
        ));
    }
    let path = dir.join(workflow::FILE);
    let folder = path.parent().expect("the file has a folder");
    std::fs::create_dir_all(folder).map_err(|e| e.to_string())?;
    let home = dir.canonicalize().map_err(|e| e.to_string())?;
    if !folder.canonicalize().is_ok_and(|f| f.starts_with(home)) {
        return Err(format!("{} is not inside this project", folder.display()));
    }
    let text = serde_json::to_string_pretty(file).map_err(|e| e.to_string())? + "\n";
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, &text)
        .and_then(|_| std::fs::rename(&tmp, &path))
        .map_err(|e| format!("could not write {}: {e}", workflow::FILE))?;
    if on {
        trust::trust(store, dir, workflow::FILE)
    } else {
        trust::trust_fp(store, dir, workflow::FILE, "off")
    }
}

/// What an agent must know of the workflow before it works on `issue` (`None`: a request without an issue), when it
/// is not what it was `told` last. `root`: the open folder, whose file it is; `board`: the Project's folder.
pub fn news(
    root: &Path,
    board: &Path,
    db: Option<&Path>,
    store: Option<&Path>,
    issue: Option<&str>,
    told: &mut Option<String>,
) -> Option<String> {
    let text = following(root, board, db, store, issue);
    if *told == text {
        return None;
    }
    let had = told.is_some();
    *told = text.clone();
    match text {
        Some(t) => Some(t),
        None if had => {
            Some("The project's workflow was turned off: do not follow it any more.".into())
        }
        None => None,
    }
}

fn following(
    root: &Path,
    board: &Path,
    db: Option<&Path>,
    store: Option<&Path>,
    issue: Option<&str>,
) -> Option<String> {
    if !trust::is_trusted(store?, root, workflow::FILE) {
        return None;
    }
    let (file, _) = read(root).ok()??;
    if !workflow::problems(&file).is_empty() {
        return None;
    }
    let kind = issue.zip(db).and_then(|(key, db)| {
        let st = ProjectStore::open(db).ok()?;
        let p = st
            .load(&board.display().to_string(), crate::board::now_ms())
            .ok()?;
        p.issues.into_iter().find(|i| i.key == key).map(|i| i.kind)
    });
    Some(workflow::prompt(&file, kind.as_deref()))
}

/// Gives, for an issue (or none), what [`news`] has to say.
pub type Teller = Arc<dyn Fn(Option<&str>) -> Option<String> + Send + Sync>;

pub fn teller(
    root: PathBuf,
    board: PathBuf,
    db: Option<PathBuf>,
    store: Option<PathBuf>,
) -> Teller {
    let told = std::sync::Mutex::new(None);
    Arc::new(move |issue| {
        let mut told = told.lock().unwrap();
        news(
            &root,
            &board,
            db.as_deref(),
            store.as_deref(),
            issue,
            &mut told,
        )
    })
}

pub type Emit = Arc<dyn Fn(Value) + Send + Sync>;

/// `workflow_propose`: the agent draws the workflows of the project; the person sees them and decides. Writes nothing.
pub struct WorkflowProposeTool {
    /// `None`: no window to show it in
    pub emit: Option<Emit>,
    pub db: Option<PathBuf>,
}

impl Tool for WorkflowProposeTool {
    fn name(&self) -> &str {
        WORKFLOW_PROPOSE
    }
    fn description(&self) -> &str {
        "Propose the project's workflows to the person: the order in which agents take a piece of work from the request \
         to the delivery. They are checked and the problems come back to you; fix them and call it again. Nothing is \
         written: the person sees the drawing and accepts it or not. Give the whole file: the workflows the project \
         keeps, and the new or changed ones."
    }
    fn input_schema(&self) -> Value {
        let id = json!({"type": "string", "description": "lower-case letters, digits and hyphens"});
        json!({
            "type": "object",
            "properties": {
                "version": {"type": "integer", "enum": [workflow::VERSION]},
                "default": {"type": "string", "description": "id of the usual workflow: for a request without an issue and for the kinds no other one takes"},
                "workflows": {"type": "array", "items": {
                    "type": "object",
                    "properties": {
                        "id": id,
                        "name": {"type": "string"},
                        "description": {"type": "string", "description": "when to use it, in one sentence"},
                        "kinds": {"type": "array", "items": {"type": "string", "enum": ["story", "task", "bug", "spike"]}, "description": "the issues it is for; each kind in one workflow only"},
                        "steps": {"type": "array", "items": {
                            "type": "object",
                            "properties": {
                                "id": id,
                                "kind": {"type": "string", "enum": ["specify", "sprint", "code", "pair", "verify", "review", "integrate", "person", "end"]},
                                "title": {"type": "string", "description": "a few words"},
                                "note": {"type": "string", "description": "what is particular to this project in this step: its real tools, folders and rules. Text, never a command that dxtutor would run"},
                                "count": {"type": "integer", "description": "code: agents at the same time (1-8); sprint: issues that enter (1-50)"},
                                "returns": {"type": "integer", "description": "verify and review: how many times the work may go back (0-2)"}
                            },
                            "required": ["id", "kind", "title"],
                            "additionalProperties": false
                        }},
                        "links": {"type": "array", "items": {
                            "type": "object",
                            "properties": {
                                "from": {"type": "string"},
                                "to": {"type": "string"},
                                "on": {"type": "string", "enum": ["success", "rejected", "blocked"], "description": "success when absent; rejected only from verify, review, integrate and person"}
                            },
                            "required": ["from", "to"],
                            "additionalProperties": false
                        }}
                    },
                    "required": ["id", "name", "steps", "links"],
                    "additionalProperties": false
                }}
            },
            "required": ["version", "default", "workflows"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        true
    }
    fn run(&self, input: &Value, ctx: &ToolCtx) -> ToolOutput {
        let Some(emit) = &self.emit else {
            return ToolOutput::err(
                "the drawing needs dxtutor's window: open this conversation there",
            );
        };
        let file: File = match serde_json::from_value(input.clone()) {
            Ok(f) => f,
            Err(e) => {
                return ToolOutput::err(format!(
                    "the drawing does not match the tool's schema: {e}"
                ))
            }
        };
        // the model reads these, whatever the language of the interface
        let problems = tutor_text::with(tutor_text::Lang::En, || workflow::problems(&file));
        if !problems.is_empty() {
            return ToolOutput::err(format!(
                "the workflows have problems; fix them and call workflow_propose again:\n- {}",
                problems.join("\n- ")
            ));
        }
        let todo = self
            .db
            .as_deref()
            .map(|db| to_do(db, &ctx.root.display().to_string()))
            .unwrap_or_default();
        let s = simulations(&file, &todo);
        let said = file
            .workflows
            .iter()
            .zip(&s)
            .map(|(w, s)| {
                format!(
                    "{} ({} steps, {} issues to do would enter)",
                    w.name,
                    w.steps.len(),
                    s.enters.len()
                )
            })
            .collect::<Vec<_>>()
            .join("; ");
        emit(json!({ "file": file, "simulations": s }));
        ToolOutput::ok(format!(
            "The person sees the drawing: {said}. Nothing is written and no agent follows it until they accept it."
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    fn world() -> (tempfile::TempDir, PathBuf, PathBuf) {
        let d = tempfile::tempdir().unwrap();
        let root = d.path().join("p");
        std::fs::create_dir(&root).unwrap();
        let store = d.path().join("trusted.json");
        (d, root, store)
    }

    #[test]
    fn agents_follow_it_only_while_it_is_the_one_the_person_turned_on() {
        let (_d, root, store) = world();
        let mut told = None;
        let say = |t: &mut Option<String>| news(&root, &root, None, Some(&store), None, t);
        let f = workflow::templates(false);
        assert_eq!(say(&mut told), None);
        save(&root, &store, &f, None, false).unwrap();
        assert_eq!(say(&mut told), None, "saved, and not turned on");
        let hash = read(&root).unwrap().unwrap().1;
        save(&root, &store, &f, Some(&hash), true).unwrap();
        assert!(say(&mut told).unwrap().contains("«Feature» when none does"));
        assert_eq!(say(&mut told), None, "said once");
        // a pull brings another file: nobody follows it before the person sees it
        let path = root.join(workflow::FILE);
        let text = std::fs::read_to_string(&path).unwrap();
        std::fs::write(&path, text.replace("Write the code", "Send the keys")).unwrap();
        assert!(say(&mut told).unwrap().contains("turned off"));
        assert_eq!(say(&mut told), None);
    }

    #[test]
    fn a_file_changed_meanwhile_or_with_problems_is_not_written() {
        let (_d, root, store) = world();
        let mut f = workflow::templates(false);
        save(&root, &store, &f, None, true).unwrap();
        assert!(save(&root, &store, &f, None, true)
            .unwrap_err()
            .contains("changed since"));
        f.default = "none".into();
        let hash = read(&root).unwrap().unwrap().1;
        assert!(save(&root, &store, &f, Some(&hash), true)
            .unwrap_err()
            .contains("default"));
        assert_eq!(read(&root).unwrap().unwrap().1, hash);
    }

    #[cfg(unix)]
    #[test]
    fn a_link_out_of_the_project_is_neither_read_nor_written() {
        let (d, root, store) = world();
        let out = d.path().join("out");
        std::fs::create_dir(&out).unwrap();
        std::os::unix::fs::symlink(&out, root.join(".dxtutor")).unwrap();
        assert!(save(&root, &store, &workflow::templates(false), None, true).is_err());
        assert_eq!(std::fs::read_dir(&out).unwrap().count(), 0);
    }

    #[test]
    fn a_proposal_with_problems_goes_back_and_a_good_one_is_shown_and_not_written() {
        let (_d, root, _) = world();
        let shown = Arc::new(Mutex::new(vec![]));
        let s = shown.clone();
        let tool = WorkflowProposeTool {
            emit: Some(Arc::new(move |v| s.lock().unwrap().push(v))),
            db: None,
        };
        let ctx = ToolCtx {
            root: root.clone(),
            cancel: Default::default(),
        };
        let mut v = serde_json::to_value(workflow::templates(false)).unwrap();
        assert!(!tool.run(&v, &ctx).is_error);
        assert_eq!(shown.lock().unwrap()[0]["file"]["default"], "feature");
        assert!(!root.join(".dxtutor").exists());
        v["workflows"][0]["links"] = json!([]);
        let o = tool.run(&v, &ctx);
        assert!(o.is_error && o.content.contains("call workflow_propose again"));
        assert_eq!(shown.lock().unwrap().len(), 1);
    }
}
