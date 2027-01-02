//! dxtutor IDE — Tauri backend.
//!
//! Exposes the dxtutor "brain" (the `tutor-*` crates) to the webview through a
//! handful of Tauri commands, and bridges an embedded xterm terminal to a real
//! PTY. Every command serializes with serde_json and handles errors without
//! panicking (results come back as `Result<_, String>`).
//!
//! Honesty principle: `submit_step` reports correctness strictly from the hidden
//! tests, run by the grader in the course's container (ADR-0008), and only ships
//! the curated gabarito when they passed. `request_hint` uses the offline-safe
//! provider when no API key is present.

mod acp_audit;
mod acp_host;
mod acp_sessions;
mod acp_tools;
mod acp_turn;
mod acp_verify;
pub mod agent;
mod agent_turns;
mod agents;
mod agents_setup;
pub mod arch_rules;
pub mod assistant;
mod awake;
pub mod backlog;
mod board;
mod board_file;
mod bridge;
pub mod codeintel;
pub mod codev;
pub mod codev_agent;
mod codev_autonomy;
mod codev_elicit;
mod codev_mcp;
mod codev_plugins;
mod codev_pr;
mod codev_project;
mod codev_review;
mod codev_security;
mod codev_worktree;
mod commands;
pub mod course_env;
pub mod debug;
mod debug_tool;
pub mod devcontainer;
pub mod dictation;
pub mod eval;
mod fsops;
mod git_ai;
pub mod gitops;
mod grants;
pub mod headless;
pub mod ide_tool;
mod issue_tests;
mod keys;
mod learn_complete;
mod live_debug_tool;
mod llm;
mod llm_policy;
mod lsp;
pub mod mcp_serve;
pub mod missions;
pub mod pair;
mod place;
pub mod ports;
mod preview_design;
mod preview_tool;
mod pricing_tool;
pub mod problems;
mod procs;
mod pty;
pub mod review;
pub mod roles;
pub mod sandbox;
pub mod schedule;
pub mod search;
mod shell_integration;
pub mod shellenv;
pub mod study;
mod system_terminal;
pub mod testexec;
mod vsix;
mod workflows;
pub mod workspace;
mod worktree_resources;
mod worktree_setup;

// Comandos extraídos para `commands/<feature>.rs` (Etapa 3). Importados por nome
// para o registo de handlers abaixo continuar a referenciá-los sem prefixo de módulo.
use commands::agent::{
    adr_accept, adr_list, agent_isolated_patch, agent_task_cancel, agent_task_status,
    agent_task_submit, arch_conformance, arch_export_mermaid, arch_import_mermaid,
    arch_rules_commit, arch_rules_load, arch_rules_save, arch_save_export, arch_scaffold,
    arch_scaffold_preview, arch_validate,
};
use commands::agents::{
    agents_acp_cancel, agents_acp_options, agents_acp_permission, agents_acp_prompt,
    agents_acp_review, agents_acp_sessions, agents_acp_start, agents_acp_stop, agents_acp_test,
    agents_acp_turn_diff, agents_acp_turn_file, agents_check, agents_detect, agents_install,
    agents_options_save, agents_own_remove, agents_own_save, agents_spawn, agents_worktree_create,
    agents_worktree_plan, agents_worktree_remove, agents_worktrees,
};
use commands::assistant::{
    assistant_cancel, assistant_chat, assistant_chat_stream, assistant_models, get_diagnostics,
    get_providers_config, list_providers, save_providers_config,
};
use commands::codebase::{deps_report, onboard_map};
use commands::codeintel::{
    diff_lines, file_outline, file_usages, list_symbols, project_entrypoint, propose_entrypoint,
    resolve_definition, resolve_hover, resolve_references, symbol_ranges, symbol_relations,
};
use commands::codev::{
    codev_policy, codev_session_deliver, codev_session_discard, codev_session_list,
    codev_session_start,
};
use commands::codev_agent::{
    codev_agent_approve, codev_agent_cancel, codev_agent_checkpoints, codev_agent_close,
    codev_agent_debug_reply, codev_agent_elicit_reply, codev_agent_extensions, codev_agent_history,
    codev_agent_interject, codev_agent_live, codev_agent_override, codev_agent_permissions,
    codev_agent_preview_reply, codev_agent_review, codev_agent_rewind,
    codev_agent_save_permissions, codev_agent_send, codev_agent_sessions, codev_agent_set_mode,
    codev_agent_set_plan, codev_agent_start, codev_agent_trust, codev_agent_turn_file,
    codev_mcp_approve_tool, codev_mcp_sign_in, codev_mcp_sign_out, codev_plugin_fetch,
    codev_plugin_install, codev_plugin_remove, codev_plugins,
};
use commands::codev_autonomy::{
    codev_autonomy_grant, codev_autonomy_pause, codev_autonomy_revoke, codev_autonomy_state,
    codev_pr_open, codev_pr_state,
};
use commands::codev_review::{
    codev_review_accept_risk, codev_review_cancel, codev_review_integrate,
    codev_review_open_issues, codev_review_person, codev_review_request, codev_review_return,
    codev_review_revoke_risk, codev_review_state, codev_reviewer_set, project_issue_process,
};
use commands::codev_worktree::{
    codev_claims, codev_worktree_commit, codev_worktree_create, codev_worktree_file,
    codev_worktree_plan, codev_worktree_remove, codev_worktrees, worktree_setup_get,
    worktree_setup_save,
};
use commands::debug_cmds::{
    breakpoints_load, breakpoints_save, debug_attach, debug_attach_targets, debug_available,
    debug_break, debug_build, debug_capabilities, debug_continue, debug_data_breakpoints,
    debug_evaluate, debug_exception_filters, debug_last_write, debug_launch, debug_locals,
    debug_pause, debug_position, debug_read_memory, debug_record, debug_replay,
    debug_restart_frame, debug_reverse, debug_run, debug_run_to, debug_set_breakpoints,
    debug_set_variable, debug_snapshot, debug_stack, debug_step, debug_stop, debug_stop_on_panic,
    debug_targets, debug_test_targets, debug_threads, debug_travel, debug_usage, debug_variables,
    debug_writes,
};
use commands::deploy::{
    deploy_canary_abort, deploy_canary_plan, deploy_canary_promote, deploy_canary_start,
    deploy_canary_status, deploy_plan, deploy_rollout, deploy_secret_check,
};
use commands::deploy_green::{
    deploy_green_back, deploy_green_discard, deploy_green_finish, deploy_green_plan,
    deploy_green_start, deploy_green_status, deploy_green_switch,
};
use commands::devcontainer::{
    devcontainer_exec, devcontainer_info, devcontainer_session_down, devcontainer_session_exec,
    devcontainer_session_run, devcontainer_session_status, devcontainer_session_up,
    devcontainer_up,
};
use commands::dictation::{dictation_cancel, dictation_start, dictation_status, dictation_stop};
use commands::git::{
    gh_prs, gh_prs_for, gh_runs_for, gh_status, git_amend, git_blame, git_branch, git_branches,
    git_changes, git_checkout, git_clone, git_clone_plan, git_commit, git_commit_changes,
    git_commit_paths, git_compare, git_conflict_stages, git_create_branch, git_delete_branch,
    git_diff, git_diff_range, git_graph, git_head_texts, git_history, git_hunks, git_identity,
    git_init, git_lane_commit, git_log, git_merge, git_merge_branch, git_opened, git_pr_create,
    git_pr_plan, git_predict_conflicts, git_rebase, git_refs, git_show, git_show_path, git_stage,
    git_stage_all, git_stage_hunks, git_stamps, git_stash, git_sync, git_sync_plan, git_tag,
    git_undo_list, git_undo_plan, git_undo_restore, git_undo_snapshot, git_unstage, git_worktree,
};
use commands::git_ai::{git_ai_commit_message, git_ai_pr_message};
use commands::git_bisect::{git_bisect_plan, git_bisect_start, git_bisect_step, git_bisect_stop};
use commands::hood::{
    hood_java_bytecode, hood_line_asm, hood_python_bytecode, hood_syntax, measure_growth,
};
use commands::iac::{iac_apply_command, iac_pipeline_run, iac_state};
use commands::language::ui_language_set;
use commands::llm_policy::{llm_gateway_routes, llm_policy_status, quota_status};
use commands::lsp_install::{lsp_install_download, lsp_install_plan};
use commands::metrics::{
    incident_logs_check, incident_metrics_check, logs_status, metrics_status, metrics_token_clear,
    metrics_token_set,
};
use commands::missions::{compile_pipeline, run_drill, run_measured, trace_execution};
use commands::notify::notify_desktop;
use commands::ops::{
    ops_cloud_inventory, ops_cloud_status, ops_iac_dirs, ops_iac_plan, ops_kube_history,
    ops_kube_state,
};
use commands::pair::{pair_host, pair_join, pair_send, pair_stop};
use commands::panel::{ports_list, problems_scan};
use commands::platform::{
    incident_add, incident_feedback, incident_get, incident_list, incident_open, incident_status,
    pr_infra_review, pr_review_submit, queue_handover, queue_items, queue_verify,
};
use commands::plugins::{plugin_install, plugin_list, plugin_remove};
use commands::preview::preview_snapshot;
use commands::protect::{
    protect_hook_install, protect_hook_plan, protect_learn, secret_scan, secret_scan_allow,
};
use commands::review::{list_review_analyzers, review_code, verify_review_fix};
use commands::runbook::{
    infra_overview, runbook_decide, runbook_list, runbook_parse, runbook_step, sources_status,
};
use commands::sandbox::{compose_ps, get_sandbox_engine, set_sandbox_engine};
use commands::scaffold::{
    codev_kickoff_issue, codev_kickoff_run, codev_kickoff_stack, codev_kickoff_template,
    codev_project_answers, codev_project_create, codev_project_home, codev_project_intent,
    codev_project_phase, project_new, project_new_plan, project_templates,
};
use commands::schedules::{
    schedule_add, schedule_pause, schedule_plan, schedule_remove, schedule_run, schedules_status,
};
use commands::search::{
    detect_projects, list_files, read_folder_sources, run_plan, search_project, workspace_projects,
};
use commands::study::{
    course_prepare, course_prepare_status, get_course, get_glossary, get_study_guide,
    learn_cluster_delete, learn_cluster_start, learn_cluster_status, learn_complete, learn_run,
    list_courses, list_phases, request_fix, request_hint, request_plan, study_policy, submit_step,
};
use commands::tests::{
    list_tests, run_all_tests, run_path, run_test, run_tests, test_artifact, test_history,
    test_run, test_runners, test_watch,
};
use commands::update::{app_update_check, app_update_install};
use commands::vault::{
    vault_dynamic, vault_kv_meta, vault_lease_revoke, vault_login_oidc, vault_login_token,
    vault_renew, vault_reveal_local, vault_reveal_read, vault_revoke, vault_status,
};
use commands::worktree_resources::{worktree_remove, worktree_sleep, worktrees_overview};

// Os comandos vivem em `commands/<feature>.rs`, adaptadores finos sobre os casos de uso sem Tauri
// (`crate::<feature>`), importados por nome acima e registados sem prefixo no registo de handlers; os DTOs
// dos cursos, do estudo e das missões vivem em `dto.rs`. Este ficheiro é a composição: os módulos, o
// estado gerido pelo Tauri (`.manage(...)`), o arranque (`setup`) e o registo dos comandos.
mod dto;
pub(crate) use dto::*;

/// Camera and microphone for the PairCode call: WebKitGTK has them off by default.
#[cfg(target_os = "linux")]
fn enable_media(app: &tauri::App) {
    use tauri::Manager;
    use webkit2gtk::glib::prelude::*;
    use webkit2gtk::{PermissionRequestExt, SettingsExt, UserMediaPermissionRequest, WebViewExt};
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.with_webview(|wv| {
            let v = wv.inner();
            if let Some(s) = WebViewExt::settings(&v) {
                s.set_enable_media_stream(true);
                s.set_enable_webrtc(true);
                s.set_enable_mediasource(true);
                // the call starts when the pair joins, not on a click of ours
                s.set_media_playback_requires_user_gesture(false);
            }
            v.connect_permission_request(|_, req| {
                if req.is::<UserMediaPermissionRequest>() {
                    req.allow();
                    true
                } else {
                    false
                }
            });
        });
    }
}

/// Gives the memory freed since the last call back to the system, a few seconds from now (after the answer that
/// held it was serialized and sent). glibc keeps what a thread frees in that thread's arena; measured 2026-11-27:
/// opening this repository (1113 files, 16 MB) left the app ~27 MB bigger for good.
pub fn trim_soon() {
    #[cfg(all(target_os = "linux", target_env = "gnu"))]
    std::thread::spawn(|| {
        std::thread::sleep(std::time::Duration::from_secs(3));
        // SAFETY: malloc_trim only releases free memory held by the allocator
        unsafe {
            libc::malloc_trim(0);
        }
    });
}

/// A self-test run (`DXTUTOR_SELFTEST`) keeps its web storage in memory only: nothing it stores reaches the disk,
/// and it starts with an empty store (never the person's settings). `incognito` works on macOS, Linux and Windows;
/// a per-run `data_store_identifier` is macOS 14+ only and would leave one store on disk per run.
pub(crate) fn ephemeral_web_store() -> bool {
    std::env::var_os("DXTUTOR_SELFTEST").is_some()
}

/// The app's local data folder: the Project base (`board.sqlite3`), the Co-Dev and agent worktrees, the integration
/// worktrees, the IaC plans, the debugger's builds, the managed language servers. `DXTUTOR_DATA_DIR` replaces it (the
/// same variable the window-less mode reads, `headless::data_dir`): `scripts/selftest.sh` gives each run its own, so a
/// self-test never migrates or fills the person's base. Every caller goes through here, never `app_local_data_dir`.
pub(crate) fn local_data_dir<R: tauri::Runtime, M: tauri::Manager<R>>(
    app: &M,
) -> tauri::Result<std::path::PathBuf> {
    match std::env::var_os("DXTUTOR_DATA_DIR") {
        Some(d) if !d.is_empty() => Ok(std::path::PathBuf::from(d)),
        _ => app.path().app_local_data_dir(),
    }
}

/// The app's config folder: the granted folders, the model-call policy and gateway, the language-server overrides and
/// trust, the Co-Dev agent's settings, the keys that are not in the keychain yet. `DXTUTOR_CONFIG_DIR` replaces it (the
/// same variable `headless::config_dir` reads): `scripts/selftest.sh` gives each run its own, so a self-test never
/// writes the person's settings. Every caller goes through here, never `app_config_dir`. The keys in the OS keychain
/// stay the person's: a self-test reads them and never saves one.
pub(crate) fn config_dir<R: tauri::Runtime, M: tauri::Manager<R>>(
    app: &M,
) -> tauri::Result<std::path::PathBuf> {
    match std::env::var_os("DXTUTOR_CONFIG_DIR") {
        Some(d) if !d.is_empty() => Ok(std::path::PathBuf::from(d)),
        _ => app.path().app_config_dir(),
    }
}

fn main_window(app: &tauri::App) -> tauri::Result<()> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .cloned()
        .unwrap_or_default();
    let mut window = tauri::WebviewWindowBuilder::from_config(app.handle(), &config)?
        .incognito(ephemeral_web_store());
    if awake::never_seen() {
        window = window.visible(false);
    }
    let _window = window.build()?;
    // macOS suspends the page of a window nobody sees (the display off, another window over it): it stays awake while
    // there is work under way (`awake`), which in a self-test is the whole run
    if ephemeral_web_store() {
        awake::hold_selftest();
    }
    #[cfg(target_os = "macos")]
    awake::watch(_window);
    Ok(())
}

pub fn run() {
    // Default the desktop to running student/user code inside Delonix containers
    // (real isolation + package caches); `settle_default_engine` (in `setup`) moves this to Docker or Podman when
    // Delonix is not installed. The user can switch at runtime via
    // `set_sandbox_engine`. The env var still wins if it was set explicitly first:
    // only default to Delonix when nothing was requested through the environment.
    if std::env::var(tutor_eval::container::ENGINE_ENV).is_err() {
        tutor_eval::set_engine(tutor_eval::SandboxEngine::Delonix);
    }

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // the IDE's own updates: off (and never asking the network) without the release's public key
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(preview_design::plugin())
        .manage(pty::PtyState::default())
        .manage(lsp::LspState::default())
        .manage(procs::Procs::default())
        .manage(debug::DebugSessions::default())
        .manage(debug::DapSessions::default())
        .manage(pair::Pair::default())
        .manage(commands::tests::TestWatch::default())
        .setup(|_app| {
            // the window is built here, not by Tauri (`create: false` in tauri.conf.json): a self-test run gets an
            // ephemeral web store, so it never writes the localStorage of the person's own dev app (the last folder,
            // the recent folders, the providers, the Co-Dev engine). Every unbundled `target/debug` run shares one
            // store on disk; a self-test left its temporary folder as the folder to reopen (2026-12-22)
            main_window(_app)?;
            #[cfg(target_os = "linux")]
            enable_media(_app);
            // S5: the folders the human opened — only Rust writes the list; every command checks it
            use tauri::Manager;
            // (the self-test's temporary folders never go into the person's list)
            let grants = match crate::config_dir(_app) {
                Ok(_) if std::env::var_os("DXTUTOR_SELFTEST").is_some() => grants::Grants::in_memory(),
                Ok(dir) => grants::Grants::load(dir.join("granted-folders.json")),
                Err(_) => grants::Grants::in_memory(),
            };
            grants::grant_command_line(&grants);
            _app.manage(grants);
            // ADR-0010 C1: what the person chose for each agent of their account
            if let Ok(dir) = crate::config_dir(_app) {
                agents_setup::set_store(dir.join("acp-agents.json"));
                acp_sessions::set_store(dir.join("acp-sessions.json"));
            }
            // the login shell's environment (`bash -ilc env`, nvm and all: 0.4 s on an idle machine, seconds under
            // load) is resolved once, by whoever asks first — warm it here, off the UI thread
            std::thread::spawn(|| {
                let _ = shellenv::get();
            });
            // the debuggers are looked up in the login shell's PATH (an lldb-dap from swiftly, ~/.local/bin…)
            tutor_eval::dbgtools::set_search_path(lsp::login_path);
            // without Delonix the code runs in the Docker or Podman this machine has (looked up in that same PATH)
            std::thread::spawn(|| {
                let _ = tutor_eval::container::settle_default_engine();
            });
            // LSP P2: where the user's override file and the approvals live; reload on change
            lsp::init(_app.handle());
            // Learn P3b: practice clusters idle for 20 min (or left by an earlier run) are deleted
            study::start_cluster_reaper();
            // Multi Co-Dev, phase 5: what the backend needs to act on what a human delegated
            if let Err(e) = commands::codev_autonomy::install(_app.handle()) {
                eprintln!("autonomy: not installed ({e})");
            }
            // r23 F4a (X02): each request that lost secrets is shown (and audited) by the UI
            let handle = _app.handle().clone();
            tutor_protect::redact::on_redact(move |origin, count| {
                let _ = tauri::Emitter::emit(
                    &handle,
                    "protect://redacted",
                    serde_json::json!({"origin": origin, "count": count, "total": tutor_protect::redact::total()}),
                );
            });
            // PII: a request carried personal values never seen before in this run — their kinds and how many the
            // run knows, never the values (the map stays in this process)
            let handle = _app.handle().clone();
            tutor_protect::pii::on_new(move |origin, kinds| {
                let known: usize = tutor_protect::pii::known().iter().map(|(_, n)| n).sum();
                let _ = tauri::Emitter::emit(
                    &handle,
                    "protect://pseudonymized",
                    serde_json::json!({"origin": origin, "kinds": kinds, "known": known}),
                );
            });
            Ok(())
        })
        .invoke_handler(grants::guarded(tauri::generate_handler![
            // ── PairCode (exclusivo do dxtutor-ide) ──
            pair_host,
            pair_join,
            pair_send,
            pair_stop,
            // ── v7 desktop UI bridge (ui-app/src/bridge.ts) — 14 generic commands ──
            // pick_folder is provided by the existing fsops (non-blocking on Linux).
            fsops::pick_folder,
            bridge::load_workspace,
            bridge::write_file,
            bridge::delete_file,
            bridge::expand_path,
            bridge::exec,
            bridge::run_shell,
            bridge::kill_shell,
            bridge::keys_status,
            bridge::save_key,
            bridge::llm_chat,
            bridge::llm_plan,
            bridge::vsix_manifest,
            bridge::vsix_fetch_open_vsx,
            bridge::vsix_search_open_vsx,
            bridge::app_info,
            ui_language_set,
            bridge::selftest_report,
            awake::selftest_unseen,
            // ── rich dxtutor backend (unchanged) ──
            list_phases,
            request_hint,
            get_diagnostics,
            review_code,
            list_review_analyzers,
            verify_review_fix,
            study_policy,
            codev_policy,
            symbol_relations,
            file_usages,
            list_symbols,
            symbol_ranges,
            file_outline,
            diff_lines,
            propose_entrypoint,
            resolve_definition,
            resolve_references,
            resolve_hover,
            list_tests,
            run_test,
            run_all_tests,
            test_runners,
            test_run,
            test_history,
            test_artifact,
            test_watch,
            search_project,
            list_files,
            git_changes,
            git_graph,
            git_init,
            git_tag,
            git_delete_branch,
            git_commit_changes,
            git_merge_branch,
            git_identity,
            git_stamps,
            git_opened,
            git_head_texts,
            git_diff,
            git_clone,
            git_clone_plan,
            git_blame,
            git_history,
            git_show_path,
            git_compare,
            git_stash,
            git_worktree,
            git_refs,
            git_hunks,
            git_stage_hunks,
            git_undo_snapshot,
            git_undo_list,
            git_undo_plan,
            git_undo_restore,
            git_predict_conflicts,
            git_merge,
            git_conflict_stages,
            git_sync_plan,
            git_sync,
            git_bisect_plan,
            git_bisect_start,
            git_bisect_step,
            git_bisect_stop,
            git_pr_plan,
            git_pr_create,
            gh_status,
            gh_prs,
            gh_runs_for,
            gh_prs_for,
            git_commit_paths,
            git_lane_commit,
            git_rebase,
            git_amend,
            git_stage,
            git_unstage,
            git_stage_all,
            git_commit,
            git_branches,
            git_checkout,
            git_create_branch,
            agent_isolated_patch,
            arch_scaffold_preview,
            agent_task_submit,
            agent_task_status,
            agent_task_cancel,
            arch_validate,
            arch_scaffold,
            arch_export_mermaid,
            arch_import_mermaid,
            arch_save_export,
            arch_conformance,
            arch_rules_load,
            arch_rules_save,
            adr_list,
            adr_accept,
            arch_rules_commit,
            run_tests,
            git_log,
            git_show,
            git_branch,
            codev_session_start,
            codev_session_deliver,
            codev_session_discard,
            codev_session_list,
            // agente Co-Dev v2 (ADR-0003) — commands/codev_agent.rs
            codev_agent_start,
            codev_agent_send,
            codev_agent_approve,
            codev_agent_preview_reply,
            codev_agent_debug_reply,
            codev_agent_elicit_reply,
            codev_agent_review,
            codev_agent_override,
            codev_agent_permissions,
            codev_agent_save_permissions,
            codev_agent_cancel,
            codev_agent_interject,
            codev_agent_close,
            codev_agent_set_mode,
            codev_agent_sessions,
            codev_agent_live,
            codev_agent_history,
            codev_agent_set_plan,
            codev_agent_checkpoints,
            codev_agent_turn_file,
            codev_agent_rewind,
            codev_agent_extensions,
            codev_agent_trust,
            // MCP over HTTP with OAuth and pinned tool definitions (commands/codev_agent.rs)
            codev_mcp_sign_in,
            codev_mcp_sign_out,
            codev_mcp_approve_tool,
            codev_plugins,
            codev_plugin_fetch,
            codev_plugin_install,
            codev_plugin_remove,
            // Agentes externos (commands/agents.rs)
            agents_detect,
            agents_install,
            agents_check,
            agents_acp_test,
            agents_options_save,
            agents_own_save,
            agents_own_remove,
            agents_spawn,
            agents_worktree_plan,
            agents_worktree_create,
            agents_worktrees,
            agents_worktree_remove,
            // W4: agentes externos pelo Agent Client Protocol, a escrever pelo editor
            agents_acp_start,
            agents_acp_prompt,
            agents_acp_sessions,
            agents_acp_options,
            agents_acp_cancel,
            agents_acp_review,
            agents_acp_permission,
            agents_acp_stop,
            agents_acp_turn_diff,
            agents_acp_turn_file,
            // Multi Co-Dev, fase 3 — worktrees e reservas de ficheiros (commands/codev_worktree.rs)
            codev_worktree_plan,
            codev_worktree_create,
            codev_worktrees,
            codev_worktree_remove,
            codev_worktree_file,
            // worktrees prontas a usar (fase 5a): o que cada worktree nova recebe da árvore principal
            worktree_setup_get,
            worktree_setup_save,
            codev_worktree_commit,
            codev_claims,
            // Multi Co-Dev, fase 4 — a revisão Co-Dev assistida e a porta de integração (commands/codev_review.rs)
            codev_review_state,
            codev_review_request,
            codev_review_cancel,
            codev_review_integrate,
            codev_reviewer_set,
            codev_review_person,
            codev_review_accept_risk,
            codev_review_revoke_risk,
            codev_review_return,
            codev_review_open_issues,
            // o percurso da issue (requisitos → … → revisão), só leitura
            project_issue_process,
            // Multi Co-Dev, fase 5 — a autonomia delegada e os pull requests (commands/codev_autonomy.rs)
            codev_autonomy_state,
            codev_autonomy_grant,
            codev_autonomy_revoke,
            codev_autonomy_pause,
            codev_pr_state,
            codev_pr_open,
            dictation_status,
            dictation_start,
            dictation_stop,
            dictation_cancel,
            debug_capabilities,
            debug_targets,
            debug_build,
            assistant_models,
            assistant_chat,
            assistant_chat_stream,
            assistant_cancel,
            list_providers,
            get_providers_config,
            save_providers_config,
            request_plan,
            request_fix,
            get_course,
            plugin_list,
            plugin_install,
            plugin_remove,
            list_courses,
            run_drill,
            run_measured,
            compile_pipeline,
            trace_execution,
            submit_step,
            learn_run,
            learn_complete,
            course_prepare_status,
            course_prepare,
            learn_cluster_status,
            learn_cluster_start,
            learn_cluster_delete,
            get_glossary,
            get_study_guide,
            fsops::list_dir,
            fsops::read_text_file,
            fsops::workspace_tree,
            run_path,
            project_entrypoint,
            compose_ps,
            get_sandbox_engine,
            set_sandbox_engine,
            read_folder_sources,
            debug_available,
            debug_launch,
            debug_break,
            debug_run,
            debug_continue,
            debug_step,
            debug_locals,
            debug_stack,
            debug_stop,
            debug_set_breakpoints,
            debug_stop_on_panic,
            debug_threads,
            debug_variables,
            debug_evaluate,
            debug_set_variable,
            debug_pause,
            debug_run_to,
            debug_restart_frame,
            debug_data_breakpoints,
            debug_read_memory,
            debug_exception_filters,
            debug_test_targets,
            debug_record,
            debug_replay,
            debug_reverse,
            debug_position,
            debug_travel,
            debug_last_write,
            debug_writes,
            debug_usage,
            debug_snapshot,
            breakpoints_load,
            breakpoints_save,
            hood_java_bytecode,
            hood_line_asm,
            hood_python_bytecode,
            hood_syntax,
            measure_growth,
            ops_iac_dirs,
            ops_iac_plan,
            ops_kube_state,
            ops_kube_history,
            ops_cloud_status,
            ops_cloud_inventory,
            deps_report,
            onboard_map,
            git_diff_range,
            debug_attach_targets,
            debug_attach,
            devcontainer_info,
            devcontainer_up,
            devcontainer_exec,
            devcontainer_session_up,
            devcontainer_session_exec,
            devcontainer_session_run,
            devcontainer_session_status,
            devcontainer_session_down,
            detect_projects,
            workspace_projects,
            run_plan,
            pty::pty_spawn,
            pty::pty_spawn_in_session,
            pty::pty_write,
            pty::pty_resize,
            pty::pty_kill,
            pty::pty_shells,
            pty::pty_info,
            pty::pty_ack,
            system_terminal::open_system_terminal,
            problems_scan,
            protect_learn,
            llm_policy_status,
            llm_gateway_routes,
            quota_status,
            notify_desktop,
            // ── as actualizações do próprio IDE (commands/update.rs) ──
            app_update_check,
            app_update_install,
            preview_snapshot,
            schedules_status,
            schedule_plan,
            schedule_add,
            schedule_remove,
            schedule_pause,
            schedule_run,
            worktrees_overview,
            worktree_remove,
            worktree_sleep,
            git_ai_commit_message,
            git_ai_pr_message,
            metrics_status,
            metrics_token_set,
            metrics_token_clear,
            incident_metrics_check,
            logs_status,
            incident_logs_check,
            protect_hook_plan,
            protect_hook_install,
            secret_scan,
            secret_scan_allow,
            iac_pipeline_run,
            iac_apply_command,
            iac_state,
            vault_status,
            vault_login_token,
            vault_login_oidc,
            vault_renew,
            vault_revoke,
            vault_kv_meta,
            vault_reveal_local,
            vault_reveal_read,
            vault_dynamic,
            vault_lease_revoke,
            deploy_plan,
            deploy_rollout,
            deploy_secret_check,
            deploy_canary_plan,
            deploy_canary_start,
            deploy_canary_status,
            deploy_canary_promote,
            deploy_canary_abort,
            deploy_green_plan,
            deploy_green_start,
            deploy_green_status,
            deploy_green_switch,
            deploy_green_back,
            deploy_green_finish,
            deploy_green_discard,
            runbook_list,
            runbook_parse,
            runbook_step,
            runbook_decide,
            sources_status,
            infra_overview,
            queue_items,
            queue_verify,
            queue_handover,
            pr_infra_review,
            pr_review_submit,
            incident_open,
            incident_list,
            incident_get,
            incident_add,
            incident_status,
            incident_feedback,
            ports_list,
            lsp::lsp_start,
            lsp::lsp_did_open,
            lsp::lsp_did_change,
            lsp::lsp_definition,
            lsp::lsp_references,
            lsp::lsp_hover,
            lsp::lsp_completion,
            lsp::lsp_signature_help,
            lsp::lsp_code_action,
            lsp::lsp_execute_command,
            lsp::lsp_format,
            lsp::lsp_document_symbols,
            lsp::lsp_workspace_symbols,
            lsp::lsp_prepare_type_hierarchy,
            lsp::lsp_type_hierarchy,
            lsp::lsp_rename,
            lsp::lsp_prepare_rename,
            lsp::lsp_server_status,
            // LSP P2: the user's and the project's override files, and the project commands' approval
            lsp::lsp_config,
            lsp::lsp_config_file,
            lsp::lsp_user_config_save,
            lsp::lsp_approve_server,
            // LSP P3: install a missing server from the registry's recipes
            lsp_install_plan,
            lsp_install_download,
            // LSP P6: documents and folders closed, the live servers, their log, stop and restart
            lsp::lsp_did_close,
            lsp::lsp_folder_closed,
            lsp::lsp_servers,
            lsp::lsp_server_log,
            lsp::lsp_server_stop,
            lsp::lsp_server_restart,
            // LSP P4: the languages the installed VS Code extensions contribute
            lsp::lsp_contributions,
            board::board_move_to_project,
            board::project_load,
            board::project_peek,
            board::project_apply,
            board::project_link_head,
            board::project_test_issue,
            board::project_issue,
            board::project_change_sets,
            board::project_reports,
            agent_turns::agent_costs,
            workflows::workflow_load,
            workflows::workflow_save,
            board::project_sprint,
            board::project_team,
            board::project_audit,
            board::audit_record,
            board::test_results_record,
            board::test_results_for,
            board::iac_risk_accept,
            board::iac_risks,
            board::iac_risk_revoke,
            board::deploy_records,
            board::runbook_judge,
            board::runbook_runs,
            board::audit_export_evidence,
            board::project_issue_prompt,
            board::project_create_from_backlog,
            board_file::project_export,
            board_file::project_import_preview,
            board_file::project_import,
            project_templates,
            project_new_plan,
            project_new,
            codev_project_home,
            codev_project_create,
            codev_project_intent,
            codev_project_phase,
            codev_project_answers,
            codev_kickoff_stack,
            codev_kickoff_template,
            codev_kickoff_issue,
            codev_kickoff_run,
            board::project_sprint_plan,
            board::project_scope_overlap,
            board::project_checks,
            board::project_method_preview,
            board::project_spec,
        ]))
        .build(tauri::generate_context!())
        .expect("error while running dxtutor IDE")
        .run(|app, event| {
            // LSP P6: the language servers end the way the protocol asks (shutdown, exit), reaped
            if let tauri::RunEvent::Exit = event {
                lsp::shutdown_all(app);
                acp_host::stop_all();
                // um gravador deixado a meio continuava a ouvir depois de a app fechar
                dictation::cancel();
            }
        });
}

#[cfg(test)]
mod platform_window_config {
    /// `main_window` builds the `main` window itself (the web store per run, #455): every platform file that
    /// replaces the `windows` list (a JSON merge patch replaces arrays whole) must keep `label: main` and
    /// `create: false`, or Tauri creates a second `main` and the app panics at startup (macOS, 2026-12-22).
    #[test]
    fn every_platform_config_keeps_main_uncreated() {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
        let mut seen = 0;
        for e in std::fs::read_dir(dir).unwrap() {
            let p = e.unwrap().path();
            let name = p.file_name().unwrap().to_string_lossy().to_string();
            if !(name.starts_with("tauri.") && name.ends_with(".conf.json")) {
                continue;
            }
            let v: serde_json::Value =
                serde_json::from_str(&std::fs::read_to_string(&p).unwrap()).unwrap();
            let Some(ws) = v["app"]["windows"].as_array() else {
                continue;
            };
            for w in ws {
                assert_eq!(w["label"], "main", "{name}: a window without label main");
                assert_eq!(
                    w["create"], false,
                    "{name}: main must not be created by Tauri"
                );
                seen += 1;
            }
        }
        assert!(seen >= 2, "tauri.conf.json and tauri.macos.conf.json");
    }
}
