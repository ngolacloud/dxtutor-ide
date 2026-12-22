//! `/backlog` and `/project` (toolset 11): the two tools of a backlog session.
//!
//! - `backlog_propose`: Co-Dev proposes the product backlog. The rules are the Project's
//!   ([`tutor_board::project::backlog::validate`]); a draft with problems goes back to the model, a
//!   good one is written to `.dxtutor/backlog.json` (the project's file: the person reads, edits
//!   and versions it) and shown in the chat. It is not read-only: in Manual the person allows it.
//! - `project_propose`: Co-Dev plans the Project from that file (method, iteration, sprints). It
//!   only reads and checks ([`tutor_board::project::backlog::validate_plan`]); the chat shows the
//!   plan and nothing is created until the person confirms it — `project_create_from_backlog`
//!   (`board.rs`) creates it then, if the file is still the one the plan was made from.
//!
//! What the chat shows comes by the event `backlog://proposal` (`{session, proposal}`).

use std::hash::{DefaultHasher, Hasher};
use std::path::Path;
use std::sync::Arc;

use serde::Serialize;
use serde_json::{json, Value};
use tutor_agent::{Tool, ToolCtx, ToolOutput};
use tutor_board::project::backlog::{self, Draft, Plan, DRAFT_PATH};

pub const BACKLOG_PROPOSE: &str = "backlog_propose";
pub const PROJECT_PROPOSE: &str = "project_propose";

/// What the chat shows: the draft (and, for `project`, the plan), and the version of the file it
/// came from.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Proposal {
    /// `backlog` (a new draft was saved) or `project` (a plan to confirm).
    pub kind: String,
    pub path: String,
    /// The version of `.dxtutor/backlog.json` (its content), checked again when the person creates.
    pub hash: String,
    pub draft: Draft,
    pub plan: Option<Plan>,
}

pub type Emit = Arc<dyn Fn(&Proposal) + Send + Sync>;

/// The version of the draft file's content (a change detector inside one run of the app).
pub fn content_hash(bytes: &[u8]) -> String {
    let mut h = DefaultHasher::new();
    h.write(bytes);
    format!("{:016x}", h.finish())
}

/// Reads and checks the draft of `root`. `Err` says what to do in words for the model.
pub fn read_draft(root: &Path) -> Result<(Draft, String), String> {
    let path = root.join(DRAFT_PATH);
    let bytes = std::fs::read(&path).map_err(|_| {
        format!("{DRAFT_PATH} does not exist: run /backlog <context> first to draft the backlog")
    })?;
    let draft: Draft = serde_json::from_slice(&bytes)
        .map_err(|e| format!("{DRAFT_PATH} is not a backlog draft: {e}"))?;
    let problems = draft_problems(&draft, root);
    if !problems.is_empty() {
        return Err(format!(
            "{DRAFT_PATH} has problems; fix them (or run /backlog again):\n- {}",
            problems.join("\n- ")
        ));
    }
    Ok((draft, content_hash(&bytes)))
}

fn points(d: &Draft) -> u32 {
    d.issues.iter().filter_map(|i| i.points).sum()
}

/// The schema of one issue; from toolset 18 (`built`) it may carry `done` with its evidence.
fn issue_schema(built: bool) -> Value {
    let mut v = issue_schema_11();
    if built {
        v["properties"]["done"] = json!({
            "type": "object",
            "description": "only for what the code ALREADY implements: the human may create it straight in Done",
            "properties": {
                "files": {"type": "array", "items": {"type": "string"}, "description": "the files that implement it, relative to the project (no globs)"},
                "tests": {"type": "array", "items": {"type": "string"}, "description": "the test files that exercise it (none when there are none)"},
                "note": {"type": "string", "description": "how you checked that it is built"}
            },
            "required": ["files"],
            "additionalProperties": false
        });
    }
    v
}

fn issue_schema_11() -> Value {
    json!({
        "type": "object",
        "properties": {
            "ref": {"type": "string", "description": "the issue's id in this backlog, e.g. B1 (letters, digits, - or _)"},
            "title": {"type": "string"},
            "kind": {"type": "string", "enum": ["story", "bug", "task", "spike"]},
            "priority": {"type": "string", "enum": ["high", "medium", "low"]},
            "points": {"type": "integer", "minimum": 0, "maximum": 100, "description": "the estimate: 1, 2, 3, 5, 8 or 13 (required for every issue still to build)"},
            "epic": {"type": "string", "description": "the id of one of `epics`"},
            "storyAs": {"type": "string", "description": "story: As <who>"},
            "storyWant": {"type": "string", "description": "story: I want <what>"},
            "storySo": {"type": "string", "description": "story: so that <why>"},
            "description": {"type": "string"},
            "acceptance": {"type": "array", "items": {"type": "string"}, "description": "1–5 criteria, each Given/When/Then (Dado/Quando/Então)"},
            "scope": {"type": "array", "items": {"type": "string"}, "description": "files/folders it changes or creates, relative to the project; globs allowed"},
            "deps": {"type": "array", "items": {"type": "string"}, "description": "refs of the issues that must be done first"},
            "component": {"type": "string", "description": "the Studio component it implements, if any"}
        },
        "required": ["ref", "title", "acceptance", "scope"],
        "additionalProperties": false
    })
}

/// `backlog_propose`. `built` (toolset 18): the issues may say what is already built (`done`); a
/// session of an older toolset keeps the tool it started with, byte for byte.
pub struct BacklogProposeTool {
    pub emit: Emit,
    pub built: bool,
}

const BACKLOG_DESCRIPTION_11: &str =
    "Propose the product backlog of this project: epics and issues, each issue with its \
         story, Given/When/Then criteria, the files it changes or creates (`scope`) and its \
         dependencies. It is checked with the Project's rules; problems come back to you — fix \
         them and call it again. A good backlog is saved to .dxtutor/backlog.json and shown to \
         the human; `/project` then creates the Project from it.";

const BACKLOG_DESCRIPTION_18: &str =
    "Propose the product backlog of this project: epics and issues, each issue with its \
         story, Given/When/Then criteria, the files it changes or creates (`scope`) and its \
         dependencies. What the code already implements is an issue with `done` (the files that \
         implement it and the tests that exercise it; they are checked in the folder). It is \
         checked with the Project's rules; problems come back to you — fix them and call it \
         again. A good backlog is saved to .dxtutor/backlog.json and shown to the human; \
         `/project` then creates the Project from it.";

impl Tool for BacklogProposeTool {
    fn name(&self) -> &str {
        BACKLOG_PROPOSE
    }
    fn description(&self) -> &str {
        if self.built {
            BACKLOG_DESCRIPTION_18
        } else {
            BACKLOG_DESCRIPTION_11
        }
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "the product or release, e.g. \"Shop MVP\""},
                "summary": {"type": "string"},
                "epics": {"type": "array", "items": {
                    "type": "object",
                    "properties": {
                        "id": {"type": "string"},
                        "title": {"type": "string"},
                        "description": {"type": "string"}
                    },
                    "required": ["id", "title"],
                    "additionalProperties": false
                }},
                "issues": {"type": "array", "items": issue_schema(self.built)}
            },
            "required": ["title", "issues"],
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        false
    }
    fn run(&self, input: &Value, ctx: &ToolCtx) -> ToolOutput {
        match propose_backlog(input, &ctx.root, self.built) {
            Ok(p) => {
                (self.emit)(&p);
                let d = &p.draft;
                let built = d.issues.iter().filter(|i| i.done.is_some()).count();
                ToolOutput::ok(format!(
                    "Backlog «{}» saved to {DRAFT_PATH}: {} epics, {} issues, {} points{}. The human \
                     sees it in the chat; `/project <context>` creates the Project from it.",
                    d.title,
                    d.epics.len(),
                    d.issues.len(),
                    points(d),
                    if built > 0 {
                        format!(", {built} already built")
                    } else {
                        String::new()
                    }
                ))
            }
            Err(e) => ToolOutput::err(e),
        }
    }
}

/// A file of the folder, for the evidence of what is already built: its text (the first 256 KiB, lossy),
/// `None` when it is not a regular file inside `root` (a link out of it does not count).
pub fn folder_text(root: &Path, rel: &str) -> Option<String> {
    use std::io::Read;
    let base = std::fs::canonicalize(root).ok()?;
    let path = std::fs::canonicalize(root.join(rel)).ok()?;
    if !path.starts_with(&base) || !path.is_file() {
        return None;
    }
    let mut buf = Vec::new();
    std::fs::File::open(&path)
        .ok()?
        .take(256 * 1024)
        .read_to_end(&mut buf)
        .ok()?;
    Some(String::from_utf8_lossy(&buf).into_owned())
}

/// The draft's problems: its shape ([`backlog::validate`]) and the evidence of what is already built,
/// against the folder ([`backlog::check_evidence`]).
pub fn draft_problems(draft: &Draft, root: &Path) -> Vec<String> {
    let mut p = backlog::validate(draft);
    p.extend(backlog::check_evidence(draft, |f| folder_text(root, f)));
    p
}

/// Checks the draft and writes it (pretty JSON) to the project's `.dxtutor/backlog.json`. `built`:
/// the toolset-18 tool (an older one has no `done` in its schema, so a draft with one is refused).
pub fn propose_backlog(input: &Value, root: &Path, built: bool) -> Result<Proposal, String> {
    let draft: Draft = serde_json::from_value(input.clone())
        .map_err(|e| format!("the backlog does not match the tool's schema: {e}"))?;
    if !built && draft.issues.iter().any(|i| i.done.is_some()) {
        return Err("the backlog does not match the tool's schema: unknown field `done`".into());
    }
    let problems = draft_problems(&draft, root);
    if !problems.is_empty() {
        return Err(format!(
            "the backlog has problems; fix them and call backlog_propose again:\n- {}",
            problems.join("\n- ")
        ));
    }
    let text = serde_json::to_string_pretty(&draft).map_err(|e| e.to_string())? + "\n";
    let path = root.join(DRAFT_PATH);
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("could not create {dir:?}: {e}"))?;
    }
    let tmp = path.with_extension("json.tmp");
    std::fs::write(&tmp, &text)
        .and_then(|_| std::fs::rename(&tmp, &path))
        .map_err(|e| format!("could not write {DRAFT_PATH}: {e}"))?;
    Ok(Proposal {
        kind: "backlog".into(),
        path: DRAFT_PATH.into(),
        hash: content_hash(text.as_bytes()),
        draft,
        plan: None,
    })
}

/// `project_propose`.
pub struct ProjectProposeTool {
    pub emit: Emit,
}

impl Tool for ProjectProposeTool {
    fn name(&self) -> &str {
        PROJECT_PROPOSE
    }
    fn description(&self) -> &str {
        "Propose how this folder's Project is set up from .dxtutor/backlog.json: the method, \
         the iteration length, optional Definition of Ready/Done and the sprints in order (each \
         with the refs of its issues; the rest stays in the product backlog). It is checked \
         against the backlog (refs, one sprint per issue, capacity, dependencies first); \
         problems come back to you. Nothing is created until the human confirms it in the chat."
    }
    fn input_schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "method": {"type": "string", "enum": ["kanban", "scrum", "xp", "scrumxp"]},
                "iterDays": {"type": "integer", "minimum": 1, "maximum": 60},
                "keyPrefix": {"type": "string", "description": "1–8 letters or digits for the issue keys, e.g. SHOP"},
                "dor": {"type": "array", "items": {"type": "string"}},
                "dod": {"type": "array", "items": {"type": "string"}},
                "sprints": {"type": "array", "items": {
                    "type": "object",
                    "properties": {
                        "name": {"type": "string"},
                        "goal": {"type": "string"},
                        "capacity": {"type": "integer", "minimum": 0},
                        "issues": {"type": "array", "items": {"type": "string"}, "description": "refs from the backlog"}
                    },
                    "required": ["name", "issues"],
                    "additionalProperties": false
                }}
            },
            "additionalProperties": false
        })
    }
    fn read_only(&self) -> bool {
        true
    }
    fn run(&self, input: &Value, ctx: &ToolCtx) -> ToolOutput {
        match propose_project(input, &ctx.root) {
            Ok(p) => {
                (self.emit)(&p);
                let plan = p.plan.as_ref().expect("a project proposal has a plan");
                let planned: usize = plan.sprints.iter().map(|s| s.issues.len()).sum();
                ToolOutput::ok(format!(
                    "The plan is shown to the human: method {}, {} sprints with {} issues, {} in \
                     the product backlog. Nothing is created until they confirm it in the chat.",
                    plan.method.as_deref().unwrap_or("(the project's)"),
                    plan.sprints.len(),
                    planned,
                    p.draft.issues.len().saturating_sub(planned)
                ))
            }
            Err(e) => ToolOutput::err(e),
        }
    }
}

/// Reads the draft and checks the plan against it (writes nothing).
pub fn propose_project(input: &Value, root: &Path) -> Result<Proposal, String> {
    let (draft, hash) = read_draft(root)?;
    let plan: Plan = serde_json::from_value(input.clone())
        .map_err(|e| format!("the plan does not match the tool's schema: {e}"))?;
    let problems = backlog::validate_plan(&draft, &plan);
    if !problems.is_empty() {
        return Err(format!(
            "the plan has problems; fix them and call project_propose again:\n- {}",
            problems.join("\n- ")
        ));
    }
    Ok(Proposal {
        kind: "project".into(),
        path: DRAFT_PATH.into(),
        hash,
        draft,
        plan: Some(plan),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    fn input() -> Value {
        json!({
            "title": "Shop",
            "epics": [{"id": "E1", "title": "Orders"}],
            "issues": [
                {"ref": "B1", "title": "Place an order", "points": 3, "epic": "E1",
                 "storyAs": "a customer", "storyWant": "to order", "storySo": "I get my goods",
                 "acceptance": ["Given a cart, when I pay, then the order is saved"],
                 "scope": ["src/orders/new.rs"]},
                {"ref": "B2", "title": "List orders", "kind": "task", "points": 2,
                 "acceptance": ["Given orders, when I open the list, then I see them"],
                 "scope": ["src/orders/list.rs"], "deps": ["B1"]}
            ]
        })
    }

    fn ctx(root: &Path) -> ToolCtx {
        ToolCtx {
            root: root.to_path_buf(),
            cancel: Default::default(),
        }
    }

    #[test]
    fn backlog_propose_saves_a_good_draft_and_emits_it() {
        let d = tempfile::tempdir().unwrap();
        let seen: Arc<Mutex<Vec<Proposal>>> = Default::default();
        let s = seen.clone();
        let tool = BacklogProposeTool {
            emit: Arc::new(move |p| s.lock().unwrap().push(p.clone())),
            built: false,
        };
        assert!(!tool.read_only());
        let out = tool.run(&input(), &ctx(d.path()));
        assert!(!out.is_error, "{}", out.content);
        assert!(
            out.content.contains("2 issues, 5 points"),
            "{}",
            out.content
        );
        let saved = std::fs::read(d.path().join(DRAFT_PATH)).unwrap();
        let p = &seen.lock().unwrap()[0];
        assert_eq!(p.kind, "backlog");
        assert_eq!(p.hash, content_hash(&saved));
        assert_eq!(
            read_draft(d.path()).unwrap(),
            (p.draft.clone(), p.hash.clone())
        );
    }

    #[test]
    fn backlog_propose_returns_the_problems_and_writes_nothing() {
        let d = tempfile::tempdir().unwrap();
        let tool = BacklogProposeTool {
            emit: Arc::new(|_| panic!("nothing to show")),
            built: false,
        };
        let mut bad = input();
        bad["issues"][0]["acceptance"] = json!(["it works"]);
        let out = tool.run(&bad, &ctx(d.path()));
        assert!(out.is_error);
        assert!(
            out.content.contains("«it works» is not in Given/When/Then"),
            "{}",
            out.content
        );
        let out = tool.run(
            &json!({"title": "x", "issues": [], "oops": 1}),
            &ctx(d.path()),
        );
        assert!(
            out.is_error && out.content.contains("schema"),
            "{}",
            out.content
        );
        assert!(!d.path().join(DRAFT_PATH).exists());
    }

    #[test]
    fn project_propose_reads_the_draft_and_checks_the_plan() {
        let d = tempfile::tempdir().unwrap();
        let tool = ProjectProposeTool {
            emit: Arc::new(|_| {}),
        };
        assert!(tool.read_only());
        let plan = json!({"method": "scrum", "iterDays": 14, "sprints": [{"name": "Sprint 1", "issues": ["B1", "B2"]}]});
        let out = tool.run(&plan, &ctx(d.path()));
        assert!(
            out.is_error && out.content.contains("run /backlog"),
            "{}",
            out.content
        );
        propose_backlog(&input(), d.path(), false).unwrap();
        let p = propose_project(&plan, d.path()).unwrap();
        assert_eq!(p.kind, "project");
        assert_eq!(p.plan.unwrap().sprints[0].issues, ["B1", "B2"]);
        let out = tool.run(&plan, &ctx(d.path()));
        assert!(
            out.content
                .contains("1 sprints with 2 issues, 0 in the product backlog"),
            "{}",
            out.content
        );
        let late = json!({"method": "scrum", "sprints": [{"name": "S1", "issues": ["B2"]}]});
        let out = tool.run(&late, &ctx(d.path()));
        assert!(
            out.is_error && out.content.contains("dependency «B1» is in no sprint"),
            "{}",
            out.content
        );
    }

    /// Toolset 18: what is already built comes with its evidence, checked in the folder; the tool of an
    /// older session is the same as before, byte for byte, and refuses `done`.
    #[test]
    fn what_is_already_built_is_proposed_with_evidence_checked_in_the_folder() {
        let d = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(d.path().join("src/orders")).unwrap();
        std::fs::create_dir_all(d.path().join("tests")).unwrap();
        std::fs::write(d.path().join("src/orders/new.rs"), "pub fn place() {}").unwrap();
        std::fs::write(d.path().join("tests/orders.rs"), "#[test]\nfn places() {}").unwrap();
        std::fs::write(d.path().join("README.md"), "# shop").unwrap();
        let tool = BacklogProposeTool {
            emit: Arc::new(|_| {}),
            built: true,
        };
        assert!(tool
            .description()
            .contains("already implements is an issue with `done`"));
        assert!(
            tool.input_schema()["properties"]["issues"]["items"]["properties"]["done"].is_object()
        );
        let mut built = input();
        built["issues"][0]["done"] = json!({"files": ["src/orders/new.rs"], "tests": ["tests/orders.rs"], "note": "placing works"});
        let out = tool.run(&built, &ctx(d.path()));
        assert!(!out.is_error, "{}", out.content);
        assert!(
            out.content.contains("5 points, 1 already built"),
            "{}",
            out.content
        );
        let (draft, _) = read_draft(d.path()).unwrap();
        assert_eq!(
            draft.issues[0].done.as_ref().unwrap().tests,
            ["tests/orders.rs"]
        );
        // a file that is not there, a «test» that is not one, a link out of the folder
        let mut bad = input();
        bad["issues"][0]["done"] = json!({"files": ["src/orders/gone.rs"], "tests": ["README.md"]});
        let out = tool.run(&bad, &ctx(d.path()));
        assert!(out.is_error);
        assert!(
            out.content
                .contains("done.files «src/orders/gone.rs» does not exist in the folder"),
            "{}",
            out.content
        );
        assert!(
            out.content.contains("done.tests «README.md» is not a test"),
            "{}",
            out.content
        );
        let outside = tempfile::tempdir().unwrap();
        std::fs::write(outside.path().join("secret_test.rs"), "#[test] fn x() {}").unwrap();
        #[cfg(unix)]
        {
            std::os::unix::fs::symlink(
                outside.path().join("secret_test.rs"),
                d.path().join("tests/link_test.rs"),
            )
            .unwrap();
            assert_eq!(folder_text(d.path(), "tests/link_test.rs"), None);
        }
        // the draft is checked again when it is read (`/project`, creating the Project)
        std::fs::remove_file(d.path().join("src/orders/new.rs")).unwrap();
        let e = read_draft(d.path()).unwrap_err();
        assert!(e.contains("src/orders/new.rs» does not exist"), "{e}");
        // the toolset-11 tool: the same text and schema as before, and no `done`
        let old = BacklogProposeTool {
            emit: Arc::new(|_| {}),
            built: false,
        };
        assert_eq!(old.description(), BACKLOG_DESCRIPTION_11);
        assert!(
            old.input_schema()["properties"]["issues"]["items"]["properties"]
                .get("done")
                .is_none()
        );
        let out = old.run(&built, &ctx(d.path()));
        assert!(
            out.is_error && out.content.contains("unknown field `done`"),
            "{}",
            out.content
        );
    }
}
