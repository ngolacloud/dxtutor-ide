//! S5 (audit #2): the folders the human opened, and the guard every webview call passes.
//!
//! The page asks for a folder; only Rust decides whether it may have it. A folder is granted
//! when the human chose it in the native folder dialog (`pick_folder`), named it on the command
//! line, or said «Open» in the native confirmation that `load_workspace` shows for any other
//! folder (a recent one, the last one, one a script asks for). The list lives in
//! `<app_config_dir>/granted-folders.json` (0600) and nothing the webview sends writes it.
//!
//! Before any app command runs, [`check`] looks at its arguments: a `root` or `workspace` must
//! be inside a granted folder (after resolving symlinks), and the few commands that take a free
//! path (`read_text_file`, `list_dir`, `run_path`, `read_folder_sources`) must name one inside, and
//! `git_clone`/`project_new` must make their new folder inside one (their plans ask first).
//! What this does NOT do: the terminal (`pty_spawn`), `exec` and `run_shell` are the human's
//! shell and stay so — a script that reaches them can do what the human can. The barrier for
//! that is still the CSP (`script-src 'self'`, no inline handlers).

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// Arguments that name the folder a command works in.
const FOLDER_KEYS: &[&str] = &["root", "workspace"];

/// Commands that take a free path, and the argument that holds it.
const PATH_COMMANDS: &[(&str, &str)] = &[
    ("read_text_file", "path"),
    ("list_dir", "path"),
    ("run_path", "path"),
    ("read_folder_sources", "dir"),
    // they make a new folder inside this one: the plan asked the human first
    ("git_clone", "parentDir"),
    ("project_new", "parent"),
];

/// Commands that decide for themselves: `load_workspace`, `git_clone_plan` and
/// `project_new_plan` ask the human about a folder that is not granted yet; `pick_folder` takes
/// no folder. ADR-0017: `codev_project_create` asks about its projects folder (`home`) itself
/// (`Purpose::ProjectsHome`) and makes only a new folder inside it; `codev_project_home` only says
/// whether that folder exists and is granted.
const OWN_DECISION: &[&str] = &[
    "load_workspace",
    "pick_folder",
    "git_clone_plan",
    "project_new_plan",
    "codev_project_home",
    "codev_project_create",
];

/// The most folders remembered (the oldest goes first).
const MAX_FOLDERS: usize = 500;

/// The prefix of every refusal, for the UI and the tests.
pub const NOT_OPENED: &str = "FOLDER_NOT_OPENED";

#[derive(Default, Serialize, Deserialize)]
struct Stored {
    version: u32,
    folders: Vec<PathBuf>,
}

#[derive(Default)]
struct Inner {
    folders: Vec<PathBuf>,
    /// folders the human refused in this run: not asked again until the app restarts
    refused: Vec<PathBuf>,
    /// a confirmation is on screen: one at a time
    asking: bool,
}

/// The granted folders (managed by Tauri).
pub struct Grants {
    file: Option<PathBuf>,
    inner: Mutex<Inner>,
}

impl Grants {
    /// Grants kept only in memory (tests).
    pub fn in_memory() -> Self {
        Grants {
            file: None,
            inner: Mutex::new(Inner::default()),
        }
    }

    /// Grants read from (and written to) `file`. A file that cannot be read is an empty list:
    /// the human is asked again, nothing is opened without them.
    pub fn load(file: PathBuf) -> Self {
        let folders = std::fs::read_to_string(&file)
            .ok()
            .and_then(|s| serde_json::from_str::<Stored>(&s).ok())
            .map(|s| s.folders)
            .unwrap_or_default();
        Grants {
            file: Some(file),
            inner: Mutex::new(Inner {
                folders,
                ..Inner::default()
            }),
        }
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        self.inner.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Is `p` (absolute) inside a granted folder?
    pub fn covers(&self, p: &Path) -> bool {
        let Ok(p) = resolve(p) else { return false };
        self.lock().folders.iter().any(|g| p.starts_with(g))
    }

    /// Grants the folder `p` (it must exist). Persisted when the store has a file.
    pub fn grant(&self, p: &Path) -> Result<PathBuf, String> {
        let p = std::fs::canonicalize(p).map_err(|e| format!("{}: {e}", p.display()))?;
        if !p.is_dir() {
            return Err(format!("{} is not a folder", p.display()));
        }
        let mut inner = self.lock();
        inner.refused.retain(|r| r != &p);
        if !inner.folders.iter().any(|g| p.starts_with(g)) {
            inner.folders.retain(|g| g != &p);
            inner.folders.push(p.clone());
            if inner.folders.len() > MAX_FOLDERS {
                let extra = inner.folders.len() - MAX_FOLDERS;
                inner.folders.drain(..extra);
            }
            if let Some(file) = &self.file {
                save(file, &inner.folders)?;
            }
        }
        Ok(p)
    }

    /// Starts asking the human about `p`: `false` when another question is on screen or the
    /// human already refused this folder in this run.
    pub fn begin_asking(&self, p: &Path) -> bool {
        let mut inner = self.lock();
        if inner.asking || inner.refused.iter().any(|r| r == p) {
            return false;
        }
        inner.asking = true;
        true
    }

    /// The human answered about `p`.
    pub fn end_asking(&self, p: &Path, granted: bool) -> Result<(), String> {
        {
            let mut inner = self.lock();
            inner.asking = false;
            if !granted {
                inner.refused.push(p.to_path_buf());
                return Ok(());
            }
        }
        self.grant(p).map(|_| ())
    }
}

fn save(file: &Path, folders: &[PathBuf]) -> Result<(), String> {
    if let Some(dir) = file.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let body = serde_json::to_string_pretty(&Stored {
        version: 1,
        folders: folders.to_vec(),
    })
    .map_err(|e| e.to_string())?;
    let tmp = file.with_extension("json.tmp");
    write_private(&tmp, &body)?;
    std::fs::rename(&tmp, file).map_err(|e| e.to_string())
}

#[cfg(unix)]
pub(crate) fn write_private(p: &Path, body: &str) -> Result<(), String> {
    use std::io::Write;
    use std::os::unix::fs::OpenOptionsExt;
    let mut f = std::fs::OpenOptions::new()
        .write(true)
        .create(true)
        .truncate(true)
        .mode(0o600)
        .open(p)
        .map_err(|e| e.to_string())?;
    f.write_all(body.as_bytes()).map_err(|e| e.to_string())
}

#[cfg(not(unix))]
pub(crate) fn write_private(p: &Path, body: &str) -> Result<(), String> {
    std::fs::write(p, body).map_err(|e| e.to_string())
}

/// The real place `p` names: symlinks resolved for the part that exists; the part that does
/// not exist yet may only go down (`..` there is refused, it could climb out once created).
pub fn resolve(p: &Path) -> Result<PathBuf, String> {
    if !p.is_absolute() {
        return Err(format!("{}: not an absolute path", p.display()));
    }
    let mut existing = p.to_path_buf();
    let mut rest: Vec<std::ffi::OsString> = Vec::new();
    loop {
        if let Ok(real) = std::fs::canonicalize(&existing) {
            let mut out = real;
            for c in rest.iter().rev() {
                out.push(c);
            }
            return Ok(out);
        }
        let Some(name) = existing.file_name().map(|n| n.to_os_string()) else {
            return Err(format!("{}: cannot be resolved", p.display()));
        };
        // `file_name` is never `..` (a path ending in `..` has none): a missing part only goes down
        rest.push(name);
        if !existing.pop() {
            return Err(format!("{}: cannot be resolved", p.display()));
        }
    }
}

fn refusal(what: &str) -> String {
    format!(
        "{NOT_OPENED}: {what} is not inside a folder you opened in dxtutor. Open it with \
         File › Open Folder… first."
    )
}

/// The guard: may the webview call `command` with `args`?
pub fn check(command: &str, args: &Value, grants: &Grants) -> Result<(), String> {
    if OWN_DECISION.contains(&command) {
        return Ok(());
    }
    let Some(obj) = args.as_object() else {
        return Ok(());
    };
    let mut named: Vec<&str> = FOLDER_KEYS.to_vec();
    if let Some((_, key)) = PATH_COMMANDS.iter().find(|(c, _)| *c == command) {
        named.push(key);
        if !matches!(obj.get(*key), Some(Value::String(_))) {
            return Err(refusal(&format!("`{key}`")));
        }
    }
    for key in named {
        match obj.get(key) {
            None | Some(Value::Null) => {}
            Some(Value::String(s)) if s.trim().is_empty() => {
                return Err(format!("{NOT_OPENED}: no folder is open"));
            }
            Some(Value::String(s)) => {
                if !grants.covers(Path::new(s)) {
                    return Err(refusal(s));
                }
            }
            Some(_) => return Err(refusal(&format!("`{key}`"))),
        }
    }
    Ok(())
}

/// Wraps the app's command handler with [`check`]: a refused call never reaches its command.
pub fn guarded<F>(handler: F) -> impl Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool + Send + Sync
where
    F: Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool + Send + Sync + 'static,
{
    use tauri::Manager;
    move |invoke| {
        let refused = match invoke.message.payload() {
            tauri::ipc::InvokeBody::Json(args) => {
                let grants = invoke.message.webview_ref().state::<Grants>();
                check(invoke.message.command(), args, &grants).err()
            }
            // raw bytes carry no folder argument (none of our commands take them)
            tauri::ipc::InvokeBody::Raw(_) => None,
        };
        match refused {
            Some(e) => {
                invoke.resolver.reject(e);
                true
            }
            None => handler(invoke),
        }
    }
}

/// The folder a run of the app names on its command line (`dxtutor-ide <folder>`) is the
/// human's own choice.
pub fn grant_command_line(grants: &Grants) {
    if let Some(arg) = std::env::args().nth(1) {
        let p = Path::new(&arg);
        if p.is_absolute() && p.is_dir() {
            let _ = grants.grant(p);
        }
    }
}

/// Why the human is asked about a folder.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Purpose {
    /// `load_workspace`: open it as the workspace
    Open,
    /// `git_clone_plan` / `project_new_plan`: create a new folder inside it
    CreateIn,
    /// `codev_project_create` (ADR-0017): the folder where the Co-Dev makes new projects — asked
    /// about ITSELF (made when it does not exist yet), so that only it is granted, never the
    /// folder above it (the home folder)
    ProjectsHome,
}

/// The folder the question is about: the folder itself to open; for a new folder, the nearest
/// one that exists on the way to it (where the new one will be made).
pub fn asked_folder(p: &Path, purpose: Purpose) -> Result<PathBuf, String> {
    if !p.is_absolute() {
        return Err(format!("{}: not an absolute path", p.display()));
    }
    if purpose == Purpose::Open {
        return std::fs::canonicalize(p).map_err(|e| format!("{}: {e}", p.display()));
    }
    if purpose == Purpose::ProjectsHome {
        return resolve(p);
    }
    let mut at = p.to_path_buf();
    loop {
        if at.is_dir() {
            return std::fs::canonicalize(&at).map_err(|e| format!("{}: {e}", at.display()));
        }
        if !at.pop() {
            return Err(format!(
                "{}: no folder on the way to it exists",
                p.display()
            ));
        }
    }
}

/// The decision for a folder that is not granted yet: the self-test works in its own temporary
/// folders; anyone else is asked in a native dialog (the page can neither see nor answer it).
pub async fn ask(app: &tauri::AppHandle, p: &Path, purpose: Purpose) -> Result<(), String> {
    use tauri::Manager;
    use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
    let grants = app.state::<Grants>();
    let real = asked_folder(p, purpose)?;
    if grants.covers(&real) {
        return Ok(());
    }
    if std::env::var_os("DXTUTOR_SELFTEST").is_some() {
        if purpose == Purpose::ProjectsHome {
            make_home(&real)?;
        }
        return grants.grant(&real).map(|_| ());
    }
    if !grants.begin_asking(&real) {
        return Err(refusal(&real.display().to_string()));
    }
    let (title, question, yes) = match purpose {
        Purpose::Open => ("Open folder", "Open this folder in dxtutor?", "Open"),
        Purpose::CreateIn => (
            "Create in folder",
            "Let dxtutor create a new folder inside this one?",
            "Allow",
        ),
        Purpose::ProjectsHome => (
            "Co-Dev projects folder",
            "Let the Co-Dev create your new projects in this folder (it is made if it does not exist)? Each project keeps the \
             request you made it with in docs/spec/brief.md, in git, with the secrets masked.",
            "Allow",
        ),
    };
    let (tx, mut rx) = tauri::async_runtime::channel(1);
    app.dialog()
        .message(format!(
            "{question}\n\n{}\n\nYou have not opened it in this version of dxtutor yet. Say \
             yes only if you asked for it: dxtutor will read its files and run its tools there.",
            real.display()
        ))
        .title(title)
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            yes.into(),
            "Cancel".into(),
        ))
        .show(move |ok| {
            let _ = tx.blocking_send(ok);
        });
    let ok = rx.recv().await.unwrap_or(false);
    if ok && purpose == Purpose::ProjectsHome {
        if let Err(e) = make_home(&real) {
            grants.end_asking(&real, false)?;
            return Err(e);
        }
    }
    grants.end_asking(&real, ok)?;
    if ok {
        Ok(())
    } else {
        Err(refusal(&real.display().to_string()))
    }
}

/// Makes the projects folder (ADR-0017) once the human allowed it: never through a symlink.
pub fn make_home(p: &Path) -> Result<(), String> {
    if std::fs::symlink_metadata(p).is_ok_and(|m| m.file_type().is_symlink()) {
        return Err(format!("{} is a symbolic link", p.display()));
    }
    std::fs::create_dir_all(p).map_err(|e| format!("{}: {e}", p.display()))
}

#[cfg(test)]
mod tests;
