//! Overrides (LSP P2): the user file, the project's `.dxtutor/lsp.json`, the effective registry of each open folder,
//! and a change to them applied to the running servers. The commands stay in `lsp.rs` (ADR-0012 B5a: out of there;
//! only the visibility changed).

use super::*;

/// Where the override files and approvals live, and the effective registry of each open folder.
#[derive(Default)]
pub(super) struct Conf {
    /// the app's config folder (`lsp.json`, `lsp-trusted.json`); `None` in unit tests
    pub(super) dir: Option<PathBuf>,
    /// `<app local data>/lsp-servers` (LSP P3); `None` in unit tests
    pub(super) managed: Option<PathBuf>,
    /// open folder (`""` = none) → bundled + user + project, as read
    pub(super) cache: HashMap<String, Arc<Effective>>,
}

pub(super) fn conf() -> &'static Mutex<Conf> {
    static C: OnceLock<Mutex<Conf>> = OnceLock::new();
    C.get_or_init(Default::default)
}

/// The user's override file (`<app config>/lsp.json`).
pub(super) fn user_file() -> Option<PathBuf> {
    conf()
        .lock()
        .unwrap()
        .dir
        .as_ref()
        .map(|d| d.join(lspconf::USER_FILE))
}

/// The effective registry of an open folder (`None`: a file outside every open folder — the user
/// file still applies). Read once and kept until a file changes (`reload_changed`).
pub(super) fn effective(project: Option<&str>) -> Arc<Effective> {
    let key = project.unwrap_or("").to_string();
    if let Some(e) = conf().lock().unwrap().cache.get(&key) {
        return e.clone();
    }
    let user = user_file();
    let e = Arc::new(Effective::load(
        langreg::registry(),
        user.as_deref(),
        project.map(Path::new),
    ));
    conf().lock().unwrap().cache.entry(key).or_insert(e).clone()
}

/// Registers an open folder (the root of a file outside every project marker, and the folder whose
/// `.dxtutor/lsp.json` applies).
pub(super) fn register_root(root: &str) -> String {
    let r = root.trim_end_matches('/').to_string();
    workspace_roots().lock().unwrap().insert(r.clone());
    r
}

/// Called once at start-up: where the user file and the approvals live, and a thread that applies a
/// change to any override file without restarting the app (checked every 2 s: one `stat` per file);
/// and the thread that stops idle servers (LSP P6, `lifecycle`).
pub fn init(app: &AppHandle) {
    if let Ok(dir) = crate::config_dir(app) {
        conf().lock().unwrap().dir = Some(dir);
    }
    if let Ok(dir) = crate::local_data_dir(app) {
        conf().lock().unwrap().managed = Some(dir.join(lspinstall::INSTALL_DIR));
    }
    lifecycle::spawn_reaper(app);
    let app = app.clone();
    thread::spawn(move || loop {
        thread::sleep(Duration::from_secs(2));
        let map = app.state::<LspState>().0.clone();
        reload_changed(&app, &map);
    });
}

/// Re-read the override files that changed since they were read and bring the running servers in
/// line; true when something changed.
pub(super) fn reload_changed(app: &AppHandle, map: &SessionMap) -> bool {
    let stale: Vec<String> = conf()
        .lock()
        .unwrap()
        .cache
        .iter()
        .filter(|(_, e)| !e.is_current())
        .map(|(k, _)| k.clone())
        .collect();
    if stale.is_empty() {
        return false;
    }
    reload(app, map, &stale);
    true
}

/// Forget the effective registry of `keys` (open folders; `""` = none), read them again and apply
/// the difference to the running servers ([`reconcile`]); the UI hears `lsp://config`.
pub(super) fn reload(app: &AppHandle, map: &SessionMap, keys: &[String]) {
    let old: HashMap<String, Arc<Effective>> = {
        let mut c = conf().lock().unwrap();
        keys.iter()
            .filter_map(|k| c.cache.remove(k).map(|e| (k.clone(), e)))
            .collect()
    };
    reconcile(app, map, &old);
    let _ = app.emit("lsp://config", json!({ "roots": keys }));
}

/// Bring every running session whose open folder's registry changed in line with the new entry: a
/// server that is gone stops; one whose start-up changed (`fingerprint`) restarts — unless the
/// project now asks for a command that needs approval — and gets the open documents again; one
/// whose settings changed hears `workspace/didChangeConfiguration`.
pub(super) fn reconcile(app: &AppHandle, map: &SessionMap, old: &HashMap<String, Arc<Effective>>) {
    let sessions: Vec<(String, Arc<Mutex<Session>>)> = match map.lock() {
        Ok(m) => m.iter().map(|(k, s)| (k.clone(), s.clone())).collect(),
        Err(_) => return,
    };
    for (key, s) in sessions {
        let Some((server_id, root)) = split_key(&key) else {
            continue;
        };
        let (project, fp, settings) = match s.lock() {
            Ok(g) => (g.project.clone(), g.fingerprint.clone(), g.settings.clone()),
            Err(_) => continue,
        };
        if !old.contains_key(project.as_deref().unwrap_or("")) {
            continue;
        }
        let eff = effective(project.as_deref());
        let server = eff
            .registry
            .server(server_id)
            .filter(|_| serves_a_language(&eff.registry, server_id))
            .cloned();
        let Some(server) = server else {
            remove_session(map, &key, &s); // gone, or no language uses it any more
            continue;
        };
        let lang = Lang::of(&server, project.clone(), eff.clone());
        // what it may run with now (the project's settings only once approved)
        let run = match server_cmd(&server) {
            Ok((program, _)) => gate(&lang, &program, root),
            Err(_) => {
                remove_session(map, &key, &s); // no longer installed (another command)
                continue;
            }
        };
        let Ok(run) = run else {
            remove_session(map, &key, &s); // the project changed its command: waits for the human
            continue;
        };
        if fingerprint(&run.server) != fp {
            // out of the map now (a request starts the new entry at once); the old server is shut
            // down before this thread starts the new one with the open documents
            lifecycle::detach(map, &key, &s);
            let (map, emit, key, root) = (map.clone(), emitter(app), key.clone(), root.to_string());
            thread::spawn(move || {
                lifecycle::shutdown(&s, Reason::Config);
                restart(&map, &emit, &key, &root, &lang);
            });
            continue;
        }
        if langreg::normalize_settings(&run.server.settings) != settings {
            sync_settings(&s, &run.server.settings);
        }
    }
}

/// Take a session out of the map and shut its server down (on a thread of its own: `shutdown` and
/// `exit`, then reaped).
pub(super) fn remove_session(map: &SessionMap, key: &str, s: &Arc<Mutex<Session>>) {
    lifecycle::detach(map, key, s);
    let s = s.clone();
    thread::spawn(move || lifecycle::shutdown(&s, Reason::Config));
}

/// Start a session group again (after its entry changed) and give it the documents the editor has
/// open in it. Nothing starts when the server is not installed or waits for an approval.
pub(super) fn restart(map: &SessionMap, emit: &Emit, key: &str, root: &str, lang: &Lang) {
    let Ok((program, args)) = server_cmd(&lang.server) else {
        return;
    };
    let Ok(lang) = gate(lang, &program, root) else {
        return;
    };
    let Ok(session) = get_or_start(map, emit, key, root, &lang, &program, &args) else {
        return;
    };
    for path in docs_in(key) {
        let _ = ensure_doc_open(&session, &path);
    }
}

/// The open documents whose session would be `key`.
pub(super) fn docs_in(key: &str) -> Vec<String> {
    let paths: Vec<String> = docs().lock().unwrap().keys().cloned().collect();
    paths
        .into_iter()
        .filter(|p| locate(p).is_some_and(|(l, r)| session_key(&l, &r) == key))
        .collect()
}

/// A server of the effective registry, as the UI shows it.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerView {
    #[serde(flatten)]
    pub entry: Server,
    /// the layers that made it (`bundled`, `user`, `project`)
    pub sources: Vec<&'static str>,
    /// the launch fields the project file set (empty: it starts as bundled/user say)
    pub project_launch: Vec<&'static str>,
    /// the settings/initOptions the project file set (applied only once approved)
    pub project_config: Vec<&'static str>,
    /// the approval it still needs (installed, and the project changed how it starts)
    pub approval: Option<lspconf::Approval>,
}

/// The override files and the registry they make for an open folder (`lsp_config`).
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LspConfigView {
    pub root: Option<String>,
    /// `None` when the app has no config folder
    pub user_file: Option<lspconf::FileReport>,
    pub project_file: Option<lspconf::FileReport>,
    pub languages: Vec<langreg::Language>,
    pub servers: Vec<ServerView>,
}

pub(super) fn config_view(project: Option<&str>) -> LspConfigView {
    let eff = effective(project);
    let servers = eff
        .registry
        .servers
        .iter()
        .map(|s| {
            let applied = eff.project.as_ref().is_some_and(|p| p.applied);
            let project_launch = if applied {
                eff.project_launch_changes(&s.id)
            } else {
                Vec::new()
            };
            let project_config = if applied {
                eff.project_config_changes(&s.id)
            } else {
                Vec::new()
            };
            let approval = if project_launch.is_empty() && project_config.is_empty() {
                None
            } else {
                server_cmd(s).ok().and_then(|(program, _)| {
                    let lang = Lang::of(s, project.map(String::from), eff.clone());
                    pending_approval(&lang, &program, project.unwrap_or_default())
                })
            };
            ServerView {
                entry: s.clone(),
                sources: eff.sources_of("server", &s.id),
                project_launch,
                project_config,
                approval,
            }
        })
        .collect();
    LspConfigView {
        root: project.map(String::from),
        user_file: eff.user.clone(),
        project_file: eff.project.clone(),
        languages: eff.registry.languages.clone(),
        servers,
    }
}

/// An override file to edit: the user's (`kind: "user"`) or the project's (`"project"`, needs
/// `root`). Its text, or the commented template when it does not exist yet.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConfigFile {
    pub path: String,
    pub exists: bool,
    pub text: String,
}

pub(super) fn config_file(kind: &str, root: Option<&str>) -> Result<ConfigFile, String> {
    let (path, template) = match kind {
        "user" => (
            user_file().ok_or("dxtutor has no config folder here")?,
            lspconf::USER_TEMPLATE,
        ),
        "project" => (
            lspconf::project_file(Path::new(
                root.filter(|r| !r.trim().is_empty())
                    .ok_or("open a folder first")?,
            )),
            lspconf::PROJECT_TEMPLATE,
        ),
        other => return Err(format!("unknown override file `{other}` (user or project)")),
    };
    let meta = std::fs::metadata(&path).ok();
    if meta
        .as_ref()
        .is_some_and(|m| m.len() > lspconf::MAX_FILE_BYTES)
    {
        return Err(format!("{}: too big to edit here", path.display()));
    }
    let exists = meta.is_some();
    let text = if exists {
        std::fs::read_to_string(&path).map_err(|e| format!("{}: {e}", path.display()))?
    } else {
        template.to_string()
    };
    Ok(ConfigFile {
        path: path.display().to_string(),
        exists,
        text,
    })
}
