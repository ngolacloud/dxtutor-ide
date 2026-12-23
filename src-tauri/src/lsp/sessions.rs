//! A session from its start to a request: `initialize` and what we say we support, one server per key, the approval
//! gate of a project's overrides, the documents it is given, and waiting for its index (ADR-0012 B5a: out of
//! `lsp.rs`; only the visibility changed).

use super::*;

/// Quanto tempo um servidor tem para responder ao `initialize`, a contar do arranque. Uma JVM sob carga é lenta
/// (medido a 2026-11-26, carga ~40: o jdtls levou 27 s até à primeira linha do registo e mais 12 s a responder — os
/// 30 s de então passaram, o `initialized` nunca foi enviado e o projecto nunca se importou). Um servidor que morre
/// falha logo (o leitor larga o pedido pendente): este tecto só limita um servidor vivo que nunca responde.
pub(super) const INIT_BUDGET: Duration = Duration::from_secs(180);

/// Espera (limitada) que a sessão acabe o `initialize`/`initialized` (ver `Session::initialized`), mais uma margem
/// para quem chegou depois de quem a arrancou. Uma sessão que falhou, foi parada ou ainda não acabou é um erro —
/// nunca se usa a meio: um `didOpen` antes do `initialized` deixou o jdtls sem projecto (sem diagnósticos).
pub(super) fn wait_initialized(
    session: &Arc<Mutex<Session>>,
    budget: Duration,
) -> Result<(), String> {
    let start = Instant::now();
    let budget = budget + Duration::from_secs(10);
    while !session.lock().map(|g| g.initialized).unwrap_or(true) && start.elapsed() < budget {
        thread::sleep(Duration::from_millis(50));
    }
    let g = session.lock().map_err(|_| "lsp lock")?;
    if g.initialized && g.handshaken && !g.stopping {
        Ok(())
    } else if g.initialized {
        Err(format!("{} did not start", g.label))
    } else {
        Err(format!("{} is still starting", g.label))
    }
}

pub(super) fn is_ready(session: &Arc<Mutex<Session>>) -> bool {
    session.lock().map(|g| g.ready).unwrap_or(false)
}

/// Block (bounded) until rust-analyzer finished its first indexing pass. Runs only on a
/// blocking task, never the UI thread.
pub(super) fn wait_ready(session: &Arc<Mutex<Session>>, budget: Duration) {
    let start = Instant::now();
    while !is_ready(session) && start.elapsed() < budget {
        thread::sleep(Duration::from_millis(150));
    }
}

/// (Para os testes.) Opções de arranque (`initializationOptions`) do servidor `id`, do registo de linguagens
/// (`initOptions`). O jdtls tem o signatureHelp DESLIGADO por omissão: sem
/// `java.signatureHelp.enabled` responde sempre sem assinaturas (medido directamente contra o
/// jdtls 1.61), e sem `symbols.includeSourceMethodDeclarations` o workspace/symbol dele só devolve
/// tipos (medido: «ad» não encontrava `add`). Os outros servidores não precisam de nada.
#[cfg(test)]
pub(super) fn init_options(id: &str) -> Value {
    langreg::registry()
        .server(id)
        .map(|s| s.init_options.clone())
        .unwrap_or(Value::Null)
}

/// The answer to `workspace/configuration`: one value per item, from the server's settings by
/// section (`tutor_eval::langreg::settings_section`); `null` for a section it has no settings for.
pub(super) fn configuration_reply(settings: &Value, params: &Value) -> Value {
    Value::Array(
        params["items"]
            .as_array()
            .map(|items| {
                items
                    .iter()
                    .map(|it| langreg::settings_section(settings, it["section"].as_str()))
                    .collect()
            })
            .unwrap_or_default(),
    )
}

/// What a session is started with: when any of it changes in the effective entry, a running
/// session is stale (it is restarted). Settings are not here: they are sent to the running server.
pub(super) fn fingerprint(s: &Server) -> String {
    json!({
        "command": s.command,
        "args": s.args,
        "resolver": s.resolver(),
        "searchDirs": s.search_dirs,
        "envOverride": s.env_override,
        "rootMarkers": s.root_markers,
        "readySignal": s.ready_signal,
        "initOptions": s.init_options,
        "quirks": s.quirks,
    })
    .to_string()
}

pub(super) fn capabilities() -> Value {
    json!({
        "textDocument": {
            "synchronization": { "didSave": false, "dynamicRegistration": false },
            "definition": { "linkSupport": true },
            "references": {},
            "hover": { "contentFormat": ["markdown", "plaintext"] },
            "rename": { "prepareSupport": true },
            // A UI (features/lsp) expande os snippets ($1, ${1:x}) e aplica os additionalTextEdits.
            "completion": {
                "completionItem": {
                    "snippetSupport": true,
                    "documentationFormat": ["markdown", "plaintext"],
                    "insertReplaceSupport": false
                },
                "contextSupport": true
            },
            // Code actions como objectos (com `edit`), não só comandos; `isPreferred` põe a
            // correcção principal primeiro no menu da UI.
            "codeAction": {
                "codeActionLiteralSupport": {
                    "codeActionKind": {
                        "valueSet": [
                            "", "quickfix", "refactor", "refactor.extract", "refactor.inline",
                            "refactor.rewrite", "source", "source.organizeImports"
                        ]
                    }
                },
                "isPreferredSupport": true
            },
            // A UI (features/lsp) mostra a assinatura com o parâmetro activo realçado.
            "signatureHelp": {
                "signatureInformation": {
                    "documentationFormat": ["markdown", "plaintext"],
                    "parameterInformation": { "labelOffsetSupport": true },
                    "activeParameterSupport": true
                },
                "contextSupport": true
            },
            // Shift+Alt+F (documento) e Shift+Alt+F com selecção (intervalo) — features/lsp.
            "formatting": {},
            "rangeFormatting": {},
            // Ctrl+Shift+O (Go to Symbol) e o Outline do explorador — features/lsp.
            "documentSymbol": { "hierarchicalDocumentSymbolSupport": true },
            // Show Type Hierarchy (Shift+Alt+T) — features/lsp
            "typeHierarchy": { "dynamicRegistration": false },
            "publishDiagnostics": { "relatedInformation": true }
        },
        // `window.workDoneProgress` is MANDATORY for server-initiated progress: without it
        // rust-analyzer (per the LSP spec) never sends the `$/progress` stream for indexing.
        // That would both hide the progress pill AND — because `ready` only flips on a
        // `$/progress` "end" — leave the session permanently "not ready", disabling hover /
        // prepareRename and forcing every navigation to burn the full `wait_ready` budget.
        "window": { "workDoneProgress": true },
        "workspace": {
            "workspaceEdit": { "documentChanges": true },
            "configuration": true,
            // comandos das code actions: executados no servidor, que devolve as edições por
            // `workspace/applyEdit` (ver `dispatch`)
            "applyEdit": true,
            "executeCommand": {},
            // Go to Symbol in Workspace (Ctrl+T). Sem `resolveSupport`: a UI não pede
            // `workspaceSymbol/resolve` (o kotlin-language-server manda só o URI na mesma).
            "symbol": { "symbolKind": { "valueSet": (1..=26).collect::<Vec<u8>>() } }
        }
    })
}

/// Get the session for `key` (languageId + root), starting and initializing the resolved
/// server at `root` if needed. `program`/`args` come from `server_cmd`. A session started from an
/// older entry (its `fingerprint` differs: an override file changed how it starts) is shut down and
/// replaced. A new server may stop the least recently used one with no open document, to stay
/// under the cap (`lifecycle::enforce`). It is handed out only after its `initialize` (the
/// GOTCHA-arranque race), so a server reaped while idle comes back the same way. Blocking.
pub(super) fn get_or_start(
    map: &SessionMap,
    emit: &Emit,
    key: &str,
    root: &str,
    lang: &Lang,
    program: &str,
    args: &[String],
) -> Result<Arc<Mutex<Session>>, String> {
    active_roots()
        .lock()
        .unwrap()
        .insert(format!("{} ({})", root, lang.id));
    let fp = fingerprint(&lang.server);
    // one start at a time per key: requests that race for a server that is not running (after an
    // idle stop, say) wait for the one being started instead of each spawning their own
    let start_lock = start_lock(key);
    let starting = start_lock.lock().map_err(|_| "lsp start lock")?;
    {
        let mut m = map.lock().map_err(|_| "lsp map lock")?;
        if let Some(s) = m.get(key).cloned() {
            // touched under the map's lock: the idle reaper (which decides under it too) either
            // removed it already — and it is not found — or sees it in use now
            let same = s
                .lock()
                .map(|mut g| {
                    g.last_used = Instant::now();
                    g.fingerprint == fp && !g.stopping
                })
                .unwrap_or(false);
            if same {
                drop(m);
                drop(starting);
                wait_initialized(&s, INIT_BUDGET)?;
                // the same start-up, maybe newer settings (an approval, or a reload not seen yet)
                sync_settings(&s, &lang.server.settings);
                return Ok(s);
            }
            m.remove(key);
            drop(m);
            lifecycle::shutdown(&s, Reason::Config);
        }
    }
    // so gopls finds `go`, and a node server finds the `node` it was installed with
    let front = (lang.server.resolver() == "node")
        .then(|| Path::new(program).parent())
        .flatten();
    let mut cmd = Command::new(program);
    cmd.args(args)
        .current_dir(root)
        .env("PATH", augmented_path(front))
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    // its own process group: a server that does not exit is killed with what it started
    #[cfg(unix)]
    std::os::unix::process::CommandExt::process_group(&mut cmd, 0);
    if lang.server.has_quirk("nodePath") {
        if let Some(nm) = node_global_modules(program) {
            cmd.env("NODE_PATH", nm); // so typescript-language-server can require('typescript')
        }
    }
    for (k, v) in managed_launch_env(program) {
        cmd.env(k, v); // a server dxtutor installed: a gem's GEM_PATH, a .NET tool's DOTNET_ROOT
    }
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("failed to start {}: {e}", lang.server_label))?;
    let stdin = child.stdin.take().ok_or("lsp server: no stdin")?;
    let stdout = child.stdout.take().ok_or("lsp server: no stdout")?;
    let stderr = child.stderr.take();
    let settings = langreg::normalize_settings(&lang.server.settings);
    let now = Instant::now();
    let session = Arc::new(Mutex::new(Session {
        pid: Some(child.id()),
        child: Some(child),
        stdin: Some(stdin),
        next_id: 0,
        pending: HashMap::new(),
        open: HashSet::new(),
        initialized: false,
        server_caps: Value::Null,
        ready: false,
        ready_signal: lang.ready_signal.clone(),
        fingerprint: fp,
        settings: settings.clone(),
        project: lang.project.clone(),
        progress_titles: HashMap::new(),
        key: key.to_string(),
        label: lang.server_label.clone(),
        root: root.to_string(),
        started: now,
        last_used: now,
        handshaken: false,
        stopping: false,
        emit: emit.clone(),
    }));
    lifecycle::started(&session);
    if let Some(err) = stderr {
        lifecycle::read_stderr(&session, err);
    }
    {
        let mut m = map.lock().map_err(|_| "lsp map lock")?;
        if let Some(existing) = m.get(key) {
            // another thread started this one first: ours goes (it never had an `initialize`)
            let existing = existing.clone();
            drop(m);
            let ours = session.clone();
            thread::spawn(move || lifecycle::shutdown(&ours, Reason::Replaced));
            drop(starting);
            wait_initialized(&existing, INIT_BUDGET)?;
            return Ok(existing);
        }
        m.insert(key.to_string(), session.clone());
    }
    // in the map: whoever comes next finds it (and waits for its `initialize`)
    drop(starting);
    emit("lsp://servers", json!({}));
    let rsession = session.clone();
    let rmap = map.clone();
    let remit = emit.clone();
    let rroot = root.to_string();
    let rlabel = lang.server_label.clone();
    thread::spawn(move || {
        let mut r = BufReader::new(stdout);
        while let Some(msg) = read_message(&mut r) {
            dispatch(&rsession, &remit, &rroot, &rlabel, msg);
        }
        // its stdout closed: it was stopped, or it died (removed and reaped here)
        lifecycle::reader_ended(&rmap, &rsession);
    });
    let uri = path_to_uri(root);
    // as long as the others wait for it (a JVM server's first start is slow)
    let init = session_request_within(
        &session,
        "initialize",
        json!({
            "processId": null,
            "rootUri": uri,
            "workspaceFolders": [{ "uri": uri, "name": "root" }],
            "capabilities": capabilities(),
            "initializationOptions": lang.server.init_options
        }),
        INIT_BUDGET,
    );
    let init = match init {
        Ok(v) => v,
        Err(e) => {
            // no answer: it never becomes usable — out of the map, and stopped
            lifecycle::detach(map, key, &session);
            lifecycle::shutdown(&session, Reason::Failed);
            return Err(e);
        }
    };
    if let Ok(mut g) = session.lock() {
        g.handshaken = true;
    }
    session_notify(&session, "initialized", json!({}))?;
    // the settings, pushed too (some servers never ask `workspace/configuration`); none → nothing
    // sent, as before overrides existed
    if settings.as_object().is_some_and(|o| !o.is_empty()) {
        session_notify(
            &session,
            "workspace/didChangeConfiguration",
            json!({ "settings": settings }),
        )?;
    }
    if let Ok(mut g) = session.lock() {
        g.server_caps = init.get("capabilities").cloned().unwrap_or(Value::Null);
        g.initialized = true;
    }
    // Servers with no end-of-index `$/progress` (empty `ready_signal`, e.g. pyright) answer
    // immediately — mark them ready now so navigation doesn't burn the full `wait_ready`.
    if lang.ready_signal.is_empty() {
        if let Ok(mut g) = session.lock() {
            g.ready = true;
        }
    }
    // a new server: over the cap, the least recently used one with no open document stops
    lifecycle::enforce(map, emit, lifecycle::Limits::current(), Some(key), true);
    Ok(session)
}

/// The lock that lets one thread at a time start the session `key` ([`get_or_start`]).
pub(super) fn start_lock(key: &str) -> Arc<Mutex<()>> {
    static L: OnceLock<Mutex<HashMap<String, Arc<Mutex<()>>>>> = OnceLock::new();
    L.get_or_init(Default::default)
        .lock()
        .unwrap()
        .entry(key.to_string())
        .or_default()
        .clone()
}

/// The session key: one server per (server id, session root, open folder) — the open folder
/// because its override files decide the entry (two folders sharing a root never fight over one
/// session). `\0`-separated: [`split_key`].
pub(super) fn session_key(lang: &Lang, root: &str) -> String {
    format!(
        "{}\u{0}{}\u{0}{}",
        lang.id,
        root,
        lang.project.as_deref().unwrap_or("")
    )
}

/// (server id, session root) of a session key.
pub(super) fn split_key(key: &str) -> Option<(&str, &str)> {
    let mut it = key.splitn(3, '\u{0}');
    Some((it.next()?, it.next()?))
}

/// A file's session group and the root its session runs at (the nearest project marker, else the
/// open folder it is in). `None`: no server for its language, or no root.
pub(super) fn locate(path: &str) -> Option<(Lang, String)> {
    let lang = lang_for_path(path)?;
    let root = project_root_for(path, &lang.markers)
        .or_else(|| fallback_root(path, &workspace_roots().lock().unwrap()))?;
    Some((lang, root))
}

/// The documents the editor opened (path → language id, version, text): a server that starts
/// later (a restart after an override changed, an approval) gets each one in a `didOpen` before
/// any request about it.
#[derive(Clone)]
pub(super) struct OpenDoc {
    pub(super) language_id: String,
    pub(super) version: i64,
    pub(super) text: String,
}

pub(super) fn docs() -> &'static Mutex<HashMap<String, OpenDoc>> {
    static D: OnceLock<Mutex<HashMap<String, OpenDoc>>> = OnceLock::new();
    D.get_or_init(Default::default)
}

/// Send `didOpen` for `path` if the editor opened it and this session has not seen it; true when
/// it was sent now (the text it carried is the latest).
pub(super) fn ensure_doc_open(session: &Arc<Mutex<Session>>, path: &str) -> Result<bool, String> {
    let uri = path_to_uri(path);
    let doc = {
        let mut g = session.lock().map_err(|_| "lsp lock")?;
        if g.open.contains(&uri) {
            return Ok(false);
        }
        let Some(d) = docs().lock().unwrap().get(path).cloned() else {
            return Ok(false);
        };
        g.open.insert(uri.clone());
        d
    };
    session_notify(
        session,
        "textDocument/didOpen",
        json!({ "textDocument": { "uri": uri, "languageId": doc.language_id, "version": doc.version, "text": doc.text } }),
    )?;
    Ok(true)
}

/// The trusted-approvals store (the app's config folder; nowhere in unit tests, so nothing is
/// approved there).
pub(super) fn trust() -> TrustStore {
    let dir = conf().lock().unwrap().dir.clone();
    TrustStore::new(dir.map(|d| d.join(lspconf::TRUST_FILE)).unwrap_or_default())
}

/// The approval a session group still needs before its server may start (a project file that adds
/// it or changes how it starts), `None` when it may start.
pub(super) fn pending_approval(lang: &Lang, program: &str, cwd: &str) -> Option<lspconf::Approval> {
    lspconf::approval_request(&lang.eff, &lang.id, program, cwd, &trust())
}

/// What a session group may run with now: its entry; or — while the project's `settings` /
/// `initOptions` wait for the human — the entry with the trusted ones (bundled + user), so the
/// language still works and nothing the project configured is applied; `Err` when the project
/// changed how it starts and it may not start at all.
pub(super) fn gate(lang: &Lang, program: &str, cwd: &str) -> Result<Lang, Box<lspconf::Approval>> {
    match pending_approval(lang, program, cwd) {
        None => Ok(lang.clone()),
        Some(a) if a.blocks_start => Err(Box::new(a)),
        Some(_) => {
            let mut l = lang.clone();
            let (settings, init) = l.eff.trusted_config(&l.id);
            l.server.settings = settings;
            l.server.init_options = init;
            Ok(l)
        }
    }
}

/// Give a running session these settings, if they are not the ones it has
/// (`workspace/didChangeConfiguration`).
pub(super) fn sync_settings(s: &Arc<Mutex<Session>>, settings: &Value) {
    let new_settings = langreg::normalize_settings(settings);
    let changed = match s.lock() {
        Ok(mut g) if g.settings != new_settings => {
            g.settings = new_settings.clone();
            true
        }
        _ => false,
    };
    if changed {
        let payload = if new_settings.is_null() {
            json!({})
        } else {
            new_settings
        };
        let _ = session_notify(
            s,
            "workspace/didChangeConfiguration",
            json!({ "settings": payload }),
        );
    }
}

/// Resolve the session a file belongs to: its language (by name/extension, or first line), its project root
/// (nearest marker), and the server for that language — starting it if needed — with the file open
/// in it. Blocking. `None` when the file's language has no server, no project root is found, the
/// language's server is not installed (the UI then falls back to the intra-file heuristic), or a
/// project file asks for a command the human has not approved.
pub(super) fn session_for(
    map: &SessionMap,
    app: &AppHandle,
    path: &str,
) -> Result<Option<Arc<Mutex<Session>>>, String> {
    Ok(open_session(map, app, path)?.map(|(s, _)| s))
}

/// A session, and whether a file's `didOpen` was sent to it just now.
pub(super) type OpenedSession = (Arc<Mutex<Session>>, bool);

/// [`session_for`], and whether the file's `didOpen` was sent just now.
pub(super) fn open_session(
    map: &SessionMap,
    app: &AppHandle,
    path: &str,
) -> Result<Option<OpenedSession>, String> {
    let Some((lang, root)) = locate(path) else {
        return Ok(None);
    };
    let (program, args) = match server_cmd(&lang.server) {
        Ok(c) => c,
        Err(_) => return Ok(None), // server not installed → no session; frontend falls back
    };
    // a project command waiting for the human does not start; project settings waiting for the
    // human are not applied (`lsp_server_status` says so in both cases)
    let Ok(lang) = gate(&lang, &program, &root) else {
        return Ok(None);
    };
    let key = session_key(&lang, &root);
    let session = get_or_start(map, &emitter(app), &key, &root, &lang, &program, &args)?;
    let opened = ensure_doc_open(&session, path)?;
    Ok(Some((session, opened)))
}

pub(super) fn pos(path: &str, line: u32, character: u32) -> Value {
    json!({ "textDocument": { "uri": path_to_uri(path) }, "position": { "line": line, "character": character } })
}

/// A semantic request that distinguishes "ready but nothing here" from "still indexing".
/// Empty while NOT ready → `{ "indexing": true }` so the UI says "wait" not "no definition".
pub(super) fn semantic(
    session: &Arc<Mutex<Session>>,
    method: &str,
    params: Value,
) -> Result<Value, String> {
    wait_ready(session, Duration::from_secs(20));
    let ready = is_ready(session);
    let res = session_request(session, method, params)?;
    let empty = res.is_null() || res.as_array().is_some_and(|a| a.is_empty());
    if empty && !ready {
        return Ok(json!({ "indexing": true }));
    }
    Ok(res)
}
