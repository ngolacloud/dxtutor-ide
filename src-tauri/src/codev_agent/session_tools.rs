//! What a new Co-Dev session carries (ADR-0012 B2): its toolsets and scopes, the long-context threshold, the
//! per-session tools (debug, pricing, preview), the issue's worktree and the host tools by toolset version. Moved
//! from `codev_agent.rs` unchanged.

use super::*;

/// The extra toolsets of a new session (toolset 9): `issue` when it works on a Project issue
/// (the board/Project always open a new session for one), `arch` when the UI marks it as an
/// architecture session.
pub(super) fn session_scopes(spec: &StartSpec) -> Vec<String> {
    let mut v = vec![];
    if spec
        .issue_key
        .as_deref()
        .is_some_and(|k| !k.trim().is_empty())
    {
        v.push(session::SCOPE_ISSUE.to_string());
    }
    if spec.architecture {
        v.push(session::SCOPE_ARCH.to_string());
    }
    if spec.backlog {
        v.push(session::SCOPE_BACKLOG.to_string());
    }
    if spec.debug {
        v.push(session::SCOPE_DEBUG.to_string());
    }
    if spec.pricing {
        v.push(session::SCOPE_PRICING.to_string());
    }
    if spec.workflow {
        v.push(session::SCOPE_WORKFLOW.to_string());
    }
    v
}

/// H7: where a long-context Claude conversation compacts (input tokens): most of the 1M window, with room for the
/// answer and the next turn's results. Every request then carries up to this much context — the person's choice.
pub const LONG_CONTEXT_COMPACT_AT: u64 = 800_000;

/// H7: whether a Claude model reads a 1M-token context (Fable/Mythos, Haiku ≥ 5, Opus/Sonnet ≥ 4.6). A model with
/// 200K would refuse the request long before an 800k trigger, so a long-context conversation needs one of these.
/// The UI's `contextWindow` follows the same rule.
pub fn million_context(model: &str) -> bool {
    let m = model.trim().to_ascii_lowercase();
    let Some(rest) = m.strip_prefix("claude-") else {
        return false;
    };
    if rest.starts_with("fable") || rest.starts_with("mythos") {
        return true;
    }
    let mut parts = rest.split('-');
    let family = parts.next().unwrap_or("");
    let major: u32 = match parts.next().and_then(|p| p.parse().ok()) {
        Some(n) => n,
        None => return false,
    };
    // a minor has one or two digits; an 8-digit date suffix is not a version
    let minor: u32 = parts
        .next()
        .filter(|p| p.len() <= 2)
        .and_then(|p| p.parse().ok())
        .unwrap_or(0);
    match family {
        "haiku" => major >= 5,
        "opus" | "sonnet" => major >= 5 || (major == 4 && minor >= 6),
        _ => false,
    }
}

/// A1 (toolset 22): the `debug` tool of a debugging session, run in the session's sandbox; after the host tools
/// (the order is fixed). Never in an older session, never in another kind.
/// ADR-0020 L1: a debugging session created in the window (scope `live_debug`) gets the `debugger` instead, in the
/// same place — the IDE's own session the person sees; resumed without a window, the headless one that says so.
pub(super) fn session_debug_tool(
    meta: &SessionMeta,
    sandbox: &Option<Arc<tutor_agent::os_sandbox::OsSandbox>>,
    live: Option<&Arc<dyn Tool>>,
) -> Option<Arc<dyn Tool>> {
    if !(meta.toolset >= 22 && meta.has_scope(session::SCOPE_DEBUG)) {
        return None;
    }
    if meta.has_live_debug() {
        return Some(live.cloned().unwrap_or_else(|| {
            Arc::new(crate::live_debug_tool::LiveDebugTool::headless()) as Arc<dyn Tool>
        }));
    }
    Some(Arc::new(crate::debug_tool::DebugTool::new(sandbox.clone())) as Arc<dyn Tool>)
}

/// A2 (toolset 23): the `pricing` tool of a pricing session, on the session's project folder and the Project store;
/// after the `debug` tool (the order is fixed). Never in an older session, never in another kind.
pub(super) fn session_pricing_tool(
    meta: &SessionMeta,
    board: &Path,
    db: Option<&Path>,
) -> Option<Arc<dyn Tool>> {
    (meta.toolset >= 23 && meta.has_scope(session::SCOPE_PRICING)).then(|| {
        Arc::new(crate::pricing_tool::PricingTool::new(
            board.to_path_buf(),
            db.map(Path::to_path_buf),
        )) as Arc<dyn Tool>
    })
}

/// ADR-0022: `workflow_propose` in a `/workflow` conversation; after the `pricing` tool (the order is fixed). Resumed
/// without a window, the same tool says it needs one.
pub(super) fn session_workflow_tool(
    meta: &SessionMeta,
    db: Option<&Path>,
    emit: Option<&crate::workflows::Emit>,
) -> Option<Arc<dyn Tool>> {
    meta.has_workflow().then(|| {
        Arc::new(crate::workflows::WorkflowProposeTool {
            emit: emit.cloned(),
            db: db.map(Path::to_path_buf),
        }) as Arc<dyn Tool>
    })
}

/// H7: the `preview` tool of a session created with it; after the `pricing` tool (the order is fixed). Resumed
/// without a window, the same tool says it needs one (the request's tool list does not change).
pub(super) fn session_preview_tool(
    meta: &SessionMeta,
    tool: Option<&Arc<dyn Tool>>,
) -> Option<Arc<dyn Tool>> {
    meta.has_preview().then(|| {
        tool.cloned().unwrap_or_else(|| {
            Arc::new(crate::preview_tool::PreviewTool::headless()) as Arc<dyn Tool>
        })
    })
}

/// H8: the `browser` tool of a session created with it; after the `preview` tool (the order is fixed). The browser
/// starts on the tool's first call and closes with the session.
pub(super) fn session_browser_tool(meta: &SessionMeta) -> Option<Arc<dyn Tool>> {
    meta.has_browser()
        .then(|| Arc::new(tutor_agent::browser::BrowserTool::new()) as Arc<dyn Tool>)
}

/// Multi Co-Dev (phase 3): the worktree a new issue session works in must be a linked worktree of the
/// project's own repository (never the project folder itself, never another repository).
pub(super) fn worktree_of(root: &Path, w: &Path, issue: Option<&str>) -> Result<PathBuf, String> {
    if !issue.is_some_and(|k| !k.trim().is_empty()) {
        return Err(text::worktree_needs_issue());
    }
    if !w.is_dir() {
        return Err(text::no_worktree(w.display()));
    }
    if !tutor_eval::gitwork::codev::same_repo(root, w) {
        return Err(text::not_a_worktree(w.display(), root.display()));
    }
    std::fs::canonicalize(w).map_err(|e| format!("{}: {e}", w.display()))
}

/// As ferramentas do anfitrião de uma sessão com o conjunto `toolset`: as da versão 3
/// sempre, as da versão 4 só a partir dela (uma sessão antiga retoma sem elas — o prefixo
/// do pedido não pode mudar) e, desde a 9, só nas sessões de arquitectura. Ordem fixa.
pub(super) fn session_host_tools(spec: &StartSpec, meta: &SessionMeta) -> Vec<Arc<dyn Tool>> {
    let toolset = meta.toolset;
    let arch = meta.has_scope(session::SCOPE_ARCH);
    let v4 = spec.host_tools_v4.iter().filter(|_| toolset >= 4 && arch);
    let v8 = spec.host_tools_v8.iter().filter(|_| toolset >= 8);
    // toolset 11: only the sessions that started as backlog sessions (never an older one)
    let backlog = toolset >= 11 && meta.scopes.iter().any(|s| s == session::SCOPE_BACKLOG);
    // from 18 the backlog tools of 18 take the place of 11's (same position: the order is fixed)
    let v11 = spec
        .host_tools_v11
        .iter()
        .filter(|_| backlog && toolset < 18);
    let v18 = spec
        .host_tools_v18
        .iter()
        .filter(|_| backlog && toolset >= 18);
    // H4: from 14, `ide` of 14 takes the place of 13's (same position: the order is fixed)
    let v13 = spec.host_tools_v13.iter().filter(|_| toolset == 13);
    let v14 = spec
        .host_tools_v14
        .iter()
        .filter(|_| (14..20).contains(&toolset));
    // E2: from 20, `ide` of 20 takes the place of 14's (same position)
    let v20 = spec.host_tools_v20.iter().filter(|_| toolset == 20);
    // E4: from 21, `ide` of 21 (with `work.bind`) takes the place of 20's
    let v21 = spec
        .host_tools_v21
        .iter()
        .filter(|_| (21..26).contains(&toolset));
    // from 26, `ide` of 26 (Co-Dev governs the backlog: project.next / project.start) takes the place of 21's
    let v26 = spec.host_tools_v26.iter().filter(|_| toolset >= 26);
    spec.host_tools
        .iter()
        .chain(v4)
        .chain(v8)
        .chain(v11)
        .chain(v18)
        .chain(v13)
        .chain(v14)
        .chain(v20)
        .chain(v21)
        .chain(v26)
        .cloned()
        .collect()
}
