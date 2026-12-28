//! S4b (docs/v2/AUDIT-security.md): the security analysis while the Co-Dev writes, and before it ends an issue.
//!
//! - **While it writes** ([`advisor`]): the lines a `write`/`edit`/`edit_lines` puts in a file go through our
//!   rules (`tutor_eval::secscan::check_lines`, no tools: it must be instant) and what they find is appended to
//!   the call's result — the model sees it before the next step.
//! - **Before the issue ends** ([`finish_gate`]): the work of the session as it is (committed on the issue's
//!   branch, not committed, new files git does not ignore) against where it forked from the project folder's
//!   branch, with our rules and the installed SAST tools (ruff, gosec, semgrep with the project's rules). A
//!   `high` finding no accepted risk covers holds `finish_issue`: nothing is recorded, the issue does not move,
//!   and the model gets the findings. The dependency check is the integration gate's (a missing checker there
//!   is a finding a person may accept; the agent cannot).
//!
//! Nothing here accepts a risk: only a person does, in the integration review.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::Duration;

use serde_json::Value;
use tutor_agent::os_sandbox::OsSandbox;
use tutor_agent::tools::flow::FinishGate;
use tutor_agent::{Advisor, ToolCtx};
use tutor_eval::secscan::{self, SecFinding, SecReport};

/// How many findings a note lists (the rest are counted).
const LIST: usize = 12;
/// How long one compilation of the candidate may take (the same as a mandatory check's ceiling).
const COMPILE_TIMEOUT: Duration = Duration::from_secs(600);

fn severity_pt(s: &str) -> &str {
    match s {
        "high" => "alto",
        "medium" => "médio",
        "low" => "baixo",
        x => x,
    }
}

fn line_of(f: &SecFinding, with_file: bool) -> String {
    let at = match (with_file, f.line) {
        (true, Some(l)) => format!("{}:{l}", f.file),
        (true, None) => f.file.clone(),
        (false, Some(l)) => format!("linha {l}"),
        (false, None) => String::new(),
    };
    let fix = if f.fix.is_empty() {
        String::new()
    } else {
        format!(" Correcção: {}", f.fix)
    };
    format!(
        "- {at} · {} · {} · {}: {}.{fix}",
        f.category,
        severity_pt(&f.severity),
        f.rule,
        f.message.trim_end_matches('.')
    )
}

fn list(found: &[&SecFinding], with_file: bool) -> String {
    let mut s: Vec<String> = found
        .iter()
        .take(LIST)
        .map(|f| line_of(f, with_file))
        .collect();
    if found.len() > LIST {
        s.push(format!("- … e mais {}", found.len() - LIST));
    }
    s.join("\n")
}

/// The path of a call relative to the folder the session works in (`None`: outside it — not read).
fn relative(work: &Path, path: &str) -> Option<String> {
    let p = Path::new(path);
    let rel = if p.is_absolute() {
        p.strip_prefix(work).ok()?.to_path_buf()
    } else {
        p.to_path_buf()
    };
    if rel
        .components()
        .any(|c| !matches!(c, std::path::Component::Normal(_)))
    {
        return None;
    }
    Some(rel.to_string_lossy().replace('\\', "/"))
}

/// The note on a write call that ran: what our rules find in the lines it put in the file.
pub fn advise(work: &Path, tool: &str, input: &Value) -> Option<String> {
    let path = input["path"].as_str()?;
    let rel = relative(work, path);
    let current = rel
        .as_deref()
        .and_then(|r| std::fs::read_to_string(work.join(r)).ok());
    let (file, lines) = secscan::call_lines(tool, input, current.as_deref())?;
    let file = rel.unwrap_or(file);
    let found = secscan::check_lines(&file, &lines);
    if found.is_empty() {
        return None;
    }
    let refs: Vec<&SecFinding> = found.iter().collect();
    Some(format!(
        "[segurança — OWASP Top 10:2025] {file}: {} achado(s) nas linhas que escreveste:\n{}\nCorrige agora com o idioma seguro (skill `secure-coding`): um achado alto retém o finish_issue e fecha a porta de integração.",
        found.len(),
        list(&refs, false)
    ))
}

/// [`advise`] for a session that works in `work`.
pub fn advisor(work: PathBuf) -> Advisor {
    Arc::new(move |tool: &str, input: &Value| advise(&work, tool, input))
}

/// The analysis with the scanners found in `env`'s PATH (the login shell's; `None`: this process's), the
/// git variables of the caller removed. `review`: the integration review — also the packages the change adds and, in
/// the sandbox, clippy; the flag cancels it.
pub fn scan_env(
    git_dir: &Path,
    tree: &Path,
    base: &str,
    commit: &str,
    env: Option<HashMap<String, String>>,
    review: Option<Arc<AtomicBool>>,
) -> SecReport {
    let path = env.as_ref().and_then(|e| e.get("PATH").cloned());
    let find = move |p: &str| -> Option<PathBuf> {
        let path = path.clone().or_else(|| std::env::var("PATH").ok())?;
        std::env::split_paths(&path)
            .map(|d| d.join(p))
            .find(|c| c.is_file())
    };
    let find2 = find.clone();
    let cmd = move |p: &str| {
        let mut c = std::process::Command::new(find(p).unwrap_or_else(|| p.into()));
        if let Some(env) = &env {
            c.env_clear().envs(env.iter());
        }
        for v in [
            "GIT_DIR",
            "GIT_WORK_TREE",
            "GIT_INDEX_FILE",
            "GIT_COMMON_DIR",
        ] {
            c.env_remove(v);
        }
        c
    };
    // a cargo subcommand (`cargo-audit`) is asked for by its binary's name
    let has = move |p: &str| find2(p).is_some();
    let sandbox = tutor_agent::os_sandbox::available();
    let cancel = review.clone().unwrap_or_default();
    let compile = |c: std::process::Command, dir: &Path, scratch: &Path| {
        let program = sandbox.clone()?;
        let var = |v: &str| std::env::var_os(v).map(PathBuf::from);
        let (home, runtime) = (var("HOME"), var("XDG_RUNTIME_DIR"));
        let sb = OsSandbox::for_candidate(
            &program,
            tree,
            dir,
            scratch,
            home.as_deref(),
            runtime.as_deref(),
        );
        let ctx = ToolCtx {
            root: dir.to_path_buf(),
            cancel: cancel.clone(),
        };
        let o = tutor_agent::tools::run_process(sb.wrap(&c), dir, COMPILE_TIMEOUT, &ctx);
        if o.cancelled {
            return Err("cancelled".to_string());
        }
        if o.timed_out {
            return Err(format!(
                "stopped after {} minutes",
                COMPILE_TIMEOUT.as_secs() / 60
            ));
        }
        Ok((o.ok(), o.stdout, o.stderr))
    };
    let ctx = secscan::Ctx {
        git_dir,
        tree,
        base,
        commit,
        cmd: &cmd,
        has: &has,
        compile: match &sandbox {
            Ok(_) => Ok(&compile),
            Err(why) => Err(why.clone()),
        },
    };
    if review.is_some() {
        secscan::scan(&ctx)
    } else {
        secscan::scan_code(&ctx)
    }
}

/// The keys of the accepted security risks still in force for the Project of `board`.
pub fn accepted_keys(db: Option<&Path>, board: &Path) -> Vec<String> {
    db.and_then(|db| tutor_board::project::ProjectStore::open(db).ok())
        .and_then(|st| {
            st.accepted_risks(&board.display().to_string(), crate::board::now_ms())
                .ok()
        })
        .unwrap_or_default()
        .into_iter()
        .filter(|r| r.kind == "security")
        .map(|r| r.key)
        .collect()
}

/// The check before an issue ends: `Err` (held) with the high findings no accepted risk covers; `Ok` with a
/// note on the others (or on why the analysis could not run — the integration review runs it anyway).
pub fn check_work(
    work: &Path,
    project: &Path,
    accepted: &[String],
    env: Option<HashMap<String, String>>,
) -> Result<String, String> {
    let snap = secscan::worktree_base(work, project)
        .and_then(|base| secscan::worktree_snapshot(work).map(|tree| (base, tree)));
    let (base, tree) = match snap {
        Ok(x) => x,
        Err(e) => {
            return Ok(format!(
                "[segurança] a análise do teu trabalho não correu ({}); a revisão de integração corre-a.",
                e.lines().next().unwrap_or("").trim()
            ))
        }
    };
    let r = scan_env(work, work, &base, &tree, env, None);
    let high: Vec<&SecFinding> = r
        .findings
        .iter()
        .filter(|f| f.severity == "high" && !accepted.contains(&f.key))
        .collect();
    if !high.is_empty() {
        return Err(format!(
            "Retido: a análise de segurança encontrou {} achado(s) alto(s) no teu trabalho (OWASP Top 10:2025):\n{}\nCorrige-os com o idioma seguro (skill `secure-coding`) e chama o finish_issue outra vez. Se um for um falso positivo, não o escondas: diz ao humano porquê (ask_human) — só uma pessoa aceita um risco, na revisão de integração.",
            high.len(),
            list(&high, true)
        ));
    }
    let rest: Vec<&SecFinding> = r.findings.iter().filter(|f| f.severity != "high").collect();
    let missing: Vec<&str> = r
        .tools
        .iter()
        .filter(|t| t.status != "ran" && t.status != "skipped")
        .map(|t| t.name.as_str())
        .collect();
    let mut note = vec![];
    if !rest.is_empty() {
        note.push(format!(
            "[segurança] {} achado(s) médio(s)/baixo(s) não retêm a issue, mas diz no resumo o que fizeste com eles:\n{}",
            rest.len(),
            list(&rest, true)
        ));
    }
    if !missing.is_empty() {
        note.push(format!(
            "[segurança] não correram: {} (as regras do dxtutor correram).",
            missing.join(", ")
        ));
    }
    Ok(note.join("\n"))
}

/// [`check_work`] for a session: the folder it works in, the project folder, the Project's base and folder.
pub fn finish_gate(
    work: PathBuf,
    project: PathBuf,
    board: PathBuf,
    db: Option<PathBuf>,
) -> FinishGate {
    Arc::new(move || {
        let accepted = accepted_keys(db.as_deref(), &board);
        // the tests never read the login shell
        let env = if cfg!(test) {
            None
        } else {
            Some(crate::shellenv::get().clone())
        };
        check_work(&work, &project, &accepted, env)
    })
}

#[cfg(test)]
mod tests;
