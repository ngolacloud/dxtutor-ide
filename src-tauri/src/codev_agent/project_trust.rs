//! The person's permission rules and the trust in the project's files (`.dxtutor/permissions.json`,
//! hooks, MCP, sandbox, the gateway file, skills and commands): what the panel shows, saving the rules,
//! and trusting a file the person reviewed (ADR-0012 B2: out of `codev_agent.rs`, unchanged).

use super::*;

/// The permission rules of a project and of the user (HARNESS-05), as the panel shows them.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PermissionsView {
    pub project: Rules,
    /// The project's file is trusted as it is now: only then do its `allow` rules count.
    pub project_trusted: bool,
    pub user: Rules,
    /// The user's «Allow always» rules for this folder (never in the repository).
    pub folder: Rules,
    pub project_file: String,
    pub user_file: Option<String>,
    pub folder_file: Option<String>,
}

/// Reads `.dxtutor/permissions.json` of `root` and the user's rules.
pub fn permissions(root: &str, store: Option<&Path>) -> PermissionsView {
    let root = PathBuf::from(root.trim());
    let pf = Rules::project_file(&root);
    let uf = Rules::user_file();
    let read = |p: &Path| -> Rules {
        std::fs::read_to_string(p)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    };
    let ff = store.map(Rules::folder_file);
    PermissionsView {
        project: read(&pf),
        project_trusted: store.is_some_and(|st| trust::is_trusted(st, &root, Rules::PROJECT_REL)),
        user: uf.as_deref().map(read).unwrap_or_default(),
        folder: ff
            .as_deref()
            .map(|f| Rules::folder_rules(f, &root))
            .unwrap_or_default(),
        project_file: pf.display().to_string(),
        user_file: uf.map(|u| u.display().to_string()),
        folder_file: ff.map(|f| f.display().to_string()),
    }
}

/// A rule is a tool name (`edit`, `run_tests`, `mcp__server__tool`) or `bash:<command prefix>`.
fn valid_rule(r: &str) -> bool {
    let r = r.trim();
    if r.is_empty() || r.len() > 200 || r.contains('\n') {
        return false;
    }
    match r.split_once(':') {
        Some(("bash", rest)) => !rest.trim().is_empty(),
        Some(_) => false,
        None => r.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'),
    }
}

/// The open sessions of the folder `root` take its rules again (project, user, folder).
fn reload_rules(root: &Path, store: Option<&Path>) {
    let canon = |x: &Path| std::fs::canonicalize(x).unwrap_or_else(|_| x.to_path_buf());
    let target = canon(root);
    for sess in sessions().lock().unwrap().values() {
        if canon(&sess.project_root) == target {
            sess.policy.lock().unwrap().rules =
                Rules::load(&target, Rules::user_file().as_deref(), store);
        }
    }
}

/// Writes the project's rules (`.dxtutor/permissions.json`, shared through the repository) and applies
/// them to the open sessions of that folder at once. The human wrote them here, seeing them, so the file
/// is trusted as saved (its `allow` rules count); a commit that changes it asks again.
pub fn save_permissions(root: &str, rules: Rules, store: Option<&Path>) -> Result<(), String> {
    if let Some(bad) = rules
        .allow
        .iter()
        .chain(rules.deny.iter())
        .find(|r| !valid_rule(r))
    {
        return Err(format!("regra inválida: «{bad}» (usa o nome de uma ferramenta, ex. edit, ou bash:<prefixo do comando>)"));
    }
    let clean = |v: &[String]| {
        let mut o: Vec<String> = vec![];
        for r in v.iter().map(|r| r.trim().to_string()) {
            if !o.contains(&r) {
                o.push(r);
            }
        }
        o
    };
    let rules = Rules {
        allow: clean(&rules.allow),
        deny: clean(&rules.deny),
    };
    let root_p = PathBuf::from(root.trim());
    let p = Rules::project_file(&root_p);
    if let Some(d) = p.parent() {
        std::fs::create_dir_all(d).map_err(|e| e.to_string())?;
    }
    std::fs::write(
        &p,
        serde_json::to_string_pretty(&rules).unwrap_or_default() + "\n",
    )
    .map_err(|e| e.to_string())?;
    if let Some(st) = store {
        trust::trust(st, &root_p, Rules::PROJECT_REL)?;
    }
    reload_rules(&root_p, store);
    Ok(())
}

/// Um ficheiro que faz a IDE correr comandos: existe? é confiado (com o conteúdo actual)?
#[derive(Debug, Clone, PartialEq, serde::Serialize)]
pub struct FileTrust {
    pub present: bool,
    pub trusted: bool,
}

/// O que o projecto (e o utilizador) definem para o agente, para `/comandos`.
#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExtensionsStatus {
    pub commands: Vec<ProjectCommand>,
    pub skills: Vec<Skill>,
    pub hooks: FileTrust,
    pub mcp: FileTrust,
    /// `.dxtutor/permissions.json`: its `allow` rules count only when trusted (its `deny` rules always).
    pub permissions: FileTrust,
    /// H1: `.dxtutor/sandbox.json` (only what loosens the sandbox needs trust).
    pub sandbox: FileTrust,
    /// `.dxtutor/llm.json`: requiring the gateway needs no trust; the gateway URL in it does.
    pub llm: FileTrust,
    /// Nomes dos servidores MCP configurados (utilizador + projecto).
    pub mcp_servers: Vec<String>,
    /// Each MCP server with its transport, sign-in state and the tools waiting for approval.
    pub mcp_details: Vec<crate::codev_mcp::McpServerInfo>,
    /// S1: what the integrity scan found in each project skill, command, hooks and MCP config.
    pub integrity: Vec<tutor_agent::integrity::Report>,
}

pub fn extensions_status(
    root: &str,
    store: Option<&Path>,
    user_mcp: Option<&Path>,
) -> ExtensionsStatus {
    extensions_status_with(root, store, user_mcp, crate::codev_mcp::os_tokens())
}

/// [`extensions_status`] with the keychain the MCP servers' OAuth tokens are read from.
pub fn extensions_status_with(
    root: &str,
    store: Option<&Path>,
    user_mcp: Option<&Path>,
    tokens: Arc<dyn tutor_protect::keychain::Store>,
) -> ExtensionsStatus {
    let root = PathBuf::from(root.trim());
    let store = store.map(Path::to_path_buf);
    let file = |rel: &str| FileTrust {
        present: root.join(rel).exists(),
        trusted: store
            .as_deref()
            .is_some_and(|st| trust::is_trusted(st, &root, rel)),
    };
    let mut servers: Vec<String> = vec![];
    if let Some(u) = user_mcp {
        servers.extend(mcp::load_config(u).unwrap_or_default().into_keys());
    }
    servers.extend(
        mcp::load_config(&root.join(mcp::PROJECT_FILE))
            .unwrap_or_default()
            .into_keys(),
    );
    servers.sort();
    servers.dedup();
    ExtensionsStatus {
        commands: extensions::all_commands(&root),
        skills: extensions::all_skills(&root),
        hooks: file(HOOKS_FILE),
        mcp: file(mcp::PROJECT_FILE),
        permissions: file(Rules::PROJECT_REL),
        sandbox: file(tutor_agent::os_sandbox::CONFIG_FILE),
        llm: file(tutor_llm::gateway::PROJECT_FILE),
        mcp_servers: servers,
        mcp_details: crate::codev_mcp::servers(
            &root,
            &crate::codev_mcp::McpEnv {
                user_mcp: user_mcp.map(Path::to_path_buf),
                trust_store: store.clone(),
                tokens,
            },
        ),
        integrity: tutor_agent::integrity::project_reports(&root, store.as_deref()),
    }
}

/// Confia nos hooks (`kind = "hooks"`) ou nos servidores MCP (`"mcp"`) do projecto, tal como
/// estão agora. Vale para as sessões novas.
pub fn trust_project_file(root: &str, kind: &str, store: Option<&Path>) -> Result<(), String> {
    trust_reviewed(root, kind, store, &TrustAsk::default(), &|_| Ok(()))
}

/// What the person decided when trusting (S1): the reason (required when the integrity scan found something
/// high) and the fingerprint of what they reviewed (the trust is refused if the item changed since).
#[derive(Debug, Default, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrustAsk {
    #[serde(default)]
    pub reason: Option<String>,
    #[serde(default)]
    pub fingerprint: Option<String>,
}

/// The trust key of `kind`: a config file, or a project skill/command (`skill:<folder>`, `command:<name>`).
fn trust_key(kind: &str) -> Result<String, String> {
    Ok(match kind {
        "hooks" => HOOKS_FILE.to_string(),
        "mcp" => mcp::PROJECT_FILE.to_string(),
        "sandbox" => tutor_agent::os_sandbox::CONFIG_FILE.to_string(),
        "llm" => tutor_llm::gateway::PROJECT_FILE.to_string(),
        "permissions" => Rules::PROJECT_REL.to_string(),
        k if k.starts_with("skill:") || k.starts_with("command:") || k.starts_with("agent:") => {
            k.to_string()
        }
        other => return Err(format!("tipo desconhecido: {other}")),
    })
}

/// [`trust_project_file`] with what the person reviewed, recorded in the audit log before and with the result
/// (`codev` / `trust.<kind>`; without the audit nothing is trusted). A skill, command, hooks or MCP config with a
/// high finding of the integrity scan (`tutor_agent::integrity`) is trusted only with a reason
/// (`REASON_REQUIRED`), and only as it was reviewed (`CHANGED`).
pub fn trust_reviewed(
    root: &str,
    kind: &str,
    store: Option<&Path>,
    ask: &TrustAsk,
    audit: &dyn Fn(&crate::board::IdeAudit) -> Result<(), String>,
) -> Result<(), String> {
    let key = trust_key(kind)?;
    let store = store.ok_or("sem HOME para guardar a confiança")?;
    let root_p = Path::new(root.trim());
    let report = tutor_agent::integrity::report_for(root_p, &key, Some(store));
    if (key.starts_with("skill:") || key.starts_with("command:") || key.starts_with("agent:"))
        && report.is_none()
    {
        return Err(format!("{key}: não existe neste projecto"));
    }
    let fp = tutor_agent::integrity::fingerprint_of(root_p, &key)
        .ok_or_else(|| format!("{key}: não encontrado"))?;
    if ask.fingerprint.as_deref().is_some_and(|f| f != fp) {
        return Err(format!(
            "CHANGED: {key} mudou desde que o reviste — revê outra vez antes de confiar"
        ));
    }
    let reason = ask
        .reason
        .as_deref()
        .map(str::trim)
        .filter(|r| !r.is_empty());
    let high = report
        .as_ref()
        .map(|r| {
            r.findings
                .iter()
                .filter(|f| f.severity == tutor_agent::integrity::Severity::High)
                .count()
        })
        .unwrap_or(0);
    if high > 0 && reason.is_none() {
        return Err(format!(
            "REASON_REQUIRED: {key} tem {high} achado(s) alto(s) na análise de integridade: confiar pede um motivo"
        ));
    }
    let findings = report.as_ref().map(|r| r.findings.len()).unwrap_or(0);
    let short: String = fp.trim_start_matches("sha256:").chars().take(12).collect();
    let command = format!("trust {key} (sha256:{short}) — {findings} finding(s), {high} high");
    let row = |outcome: &str, command: String| crate::board::IdeAudit {
        feature: "codev".into(),
        action: format!("trust.{}", kind.split(':').next().unwrap_or(kind)),
        command,
        scope: Some(root.trim().to_string()),
        approved: true,
        reason: reason.map(String::from),
        outcome: Some(outcome.into()),
        decided_at: None,
    };
    audit(&row("sent", command.clone()))
        .map_err(|e| format!("não confiado: o registo de auditoria não o gravou ({e})"))?;
    let r = trust::trust_fp(store, root_p, &key, &fp);
    let _ = audit(&row(
        if r.is_ok() { "ok" } else { "failed" },
        match &r {
            Ok(()) => command.clone(),
            Err(e) => format!("{command} — {e}"),
        },
    ));
    r?;
    if kind == "permissions" {
        // the rules are read per call: the open sessions of the folder take them at once
        reload_rules(root_p, Some(store));
    }
    Ok(())
}
